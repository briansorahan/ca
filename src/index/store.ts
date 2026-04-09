import * as lancedb from '@lancedb/lancedb'
import { join } from 'path'
import { projectCaDir } from '../config/project.js'

export interface FileChunk {
  path: string
  chunk: string
  chunkIndex: number
  mtime: number
  embedding: number[]
}

export interface FileMtime {
  path: string
  mtime: number
}

const FILES_TABLE = 'files'

async function openDb(projectRoot: string): Promise<lancedb.Connection> {
  const dbPath = join(projectCaDir(projectRoot), 'index')
  return lancedb.connect(dbPath)
}

async function getFilesTable(db: lancedb.Connection): Promise<lancedb.Table | null> {
  const names = await db.tableNames()
  if (!names.includes(FILES_TABLE)) return null
  return db.openTable(FILES_TABLE)
}

export async function upsertFileChunks(
  projectRoot: string,
  chunks: FileChunk[]
): Promise<void> {
  if (chunks.length === 0) return
  const db = await openDb(projectRoot)
  const names = await db.tableNames()

  const rows = chunks as unknown as Record<string, unknown>[]
  if (!names.includes(FILES_TABLE)) {
    await db.createTable(FILES_TABLE, rows)
  } else {
    const table = await db.openTable(FILES_TABLE)
    // Delete existing chunks for this file path, then add new ones
    const path = chunks[0].path
    await table.delete(`path = '${path.replace(/'/g, "''")}'`)
    await table.add(rows)
  }
}

export async function deleteFileChunks(
  projectRoot: string,
  filePath: string
): Promise<void> {
  const db = await openDb(projectRoot)
  const table = await getFilesTable(db)
  if (!table) return
  await table.delete(`path = '${filePath.replace(/'/g, "''")}'`)
}

export async function getIndexedMtimes(
  projectRoot: string
): Promise<Map<string, number>> {
  const db = await openDb(projectRoot)
  const table = await getFilesTable(db)
  if (!table) return new Map()

  // Get one row per path (the mtime is the same for all chunks of a file)
  const rows = await table.query().select(['path', 'mtime']).toArray()
  const result = new Map<string, number>()
  for (const row of rows) {
    result.set(row.path as string, row.mtime as number)
  }
  return result
}

export async function searchCodebase(
  projectRoot: string,
  queryEmbedding: number[],
  limit = 10
): Promise<FileChunk[]> {
  const db = await openDb(projectRoot)
  const table = await getFilesTable(db)
  if (!table) return []

  const results = await table
    .vectorSearch(queryEmbedding)
    .limit(limit)
    .toArray()

  return results.map(r => ({
    path: r.path as string,
    chunk: r.chunk as string,
    chunkIndex: r.chunkIndex as number,
    mtime: r.mtime as number,
    embedding: Array.from(r.embedding as Float32Array),
  }))
}
