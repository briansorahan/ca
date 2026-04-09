import { readFile, writeFile, mkdir } from 'fs/promises'
import { join } from 'path'
import { cwd } from 'process'
import { projectCaDir, projectConfigPath, writeProjectConfig } from '../config/project.js'

const GITIGNORE_ENTRIES = [
  '.ca/index/',   // LanceDB data files
  '.ca/history',  // flat-file command history
  'local_cache/', // fastembed model cache
]

export async function init(projectRoot = cwd()): Promise<void> {
  const caDir = projectCaDir(projectRoot)

  // Create directory layout
  await mkdir(join(caDir, 'plans'), { recursive: true })
  await mkdir(join(caDir, 'index'), { recursive: true })
  console.log('Created .ca/plans/ and .ca/index/')

  // Write default config only if one doesn't exist yet
  const configPath = projectConfigPath(projectRoot)
  try {
    await readFile(configPath, 'utf-8')
    console.log('.ca/config.json already exists, skipping.')
  } catch {
    await writeProjectConfig(projectRoot, {
      embeddingModel: 'fast-all-MiniLM-L6-v2',
      indexIgnore: ['node_modules', '.git', 'dist'],
    })
    console.log('Created .ca/config.json')
  }

  // Update .gitignore
  const gitignorePath = join(projectRoot, '.gitignore')
  let existing = ''
  try {
    existing = await readFile(gitignorePath, 'utf-8')
  } catch {
    // No .gitignore yet — will create one
  }

  const existingLines = existing.split('\n')
  const toAdd = GITIGNORE_ENTRIES.filter(e => !existingLines.includes(e))

  if (toAdd.length > 0) {
    const prefix = existing === '' || existing.endsWith('\n') ? '' : '\n'
    await writeFile(gitignorePath, existing + prefix + toAdd.join('\n') + '\n', 'utf-8')
    console.log(`Updated .gitignore (added: ${toAdd.join(', ')})`)
  } else {
    console.log('.gitignore already up to date.')
  }

  console.log('\nInitialized .ca/ — run `ca index` to index your project.')
}
