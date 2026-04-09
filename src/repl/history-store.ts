import * as lancedb from '@lancedb/lancedb'
import { randomUUID } from 'crypto'
import { join } from 'path'
import { projectCaDir } from '../config/project.js'
import type { Embedder } from '../index/embedder.js'

const HISTORY_TABLE = 'history'

interface HistoryRow {
  id: string
  text: string
  embedding: number[]
  timestamp: number
}

async function openDb(projectRoot: string): Promise<lancedb.Connection> {
  return lancedb.connect(join(projectCaDir(projectRoot), 'index'))
}

export async function addToSemanticHistory(
  projectRoot: string,
  text: string,
  embedder: Embedder
): Promise<void> {
  try {
    const [embedding] = await embedder.embed([text])
    const row: HistoryRow = {
      id: randomUUID(),
      text,
      embedding,
      timestamp: Date.now(),
    }
    const record = row as unknown as Record<string, unknown>
    const db = await openDb(projectRoot)
    const names = await db.tableNames()
    if (!names.includes(HISTORY_TABLE)) {
      await db.createTable(HISTORY_TABLE, [record])
    } else {
      const table = await db.openTable(HISTORY_TABLE)
      await table.add([record])
    }
  } catch {
    // DB may not be initialized yet — silently skip
  }
}

export async function searchSemanticHistory(
  projectRoot: string,
  query: string,
  embedder: Embedder,
  limit = 5
): Promise<string[]> {
  try {
    const [embedding] = await embedder.embed([query])
    const db = await openDb(projectRoot)
    const names = await db.tableNames()
    if (!names.includes(HISTORY_TABLE)) return []
    const table = await db.openTable(HISTORY_TABLE)
    const rows = await table.vectorSearch(embedding).limit(limit).toArray()
    return rows.map(r => r.text as string)
  } catch {
    return []
  }
}
