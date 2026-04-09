import { tool } from '@langchain/core/tools'
import { tavily } from '@tavily/core'
import { z } from 'zod'
import { readGlobalConfig } from '../config/global.js'

export const searchWebTool = tool(
  async ({ query, maxResults }) => {
    const config = await readGlobalConfig()
    const apiKey = config.tavilyApiKey
    if (!apiKey) {
      return 'Error: tavilyApiKey is not set in ~/.ca/config.json'
    }

    try {
      const client = tavily({ apiKey })
      const response = await client.search(query, {
        maxResults: maxResults ?? 5,
        includeAnswer: true,
      })

      const parts: string[] = []

      if (response.answer) {
        parts.push(`Answer: ${response.answer}\n`)
      }

      for (const result of response.results) {
        parts.push(`[${result.title}](${result.url})\n${result.content}`)
      }

      return parts.join('\n\n') || 'No results found.'
    } catch (err) {
      return `Search error: ${(err as Error).message}`
    }
  },
  {
    name: 'search_web',
    description: 'Search the web using Tavily and return a summary with sources.',
    schema: z.object({
      query: z.string().describe('Search query'),
      maxResults: z
        .number()
        .optional()
        .describe('Maximum number of results to return (default 5)'),
    }),
  }
)

export const searchTools = [searchWebTool]
