import { StateGraph, START, END, MemorySaver } from '@langchain/langgraph'
import { AgentState } from './state.js'
import { generatePlanNode, approvePlanNode } from './nodes/plan.js'
import { actNode } from './nodes/act.js'
import { respondNode } from './nodes/respond.js'

/**
 * Route after approvePlanNode:
 * - If plan is set (approved), proceed to execution.
 * - If plan is null (rejected), end the graph.
 */
function afterApproval(state: typeof AgentState.State): 'act' | typeof END {
  return state.plan !== null ? 'act' : END
}

/**
 * Build and compile the main agent graph.
 * Uses MemorySaver so interrupt() / human-in-the-loop works across invocations.
 */
export function buildGraph() {
  const checkpointer = new MemorySaver()

  return new StateGraph(AgentState)
    .addNode('generatePlan', generatePlanNode)
    .addNode('approvePlan', approvePlanNode)
    .addNode('act', actNode)
    .addNode('respond', respondNode)
    .addEdge(START, 'generatePlan')
    .addEdge('generatePlan', 'approvePlan')
    .addConditionalEdges('approvePlan', afterApproval, ['act', END])
    .addEdge('act', 'respond')
    .addEdge('respond', END)
    .compile({ checkpointer })
}

export type AgentGraph = ReturnType<typeof buildGraph>
