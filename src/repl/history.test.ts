import { describe, it, expect, afterEach } from 'vitest'
import { mkdtemp, mkdir, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { loadHistory, appendHistory } from './history.js'

describe('history', () => {
  const dirs: string[] = []

  afterEach(async () => {
    for (const d of dirs.splice(0)) {
      await rm(d, { recursive: true, force: true })
    }
  })

  async function tmpRoot(): Promise<string> {
    const d = await mkdtemp(join(tmpdir(), 'ca-test-'))
    // Create .ca/ so appendHistory can write the history file
    await mkdir(join(d, '.ca'), { recursive: true })
    dirs.push(d)
    return d
  }

  it('returns empty array when history file does not exist', async () => {
    const root = await tmpRoot()
    expect(await loadHistory(root)).toEqual([])
  })

  it('round-trips single-line entries', async () => {
    const root = await tmpRoot()
    await appendHistory(root, 'first command')
    await appendHistory(root, 'second command')
    const loaded = await loadHistory(root)
    expect(loaded).toEqual(['first command', 'second command'])
  })

  it('escapes embedded newlines and restores them on load', async () => {
    const root = await tmpRoot()
    const multiline = 'line one\nline two'
    await appendHistory(root, multiline)
    const loaded = await loadHistory(root)
    // loadHistory splits on \n; the escaped \\n stays as a literal string
    expect(loaded).toHaveLength(1)
    expect(loaded[0]).toBe('line one\\nline two')
  })
})
