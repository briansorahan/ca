import { listModels } from '@huggingface/hub'
import { readdir } from 'fs/promises'
import { join } from 'path'
import { globalConfigDir } from '../config/global.js'

export interface ModelInfo {
  name: string
  task: string
  pulled: boolean
}

async function isModelPulled(modelName: string): Promise<boolean> {
  const parts = modelName.split('/')
  const [org, name] =
    parts.length >= 2 ? [parts[0], parts.slice(1).join('_')] : ['_', modelName]
  const modelDir = join(globalConfigDir(), 'models', org, name)
  try {
    const files = await readdir(modelDir)
    return files.some(f => f.endsWith('.gguf'))
  } catch {
    return false
  }
}

export async function fetchGgufModels(
  limit = 50,
  credentials?: { accessToken: string }
): Promise<ModelInfo[]> {
  const models: ModelInfo[] = []
  const params: Parameters<typeof listModels>[0] = {
    search: { tags: ['gguf'] },
    ...(credentials ? { credentials } : {}),
  }

  for await (const model of listModels(params)) {
    if (models.length >= limit) break
    const modelName = model.name ?? model.id
    const pulled = await isModelPulled(modelName)
    models.push({
      name: modelName,
      task: model.task ?? 'unknown',
      pulled,
    })
  }

  return models
}
