import { describe, it, expect, afterEach } from 'vitest'
import { mkdtemp, rm } from 'fs/promises'
import { tmpdir } from 'os'
import { join } from 'path'
import { readProjectConfig, writeProjectConfig, projectCaDir } from './project.js'

describe('project config', () => {
  const dirs: string[] = []

  afterEach(async () => {
    for (const d of dirs.splice(0)) {
      await rm(d, { recursive: true, force: true })
    }
  })

  async function tmpRoot(): Promise<string> {
    const d = await mkdtemp(join(tmpdir(), 'ca-test-'))
    dirs.push(d)
    return d
  }

  it('returns defaults when config file is absent', async () => {
    const root = await tmpRoot()
    const config = await readProjectConfig(root)
    expect(config.embeddingModel).toBe('fast-all-MiniLM-L6-v2')
    expect(config.indexIgnore).toContain('node_modules')
    expect(config.model).toBeUndefined()
  })

  it('round-trips config through write/read', async () => {
    const root = await tmpRoot()
    const written = {
      model: 'myorg/mymodel',
      embeddingModel: 'fast-all-MiniLM-L6-v2',
      indexIgnore: ['node_modules', '.git', 'dist', 'build'],
    }
    await writeProjectConfig(root, written)
    const read = await readProjectConfig(root)
    expect(read).toEqual(written)
  })

  it('projectCaDir points inside project root', () => {
    expect(projectCaDir('/home/user/myproject')).toBe('/home/user/myproject/.ca')
  })
})
