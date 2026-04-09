import { tool } from '@langchain/core/tools'
import { exec } from 'child_process'
import { promisify } from 'util'
import { z } from 'zod'

const execAsync = promisify(exec)

export const runCommandTool = tool(
  async ({ command, cwd }) => {
    try {
      const { stdout, stderr } = await execAsync(command, {
        cwd: cwd ?? process.cwd(),
        timeout: 30_000,
      })
      const out = stdout.trim()
      const err = stderr.trim()
      if (out && err) return `stdout:\n${out}\n\nstderr:\n${err}`
      if (err) return `stderr:\n${err}`
      return out || '(no output)'
    } catch (err) {
      const e = err as { stdout?: string; stderr?: string; message: string }
      const parts: string[] = [`Error: ${e.message}`]
      if (e.stdout?.trim()) parts.push(`stdout:\n${e.stdout.trim()}`)
      if (e.stderr?.trim()) parts.push(`stderr:\n${e.stderr.trim()}`)
      return parts.join('\n\n')
    }
  },
  {
    name: 'run_command',
    description:
      'Run a shell command and return its stdout and stderr. Times out after 30 seconds.',
    schema: z.object({
      command: z.string().describe('Shell command to execute'),
      cwd: z
        .string()
        .optional()
        .describe('Working directory (defaults to current project root)'),
    }),
  }
)

export const shellTools = [runCommandTool]
