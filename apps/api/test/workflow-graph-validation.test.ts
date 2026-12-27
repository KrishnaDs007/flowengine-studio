import { describe, expect, it } from 'vitest';
import {
  validateWorkflowDraftGraph,
  validateWorkflowGraph,
} from '../src/workflow-graph-validation';

const nodes = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
const edge = (id: string, sourceNodeId: string, targetNodeId: string) => ({
  id,
  sourceNodeId,
  targetNodeId,
});

describe('workflow node contracts', () => {
  const trigger = {
    id: 'start',
    type: 'trigger.manual',
    contractVersion: 1,
    config: {},
  };
  const output = {
    id: 'end',
    type: 'output.result',
    contractVersion: 1,
    config: {},
  };

  it('accepts the initial versioned contracts and one trigger', () => {
    expect(
      validateWorkflowDraftGraph(
        [trigger, output],
        [
          {
            ...edge('data', 'start', 'end'),
            sourcePortId: 'payload',
            targetPortId: 'value',
          },
          {
            ...edge('label', 'start', 'end'),
            sourcePortId: 'requestId',
            targetPortId: 'label',
          },
        ],
      ),
    ).toEqual([]);
  });

  it('reports missing and multiple triggers', () => {
    expect(validateWorkflowDraftGraph([output], [])).toMatchObject([
      { code: 'TRIGGER_COUNT' },
    ]);
    expect(
      validateWorkflowDraftGraph([trigger, { ...trigger, id: 'another' }], []),
    ).toMatchObject([{ code: 'TRIGGER_COUNT' }]);
  });

  it('finds missing, wrong-direction, and incompatible ports', () => {
    expect(
      validateWorkflowDraftGraph(
        [trigger, output],
        [
          { ...edge('missing', 'start', 'end'), targetPortId: 'value' },
          {
            ...edge('direction', 'start', 'end'),
            sourcePortId: 'payload',
            targetPortId: 'payload',
          },
          {
            ...edge('type', 'start', 'end'),
            sourcePortId: 'requestId',
            targetPortId: 'value',
          },
        ],
      ),
    ).toMatchObject([
      { code: 'UNKNOWN_SOURCE_PORT', edgeId: 'missing' },
      { code: 'UNKNOWN_TARGET_PORT', edgeId: 'direction' },
      { code: 'INCOMPATIBLE_PORT_TYPES', edgeId: 'type' },
      { code: 'UNREACHABLE_NODE', nodeId: 'end' },
    ]);
  });

  it('reports disconnected nodes even when another node is reachable', () => {
    expect(
      validateWorkflowDraftGraph(
        [trigger, output, { ...output, id: 'detached' }],
        [
          {
            ...edge('link', 'start', 'end'),
            sourcePortId: 'payload',
            targetPortId: 'value',
          },
        ],
      ),
    ).toMatchObject([{ code: 'UNREACHABLE_NODE', nodeId: 'detached' }]);
  });

  it('reports incompatible node contracts, invalid config and incoming trigger edges', () => {
    expect(
      validateWorkflowDraftGraph(
        [
          { ...trigger, contractVersion: 2 },
          { ...output, config: [] },
          { id: 'custom', type: '__proto__' },
        ],
        [edge('back', 'end', 'start')],
      ),
    ).toMatchObject([
      { code: 'UNSUPPORTED_NODE_CONTRACT', nodeId: 'start' },
      { code: 'INVALID_NODE_CONFIG', nodeId: 'end' },
      { code: 'UNSUPPORTED_NODE_TYPE', nodeId: 'custom' },
      { code: 'TRIGGER_HAS_INPUT', edgeId: 'back' },
    ]);
  });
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
