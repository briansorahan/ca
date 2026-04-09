import { emitKeypressEvents } from 'readline'
import { cwd } from 'process'
import { loadHistory, appendHistory } from './history.js'
import { AgentRunner, type PendingInterrupt } from './agent-runner.js'
import { addToSemanticHistory } from './history-store.js'
import { Embedder } from '../index/embedder.js'
import { readProjectConfig } from '../config/project.js'

const PROMPT = '> '
const CONTINUATION_PROMPT = '... '

export async function startRepl(): Promise<void> {
  const projectRoot = cwd()
  const history = await loadHistory(projectRoot)
  const agent = new AgentRunner(projectRoot)

  // Lazy embedder — initialized on first Ctrl+R search or history store
  let embedder: Embedder | null = null
  async function getEmbedder(): Promise<Embedder | null> {
    if (embedder) return embedder
    try {
      const config = await readProjectConfig(projectRoot)
      embedder = await Embedder.init(config.embeddingModel)
      return embedder
    } catch {
      return null
    }
  }

  let historyIndex = history.length
  let inputLines: string[] = ['']
  let isProcessing = false

  // Ctrl+R search state
  let searchMode = false
  let searchBuffer = ''
  let searchMatchIndex = 0

  if (!process.stdin.isTTY) {
    console.error('ca requires an interactive terminal')
    process.exit(1)
  }

  process.stdin.setRawMode(true)
  process.stdin.resume()
  process.stdin.setEncoding('utf-8')
  emitKeypressEvents(process.stdin)

  function currentLine(): string {
    return inputLines[inputLines.length - 1]
  }

  function setCurrentLine(val: string): void {
    inputLines[inputLines.length - 1] = val
  }

  function renderCurrentLine(): void {
    const prompt = inputLines.length > 1 ? CONTINUATION_PROMPT : PROMPT
    process.stdout.clearLine(0)
    process.stdout.cursorTo(0)
    process.stdout.write(prompt + currentLine())
  }

  function renderSearchLine(): void {
    const matches = history.filter(h => h.includes(searchBuffer))
    const total = matches.length
    const match = total > 0
      ? matches[total - 1 - (searchMatchIndex % total)]
      : ''
    process.stdout.clearLine(0)
    process.stdout.cursorTo(0)
    process.stdout.write(`(reverse-i-search) '${searchBuffer}': ${match}`)
  }

  function promptForInterrupt(interrupt: PendingInterrupt): string {
    if (interrupt.type === 'approvePlan') {
      return 'Approve this plan? [y/n]: '
    }
    return `Step failed. [${interrupt.options.join('/')}]: `
  }

  function parseResumeValue(text: string, interrupt: PendingInterrupt): unknown {
    const t = text.trim().toLowerCase()
    if (interrupt.type === 'approvePlan') {
      return t === 'y' || t === 'yes'
    }
    // stepFailure: text must be one of the listed options
    return (interrupt.options as string[]).includes(t) ? t : 'abort'
  }

  function showPrompt(): void {
    if (agent.pendingInterrupt) {
      process.stdout.write(promptForInterrupt(agent.pendingInterrupt))
    } else {
      process.stdout.write(PROMPT)
    }
  }

  async function submit(): Promise<void> {
    const text = inputLines.join('\n').trim()
    process.stdout.write('\n')
    inputLines = ['']

    if (!text) {
      showPrompt()
      return
    }

    appendHistory(projectRoot, text).catch(() => {})
    history.push(text)
    historyIndex = history.length

    isProcessing = true
    try {
      if (agent.pendingInterrupt) {
        const value = parseResumeValue(text, agent.pendingInterrupt)
        await agent.resume(value)
      } else {
        await agent.send(text)
        // Background: embed and store in LanceDB history (best-effort)
        getEmbedder().then(emb => {
          if (emb) addToSemanticHistory(projectRoot, text, emb).catch(() => {})
        }).catch(() => {})
      }
    } catch (err) {
      process.stdout.write(`\nError: ${(err as Error).message}\n`)
    } finally {
      isProcessing = false
    }

    process.stdout.write('\n')
    showPrompt()
  }

  // Initial prompt
  showPrompt()

  process.stdin.on('keypress', (str: string | undefined, key: {
    ctrl?: boolean
    meta?: boolean
    shift?: boolean
    name?: string
  }) => {
    if (!key) return

    // Always allow exit
    if ((key.ctrl && key.name === 'c') || (key.ctrl && key.name === 'd')) {
      process.stdout.write('\n')
      process.exit(0)
    }

    // Ignore all other input while agent is processing
    if (isProcessing) return

    // ── Search mode ──────────────────────────────────────────────────────────

    if (searchMode) {
      if (key.name === 'escape') {
        searchMode = false
        searchBuffer = ''
        searchMatchIndex = 0
        renderCurrentLine()
        return
      }

      if (key.name === 'return') {
        const matches = history.filter(h => h.includes(searchBuffer))
        const total = matches.length
        const match = total > 0
          ? matches[total - 1 - (searchMatchIndex % total)]
          : ''
        searchMode = false
        searchBuffer = ''
        searchMatchIndex = 0
        if (match) inputLines = [match]
        renderCurrentLine()
        return
      }

      if (key.ctrl && key.name === 'r') {
        searchMatchIndex++
        renderSearchLine()
        return
      }

      if (key.name === 'backspace') {
        searchBuffer = searchBuffer.slice(0, -1)
        searchMatchIndex = 0
        renderSearchLine()
        return
      }

      if (str && !key.ctrl && !key.meta) {
        searchBuffer += str
        searchMatchIndex = 0
        renderSearchLine()
      }
      return
    }

    // ── Normal mode ──────────────────────────────────────────────────────────

    // Shift+Enter: multi-line continuation
    if (key.shift && key.name === 'return') {
      process.stdout.write('\n')
      inputLines.push('')
      process.stdout.write(CONTINUATION_PROMPT)
      return
    }

    // Enter: submit
    if (key.name === 'return') {
      submit().catch(err => {
        process.stderr.write(`REPL error: ${(err as Error).message}\n`)
      })
      return
    }

    // Backspace
    if (key.name === 'backspace') {
      const line = currentLine()
      if (line.length > 0) {
        setCurrentLine(line.slice(0, -1))
        renderCurrentLine()
      } else if (inputLines.length > 1) {
        inputLines.pop()
        process.stdout.moveCursor(0, -1)
        renderCurrentLine()
      }
      return
    }

    // Up arrow: history navigation
    if (key.name === 'up' && inputLines.length === 1) {
      if (historyIndex > 0) {
        historyIndex--
        inputLines = [history[historyIndex]]
        renderCurrentLine()
      }
      return
    }

    // Down arrow: history navigation
    if (key.name === 'down' && inputLines.length === 1) {
      if (historyIndex < history.length - 1) {
        historyIndex++
        inputLines = [history[historyIndex]]
      } else {
        historyIndex = history.length
        inputLines = ['']
      }
      renderCurrentLine()
      return
    }

    // Ctrl+R: enter reverse-i-search mode
    if (key.ctrl && key.name === 'r') {
      searchMode = true
      searchBuffer = ''
      searchMatchIndex = 0
      renderSearchLine()
      return
    }

    // Regular printable character
    if (str && !key.ctrl && !key.meta) {
      setCurrentLine(currentLine() + str)
      process.stdout.write(str)
    }
  })
}
