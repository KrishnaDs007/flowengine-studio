const maxGraphBytes = 64 * 1024;
const maxGraphNodes = 100;
const maxGraphEdges = 500;

type WorkflowGraph = Record<string, unknown> & {
  nodes: unknown[];
  edges: unknown[];
};

export function hasWorkflowGraphArrays(
  graph: Record<string, unknown>,
): graph is WorkflowGraph {
  return Array.isArray(graph.nodes) && Array.isArray(graph.edges);
}

export function isWorkflowGraphWithinLimits(graph: WorkflowGraph): boolean {
  return (
    graph.nodes.length <= maxGraphNodes &&
    graph.edges.length <= maxGraphEdges &&
    Buffer.byteLength(JSON.stringify(graph), 'utf8') <= maxGraphBytes
  );
}
