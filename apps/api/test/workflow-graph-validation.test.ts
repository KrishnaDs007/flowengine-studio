import { describe, expect, it } from 'vitest';
import { validateWorkflowGraph } from '../src/workflow-graph-validation';

const nodes = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
const edge = (id: string, sourceNodeId: string, targetNodeId: string) => ({
  id,
  sourceNodeId,
  targetNodeId,
});

describe('workflow graph validation', () => {
  it('accepts an empty draft and an acyclic graph with parallel connections', () => {
    expect(validateWorkflowGraph([], [])).toEqual([]);
    expect(
      validateWorkflowGraph(nodes, [
        edge('ab', 'a', 'b'),
        edge('ab2', 'a', 'b'),
        edge('bc', 'b', 'c'),
      ]),
    ).toEqual([]);
  });

  it('reports malformed entries, duplicate IDs, and missing endpoints', () => {
    const diagnostics = validateWorkflowGraph(
      [...nodes, null, { id: 'a' }],
      [
        false,
        { id: 'shape' },
        edge('ab', 'a', 'b'),
        edge('ab', 'a', 'c'),
        edge('missing', 'a', 'unknown'),
      ],
    );
    expect(diagnostics).toMatchObject([
      { code: 'INVALID_NODE' },
      { code: 'DUPLICATE_NODE_ID', nodeId: 'a' },
      { code: 'INVALID_EDGE' },
      { code: 'INVALID_EDGE', edgeId: 'shape' },
      { code: 'DUPLICATE_EDGE_ID', edgeId: 'ab' },
      { code: 'MISSING_EDGE_ENDPOINT', edgeId: 'missing' },
    ]);
  });

  it.each([
    [edge('aa', 'a', 'a')],
    [edge('bc', 'b', 'c'), edge('cb', 'c', 'b')],
  ])(
    'reports directed cycles, including self-loops and disconnected cycles',
    (...edges) => {
      expect(validateWorkflowGraph(nodes, edges)).toMatchObject([
        { code: 'GRAPH_CYCLE' },
      ]);
    },
  );
});
