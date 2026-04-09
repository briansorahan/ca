import { existsSync } from 'fs'
import { join } from 'path'
import { FlagEmbedding, EmbeddingModel } from 'fastembed'

export const EMBEDDING_DIM = 384
export const DEFAULT_EMBEDDING_MODEL = EmbeddingModel.AllMiniLML6V2

const CACHE_DIR = 'local_cache'

export class Embedder {
  private model: FlagEmbedding

  private constructor(model: FlagEmbedding) {
    this.model = model
  }

  static async init(modelName: string = DEFAULT_EMBEDDING_MODEL): Promise<Embedder> {
    const isCached = existsSync(join(CACHE_DIR, modelName))
    if (!isCached) {
      process.stdout.write(`Downloading embedding model ${modelName}...\n`)
    } else {
      process.stdout.write(`Loading embedding model ${modelName}...\n`)
    }
    const model = await FlagEmbedding.init({ model: modelName as EmbeddingModel, cacheDir: CACHE_DIR })
    process.stdout.write(`Embedding model ready.\n`)
    return new Embedder(model)
  }

  async embed(texts: string[]): Promise<number[][]> {
    const results: number[][] = []
    for await (const batch of this.model.embed(texts, 32)) {
      for (const vec of batch) {
        results.push(Array.from(vec))
      }
    }
    return results
  }
}
