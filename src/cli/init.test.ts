import { describe, it, expect, afterEach, beforeEach } from 'vitest'
import { mkdtemp, rm, readFile, writeFile, mkdir } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { stat } from 'fs/promises'
import { init } from './init.js'

describe('ca init', () => {
  let root: string

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'ca-init-test-'))
  })

  afterEach(async () => {
    await rm(root, { recursive: true, force: true })
  })

  it('creates .ca/plans/ and .ca/index/ directories', async () => {
    await init(root)
    expect((await stat(join(root, '.ca', 'plans'))).isDirectory()).toBe(true)
    expect((await stat(join(root, '.ca', 'index'))).isDirectory()).toBe(true)
  })

  it('creates .ca/config.json with defaults', async () => {
    await init(root)
    const config = JSON.parse(await readFile(join(root, '.ca', 'config.json'), 'utf-8'))
    expect(config.embeddingModel).toBe('fast-all-MiniLM-L6-v2')
    expect(config.indexIgnore).toContain('node_modules')
  })

  it('does not overwrite an existing config.json', async () => {
    await mkdir(join(root, '.ca'), { recursive: true })
    const existing = JSON.stringify({ model: 'custom', embeddingModel: 'x', indexIgnore: [] }, null, 2) + '\n'
    await writeFile(join(root, '.ca', 'config.json'), existing, 'utf-8')
    await init(root)
    expect(await readFile(join(root, '.ca', 'config.json'), 'utf-8')).toBe(existing)
  })

  it('appends gitignore entries to .gitignore', async () => {
    await init(root)
    const gitignore = await readFile(join(root, '.gitignore'), 'utf-8')
    expect(gitignore).toContain('.ca/index/')
    expect(gitignore).toContain('.ca/history')
  })

  it('does not duplicate gitignore entries on second init', async () => {
    await init(root)
    await init(root)
    const gitignore = await readFile(join(root, '.gitignore'), 'utf-8')
    expect((gitignore.match(/\.ca\/index\//g) ?? []).length).toBe(1)
  })

  it('preserves existing .gitignore content', async () => {
    await writeFile(join(root, '.gitignore'), '*.env\nnode_modules/\n', 'utf-8')
    await init(root)
    const gitignore = await readFile(join(root, '.gitignore'), 'utf-8')
    expect(gitignore).toContain('*.env')
    expect(gitignore).toContain('node_modules/')
  })
})
