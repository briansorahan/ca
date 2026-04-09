import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { mkdtemp, rm, mkdir, writeFile } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { planList, planShow } from './plan.js'

async function makePlansDir(root: string): Promise<string> {
  const dir = join(root, '.ca', 'plans')
  await mkdir(dir, { recursive: true })
  return dir
}

describe('ca plan', () => {
  let root: string

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'ca-plan-test-'))
  })

  afterEach(async () => {
    vi.restoreAllMocks()
    await rm(root, { recursive: true, force: true })
  })

  describe('planList', () => {
    it('prints message when plans directory does not exist', async () => {
      const logs: string[] = []
      vi.spyOn(console, 'log').mockImplementation((...args) => { logs.push(args.join(' ')) })
      await planList(root)
      expect(logs.some(l => l.includes('No plans found'))).toBe(true)
    })

    it('lists plan files newest-first without .md extension', async () => {
      const dir = await makePlansDir(root)
      await writeFile(join(dir, '20260401-000000-first-task.md'), '# First', 'utf-8')
      await writeFile(join(dir, '20260408-120000-second-task.md'), '# Second', 'utf-8')

      const logs: string[] = []
      vi.spyOn(console, 'log').mockImplementation((...args) => { logs.push(args.join(' ')) })
      await planList(root)

      expect(logs[0]).toBe('20260408-120000-second-task')
      expect(logs[1]).toBe('20260401-000000-first-task')
    })
  })

  describe('planShow', () => {
    it('prints plan content by exact filename (without .md)', async () => {
      const dir = await makePlansDir(root)
      const content = '# My Plan\n\n## Group 1\n- [ ] Do thing\n'
      await writeFile(join(dir, '20260408-000000-my-plan.md'), content, 'utf-8')

      const written: string[] = []
      vi.spyOn(process.stdout, 'write').mockImplementation((s) => { written.push(String(s)); return true })
      await planShow('20260408-000000-my-plan', root)
      expect(written.join('')).toBe(content)
    })

    it('finds plan by partial id match', async () => {
      const dir = await makePlansDir(root)
      const content = '# Fix Bug\n'
      await writeFile(join(dir, '20260408-093000-fix-bug.md'), content, 'utf-8')

      const written: string[] = []
      vi.spyOn(process.stdout, 'write').mockImplementation((s) => { written.push(String(s)); return true })
      await planShow('fix-bug', root)
      expect(written.join('')).toBe(content)
    })

    it('exits with error for unknown plan', async () => {
      await makePlansDir(root)
      const exitSpy = vi.spyOn(process, 'exit').mockImplementation((() => {}) as () => never)
      await planShow('nonexistent', root)
      expect(exitSpy).toHaveBeenCalledWith(1)
    })
  })
})
