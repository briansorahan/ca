import { interrupt } from '@langchain/langgraph'
import { AIMessage } from '@langchain/core/messages'
import { writeFile, mkdir } from 'fs/promises'
import { join } from 'path'
import { cwd } from 'process'
import { readProjectConfig, projectCaDir } from '../../config/project.js'
import { readGlobalConfig } from '../../config/global.js'
import { resolveModelPath } from '../../models/resolve.js'
import { LlamaLLM } from '../../llm/model.js'
import type { AgentStateType } from '../state.js'

const PLAN_SYSTEM_PROMPT = `\
You are ca, an AI coding assistant. When given a task, respond ONLY with a structured \
implementation plan in this exact markdown format:

# <concise task title>

## Group 1 (parallel)
- [ ] <step>
- [ ] <step>

## Group 2 (sequential, after group 1)
- [ ] <step>

Rules:
- Steps within a group can be done in parallel.
- Groups run sequentially — each group waits for the previous to complete.
- Be specific and actionable. Each step should map to a concrete file operation, \
command, or search.
- Use as many groups as needed. Single-step tasks may have just one group with one item.`

let planLLM: LlamaLLM | null = null

async function getPlanLLM(projectRoot: string): Promise<LlamaLLM> {
  if (planLLM) return planLLM
  const projectConfig = await readProjectConfig(projectRoot)
  const globalConfig = await readGlobalConfig()
  const modelId = projectConfig.model ?? globalConfig.defaultModel
  if (!modelId) {
    throw new Error(
      'No model configured. Set "model" in .ca/config.json or "defaultModel" in ~/.ca/config.json'
    )
  }
  const modelPath = await resolveModelPath(modelId)
  planLLM = new LlamaLLM({ modelPath, systemPrompt: PLAN_SYSTEM_PROMPT })
  return planLLM
}

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 50)
}

function planFilename(userMessage: string): string {
  const now = new Date()
  const ts = now
    .toISOString()
    .replace(/[-:]/g, '')
    .replace('T', '-')
    .slice(0, 15)
  const slug = slugify(userMessage)
  return `${ts}-${slug}.md`
}

/**
 * Node 1 of the planning flow: calls the LLM to generate a plan, writes it to
 * .ca/plans/, then stores it in state.
 */
export async function generatePlanNode(
  state: AgentStateType
): Promise<Partial<AgentStateType>> {
  const projectRoot = state.projectRoot ?? cwd()
  const llm = await getPlanLLM(projectRoot)

  process.stdout.write('\nGenerating plan...\n')

  const plan = await llm.generateFromMessages(state.messages, chunk => {
    process.stdout.write(chunk)
  })
  process.stdout.write('\n')

  // Write plan to .ca/plans/
  const plansDir = join(projectCaDir(projectRoot), 'plans')
  await mkdir(plansDir, { recursive: true })

  const lastMsg = state.messages[state.messages.length - 1]
  const userText =
    typeof lastMsg.content === 'string' ? lastMsg.content : 'task'
  const filename = planFilename(userText)
  const planPath = join(plansDir, filename)
  await writeFile(planPath, plan, 'utf-8')

  return { plan, planPath }
}

/**
 * Node 2 of the planning flow: interrupts to show the plan to the user and
 * wait for approval. Returns whether the plan was approved.
 *
 * On first execution, interrupt() pauses the graph and surfaces the plan.
 * On resume, interrupt() returns the value provided by the human (boolean).
 */
export async function approvePlanNode(
  state: AgentStateType
): Promise<Partial<AgentStateType>> {
  // interrupt() pauses on first run, returns the resume value on second run
  const approved = interrupt({
    plan: state.plan,
    planPath: state.planPath,
  })

  if (!approved) {
    // Null out plan so afterApproval routes to END
    return {
      plan: null,
      planPath: null,
      messages: [new AIMessage('Plan rejected. Let me know if you would like to try a different approach.')],
    }
  }

  return {}
}
