import { readFile, writeFile, mkdir } from 'fs/promises'
import { join } from 'path'
import { z } from 'zod'

const ProjectConfigSchema = z.object({
  model: z.string().optional(),
  embeddingModel: z.string().default('fast-all-MiniLM-L6-v2'),
  indexIgnore: z.array(z.string()).default(['node_modules', '.git', 'dist']),
})

export type ProjectConfig = z.infer<typeof ProjectConfigSchema>

const DEFAULT_PROJECT_CONFIG: ProjectConfig = {
  embeddingModel: 'fast-all-MiniLM-L6-v2',
  indexIgnore: ['node_modules', '.git', 'dist'],
}

export function projectCaDir(projectRoot: string): string {
  return join(projectRoot, '.ca')
}

export function projectConfigPath(projectRoot: string): string {
  return join(projectCaDir(projectRoot), 'config.json')
}

export async function readProjectConfig(projectRoot: string): Promise<ProjectConfig> {
  try {
    const raw = await readFile(projectConfigPath(projectRoot), 'utf-8')
    return ProjectConfigSchema.parse(JSON.parse(raw))
  } catch {
    return DEFAULT_PROJECT_CONFIG
  }
}

export async function writeProjectConfig(projectRoot: string, config: ProjectConfig): Promise<void> {
  await mkdir(projectCaDir(projectRoot), { recursive: true })
  await writeFile(projectConfigPath(projectRoot), JSON.stringify(config, null, 2) + '\n')
}
