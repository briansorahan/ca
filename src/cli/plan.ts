import { readdir, readFile } from 'fs/promises'
import { join } from 'path'
import { cwd } from 'process'
import { projectCaDir } from '../config/project.js'

function plansDir(projectRoot: string): string {
  return join(projectCaDir(projectRoot), 'plans')
}

export async function planList(projectRoot = cwd()): Promise<void> {
  const dir = plansDir(projectRoot)

  let files: string[]
  try {
    files = await readdir(dir)
  } catch {
    console.log('No plans found. Run ca to generate a plan.')
    return
  }

  files = files.filter(f => f.endsWith('.md')).sort().reverse()

  if (files.length === 0) {
    console.log('No plans found.')
    return
  }

  for (const f of files) {
    console.log(f.replace(/\.md$/, ''))
  }
}

export async function planShow(id: string, projectRoot = cwd()): Promise<void> {
  const dir = plansDir(projectRoot)

  // Try exact match (with or without .md extension)
  const candidates = [id, `${id}.md`]
  for (const name of candidates) {
    try {
      const content = await readFile(join(dir, name), 'utf-8')
      process.stdout.write(content)
      return
    } catch {
      // try next
    }
  }

  // Partial match against plan filenames
  try {
    const files = await readdir(dir)
    const match = files.find(f => f.includes(id))
    if (match) {
      const content = await readFile(join(dir, match), 'utf-8')
      process.stdout.write(content)
      return
    }
  } catch {
    // fall through to error
  }

  console.error(`Plan "${id}" not found.`)
  process.exit(1)
}
