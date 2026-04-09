import { readdir, stat, readFile } from 'fs/promises'
import { join, relative } from 'path'
import { ProjectConfig } from '../config/project.js'

export interface ScanResult {
  newFiles: string[]
  staleFiles: string[]
  deletedFiles: string[]
}

const CHUNK_SIZE = 1500 // characters per chunk
const CHUNK_OVERLAP = 150

export interface FileChunkInput {
  path: string
  chunks: string[]
  mtime: number
}

function shouldIgnore(name: string, ignoreList: string[]): boolean {
  return ignoreList.includes(name)
}

async function* walkDir(dir: string, ignore: string[]): AsyncGenerator<string> {
  let entries
  try {
    entries = await readdir(dir, { withFileTypes: true })
  } catch {
    return
  }
  for (const entry of entries) {
    if (shouldIgnore(entry.name, ignore)) continue
    const fullPath = join(dir, entry.name)
    if (entry.isDirectory()) {
      yield* walkDir(fullPath, ignore)
    } else if (entry.isFile()) {
      yield fullPath
    }
  }
}

export function chunkText(text: string): string[] {
  if (text.length <= CHUNK_SIZE) return [text]
  const chunks: string[] = []
  let start = 0
  while (start < text.length) {
    const end = Math.min(start + CHUNK_SIZE, text.length)
    chunks.push(text.slice(start, end))
    start += CHUNK_SIZE - CHUNK_OVERLAP
  }
  return chunks
}

export async function scanProject(
  projectRoot: string,
  config: ProjectConfig,
  indexedMtimes: Map<string, number>
): Promise<ScanResult> {
  const onDisk = new Set<string>()
  const newFiles: string[] = []
  const staleFiles: string[] = []

  for await (const absPath of walkDir(projectRoot, config.indexIgnore)) {
    // Skip .ca directory itself
    const rel = relative(projectRoot, absPath)
    if (rel.startsWith('.ca')) continue

    onDisk.add(absPath)

    const fileStat = await stat(absPath)
    const diskMtime = fileStat.mtimeMs
    const indexedMtime = indexedMtimes.get(absPath)

    if (indexedMtime === undefined) {
      newFiles.push(absPath)
    } else if (diskMtime > indexedMtime) {
      staleFiles.push(absPath)
    }
  }

  const deletedFiles = [...indexedMtimes.keys()].filter(p => !onDisk.has(p))

  return { newFiles, staleFiles, deletedFiles }
}

export async function readFileChunks(filePath: string): Promise<FileChunkInput> {
  const content = await readFile(filePath, 'utf-8')
  const fileStat = await stat(filePath)
  return {
    path: filePath,
    chunks: chunkText(content),
    mtime: fileStat.mtimeMs,
  }
}
