import { relative } from 'path'
import { cwd } from 'process'
import { readProjectConfig } from '../config/project.js'
import { Embedder } from '../index/embedder.js'
import { scanProject, readFileChunks } from '../index/scanner.js'
import { getIndexedMtimes, upsertFileChunks, deleteFileChunks } from '../index/store.js'
import type { FileChunk } from '../index/store.js'

export interface IndexOptions {
  full: boolean
}

export async function index(options: IndexOptions, projectRoot = cwd()): Promise<void> {
  const config = await readProjectConfig(projectRoot)

  console.log('Initializing embedder...')
  const embedder = await Embedder.init(config.embeddingModel)

  const indexedMtimes = options.full ? new Map<string, number>() : await getIndexedMtimes(projectRoot)
  const { newFiles, staleFiles, deletedFiles } = await scanProject(projectRoot, config, indexedMtimes)

  // Remove deleted files from index
  for (const filePath of deletedFiles) {
    await deleteFileChunks(projectRoot, filePath)
  }
  if (deletedFiles.length > 0) {
    console.log(`Removed ${deletedFiles.length} deleted file(s) from index.`)
  }

  const toIndex = [...newFiles, ...staleFiles]
  if (toIndex.length === 0) {
    console.log('Index is up to date.')
    return
  }

  console.log(`Indexing ${toIndex.length} file(s)...\n`)
  let indexed = 0
  let skipped = 0

  for (const [i, filePath] of toIndex.entries()) {
    const rel = relative(projectRoot, filePath)
    process.stdout.write(`[${i + 1}/${toIndex.length}] ${rel}\n`)

    try {
      const { path, chunks, mtime } = await readFileChunks(filePath)
      const embeddings = await embedder.embed(chunks)
      const fileChunks: FileChunk[] = chunks.map((chunk, idx) => ({
        path,
        chunk,
        chunkIndex: idx,
        mtime,
        embedding: embeddings[idx],
      }))
      await upsertFileChunks(projectRoot, fileChunks)
      indexed++
    } catch {
      process.stdout.write(`  skipped (binary or unreadable)\n`)
      skipped++
    }
  }

  console.log(`\nDone. Indexed ${indexed} file(s)${skipped > 0 ? `, skipped ${skipped}` : ''}.`)
}
