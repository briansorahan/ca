// ─── Shared types ────────────────────────────────────────────────────────────

/** Configuration passed to a worker via workerData at spawn time. */
export interface WorkerConfig {
  workerId: string
  projectRoot: string
}

/** A single tool call the main agent wants the worker to execute. */
export interface ToolCallRequest {
  callId: string
  tool: string
  args: Record<string, unknown>
}

// ─── Main → Worker messages ──────────────────────────────────────────────────

export type MainToWorkerMessage =
  /** Execute a batch of tool calls (may arrive in multiple messages). */
  | { type: 'execute'; calls: ToolCallRequest[] }
  /** Cancel all pending work and exit. */
  | { type: 'cancel' }

// ─── Worker → Main messages ──────────────────────────────────────────────────

export type WorkerToMainMessage =
  /** Worker is about to execute a tool — narrate the action. */
  | { type: 'action'; workerId: string; callId: string; tool: string; description: string }
  /** A single tool call completed successfully. */
  | { type: 'result'; workerId: string; callId: string; output: string }
  /** A single tool call failed. */
  | { type: 'error'; workerId: string; callId: string; error: string }
  /** All calls in the current execute batch are finished. */
  | { type: 'done'; workerId: string }
