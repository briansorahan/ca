import { tool } from '@langchain/core/tools'
import { z } from 'zod'
import { cwd } from 'process'
import { Embedder } from '../index/embedder.js'
import { searchCodebase } from '../index/store.js'
import { readProjectConfig } from '../config/project.js'

let embedder: Embedder | null = null

async function getEmbedder(modelName: string): Promise<Embedder> {
  if (!embedder) {
    embedder = await Embedder.init(modelName)
  }
  return embedder
}

export const searchCodebaseTool = tool(
  async ({ query, limit }) => {
    const projectRoot = cwd()
    const config = await readProjectConfig(projectRoot)
    const emb = await getEmbedder(config.embeddingModel)
    const [queryEmbedding] = await emb.embed([query])

    const results = await searchCodebase(projectRoot, queryEmbedding, limit ?? 5)

    if (results.length === 0) {
      return 'No results found. Run `ca index` to index the project first.'
    }

    return results
      .map(r => `[${r.path} chunk ${r.chunkIndex}]\n${r.chunk}`)
      .join('\n\n---\n\n')
  },
  {
    name: 'search_codebase',
    description:
      'Semantically search the indexed codebase. Returns relevant code chunks. Run `ca index` first if results are empty.',
    schema: z.object({
      query: z.string().describe('Natural language description of what to find'),
      limit: z
        .number()
        .optional()
        .describe('Maximum number of chunks to return (default 5)'),
    }),
  }
)

export const codebaseTools = [searchCodebaseTool]
