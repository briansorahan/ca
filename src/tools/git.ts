import { tool } from '@langchain/core/tools'
import { exec } from 'child_process'
import { promisify } from 'util'
import { z } from 'zod'

const execAsync = promisify(exec)

async function git(args: string, cwd: string): Promise<string> {
  try {
    const { stdout, stderr } = await execAsync(`git ${args}`, { cwd, timeout: 15_000 })
    const out = stdout.trim()
    const err = stderr.trim()
    if (out) return out
    if (err) return err
    return '(no output)'
  } catch (err) {
    const e = err as { stdout?: string; stderr?: string; message: string }
    return e.stderr?.trim() || e.stdout?.trim() || e.message
  }
}

export const gitStatusTool = tool(
  async ({ cwd }) => git('status', cwd ?? process.cwd()),
  {
    name: 'git_status',
    description: 'Show the working tree status.',
    schema: z.object({
      cwd: z.string().optional().describe('Repository root (defaults to current directory)'),
    }),
  }
)

export const gitDiffTool = tool(
  async ({ args, cwd }) => git(`diff ${args ?? ''}`.trim(), cwd ?? process.cwd()),
  {
    name: 'git_diff',
    description:
      'Show changes between commits, working tree, etc. Pass optional args such as "--staged" or a file path.',
    schema: z.object({
      args: z.string().optional().describe('Additional arguments to pass to git diff'),
      cwd: z.string().optional().describe('Repository root (defaults to current directory)'),
    }),
  }
)

export const gitCommitTool = tool(
  async ({ message, cwd }) => {
    const root = cwd ?? process.cwd()
    await git('add -A', root)
    return git(`commit -m ${JSON.stringify(message)}`, root)
  },
  {
    name: 'git_commit',
    description: 'Stage all changes and create a commit with the given message.',
    schema: z.object({
      message: z.string().describe('Commit message'),
      cwd: z.string().optional().describe('Repository root (defaults to current directory)'),
    }),
  }
)

export const gitLogTool = tool(
  async ({ limit, cwd }) =>
    git(`log --oneline -${limit ?? 10}`, cwd ?? process.cwd()),
  {
    name: 'git_log',
    description: 'Show recent commit history.',
    schema: z.object({
      limit: z.number().optional().describe('Number of commits to show (default 10)'),
      cwd: z.string().optional().describe('Repository root (defaults to current directory)'),
    }),
  }
)

export const gitTools = [gitStatusTool, gitDiffTool, gitCommitTool, gitLogTool]
