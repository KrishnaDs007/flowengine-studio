const messages = {
  INVALID_NODE: 'Each node must have a nonblank ID.',
  DUPLICATE_NODE_ID: 'Node IDs must be unique.',
  INVALID_EDGE:
    'Each edge must have a nonblank ID and source and target node IDs.',
  DUPLICATE_EDGE_ID: 'Edge IDs must be unique.',
  MISSING_EDGE_ENDPOINT: 'The edge must connect two existing nodes.',
  GRAPH_CYCLE: 'The graph must not contain a directed cycle.',
} as const;

type Diagnostic = {
  code: keyof typeof messages;
  message: string;
  nodeId?: string;
  edgeId?: string;
};

type Vertex = { incoming: number; outgoing: Vertex[] };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isId(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export function validateWorkflowGraph(
  nodes: readonly unknown[],
  edges: readonly unknown[],
): Diagnostic[] {
  const diagnostics: Diagnostic[] = [];
  const vertices = new Map<string, Vertex>();
  for (const node of nodes) {
    if (!isRecord(node) || !isId(node.id)) {
      diagnostics.push({
        code: 'INVALID_NODE',
        message: messages.INVALID_NODE,
      });
      continue;
    }
    if (vertices.has(node.id)) {
      diagnostics.push({
        code: 'DUPLICATE_NODE_ID',
        message: messages.DUPLICATE_NODE_ID,
        nodeId: node.id,
      });
      continue;
    }
    vertices.set(node.id, { incoming: 0, outgoing: [] });
  }

  const edgeIds = new Set<string>();
  for (const edge of edges) {
    if (!isRecord(edge) || !isId(edge.id)) {
      diagnostics.push({
        code: 'INVALID_EDGE',
        message: messages.INVALID_EDGE,
      });
      continue;
    }
    const edgeId = edge.id;
    if (edgeIds.has(edgeId)) {
      diagnostics.push({
        code: 'DUPLICATE_EDGE_ID',
        message: messages.DUPLICATE_EDGE_ID,
        edgeId,
      });
      continue;
    }
    edgeIds.add(edgeId);
    if (!isId(edge.sourceNodeId) || !isId(edge.targetNodeId)) {
      diagnostics.push({
        code: 'INVALID_EDGE',
        message: messages.INVALID_EDGE,
        edgeId,
      });
      continue;
    }
    const source = vertices.get(edge.sourceNodeId);
    const target = vertices.get(edge.targetNodeId);
    if (!source || !target) {
      diagnostics.push({
        code: 'MISSING_EDGE_ENDPOINT',
        message: messages.MISSING_EDGE_ENDPOINT,
        edgeId,
      });
      continue;
    }
    source.outgoing.push(target);
    target.incoming += 1;
  }

  // Each vertex joins this queue once, after all incoming edges are removed.
  const ready = [...vertices.values()].filter(
    (vertex) => vertex.incoming === 0,
  );
  for (const vertex of ready) {
    for (const target of vertex.outgoing) {
      target.incoming -= 1;
      if (target.incoming === 0) {
        ready.push(target);
      }
    }
  }
  if (ready.length !== vertices.size) {
    diagnostics.push({ code: 'GRAPH_CYCLE', message: messages.GRAPH_CYCLE });
  }
  return diagnostics;
}
