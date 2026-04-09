import { getLlama, LlamaChatSession, type Llama, type LlamaModel, type LlamaContext, type GbnfJsonSchema } from 'node-llama-cpp'
import type { BaseMessage } from '@langchain/core/messages'

export interface LlamaLLMOptions {
  modelPath: string
  systemPrompt?: string
  contextSize?: number
}

/**
 * Thin wrapper around node-llama-cpp's LlamaChatSession.
 * Lazily initializes the Metal-accelerated backend and model on first call.
 * Maintains one persistent session per instance (one per REPL session).
 */
export class LlamaLLM {
  private readonly opts: LlamaLLMOptions
  private llama: Llama | null = null
  private model: LlamaModel | null = null
  private context: LlamaContext | null = null
  private session: LlamaChatSession | null = null

  constructor(opts: LlamaLLMOptions) {
    this.opts = opts
  }

  async init(): Promise<void> {
    if (this.session) return
    this.llama = await getLlama()
    this.model = await this.llama.loadModel({ modelPath: this.opts.modelPath })
    this.context = await this.model.createContext({
      contextSize: this.opts.contextSize,
    })
    this.session = new LlamaChatSession({
      contextSequence: this.context.getSequence(),
      systemPrompt: this.opts.systemPrompt,
    })
  }

  /**
   * Generate a response to a user message, optionally streaming chunks.
   */
  async generate(
    userMessage: string,
    onChunk?: (text: string) => void
  ): Promise<string> {
    await this.init()
    return this.session!.prompt(userMessage, {
      onTextChunk: onChunk,
    })
  }

  /**
   * Extract the last human message from a LangChain messages array and generate
   * a response. All prior messages are already embedded in the session history.
   */
  async generateFromMessages(
    messages: BaseMessage[],
    onChunk?: (text: string) => void
  ): Promise<string> {
    const last = messages[messages.length - 1]
    const text = typeof last.content === 'string' ? last.content : JSON.stringify(last.content)
    return this.generate(text, onChunk)
  }

  /**
   * Generate a response constrained to the given JSON schema using
   * node-llama-cpp's grammar engine. Returns the parsed object.
   */
  async generateJson<T>(
    userMessage: string,
    schema: Record<string, unknown>
  ): Promise<T> {
    await this.init()
    const grammar = await this.llama!.createGrammarForJsonSchema(
      schema as unknown as GbnfJsonSchema & Record<string, unknown>
    )
    const raw = await this.session!.prompt(userMessage, { grammar })
    return JSON.parse(raw) as T
  }

  async dispose(): Promise<void> {
    this.session?.dispose()
    await this.context?.dispose()
    await this.model?.dispose()
    this.session = null
    this.context = null
    this.model = null
  }
}
