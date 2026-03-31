import { memo } from 'react';
import { Handle, Position, type NodeProps } from '@xyflow/react';
import type { FlowNodeType } from '../types';
import { ToolIcon, ClawdIcon, clawdIcons, getToolColor } from './ToolIcons';

interface FlowNodeData {
  label: string;
  nodeType: FlowNodeType;
  isError: boolean;
  isStuck: boolean;
  isCompression: boolean;
  tokens: number;
  contextSize: number;
  toolName?: string;
  cost?: number;
  durationMs?: number;
  [key: string]: unknown;
}

function fmtTokens(n: number) {
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

function getNodeIcon(d: FlowNodeData) {
  if (d.toolName) return <ToolIcon name={d.toolName} className="w-7 h-7 shrink-0" />;
  switch (d.nodeType) {
    case 'user-input': return <ClawdIcon icon={clawdIcons.userInput} className="w-7 h-7 shrink-0" />;
    case 'thinking': return <ClawdIcon icon={clawdIcons.thinking} className="w-7 h-7 shrink-0" />;
    case 'text-response': return <ClawdIcon icon={clawdIcons.textResponse} className="w-7 h-7 shrink-0" />;
    case 'sub-agent': return <ClawdIcon icon={clawdIcons.subAgent} className="w-7 h-7 shrink-0" />;
    default: return <ClawdIcon icon={clawdIcons.wait} className="w-7 h-7 shrink-0" />;
  }
}

function getAccentColor(d: FlowNodeData): string {
  if (d.isError) return 'var(--cl-error)';
  if (d.isStuck) return 'var(--cl-warning)';
  if (d.toolName) return getToolColor(d.toolName);
  switch (d.nodeType) {
    case 'user-input': return 'var(--cl-primary)';
    case 'thinking': return 'var(--cl-text-muted)';
    case 'text-response': return 'var(--cl-tertiary)';
    case 'sub-agent': return '#c084fc';
    default: return 'var(--cl-text-muted)';
  }
}

function FlowNodeComponent({ data }: NodeProps) {
  const d = data as unknown as FlowNodeData;
  const accent = getAccentColor(d);
  const isIssue = d.isError || d.isStuck || d.isCompression;

  return (
    <div
      className={`relative min-w-[160px] max-w-[240px] rounded-lg overflow-hidden ${isIssue ? 'node-pulse-error' : ''}`}
      style={{
        background: 'var(--cl-surface)',
        border: `1.5px solid ${isIssue ? 'var(--cl-error)' : 'var(--cl-border)'}`,
        boxShadow: 'var(--cl-shadow)',
      }}
    >
      <Handle
        type="target"
        position={Position.Top}
        style={{ background: 'var(--cl-text-muted)', border: '2px solid var(--cl-surface)', width: 8, height: 8, top: -4 }}
      />

      {/* Accent top bar */}
      <div className="h-[3px]" style={{ background: accent }} />

      {/* Compression badge */}
      {d.isCompression && (
        <div
          className="absolute -top-3 left-1/2 -translate-x-1/2 text-[8px] font-bold font-['Space_Grotesk'] uppercase tracking-wider px-2 py-0.5 rounded-full"
          style={{ background: 'var(--cl-error)', color: '#fff' }}
        >
          Compressed
        </div>
      )}

      {/* Token badge */}
      {d.tokens > 0 && (
        <div
          className="absolute -top-2 -right-2 text-[9px] font-bold font-['Space_Grotesk'] px-1.5 py-0.5 rounded-full"
          style={{ background: 'var(--cl-surface)', border: '1px solid var(--cl-border)', color: 'var(--cl-primary)' }}
        >
          {fmtTokens(d.tokens)}
        </div>
      )}

      {/* Content */}
      <div className="px-3 py-2.5 flex items-center gap-2.5">
        {getNodeIcon(d)}
        <div className="flex-1 min-w-0">
          {/* Type label */}
          <div
            className="text-[9px] font-bold font-['Space_Grotesk'] uppercase tracking-wider"
            style={{ color: accent }}
          >
            {d.toolName || d.nodeType.replace('-', ' ')}
          </div>
          {/* Content label */}
          <div
            className="text-[11px] truncate leading-snug mt-0.5"
            style={{ color: 'var(--cl-text-secondary)' }}
          >
            {d.label}
          </div>
        </div>

        {/* Status indicator */}
        {(d.isError || d.isStuck) && (
          <div
            className="text-[8px] font-bold font-['Space_Grotesk'] uppercase px-1.5 py-0.5 rounded-full shrink-0"
            style={{
              background: d.isError ? 'color-mix(in srgb, var(--cl-error) 15%, transparent)' : 'color-mix(in srgb, var(--cl-warning) 15%, transparent)',
              color: d.isError ? 'var(--cl-error)' : 'var(--cl-warning)',
            }}
          >
            {d.isError ? 'ERR' : 'STUCK'}
          </div>
        )}
      </div>

      {/* Context footer */}
      {d.contextSize > 0 && (
        <div
          className="px-3 pb-2 text-[9px] font-['Space_Grotesk']"
          style={{ color: d.isCompression ? 'var(--cl-error)' : 'var(--cl-text-muted)' }}
        >
          ctx {fmtTokens(d.contextSize)}
        </div>
      )}

      <Handle
        type="source"
        position={Position.Bottom}
        style={{ background: 'var(--cl-text-muted)', border: '2px solid var(--cl-surface)', width: 8, height: 8, bottom: -4 }}
      />
    </div>
  );
}

export const flowNodeTypes = {
  flowNode: memo(FlowNodeComponent),
};
