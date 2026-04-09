import { fetchGgufModels } from '../models/huggingface.js'
import { downloadModel } from '../models/download.js'
import { readGlobalConfig } from '../config/global.js'

function padEnd(str: string, len: number): string {
  return str.length >= len ? str.slice(0, len) : str + ' '.repeat(len - str.length)
}

export async function modelList(): Promise<void> {
  const config = await readGlobalConfig()
  const credentials = config.huggingfaceToken
    ? { accessToken: config.huggingfaceToken }
    : undefined

  console.log('Fetching models from HuggingFace...\n')
  const models = await fetchGgufModels(50, credentials)

  if (models.length === 0) {
    console.log('No models found.')
    return
  }

  const nameWidth = Math.min(60, Math.max(20, ...models.map(m => m.name.length)) + 2)
  const taskWidth = 20

  console.log(
    padEnd('NAME', nameWidth) + padEnd('TASK', taskWidth) + 'PULLED'
  )
  console.log('-'.repeat(nameWidth + taskWidth + 6))

  for (const m of models) {
    console.log(
      padEnd(m.name, nameWidth) + padEnd(m.task, taskWidth) + (m.pulled ? 'yes' : '-')
    )
  }
}

export async function modelPull(name: string): Promise<void> {
  const config = await readGlobalConfig()
  const credentials = config.huggingfaceToken
    ? { accessToken: config.huggingfaceToken }
    : undefined
  await downloadModel(name, credentials)
}
