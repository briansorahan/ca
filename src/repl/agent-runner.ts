import { HumanMessage } from '@langchain/core/messages'
import { Command } from '@langchain/langgraph'
import { randomUUID } from 'crypto'
import { buildGraph } from '../agent/graph.js'
import type { AgentGraph } from '../agent/graph.js'

export type PendingInterrupt =
  | { type: 'approvePlan'; plan: string; planPath: string }
  | { type: 'stepFailure'; step: string; error: string; options: readonly string[] }

/**
 * Wraps the compiled agent graph for use in the REPL.
 *
 * Maintains a single LangGraph thread per session (conversation continuity).
 * After each stream call, checks for pending interrupts (plan approval,
 * step failure) and exposes them via `pendingInterrupt` for the REPL to
 * display an appropriate prompt. The next user input is then forwarded as
 * a `Command({ resume: value })`.
 */
export class AgentRunner {
  private readonly graph: AgentGraph
  private readonly threadId: string
  private readonly projectRoot: string
  pendingInterrupt: PendingInterrupt | null = null

  constructor(projectRoot: string) {
    this.projectRoot = projectRoot
    this.threadId = randomUUID()
    this.graph = buildGraph()
  }

  private get config() {
    return { configurable: { thread_id: this.threadId } }
  }

  async send(userText: string): Promise<void> {
    await this._runGraph({
      messages: [new HumanMessage(userText)],
      projectRoot: this.projectRoot,
    })
  }

  async resume(value: unknown): Promise<void> {
    this.pendingInterrupt = null
    await this._runGraph(new Command({ resume: value }))
  }

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private async _runGraph(input: any): Promise<void> {
    try {
      const stream = await this.graph.stream(input, this.config)
      for await (const _chunk of stream) {
        // Nodes write output directly via process.stdout.write
      }
    } catch (err) {
      process.stdout.write(`\nError: ${(err as Error).message}\n`)
      return
    }

    // Check whether the graph paused on an interrupt
    try {
      const state = await this.graph.getState(this.config)
      if (state.next.length === 0) return

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const interrupts = state.tasks.flatMap(t => (t as any).interrupts ?? [])
      if (interrupts.length === 0) return

      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const val = (interrupts[0] as any).value as Record<string, unknown>
      if ('plan' in val) {
        this.pendingInterrupt = {
          type: 'approvePlan',
          plan: val.plan as string,
          planPath: val.planPath as string,
        }
      } else if (val.type === 'stepFailure') {
        this.pendingInterrupt = {
          type: 'stepFailure',
          step: val.step as string,
          error: val.error as string,
          options: val.options as string[],
        }
      }
    } catch {
      // getState may fail if graph never initialized — ignore
    }
  }
}
