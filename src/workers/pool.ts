import { Worker } from 'worker_threads'
import { fileURLToPath } from 'url'
import { randomUUID } from 'crypto'
import type {
  WorkerConfig,
  MainToWorkerMessage,
  WorkerToMainMessage,
  ToolCallRequest,
} from './protocol.js'

export type MessageHandler = (msg: WorkerToMainMessage) => void

interface WorkerEntry {
  worker: Worker
  config: WorkerConfig
}

/**
 * Manages the lifecycle of worker agents.
 * Workers are Node.js worker_threads running src/workers/agent.ts.
 */
export class WorkerPool {
  private workers = new Map<string, WorkerEntry>()
  private messageHandlers: MessageHandler[] = []

  // ─── Worker path resolution ─────────────────────────────────────────────

  private get agentPath(): string {
    // import.meta.url ends in .ts during development (tsx), .js in production
    const isDev = import.meta.url.endsWith('.ts')
    const file = isDev ? './agent.ts' : './agent.js'
    return fileURLToPath(new URL(file, import.meta.url))
  }

  private get workerExecArgv(): string[] {
    const isDev = import.meta.url.endsWith('.ts')
    return isDev ? ['--import', 'tsx/esm'] : []
  }

  // ─── Spawn ──────────────────────────────────────────────────────────────

  spawn(projectRoot: string): string {
    const workerId = randomUUID()
    const workerConfig: WorkerConfig = { workerId, projectRoot }

    const worker = new Worker(this.agentPath, {
      workerData: workerConfig,
      execArgv: this.workerExecArgv,
    })

    worker.on('message', (msg: WorkerToMainMessage) => {
      for (const handler of this.messageHandlers) {
        handler(msg)
      }
    })

    worker.on('error', err => {
      const errorMsg: WorkerToMainMessage = {
        type: 'error',
        workerId,
        callId: 'worker-error',
        error: err.message,
      }
      for (const handler of this.messageHandlers) {
        handler(errorMsg)
      }
    })

    worker.on('exit', code => {
      this.workers.delete(workerId)
      if (code !== 0) {
        const exitMsg: WorkerToMainMessage = {
          type: 'error',
          workerId,
          callId: 'worker-exit',
          error: `Worker exited with code ${code}`,
        }
        for (const handler of this.messageHandlers) {
          handler(exitMsg)
        }
      }
    })

    this.workers.set(workerId, { worker, config: workerConfig })
    return workerId
  }

  // ─── Dispatch ───────────────────────────────────────────────────────────

  execute(workerId: string, calls: ToolCallRequest[]): void {
    const entry = this.workers.get(workerId)
    if (!entry) throw new Error(`Worker "${workerId}" not found`)
    const msg: MainToWorkerMessage = { type: 'execute', calls }
    entry.worker.postMessage(msg)
  }

  /**
   * Execute tool calls on a worker and wait for the 'done' message.
   * Returns a map of callId → output string.
   */
  async executeAndWait(
    workerId: string,
    calls: ToolCallRequest[]
  ): Promise<Map<string, string>> {
    const results = new Map<string, string>()

    await new Promise<void>((resolve, reject) => {
      const entry = this.workers.get(workerId)
      if (!entry) return reject(new Error(`Worker "${workerId}" not found`))

      const handler = (msg: WorkerToMainMessage) => {
        if (msg.workerId !== workerId) return

        if (msg.type === 'result') {
          results.set(msg.callId, msg.output)
        } else if (msg.type === 'error') {
          results.set(msg.callId, `ERROR: ${msg.error}`)
        } else if (msg.type === 'done') {
          this.messageHandlers = this.messageHandlers.filter(h => h !== handler)
          resolve()
        }
      }

      this.messageHandlers.push(handler)
      this.execute(workerId, calls)
    })

    return results
  }

  // ─── Cancel / cleanup ───────────────────────────────────────────────────

  cancel(workerId: string): void {
    const entry = this.workers.get(workerId)
    if (!entry) return
    entry.worker.postMessage({ type: 'cancel' } satisfies MainToWorkerMessage)
    entry.worker.terminate()
    this.workers.delete(workerId)
  }

  terminateAll(): void {
    for (const [id] of this.workers) {
      this.cancel(id)
    }
  }

  // ─── Event subscription ─────────────────────────────────────────────────

  onMessage(handler: MessageHandler): () => void {
    this.messageHandlers.push(handler)
    return () => {
      this.messageHandlers = this.messageHandlers.filter(h => h !== handler)
    }
  }

  get activeWorkerCount(): number {
    return this.workers.size
  }
}
