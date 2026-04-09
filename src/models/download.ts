import { listFiles, downloadFile } from '@huggingface/hub'
import { createWriteStream, mkdirSync } from 'fs'
import { mkdir } from 'fs/promises'
import { pipeline } from 'stream/promises'
import { Readable, Transform } from 'stream'
import { join, basename } from 'path'
import * as readline from 'readline'
import { globalConfigDir } from '../config/global.js'

interface GgufFile {
  path: string
  size: number
}

function formatSize(bytes: number): string {
  if (bytes >= 1e9) return `${(bytes / 1e9).toFixed(1)} GB`
  if (bytes >= 1e6) return `${(bytes / 1e6).toFixed(1)} MB`
  return `${(bytes / 1e3).toFixed(1)} KB`
}

async function listGgufFiles(
  modelId: string,
  credentials?: { accessToken: string }
): Promise<GgufFile[]> {
  const files: GgufFile[] = []
  const repo = { type: 'model' as const, name: modelId }
  for await (const file of listFiles({ repo, ...(credentials ? { credentials } : {}) })) {
    if (file.path.endsWith('.gguf')) {
      files.push({ path: file.path, size: file.size ?? 0 })
    }
  }
  return files
}

async function promptSelection(files: GgufFile[]): Promise<GgufFile> {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout })
  return new Promise(resolve => {
    console.log('\nAvailable quantizations:')
    files.forEach((f, i) => {
      console.log(`  ${i + 1}. ${basename(f.path)} (${formatSize(f.size)})`)
    })
    rl.question('\nSelect [1]: ', answer => {
      rl.close()
      const idx = parseInt(answer.trim() || '1', 10) - 1
      resolve(files[Math.max(0, Math.min(idx, files.length - 1))])
    })
  })
}

export async function downloadModel(
  modelId: string,
  credentials?: { accessToken: string }
): Promise<void> {
  console.log(`Fetching file list for ${modelId}...`)
  const ggufFiles = await listGgufFiles(modelId, credentials)

  if (ggufFiles.length === 0) {
    console.error(`No GGUF files found for ${modelId}`)
    return
  }

  const selected = ggufFiles.length === 1 ? ggufFiles[0] : await promptSelection(ggufFiles)

  const parts = modelId.split('/')
  const [org, name] =
    parts.length >= 2 ? [parts[0], parts.slice(1).join('_')] : ['_', modelId]
  const destDir = join(globalConfigDir(), 'models', org, name)
  await mkdir(destDir, { recursive: true })
  const destPath = join(destDir, basename(selected.path))

  console.log(`\nDownloading ${basename(selected.path)} (${formatSize(selected.size)})...`)

  const repo = { type: 'model' as const, name: modelId }
  const response = await downloadFile({
    repo,
    path: selected.path,
    ...(credentials ? { credentials } : {}),
  })

  if (!response?.body) {
    throw new Error('No response body from download')
  }

  let downloaded = 0
  const progressTransform = new Transform({
    transform(chunk: Buffer, _encoding, callback) {
      downloaded += chunk.length
      const pct =
        selected.size > 0 ? `${Math.round((downloaded / selected.size) * 100)}%` : '?'
      process.stdout.write(
        `\r  ${formatSize(downloaded)} / ${formatSize(selected.size)} (${pct})   `
      )
      callback(null, chunk)
    },
  })

  const writeStream = createWriteStream(destPath)
  await pipeline(Readable.fromWeb(response.body as import('stream/web').ReadableStream), progressTransform, writeStream)
  process.stdout.write('\n')
  console.log(`\nSaved to ${destPath}`)
}
