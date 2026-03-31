import { useMemo, useCallback } from 'react';
import {
  ReactFlow,
  Background,
  Controls,
  MiniMap,
  type Node,
  type Edge,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import dagre from 'dagre';
import type { FlowNode } from '../types';
import { flowNodeTypes } from './FlowNodes';
import { getToolColor } from './ToolIcons';

interface Props {
  nodes: FlowNode[];
  onSelectNode: (id: string | null) => void;
}

const NODE_WIDTH = 200;
const NODE_HEIGHT = 65;

function layoutNodes(flowNodes: FlowNode[]) {
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: 'TB', nodesep: 50, ranksep: 70, marginx: 30, marginy: 30 });

  const rfNodes: Node[] = [];
  const rfEdges: Edge[] = [];

  for (const n of flowNodes) {
    g.setNode(n.id, { width: NODE_WIDTH, height: NODE_HEIGHT });
    const tokens = n.tokens ? (n.tokens.input_tokens || 0) + (n.tokens.output_tokens || 0) : 0;
    rfNodes.push({
      id: n.id,
      type: 'flowNode',
      position: { x: 0, y: 0 },
      data: {
        label: n.label,
        nodeType: n.type,
        isError: n.isError,
        isStuck: n.isStuck,
        isCompression: n.isCompression,
        tokens,
        contextSize: n.contextSize || 0,
        toolName: n.toolName,
      },
    });
  }

  for (const n of flowNodes) {
    if (n.parentId && flowNodes.some(fn => fn.id === n.parentId)) {
      g.setEdge(n.parentId, n.id);

      // Determine edge color from tool
      let edgeColor = '#4b5563';
      if (n.isError) edgeColor = '#ef4444';
      else if (n.isCompression) edgeColor = '#ef4444';
      else if (n.toolName) edgeColor = getToolColor(n.toolName) + '80';

      rfEdges.push({
        id: `e-${n.parentId}-${n.id}`,
        source: n.parentId,
        target: n.id,
        animated: n.type === 'tool-call' || n.type === 'sub-agent',
        style: { stroke: edgeColor, strokeWidth: 1.5 },
        type: 'smoothstep',
      });
    }
  }

  dagre.layout(g);

  for (const node of rfNodes) {
    const pos = g.node(node.id);
    node.position = { x: pos.x - NODE_WIDTH / 2, y: pos.y - NODE_HEIGHT / 2 };
  }

  return { nodes: rfNodes, edges: rfEdges };
}

export function FlowView({ nodes, onSelectNode }: Props) {
  const { nodes: rfNodes, edges } = useMemo(() => layoutNodes(nodes), [nodes]);

  const onNodeClick = useCallback((_: any, node: Node) => {
    onSelectNode(node.id);
  }, [onSelectNode]);

  const onPaneClick = useCallback(() => onSelectNode(null), [onSelectNode]);

  return (
    <div className="w-full h-full">
      <ReactFlow
        nodes={rfNodes}
        edges={edges}
        nodeTypes={flowNodeTypes}
        onNodeClick={onNodeClick}
        onPaneClick={onPaneClick}
        fitView
        minZoom={0.05}
        maxZoom={2.5}
        proOptions={{ hideAttribution: true }}
        defaultEdgeOptions={{ type: 'smoothstep' }}
      >
        <Background color="#1f2937" gap={24} size={1} />
        <Controls className="!bg-gray-100/90 dark:!bg-gray-800/90 !border-gray-300 dark:!border-gray-700 !shadow-xl !rounded-lg [&_button]:!bg-gray-200 dark:[&_button]:!bg-gray-700 [&_button]:!border-gray-300 dark:[&_button]:!border-gray-600 [&_button]:!text-gray-600 dark:[&_button]:!text-gray-300 [&_button:hover]:!bg-gray-300 dark:[&_button:hover]:!bg-gray-600 [&_button]:!rounded" />
        <MiniMap
          nodeColor={(n) => {
            const d = n.data as any;
            if (d.isError) return '#ef4444';
            if (d.isStuck) return '#eab308';
            if (d.isCompression) return '#ef4444';
            if (d.toolName) return getToolColor(d.toolName);
            const colors: Record<string, string> = {
              'user-input': '#3b82f6', 'thinking': '#6b7280',
              'text-response': '#9ca3af', 'sub-agent': '#a855f7',
            };
            return colors[d.nodeType] || '#6b7280';
          }}
          className="!bg-white/90 dark:!bg-gray-900/90 !border-gray-300 dark:!border-gray-700 !rounded-lg"
          maskColor="rgba(0,0,0,0.6)"
        />
      </ReactFlow>
    </div>
  );
}
