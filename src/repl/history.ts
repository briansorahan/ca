import { readFile, appendFile } from 'fs/promises'
import { join } from 'path'
import { projectCaDir } from '../config/project.js'

function historyPath(projectRoot: string): string {
  return join(projectCaDir(projectRoot), 'history')
}

export async function loadHistory(projectRoot: string): Promise<string[]> {
  try {
    const raw = await readFile(historyPath(projectRoot), 'utf-8')
    return raw.split('\n').filter(Boolean)
  } catch {
    return []
  }
}

export async function appendHistory(projectRoot: string, entry: string): Promise<void> {
  const line = entry.replace(/\n/g, '\\n')
  await appendFile(historyPath(projectRoot), line + '\n', 'utf-8')
}
