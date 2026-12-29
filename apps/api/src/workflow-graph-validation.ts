import {
  hasWorkflowGraphArrays,
  isWorkflowGraphWithinLimits,
} from './workflow-graph-limits';

const messages = {
  INVALID_GRAPH: 'The graph must contain nodes and edges arrays.',
  GRAPH_LIMIT_EXCEEDED: 'The graph exceeds the size or item limits.',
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
  UNKNOWN_SOURCE_PORT: 'The edge must name an output port on its source node.',
  UNKNOWN_TARGET_PORT: 'The edge must name an input port on its target node.',
  INCOMPATIBLE_PORT_TYPES: 'The source and target port types must match.',
  UNREACHABLE_NODE: 'The node must be reachable from the trigger.',
} as const;

type PortType = 'json' | 'string';
type NodeContract = {
  version: number;
  trigger: boolean;
  inputs: ReadonlyMap<string, PortType>;
  outputs: ReadonlyMap<string, PortType>;
};

const nodeContracts = new Map<string, NodeContract>([
  [
    'trigger.manual',
    {
      version: 1,
      trigger: true,
      inputs: new Map(),
      outputs: new Map([
        ['payload', 'json'],
        ['requestId', 'string'],
      ]),
    },
  ],
  [
    'output.result',
    {
      version: 1,
      trigger: false,
      inputs: new Map([
        ['value', 'json'],
        ['label', 'string'],
      ]),
      outputs: new Map(),
    },
  ],
]);

type Diagnostic = {
  code: keyof typeof messages;
  message: string;
  nodeId?: string;
  edgeId?: string;
};

export function validateWorkflowForPublishing(
  graph: Record<string, unknown>,
): Diagnostic[] {
  if (!hasWorkflowGraphArrays(graph)) {
    return [{ code: 'INVALID_GRAPH', message: messages.INVALID_GRAPH }];
  }
  if (!isWorkflowGraphWithinLimits(graph)) {
    return [
      { code: 'GRAPH_LIMIT_EXCEEDED', message: messages.GRAPH_LIMIT_EXCEEDED },
    ];
  }
  return validateWorkflowDraftGraph(graph.nodes, graph.edges);
}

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
  const contracts = new Map<string, NodeContract>();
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
    } else {
      contracts.set(nodeId, contract);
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
  const connections = new Map<string, Set<string>>();
  for (const edge of edges) {
    if (
      !isRecord(edge) ||
      !isId(edge.id) ||
      !isId(edge.sourceNodeId) ||
      !isId(edge.targetNodeId)
    ) {
      continue;
    }
    const { id: edgeId, sourceNodeId, targetNodeId } = edge;
    if (triggers.has(targetNodeId)) {
      diagnostics.push({
        code: 'TRIGGER_HAS_INPUT',
        message: messages.TRIGGER_HAS_INPUT,
        edgeId,
      });
      continue;
    }
    const source = contracts.get(sourceNodeId);
    const target = contracts.get(targetNodeId);
    if (!source || !target) {
      continue;
    }
    const output =
      typeof edge.sourcePortId === 'string'
        ? source.outputs.get(edge.sourcePortId)
        : undefined;
    const input =
      typeof edge.targetPortId === 'string'
        ? target.inputs.get(edge.targetPortId)
        : undefined;
    if (!output) {
      diagnostics.push({
        code: 'UNKNOWN_SOURCE_PORT',
        message: messages.UNKNOWN_SOURCE_PORT,
        edgeId,
      });
    }
    if (!input) {
      diagnostics.push({
        code: 'UNKNOWN_TARGET_PORT',
        message: messages.UNKNOWN_TARGET_PORT,
        edgeId,
      });
    }
    if (!output || !input) {
      continue;
    }
    if (output !== input) {
      diagnostics.push({
        code: 'INCOMPATIBLE_PORT_TYPES',
        message: messages.INCOMPATIBLE_PORT_TYPES,
        edgeId,
      });
      continue;
    }
    let targets = connections.get(sourceNodeId);
    if (!targets) {
      targets = new Set();
      connections.set(sourceNodeId, targets);
    }
    targets.add(targetNodeId);
  }
  const [trigger] = triggers;
  if (triggers.size === 1 && contracts.has(trigger)) {
    const reachable = new Set([trigger]);
    for (const nodeId of reachable) {
      for (const target of connections.get(nodeId) ?? []) {
        reachable.add(target);
      }
    }
    for (const nodeId of contracts.keys()) {
      if (!reachable.has(nodeId)) {
        diagnostics.push({
          code: 'UNREACHABLE_NODE',
          message: messages.UNREACHABLE_NODE,
          nodeId,
        });
      }
    }
  }
  return diagnostics;
}
