/**
 * Worker agent — runs inside a worker_thread.
 *
 * Receives ToolCallRequest batches from the main agent via parentPort,
 * executes them using the shared tool registry, and posts results back.
 */
import { parentPort, workerData } from 'worker_threads'
import type { StructuredToolInterface } from '@langchain/core/tools'
import { readFileTool, writeFileTool, listFilesTool } from '../tools/files.js'
import { runCommandTool } from '../tools/shell.js'
import { gitStatusTool, gitDiffTool, gitCommitTool, gitLogTool } from '../tools/git.js'
import { searchWebTool } from '../tools/search.js'
import { searchCodebaseTool } from '../tools/codebase.js'
import type {
  WorkerConfig,
  MainToWorkerMessage,
  WorkerToMainMessage,
  ToolCallRequest,
} from './protocol.js'

const config = workerData as WorkerConfig

// ─── Tool registry ────────────────────────────────────────────────────────────

const allTools: StructuredToolInterface[] = [
  readFileTool,
  writeFileTool,
  listFilesTool,
  runCommandTool,
  gitStatusTool,
  gitDiffTool,
  gitCommitTool,
  gitLogTool,
  searchWebTool,
  searchCodebaseTool,
]

const toolRegistry = new Map<string, StructuredToolInterface>(
  allTools.map(t => [t.name, t])
)

// ─── Message helpers ─────────────────────────────────────────────────────────

function post(msg: WorkerToMainMessage): void {
  parentPort?.postMessage(msg)
}

// ─── Tool execution ───────────────────────────────────────────────────────────

async function executeCall(call: ToolCallRequest): Promise<void> {
  const tool = toolRegistry.get(call.tool)
  if (!tool) {
    post({
      type: 'error',
      workerId: config.workerId,
      callId: call.callId,
      error: `Unknown tool: "${call.tool}". Available: ${[...toolRegistry.keys()].join(', ')}`,
    })
    return
  }

  post({
    type: 'action',
    workerId: config.workerId,
    callId: call.callId,
    tool: call.tool,
    description: `${call.tool}(${JSON.stringify(call.args)})`,
  })

  try {
    const output = await tool.invoke(call.args)
    post({
      type: 'result',
      workerId: config.workerId,
      callId: call.callId,
      output: typeof output === 'string' ? output : JSON.stringify(output),
    })
  } catch (err) {
    post({
      type: 'error',
      workerId: config.workerId,
      callId: call.callId,
      error: (err as Error).message,
    })
  }
}

// ─── Message loop ─────────────────────────────────────────────────────────────

if (!parentPort) {
  throw new Error('Worker must be run as a worker_thread with a parentPort')
}

parentPort.on('message', async (msg: MainToWorkerMessage) => {
  if (msg.type === 'cancel') {
    process.exit(0)
  }

  if (msg.type === 'execute') {
    for (const call of msg.calls) {
      await executeCall(call)
    }
    post({ type: 'done', workerId: config.workerId })
  }
})
