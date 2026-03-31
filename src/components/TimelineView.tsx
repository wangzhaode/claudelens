import { useRef, useEffect, useMemo, useState, useCallback } from 'react';
import type { FlowNode } from '../types';
import { ToolIcon, ClawdIcon, clawdIcons, getToolColor } from './ToolIcons';

function fmtT(n: number) { return n >= 1e6 ? `${(n/1e6).toFixed(1)}M` : n >= 1000 ? `${(n/1000).toFixed(1)}k` : String(n); }
function fmtD(ms: number) { if (ms < 1000) return `${ms}ms`; const s = ms/1000; return s < 60 ? `${s.toFixed(1)}s` : `${Math.floor(s/60)}m${Math.floor(s%60)}s`; }
function fmtC(usd: number) { return usd < 0.01 ? `$${usd.toFixed(4)}` : usd < 1 ? `$${usd.toFixed(3)}` : `$${usd.toFixed(2)}`; }

// ── Subtitle extraction ────────────────────────────────

function getSubtitle(node: FlowNode): string {
  if (node.toolName && node.detail) {
    try {
      const input = JSON.parse(node.detail);
      if (node.toolName === 'Bash' && input.command) return input.command.slice(0, 120);
      if ((node.toolName === 'Read' || node.toolName === 'Write' || node.toolName === 'Edit') && input.file_path) return input.file_path;
      if (node.toolName === 'Grep' && input.pattern) return `/${input.pattern}/` + (input.path ? ` in ${input.path}` : '');
      if (node.toolName === 'Glob' && input.pattern) return input.pattern + (input.path ? ` in ${input.path}` : '');
      if (node.toolName === 'Agent' && input.description) return input.description;
      if ((node.toolName === 'WebSearch' || node.toolName === 'WebFetch') && (input.query || input.url)) return input.query || input.url;
    } catch {}
  }
  return node.label;
}

// ── Turn grouping ───────────────────────────────────────

interface Turn {
  id: string;
  type: 'user' | 'assistant';
  nodes: FlowNode[];
  tokens: number;
  cost: number;
  durationMs: number;
  hasError: boolean;
  hasStuck: boolean;
  hasCompression: boolean;
}

function groupIntoTurns(nodes: FlowNode[]): Turn[] {
  const sorted = [...nodes].sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
  const turns: Turn[] = [];
  let current: FlowNode[] = [];
  let currentType: 'user' | 'assistant' = 'assistant';

  const flush = () => {
    if (current.length === 0) return;
    const tokens = current.reduce((s, n) => s + (n.tokens ? (n.tokens.input_tokens || 0) + (n.tokens.output_tokens || 0) : 0), 0);
    const cost = current.reduce((s, n) => s + (n.cost || 0), 0);
    const firstTs = current[0].timestamp.getTime();
    const lastTs = current[current.length - 1].timestamp.getTime();
    turns.push({
      id: current[0].id,
      type: currentType,
      nodes: current,
      tokens, cost,
      durationMs: lastTs - firstTs,
      hasError: current.some(n => n.isError),
      hasStuck: current.some(n => n.isStuck),
      hasCompression: current.some(n => n.isCompression),
    });
    current = [];
  };

  for (const n of sorted) {
    if (n.type === 'user-input') {
      flush();
      currentType = 'user';
      current = [n];
      flush();
      currentType = 'assistant';
    } else {
      current.push(n);
    }
  }
  flush();
  return turns;
}

// ── Node icon ───────────────────────────────────────────

function getNodeStyle(node: FlowNode) {
  if (node.type === 'user-input') return { bg: 'var(--cl-text)', icon: clawdIcons.userInput, round: true };
  if (node.type === 'thinking') return { bg: 'var(--cl-primary-soft)', icon: clawdIcons.thinking, round: true };
  if (node.type === 'text-response') return { bg: 'var(--cl-surface-dim)', icon: clawdIcons.textResponse, round: true };
  if (node.type === 'sub-agent') return { bg: `color-mix(in srgb, ${getToolColor('Agent')} 15%, transparent)`, icon: clawdIcons.subAgent, round: false };
  if (node.toolName) {
    const c = getToolColor(node.toolName);
    return { bg: `color-mix(in srgb, ${c} 15%, transparent)`, icon: '', round: false };
  }
  return { bg: 'var(--cl-surface-dim)', icon: clawdIcons.wait, round: true };
}

function NodeIcon({ node, size = 8 }: { node: FlowNode; size?: number }) {
  const s = getNodeStyle(node);
  const iconSize = size >= 10 ? 'w-10 h-10' : 'w-8 h-8';
  return (
    <div className={`w-${size} h-${size} flex items-center justify-center shrink-0 z-10`}>
      {node.toolName ? (
        <ToolIcon name={node.toolName} className={iconSize} />
      ) : (
        <ClawdIcon icon={s.icon} className={iconSize} />
      )}
    </div>
  );
}

// ── Sub-node row (inside expanded turn) ─────────────────

function SubNodeRow({ node, isSelected, onSelect }: { node: FlowNode; isSelected: boolean; onSelect: () => void }) {
  const toolColor = node.toolName ? getToolColor(node.toolName) : null;
  const tokens = node.tokens ? (node.tokens.input_tokens || 0) + (node.tokens.output_tokens || 0) : 0;

  return (
    <div
      data-node-id={node.id}
      className="relative flex items-start gap-3 py-2 pl-10 pr-4 cursor-pointer transition-colors"
      style={{
        borderLeft: isSelected ? '3px solid var(--cl-primary)' : '3px solid transparent',
        background: isSelected ? 'var(--cl-primary-soft)' : undefined,
      }}
      onClick={(e) => { e.stopPropagation(); onSelect(); }}
      onMouseEnter={e => { if (!isSelected) e.currentTarget.style.background = 'var(--cl-surface)'; }}
      onMouseLeave={e => { if (!isSelected) e.currentTarget.style.background = isSelected ? 'var(--cl-primary-soft)' : ''; }}
    >
      {/* Connecting line */}
      <div className="absolute w-0.5 rounded-full" style={{ background: 'var(--cl-border-ghost)', left: '45px', top: 0, bottom: 0 }} />

      {/* Icon */}
      <div className="w-7 h-7 flex items-center justify-center shrink-0 z-10">
        {node.toolName ? (
          <ToolIcon name={node.toolName} className="w-7 h-7" />
        ) : (
          <ClawdIcon icon={node.type === 'thinking' ? clawdIcons.thinking : node.type === 'text-response' ? clawdIcons.textResponse : clawdIcons.wait} className="w-7 h-7" />
        )}
      </div>

      {/* Content */}
      <div className="flex-1 min-w-0">
        <div className="flex justify-between items-start">
          <span className="text-[11px] font-semibold font-['Space_Grotesk'] truncate"
            style={{ color: toolColor || 'var(--cl-text-secondary)' }}>
            {node.toolName || (node.type === 'thinking' ? 'Thinking' : node.type === 'text-response' ? 'Response' : node.type)}
          </span>
          <span className="text-[9px] font-['Space_Grotesk'] shrink-0 ml-2" style={{ color: 'var(--cl-text-muted)' }}>
            {node.durationMs ? fmtD(node.durationMs) : ''}
          </span>
        </div>
        <p className="text-[10px] truncate" style={{ color: 'var(--cl-text-muted)' }}>{getSubtitle(node)}</p>

        <div className="flex items-center gap-1.5 mt-1">
          {node.isError && (
            <span className="text-[8px] px-1.5 py-0.5 rounded-full font-bold font-['Space_Grotesk']"
              style={{ background: 'color-mix(in srgb, var(--cl-error) 12%, transparent)', color: 'var(--cl-error)' }}>ERR</span>
          )}
          {node.isStuck && (
            <span className="text-[8px] px-1.5 py-0.5 rounded-full font-bold font-['Space_Grotesk']"
              style={{ background: 'color-mix(in srgb, var(--cl-warning) 12%, transparent)', color: 'var(--cl-warning)' }}>STUCK</span>
          )}
          {tokens > 0 && (
            <span className="text-[9px] font-['Space_Grotesk']" style={{ color: 'var(--cl-text-muted)' }}>{fmtT(tokens)} tok</span>
          )}
        </div>
      </div>
    </div>
  );
}

// ── Sub-agent branch (fork line + node at same level + merge line) ───

function SubAgentBranch({ node, isSelected, onSelect }: {
  node: FlowNode; isSelected: boolean; onSelect: () => void; isLast: boolean;
}) {
  const agentColor = getToolColor('Agent');
  const tokens = node.tokens ? (node.tokens.input_tokens || 0) + (node.tokens.output_tokens || 0) : 0;

  let description = '';
  try {
    const parsed = JSON.parse(node.detail);
    description = parsed.description || parsed.subagent_type || '';
  } catch { /* ignore */ }

  return (
    <div className="relative">
      {/* Main timeline vertical line */}
      <div className="absolute w-0.5 rounded-full" style={{ background: 'var(--cl-border-ghost)', left: '45px', top: 0, bottom: 0 }} />

      {/* Fork dot on main line */}
      <div className="absolute w-2 h-2 rounded-full z-20" style={{ background: agentColor, left: '42px', top: '8px' }} />

      {/* Fork curve: main line → right branch */}
      <svg className="absolute z-10" style={{ left: '36px', top: '8px', width: '20px', height: '16px', overflow: 'visible' }}>
        <path d="M 10 0 Q 10 12, 20 12" fill="none" stroke={agentColor} strokeWidth="2" opacity="0.5" />
      </svg>

      {/* Branch vertical line (right side, colored) */}
      <div className="absolute w-0.5 rounded-full" style={{ background: agentColor, opacity: 0.35, left: '55px', top: '20px', bottom: '20px' }} />

      {/* Merge curve: right branch → main line */}
      <svg className="absolute z-10" style={{ left: '36px', bottom: '4px', width: '20px', height: '16px', overflow: 'visible' }}>
        <path d="M 20 0 Q 10 0, 10 12" fill="none" stroke={agentColor} strokeWidth="2" opacity="0.5" />
      </svg>

      {/* Merge dot on main line */}
      <div className="absolute w-2 h-2 rounded-full z-20" style={{ background: agentColor, left: '42px', bottom: '4px' }} />

      {/* The node itself — same level as other SubNodeRows */}
      <div
        data-node-id={node.id}
        className="relative flex items-start gap-3 py-2.5 pl-10 pr-4 cursor-pointer transition-colors"
        style={{
          borderLeft: isSelected ? `3px solid ${agentColor}` : '3px solid transparent',
          background: isSelected ? 'var(--cl-primary-soft)' : undefined,
        }}
        onClick={(e) => { e.stopPropagation(); onSelect(); }}
        onMouseEnter={e => { if (!isSelected) e.currentTarget.style.background = 'var(--cl-surface)'; }}
        onMouseLeave={e => { if (!isSelected) e.currentTarget.style.background = isSelected ? 'var(--cl-primary-soft)' : ''; }}
      >
        {/* Agent icon */}
        <div className="w-7 h-7 flex items-center justify-center shrink-0 z-10"
          style={{}}>
          <ToolIcon name="Agent" className="w-7 h-7" />
        </div>

        {/* Content */}
        <div className="flex-1 min-w-0">
          <div className="flex justify-between items-start">
            <span className="text-[11px] font-bold font-['Space_Grotesk']" style={{ color: agentColor }}>
              Agent {description ? `· ${description}` : ''}
            </span>
            <span className="text-[9px] font-['Space_Grotesk'] shrink-0 ml-2" style={{ color: 'var(--cl-text-muted)' }}>
              {node.durationMs ? fmtD(node.durationMs) : ''}
            </span>
          </div>
          <p className="text-[10px] truncate mt-0.5" style={{ color: 'var(--cl-text-muted)' }}>{node.label}</p>
          <div className="flex items-center gap-1.5 mt-1">
            {node.isError && (
              <span className="text-[8px] px-1.5 py-0.5 rounded-full font-bold font-['Space_Grotesk']"
                style={{ background: 'color-mix(in srgb, var(--cl-error) 12%, transparent)', color: 'var(--cl-error)' }}>ERR</span>
            )}
            {tokens > 0 && (
              <span className="text-[9px] font-['Space_Grotesk']" style={{ color: 'var(--cl-text-muted)' }}>{fmtT(tokens)} tok</span>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ── Assistant Turn (collapsed / expandable) ─────────────

function AssistantTurn({ turn, isExpanded, onToggle, selectedNodeId, onSelectNode }: {
  turn: Turn;
  isExpanded: boolean;
  onToggle: () => void;
  selectedNodeId: string | null;
  onSelectNode: (id: string) => void;
}) {
  const toolCalls = turn.nodes.filter(n => n.type === 'tool-call' || n.type === 'sub-agent');
  const hasIssue = turn.hasError || turn.hasStuck || turn.hasCompression;

  return (
    <div className="relative">
      {/* Collapsed summary row */}
      <div
        className="flex items-start gap-3 py-2.5 px-4 cursor-pointer transition-colors"
        style={{
          borderLeft: isExpanded ? '3px solid var(--cl-primary)' : hasIssue ? '3px solid var(--cl-error)' : '3px solid transparent',
          background: isExpanded ? 'var(--cl-primary-soft)' : undefined,
        }}
        onClick={onToggle}
        onMouseEnter={e => { if (!isExpanded) e.currentTarget.style.background = 'var(--cl-surface)'; }}
        onMouseLeave={e => { if (!isExpanded) e.currentTarget.style.background = isExpanded ? 'var(--cl-primary-soft)' : ''; }}
      >
        {/* Connecting line */}
        <div className="absolute w-0.5 rounded-full" style={{ background: 'var(--cl-border-ghost)', left: '31px', top: '40px', bottom: 0 }} />

        {/* Icon: show first tool icon or robot */}
        <div className="w-10 h-10 flex items-center justify-center shrink-0 z-10">
          {toolCalls.length > 0 && toolCalls[0].toolName ? (
            <ToolIcon name={toolCalls[0].toolName} className="w-9 h-9" />
          ) : (
            <ClawdIcon icon={clawdIcons.subAgent} className="w-9 h-9" />
          )}
        </div>

        {/* Summary content */}
        <div className="flex-1 min-w-0 pt-0.5">
          <div className="flex justify-between items-start">
            <div className="flex items-center gap-1.5 min-w-0">
              {/* Tool chain icons */}
              <div className="flex items-center gap-0.5 shrink-0">
                {toolCalls.slice(0, 8).map((n, i) => (
                  <div key={i} className="w-6 h-6 flex items-center justify-center">
                    <ToolIcon name={n.toolName!} className="w-5 h-5" />
                  </div>
                ))}
                {toolCalls.length > 8 && (
                  <span className="text-[9px] font-['Space_Grotesk']" style={{ color: 'var(--cl-text-muted)' }}>+{toolCalls.length - 8}</span>
                )}
              </div>
              <span className="text-[10px] truncate" style={{ color: 'var(--cl-text-muted)' }}>
                {[...new Set(toolCalls.map(n => n.toolName))].join(' → ')}
              </span>
            </div>
            <span className="text-[9px] font-['Space_Grotesk'] shrink-0 ml-2" style={{ color: 'var(--cl-text-muted)' }}>
              {turn.durationMs > 0 ? fmtD(turn.durationMs) : ''}
            </span>
          </div>

          {/* Stats line */}
          <div className="flex items-center gap-2 mt-1.5">
            {turn.hasError && (
              <span className="text-[8px] px-1.5 py-0.5 rounded-full font-bold font-['Space_Grotesk']"
                style={{ background: 'color-mix(in srgb, var(--cl-error) 12%, transparent)', color: 'var(--cl-error)' }}>
                ERR
              </span>
            )}
            {turn.hasStuck && (
              <span className="text-[8px] px-1.5 py-0.5 rounded-full font-bold font-['Space_Grotesk']"
                style={{ background: 'color-mix(in srgb, var(--cl-warning) 12%, transparent)', color: 'var(--cl-warning)' }}>
                STUCK
              </span>
            )}
            {turn.hasCompression && (
              <span className="text-[8px] px-1.5 py-0.5 rounded-full font-bold font-['Space_Grotesk']"
                style={{ background: 'color-mix(in srgb, var(--cl-error) 12%, transparent)', color: 'var(--cl-error)' }}>
                COMPRESS
              </span>
            )}
            {turn.tokens > 0 && (
              <span className="text-[9px] font-['Space_Grotesk']" style={{ color: 'var(--cl-text-muted)' }}>{fmtT(turn.tokens)} tok</span>
            )}
            {turn.cost > 0 && (
              <span className="text-[9px] font-['Space_Grotesk']" style={{ color: 'var(--cl-warning)' }}>{fmtC(turn.cost)}</span>
            )}
            <span className="text-[9px] font-['Space_Grotesk']" style={{ color: 'var(--cl-text-muted)' }}>
              {turn.nodes.length} steps
            </span>

            {/* Expand indicator */}
            <span className="ml-auto text-[10px] transition-transform" style={{ color: 'var(--cl-text-muted)', transform: isExpanded ? 'rotate(90deg)' : '' }}>▶</span>
          </div>
        </div>
      </div>

      {/* Expanded: show each sub-node */}
      {isExpanded && (
        <div style={{ background: 'var(--cl-surface-dim)' }}>
          {turn.nodes.map((node, ni) => {
            if (node.type === 'sub-agent') {
              return (
                <SubAgentBranch
                  key={node.id}
                  node={node}
                  isSelected={node.id === selectedNodeId}
                  onSelect={() => onSelectNode(node.id)}
                  isLast={ni === turn.nodes.length - 1}
                />
              );
            }
            return (
              <SubNodeRow
                key={node.id}
                node={node}
                isSelected={node.id === selectedNodeId}
                onSelect={() => onSelectNode(node.id)}
              />
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── User Turn ───────────────────────────────────────────

function UserTurn({ node, isSelected, onSelect }: { node: FlowNode; isSelected: boolean; onSelect: () => void }) {
  return (
    <div
      data-node-id={node.id}
      className="relative flex items-start gap-3 py-3 px-4 cursor-pointer transition-colors"
      style={{
        borderLeft: isSelected ? '3px solid var(--cl-primary)' : '3px solid transparent',
        background: isSelected ? 'var(--cl-primary-soft)' : undefined,
      }}
      onClick={onSelect}
      onMouseEnter={e => { if (!isSelected) e.currentTarget.style.background = 'var(--cl-surface)'; }}
      onMouseLeave={e => { if (!isSelected) e.currentTarget.style.background = isSelected ? 'var(--cl-primary-soft)' : ''; }}
    >
      {/* Connecting line */}
      <div className="absolute w-0.5 rounded-full" style={{ background: 'var(--cl-border-ghost)', left: '31px', top: '44px', bottom: 0 }} />

      {/* User avatar */}
      <div className="w-10 h-10 flex items-center justify-center shrink-0 z-10">
        <ClawdIcon icon={clawdIcons.userInput} className="w-10 h-10" />
      </div>

      {/* Content */}
      <div className="flex-1 min-w-0 pt-1">
        <p className="text-[10px] font-bold font-['Space_Grotesk'] uppercase tracking-wider mb-1" style={{ color: 'var(--cl-text-muted)' }}>
          User Prompt
        </p>
        <p className="text-sm font-medium leading-relaxed" style={{ color: 'var(--cl-text)' }}>
          {node.detail.length > 200 ? node.detail.slice(0, 200) + '…' : node.detail}
        </p>
        <p className="mt-1.5 text-[10px] font-['Space_Grotesk']" style={{ color: 'var(--cl-text-muted)' }}>
          {node.timestamp.toLocaleTimeString()}
        </p>
      </div>
    </div>
  );
}

// ── Main TimelineView ───────────────────────────────────

interface Props {
  nodes: FlowNode[];
  selectedNodeId: string | null;
  onSelectNode: (id: string | null) => void;
}

export function TimelineView({ nodes, selectedNodeId, onSelectNode }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [expandedTurnIds, setExpandedTurnIds] = useState<Set<string>>(new Set());

  const turns = useMemo(() => groupIntoTurns(nodes), [nodes]);

  // Total duration
  const sorted = useMemo(() => [...nodes].sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime()), [nodes]);
  const totalDurationMs = sorted.length > 1 ? sorted[sorted.length - 1].timestamp.getTime() - sorted[0].timestamp.getTime() : 0;

  // Auto-expand turns with issues
  useEffect(() => {
    const issueIds = new Set(turns.filter(t => t.hasError || t.hasStuck || t.hasCompression).map(t => t.id));
    setExpandedTurnIds(issueIds);
  }, [turns]);

  // Auto-expand & scroll to selected node
  useEffect(() => {
    if (!selectedNodeId) return;
    // Find turn containing the node and expand it
    const turn = turns.find(t => t.nodes.some(n => n.id === selectedNodeId));
    if (turn && !expandedTurnIds.has(turn.id)) {
      setExpandedTurnIds(prev => new Set(prev).add(turn.id));
    }
    // Scroll after a tick (to allow expand to render)
    requestAnimationFrame(() => {
      const el = document.querySelector(`[data-node-id="${selectedNodeId}"]`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    });
  }, [selectedNodeId]);

  const toggleTurn = useCallback((id: string) => {
    setExpandedTurnIds(prev => {
      const next = new Set(prev);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }, []);

  return (
    <div ref={containerRef} className="h-full flex flex-col overflow-hidden" style={{ background: 'var(--cl-surface-dim)', borderRight: '1px solid var(--cl-border-ghost)' }}>
      {/* Header */}
      <div className="px-4 py-3 flex justify-between items-center shrink-0" style={{ borderBottom: '1px solid var(--cl-border-ghost)' }}>
        <span className="text-[10px] font-['Space_Grotesk'] font-bold uppercase tracking-widest" style={{ color: 'var(--cl-text-muted)' }}>
          Execution Timeline
        </span>
        <div className="flex items-center gap-2">
          {totalDurationMs > 0 && (
            <span className="px-2.5 py-1 rounded-full text-[10px] font-bold font-['Space_Grotesk']"
              style={{ background: 'var(--cl-surface)', border: '1px solid var(--cl-border-ghost)', color: 'var(--cl-text-secondary)' }}>
              {fmtD(totalDurationMs)} total
            </span>
          )}
          <span className="px-2.5 py-1 rounded-full text-[10px] font-bold font-['Space_Grotesk']"
            style={{ background: 'var(--cl-primary-soft)', color: 'var(--cl-primary)' }}>
            {turns.length} turns
          </span>
        </div>
      </div>

      {/* Expand/Collapse controls */}
      <div className="px-4 py-1.5 flex gap-2 shrink-0" style={{ borderBottom: '1px solid var(--cl-border-ghost)' }}>
        <button
          onClick={() => setExpandedTurnIds(new Set(turns.map(t => t.id)))}
          className="text-[9px] font-['Space_Grotesk'] font-bold uppercase px-2 py-0.5 rounded-full transition-colors"
          style={{ background: 'var(--cl-surface)', border: '1px solid var(--cl-border-ghost)', color: 'var(--cl-text-muted)' }}>
          Expand All
        </button>
        <button
          onClick={() => setExpandedTurnIds(new Set())}
          className="text-[9px] font-['Space_Grotesk'] font-bold uppercase px-2 py-0.5 rounded-full transition-colors"
          style={{ background: 'var(--cl-surface)', border: '1px solid var(--cl-border-ghost)', color: 'var(--cl-text-muted)' }}>
          Collapse All
        </button>
      </div>

      {/* Timeline */}
      <div className="flex-1 overflow-y-auto py-1">
        {turns.map((turn, i) => {
          const isLast = i === turns.length - 1;

          if (turn.type === 'user') {
            return (
              <UserTurn
                key={turn.id}
                node={turn.nodes[0]}
                isSelected={selectedNodeId === turn.nodes[0].id}
                onSelect={() => onSelectNode(turn.nodes[0].id)}
              />
            );
          }

          return (
            <AssistantTurn
              key={turn.id}
              turn={turn}
              isExpanded={expandedTurnIds.has(turn.id)}
              onToggle={() => toggleTurn(turn.id)}
              selectedNodeId={selectedNodeId}
              onSelectNode={onSelectNode}
            />
          );
        })}

        {/* End marker */}
        <div className="flex items-center gap-3 px-4 py-3">
          <div className="w-8 h-8 rounded-full flex items-center justify-center"
            style={{ background: 'color-mix(in srgb, var(--cl-tertiary) 15%, transparent)' }}>
            <span className="text-sm">✓</span>
          </div>
          <span className="text-[10px] font-['Space_Grotesk'] font-bold uppercase" style={{ color: 'var(--cl-text-muted)' }}>End</span>
        </div>
      </div>
    </div>
  );
}
