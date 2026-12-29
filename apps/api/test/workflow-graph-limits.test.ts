import { describe, expect, it } from 'vitest';
import { isWorkflowGraphWithinLimits } from '../src/workflow-graph-limits';

describe('workflow graph limits', () => {
  it('accepts 100 nodes and 500 edges and rejects the next item', () => {
    const graph = {
      nodes: Array(100).fill(null),
      edges: Array(500).fill(null),
    };
    expect(isWorkflowGraphWithinLimits(graph)).toBe(true);
    expect(
      isWorkflowGraphWithinLimits({ ...graph, nodes: [...graph.nodes, null] }),
    ).toBe(false);
    expect(
      isWorkflowGraphWithinLimits({ ...graph, edges: [...graph.edges, null] }),
    ).toBe(false);
  });

  it('enforces the UTF-8 byte limit on the complete serialized graph', () => {
    const graph = { nodes: [], edges: [], label: '' };
    const remaining =
      64 * 1024 - Buffer.byteLength(JSON.stringify(graph), 'utf8');
    const exact =
      'é'.repeat(Math.floor(remaining / 2)) + 'a'.repeat(remaining % 2);
    expect(isWorkflowGraphWithinLimits({ ...graph, label: exact })).toBe(true);
    expect(isWorkflowGraphWithinLimits({ ...graph, label: exact + 'a' })).toBe(
      false,
    );
  });
});
