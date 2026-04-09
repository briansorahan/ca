import { interrupt } from '@langchain/langgraph'
import { readFile, writeFile } from 'fs/promises'
import { randomUUID } from 'crypto'
import { cwd } from 'process'
import { WorkerPool } from '../../workers/pool.js'
import type { ToolCallRequest } from '../../workers/protocol.js'
import { LlamaLLM } from '../../llm/model.js'
import { resolveModelPath } from '../../models/resolve.js'
import { readProjectConfig } from '../../config/project.js'
import { readGlobalConfig } from '../../config/global.js'
import type { AgentStateType } from '../state.js'

// ─── Plan parsing ─────────────────────────────────────────────────────────────

type StepStatus = 'pending' | 'done' | 'failed' | 'skipped'

interface PlanStep {
  text: string
  status: StepStatus
}

interface PlanGroup {
  name: string
  steps: PlanStep[]
}

interface ParsedPlan {
  title: string
  groups: PlanGroup[]
}

function parsePlan(planText: string): ParsedPlan {
  const lines = planText.split('\n')
  const title = lines.find(l => l.startsWith('# '))?.slice(2).trim() ?? 'Plan'
  const groups: PlanGroup[] = []
  let current: PlanGroup | null = null

  for (const line of lines) {
    if (line.startsWith('## ')) {
      current = { name: line.slice(3).trim(), steps: [] }
      groups.push(current)
    } else if (/^- \[[ x!~]\] /.test(line) && current) {
      const marker = line[3]
      const status: StepStatus =
        marker === 'x' ? 'done'
        : marker === '!' ? 'failed'
        : marker === '~' ? 'skipped'
        : 'pending'
      current.steps.push({ text: line.slice(6).trim(), status })
    }
  }

  return { title, groups }
}

// ─── Checklist updates ────────────────────────────────────────────────────────

const MARKER: Record<StepStatus, string> = {
  done: '[x]',
  failed: '[!]',
  skipped: '[~]',
  pending: '[ ]',
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

async function updateStep(planPath: string, stepText: string, status: StepStatus): Promise<void> {
  const content = await readFile(planPath, 'utf-8')
  const updated = content.replace(
    new RegExp(`^(- )\\[[ x!~]\\] (${escapeRe(stepText)})`, 'm'),
    `$1${MARKER[status]} $2`
  )
  await writeFile(planPath, updated, 'utf-8')
}

// ─── Step → tool call mapping ─────────────────────────────────────────────────

/** Try to map a step to tool calls using simple heuristics. */
function heuristicMap(step: string): ToolCallRequest[] | null {
  const s = step.trim()

  // Read file
  const readMatch = /^(?:read|open|view|examine|look at|check)\s+(\S+)/i.exec(s)
  if (readMatch) {
    return [{ callId: randomUUID(), tool: 'read_file', args: { path: readMatch[1] } }]
  }

  // Run tests
  if (/^run\s+tests?/i.test(s)) {
    return [{ callId: randomUUID(), tool: 'run_command', args: { command: 'pnpm test' } }]
  }

  // Run command
  const runMatch = /^(?:run|execute|perform)\s+(?:the\s+)?(?:command\s+)?[`"]?([^`"]+)[`"]?/i.exec(s)
  if (runMatch) {
    return [{ callId: randomUUID(), tool: 'run_command', args: { command: runMatch[1].trim() } }]
  }

  // List files
  const listMatch = /^(?:list|find)\s+files?\s+(?:matching\s+)?(.+)/i.exec(s)
  if (listMatch) {
    return [{ callId: randomUUID(), tool: 'list_files', args: { pattern: listMatch[1].trim() } }]
  }

  // Search codebase
  const codeMatch = /^search\s+(?:the\s+)?(?:codebase|code|source)\s+(?:for\s+)?(.+)/i.exec(s)
  if (codeMatch) {
    return [{ callId: randomUUID(), tool: 'search_codebase', args: { query: codeMatch[1].trim() } }]
  }

  // Search web
  const webMatch = /^search\s+(?:the\s+)?web\s+(?:for\s+)?(.+)/i.exec(s)
  if (webMatch) {
    return [{ callId: randomUUID(), tool: 'search_web', args: { query: webMatch[1].trim() } }]
  }

  // Git operations
  if (/^git\s+status/i.test(s)) return [{ callId: randomUUID(), tool: 'git_status', args: {} }]
  if (/^git\s+diff/i.test(s)) return [{ callId: randomUUID(), tool: 'git_diff', args: {} }]
  if (/^git\s+log/i.test(s)) return [{ callId: randomUUID(), tool: 'git_log', args: {} }]

  const commitMatch = /^(?:commit|git\s+commit)(?:\s+changes?)?(?:\s+with\s+message\s+)?[`"']?(.+?)[`"']?$/i.exec(s)
  if (commitMatch) {
    return [{ callId: randomUUID(), tool: 'git_commit', args: { message: commitMatch[1].trim() } }]
  }

  return null
}

const TOOL_CALL_SCHEMA = {
  type: 'object',
  properties: {
    tool: { type: 'string' },
    args: { type: 'object' },
  },
  required: ['tool', 'args'],
} as const

/** Use the LLM (with JSON grammar) to map a step to a single tool call. */
async function llmMap(
  step: string,
  priorContext: string,
  llm: LlamaLLM
): Promise<ToolCallRequest> {
  const toolList = [
    'read_file(path)', 'write_file(path, content)', 'list_files(pattern)',
    'run_command(command)', 'git_status()', 'git_diff(args?)', 'git_commit(message)',
    'git_log(limit?)', 'search_web(query)', 'search_codebase(query)',
  ].join(', ')

  const prompt = `Available tools: ${toolList}

${priorContext ? `Context from previous steps:\n${priorContext}\n\n` : ''}Step to execute: "${step}"

Respond with the tool and args to use for this step.`

  const result = await llm.generateJson<{ tool: string; args: Record<string, unknown> }>(
    prompt,
    TOOL_CALL_SCHEMA
  )

  return { callId: randomUUID(), tool: result.tool, args: result.args }
}

// ─── LLM access ───────────────────────────────────────────────────────────────

let actLLM: LlamaLLM | null = null

const ACT_SYSTEM_PROMPT = `\
You are ca, an AI coding assistant executing a plan. For each step, \
determine the exact tool and arguments needed. Be precise with file paths and commands.`

async function getActLLM(projectRoot: string): Promise<LlamaLLM> {
  if (actLLM) return actLLM
  const projectConfig = await readProjectConfig(projectRoot)
  const globalConfig = await readGlobalConfig()
  const modelId = projectConfig.model ?? globalConfig.defaultModel
  if (!modelId) throw new Error('No model configured.')
  const modelPath = await resolveModelPath(modelId)
  actLLM = new LlamaLLM({ modelPath, systemPrompt: ACT_SYSTEM_PROMPT })
  return actLLM
}

// ─── Act node ─────────────────────────────────────────────────────────────────

/**
 * Executes the approved plan group by group.
 *
 * Each group runs in a dedicated worker. On failure, interrupts to ask the
 * user whether to retry, skip, or abort.
 *
 * Uses the plan file ([x]/[!]/[~] markers) as the execution log so that
 * re-runs after an interrupt correctly skip completed steps.
 */
export async function actNode(
  state: AgentStateType
): Promise<Partial<AgentStateType>> {
  const planPath = state.planPath
  if (!planPath) return {}

  const projectRoot = state.projectRoot ?? cwd()
  const llm = await getActLLM(projectRoot)
  const pool = new WorkerPool()

  try {
    // Re-read plan from disk (handles re-runs after interrupt)
    const planText = await readFile(planPath, 'utf-8')
    const parsed = parsePlan(planText)

    const priorResults: Map<string, string> = new Map()

    for (const group of parsed.groups) {
      const pendingSteps = group.steps.filter(s => s.status === 'pending')
      if (pendingSteps.length === 0) continue

      process.stdout.write(`\n[${group.name}]\n`)

      const workerId = pool.spawn(projectRoot)

      for (const step of pendingSteps) {
        process.stdout.write(`  → ${step.text}\n`)

        // Build context string from prior results for this step
        const priorContext = [...priorResults.values()]
          .slice(-3) // keep last 3 results to avoid token overflow
          .join('\n\n---\n\n')

        // Map step to tool calls
        let toolCalls = heuristicMap(step.text)
        if (!toolCalls) {
          try {
            const mapped = await llmMap(step.text, priorContext, llm)
            toolCalls = [mapped]
          } catch {
            // If LLM mapping fails, use run_command as fallback
            toolCalls = [{
              callId: randomUUID(),
              tool: 'run_command',
              args: { command: `echo "Could not map step: ${step.text}"` },
            }]
          }
        }

        // Execute via worker
        const results = await pool.executeAndWait(workerId, toolCalls)

        // Check for errors
        const errors = [...results.entries()].filter(([, v]) => v.startsWith('ERROR:'))

        if (errors.length > 0) {
          await updateStep(planPath, step.text, 'failed')
          const errorMsg = errors.map(([, v]) => v).join('\n')

          // Ask user what to do via interrupt
          const choice = interrupt({
            type: 'stepFailure',
            step: step.text,
            error: errorMsg,
            options: ['retry', 'skip', 'abort'] as const,
          }) as 'retry' | 'skip' | 'abort'

          if (choice === 'abort') {
            pool.terminateAll()
            return {}
          }
          if (choice === 'skip') {
            await updateStep(planPath, step.text, 'skipped')
            continue
          }
          // retry: reset to pending and re-execute
          await updateStep(planPath, step.text, 'pending')
          const retryResults = await pool.executeAndWait(workerId, toolCalls)
          for (const [callId, output] of retryResults) {
            priorResults.set(callId, output)
          }
          await updateStep(planPath, step.text, 'done')
        } else {
          // Accumulate results for next steps
          for (const [callId, output] of results) {
            priorResults.set(callId, output)
          }
          await updateStep(planPath, step.text, 'done')
        }
      }

      pool.cancel(workerId)
    }
  } finally {
    pool.terminateAll()
  }

  return {}
}
