import { readdir } from 'fs/promises'
import { join } from 'path'
import { globalConfigDir } from '../config/global.js'

/**
 * Resolve a HuggingFace model ID (e.g. "Qwen/Qwen2.5-Coder-7B-Instruct") to
 * the absolute path of its downloaded GGUF file in ~/.ca/models/.
 */
export async function resolveModelPath(modelId: string): Promise<string> {
  const parts = modelId.split('/')
  const [org, name] =
    parts.length >= 2 ? [parts[0], parts.slice(1).join('_')] : ['_', modelId]
  const modelDir = join(globalConfigDir(), 'models', org, name)

  let files: string[]
  try {
    files = await readdir(modelDir)
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code === 'ENOENT') {
      throw new Error(
        `Model "${modelId}" not found locally. Run: ca model pull ${modelId}`
      )
    }
    throw err
  }

  const ggufFiles = files.filter(f => f.endsWith('.gguf'))
  if (ggufFiles.length === 0) {
    throw new Error(
      `No GGUF files found for "${modelId}". Run: ca model pull ${modelId}`
    )
  }

  // Prefer larger files (higher quality quantization)
  const sorted = ggufFiles.sort((a, b) => b.localeCompare(a))
  return join(modelDir, sorted[0])
}
