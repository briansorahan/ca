import { AIMessage } from '@langchain/core/messages'
import { cwd } from 'process'
import { readProjectConfig } from '../../config/project.js'
import { readGlobalConfig } from '../../config/global.js'
import { resolveModelPath } from '../../models/resolve.js'
import { LlamaLLM } from '../../llm/model.js'
import type { AgentStateType } from '../state.js'

const RESPOND_SYSTEM_PROMPT = `\
You are ca, an AI coding assistant. You have just executed an implementation plan. \
Provide a concise summary of what was accomplished, any important details the user \
should know, and what files were changed.`

let respondLLM: LlamaLLM | null = null

async function getRespondLLM(projectRoot: string): Promise<LlamaLLM> {
  if (respondLLM) return respondLLM
  const projectConfig = await readProjectConfig(projectRoot)
  const globalConfig = await readGlobalConfig()
  const modelId = projectConfig.model ?? globalConfig.defaultModel
  if (!modelId) {
    throw new Error('No model configured.')
  }
  const modelPath = await resolveModelPath(modelId)
  respondLLM = new LlamaLLM({ modelPath, systemPrompt: RESPOND_SYSTEM_PROMPT })
  return respondLLM
}

/**
 * Final node: generates a summary response after the plan has been executed.
 */
export async function respondNode(
  state: AgentStateType
): Promise<Partial<AgentStateType>> {
  const projectRoot = state.projectRoot ?? cwd()
  const llm = await getRespondLLM(projectRoot)

  const prompt = state.plan
    ? `The following plan was executed:\n\n${state.plan}\n\nSummarize what was done.`
    : 'Provide a helpful response to the user.'

  process.stdout.write('\n')
  const response = await llm.generate(prompt, chunk => {
    process.stdout.write(chunk)
  })
  process.stdout.write('\n')

  return {
    messages: [new AIMessage(response)],
  }
}
