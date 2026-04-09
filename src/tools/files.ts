import { tool } from '@langchain/core/tools'
import { readFile, writeFile } from 'fs/promises'
import { glob } from 'fs/promises'
import { z } from 'zod'

export const readFileTool = tool(
  async ({ path }) => {
    try {
      const content = await readFile(path, 'utf-8')
      return content
    } catch (err) {
      return `Error reading file: ${(err as Error).message}`
    }
  },
  {
    name: 'read_file',
    description: 'Read the contents of a file at the given path.',
    schema: z.object({
      path: z.string().describe('Absolute or relative path to the file'),
    }),
  }
)

export const writeFileTool = tool(
  async ({ path, content }) => {
    try {
      await writeFile(path, content, 'utf-8')
      return `Written: ${path}`
    } catch (err) {
      return `Error writing file: ${(err as Error).message}`
    }
  },
  {
    name: 'write_file',
    description: 'Write content to a file, creating it if it does not exist.',
    schema: z.object({
      path: z.string().describe('Absolute or relative path to the file'),
      content: z.string().describe('Content to write'),
    }),
  }
)

export const listFilesTool = tool(
  async ({ pattern }) => {
    try {
      const files: string[] = []
      for await (const file of glob(pattern)) {
        files.push(file)
      }
      if (files.length === 0) return 'No files matched.'
      return files.join('\n')
    } catch (err) {
      return `Error listing files: ${(err as Error).message}`
    }
  },
  {
    name: 'list_files',
    description: 'List files matching a glob pattern (e.g. "src/**/*.ts").',
    schema: z.object({
      pattern: z.string().describe('Glob pattern to match files'),
    }),
  }
)

export const fileTools = [readFileTool, writeFileTool, listFilesTool]
