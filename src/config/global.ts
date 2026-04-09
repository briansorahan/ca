import { readFile, writeFile, mkdir } from 'fs/promises'
import { homedir } from 'os'
import { join } from 'path'
import { z } from 'zod'

const GlobalConfigSchema = z.object({
  defaultModel: z.string().optional(),
  huggingfaceToken: z.string().optional(),
  tavilyApiKey: z.string().optional(),
})

export type GlobalConfig = z.infer<typeof GlobalConfigSchema>

export function globalConfigDir(): string {
  return join(homedir(), '.ca')
}

export function globalConfigPath(): string {
  return join(globalConfigDir(), 'config.json')
}

export async function readGlobalConfig(): Promise<GlobalConfig> {
  try {
    const raw = await readFile(globalConfigPath(), 'utf-8')
    return GlobalConfigSchema.parse(JSON.parse(raw))
  } catch {
    return {}
  }
}

export async function writeGlobalConfig(config: GlobalConfig): Promise<void> {
  await mkdir(globalConfigDir(), { recursive: true })
  await writeFile(globalConfigPath(), JSON.stringify(config, null, 2) + '\n')
}
