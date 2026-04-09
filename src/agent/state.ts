import { Annotation, MessagesAnnotation } from '@langchain/langgraph'

export const AgentState = Annotation.Root({
  messages: MessagesAnnotation.spec.messages,

  // The generated plan markdown (null until generated)
  plan: Annotation<string | null>({
    default: () => null,
    reducer: (_, b) => b,
  }),

  // Absolute path to the plan file on disk
  planPath: Annotation<string | null>({
    default: () => null,
    reducer: (_, b) => b,
  }),

  // The project root directory (set on graph invocation)
  projectRoot: Annotation<string>({
    default: () => process.cwd(),
    reducer: (_, b) => b,
  }),
})

export type AgentStateType = typeof AgentState.State
