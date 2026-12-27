const messages = {
  INVALID_NODE: 'Each node must have a nonblank ID.',
  DUPLICATE_NODE_ID: 'Node IDs must be unique.',
  INVALID_EDGE:
    'Each edge must have a nonblank ID and source and target node IDs.',
  DUPLICATE_EDGE_ID: 'Edge IDs must be unique.',
  MISSING_EDGE_ENDPOINT: 'The edge must connect two existing nodes.',
  GRAPH_CYCLE: 'The graph must not contain a directed cycle.',
  UNSUPPORTED_NODE_TYPE: 'The node type is not supported.',
  UNSUPPORTED_NODE_CONTRACT: 'The node contract version is not supported.',
  INVALID_NODE_CONFIG: 'Node configuration must be an object.',
  TRIGGER_COUNT: 'The graph must have exactly one trigger.',
  TRIGGER_HAS_INPUT: 'An edge cannot target a trigger.',
} as const;

const nodeContracts = new Map<string, { version: number; trigger: boolean }>([
  ['trigger.manual', { version: 1, trigger: true }],
  ['output.result', { version: 1, trigger: false }],
]);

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

export function validateWorkflowDraftGraph(
  nodes: readonly unknown[],
  edges: readonly unknown[],
): Diagnostic[] {
  const diagnostics = validateWorkflowGraph(nodes, edges);
  const triggers = new Set<string>();
  const nodeIds = new Set<string>();
  for (const node of nodes) {
    if (!isRecord(node) || !isId(node.id) || nodeIds.has(node.id)) {
      continue;
    }
    const nodeId = node.id;
    nodeIds.add(nodeId);
    const contract =
      typeof node.type === 'string' ? nodeContracts.get(node.type) : undefined;
    if (!contract) {
      diagnostics.push({
        code: 'UNSUPPORTED_NODE_TYPE',
        message: messages.UNSUPPORTED_NODE_TYPE,
        nodeId,
      });
      continue;
    }
    if (contract.trigger) {
      triggers.add(nodeId);
    }
    if (node.contractVersion !== contract.version) {
      diagnostics.push({
        code: 'UNSUPPORTED_NODE_CONTRACT',
        message: messages.UNSUPPORTED_NODE_CONTRACT,
        nodeId,
      });
    }
    if (!isRecord(node.config)) {
      diagnostics.push({
        code: 'INVALID_NODE_CONFIG',
        message: messages.INVALID_NODE_CONFIG,
        nodeId,
      });
    }
  }
  if (triggers.size !== 1) {
    diagnostics.push({
      code: 'TRIGGER_COUNT',
      message: messages.TRIGGER_COUNT,
    });
  }
  for (const edge of edges) {
    if (
      isRecord(edge) &&
      isId(edge.id) &&
      typeof edge.targetNodeId === 'string' &&
      triggers.has(edge.targetNodeId)
    ) {
      diagnostics.push({
        code: 'TRIGGER_HAS_INPUT',
        message: messages.TRIGGER_HAS_INPUT,
        edgeId: edge.id,
      });
    }
  }
  return diagnostics;
}
