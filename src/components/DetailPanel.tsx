import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { oneDark } from 'react-syntax-highlighter/dist/esm/styles/prism';
import type { FlowNode, TokenAnalysis } from '../types';
import { ToolIcon, ClawdIcon, clawdIcons, getToolColor } from './ToolIcons';
import { JsonVisualizer } from './JsonVisualizer';

// ── helpers ──────────────────────────────────────────────

function fmtT(n: number) { return n >= 1e6 ? `${(n/1e6).toFixed(1)}M` : n >= 1000 ? `${(n/1000).toFixed(1)}k` : String(n); }
function fmtD(ms: number) { if (ms < 1000) return `${ms}ms`; const s = ms/1000; return s < 60 ? `${s.toFixed(1)}s` : `${Math.floor(s/60)}m${Math.floor(s%60)}s`; }
function fmtC(usd: number) { return usd < 0.01 ? `$${usd.toFixed(4)}` : usd < 1 ? `$${usd.toFixed(3)}` : `$${usd.toFixed(2)}`; }

function isJSON(s: string) { const t = s.trim(); return (t[0] === '{' || t[0] === '[') && (t[t.length-1] === '}' || t[t.length-1] === ']'); }

function extractTextFromBlocks(s: string): string | null {
  try {
    const arr = JSON.parse(s);
    if (!Array.isArray(arr)) return null;
    const texts = arr.filter((b: any) => b.type === 'text' && typeof b.text === 'string').map((b: any) => b.text);
    return texts.length > 0 ? texts.join('\n\n') : null;
  } catch { return null; }
}

// ── Markdown renderer ──────────────────────────────────

const mdComponents = {
  code({ className, children, ...props }: any) {
    const m = /language-(\w+)/.exec(className || '');
    const code = String(children).replace(/\n$/, '');
    return m
      ? <SyntaxHighlighter language={m[1]} style={oneDark} customStyle={{ background: 'var(--cl-surface-dim)', borderRadius: '8px', fontSize: '12px', margin: '8px 0' }}>{code}</SyntaxHighlighter>
      : <code className={className} style={{ color: 'var(--cl-secondary)', background: 'var(--cl-surface-dim)', padding: '1px 4px', borderRadius: '4px', fontSize: '12px' }} {...props}>{children}</code>;
  },
};

function MarkdownContent({ text }: { text: string }) {
  return (
    <div className="prose prose-sm max-w-none text-[13px] leading-relaxed" style={{ color: 'var(--cl-text-secondary)' }}>
      <ReactMarkdown remarkPlugins={[remarkGfm]} components={mdComponents}>{text}</ReactMarkdown>
    </div>
  );
}

// ── Stats card ──────────────────────────────────────────

function StatCard({ label, value, accent }: { label: string; value: string; accent?: string }) {
  return (
    <div className="p-3 rounded-xl" style={{ background: 'var(--cl-surface-dim)', border: '1px solid var(--cl-border-ghost)' }}>
      <span className="block text-[9px] font-['Space_Grotesk'] font-bold uppercase tracking-wider mb-1" style={{ color: 'var(--cl-text-muted)' }}>{label}</span>
      <span className="font-bold text-sm font-['Manrope']" style={{ color: accent || 'var(--cl-text)' }}>{value}</span>
    </div>
  );
}

// ── Agent input preview ────────────────────────────────

function AgentPreview({ json }: { json: string }) {
  let parsed: any;
  try { parsed = JSON.parse(json); } catch { return <JsonVisualizer data={json} />; }
  if (!parsed || (!parsed.prompt && !parsed.description)) return <JsonVisualizer data={json} />;

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 flex-wrap">
        {parsed.subagent_type && (
          <span className="text-[11px] font-bold px-2.5 py-1 rounded-full font-['Space_Grotesk']"
            style={{ background: 'var(--cl-primary-soft)', color: 'var(--cl-primary)' }}>
            {parsed.subagent_type}
          </span>
        )}
        {parsed.description && (
          <span className="text-sm font-medium" style={{ color: 'var(--cl-text-secondary)' }}>{parsed.description}</span>
        )}
      </div>
      {parsed.prompt && (
        <div className="rounded-xl p-4" style={{ background: 'var(--cl-surface-dim)', border: '1px solid var(--cl-border-ghost)' }}>
          <div className="text-[9px] font-['Space_Grotesk'] font-bold uppercase tracking-wider mb-2" style={{ color: 'var(--cl-text-muted)' }}>Prompt</div>
          <MarkdownContent text={parsed.prompt} />
        </div>
      )}
    </div>
  );
}

// ── Overview (no node selected) ─────────────────────────

function Overview({ analysis, nodeCount }: { analysis: TokenAnalysis | null; nodeCount: number }) {
  return (
    <div className="p-8 space-y-6">
      <div>
        <h3 className="text-lg font-bold font-['Manrope']" style={{ color: 'var(--cl-text)' }}>Session Overview</h3>
        <p className="text-sm mt-1" style={{ color: 'var(--cl-text-muted)' }}>Select a step from the timeline to inspect details</p>
      </div>

      {analysis && (
        <>
          <div className="grid grid-cols-4 gap-3">
            <StatCard label="Total Steps" value={String(nodeCount)} />
            <StatCard label="Total Cost" value={fmtC(analysis.totalCost)} accent="var(--cl-warning)" />
            <StatCard label="Duration" value={fmtD(analysis.totalDurationMs)} accent="var(--cl-tertiary)" />
            <StatCard label="Cache Hit" value={`${(analysis.cacheHitRatio * 100).toFixed(0)}%`} accent="var(--cl-secondary)" />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <StatCard label="Input Tokens" value={fmtT(analysis.total.input_tokens)} accent="var(--cl-secondary)" />
            <StatCard label="Output Tokens" value={fmtT(analysis.total.output_tokens)} accent="var(--cl-tertiary)" />
            <StatCard label="Compressions" value={String(analysis.compressionCount)} accent={analysis.compressionCount > 0 ? 'var(--cl-error)' : undefined} />
          </div>
        </>
      )}
    </div>
  );
}

// ── Main DetailPanel ────────────────────────────────────

interface Props {
  node: FlowNode | null;
  analysis: TokenAnalysis | null;
  nodeCount: number;
}

export function DetailPanel({ node, analysis, nodeCount }: Props) {
  if (!node) {
    return (
      <div className="h-full overflow-y-auto" style={{ background: 'var(--cl-bg)' }}>
        <Overview analysis={analysis} nodeCount={nodeCount} />
      </div>
    );
  }

  const toolColor = node.toolName ? getToolColor(node.toolName) : null;
  const tokens = node.tokens ? (node.tokens.input_tokens || 0) + (node.tokens.output_tokens || 0) : 0;
  const isToolCall = node.type === 'tool-call' || node.type === 'sub-agent';
  const statusColor = node.isError ? 'var(--cl-error)' : node.isStuck ? 'var(--cl-warning)' : 'var(--cl-tertiary)';
  const statusLabel = node.isError ? 'ERROR' : node.isStuck ? 'STUCK' : 'SUCCESS';

  return (
    <div className="h-full overflow-y-auto" style={{ background: 'var(--cl-bg)' }}>
      {/* Header */}
      <div className="p-4 flex justify-between items-center" style={{ borderBottom: '1px solid var(--cl-border-ghost)', background: 'var(--cl-surface)' }}>
        <div className="flex items-center gap-3">
          {node.toolName ? (
            <ToolIcon name={node.toolName} className="w-10 h-10" />
          ) : (
            <ClawdIcon
              icon={node.type === 'thinking' ? clawdIcons.thinking : node.type === 'user-input' ? clawdIcons.userInput : clawdIcons.textResponse}
              className="w-10 h-10"
            />
          )}
          <div>
            <h3 className="font-bold text-sm font-['Manrope']" style={{ color: 'var(--cl-text)' }}>
              Step Inspection: {node.toolName || (node.type === 'thinking' ? 'Thinking' : node.type === 'user-input' ? 'User Input' : 'Response')}
            </h3>
            <span className="text-[10px] font-['Space_Grotesk']" style={{ color: 'var(--cl-text-muted)' }}>
              {node.timestamp.toLocaleTimeString()}
            </span>
          </div>
        </div>
      </div>

      <div className="p-6 space-y-6">
        {/* Stats grid */}
        <div className="grid grid-cols-4 gap-3">
          <StatCard label="Status" value={statusLabel} accent={statusColor} />
          <StatCard label="Latency" value={node.durationMs ? fmtD(node.durationMs) : '—'} accent="var(--cl-text)" />
          <StatCard label="Model" value={node.model || '—'} />
          <StatCard label="Tokens" value={tokens > 0 ? fmtT(tokens) : '—'} accent="var(--cl-primary)" />
        </div>

        {/* Token breakdown */}
        {node.tokens && (
          <div className="grid grid-cols-4 gap-3">
            <StatCard label="Input" value={fmtT(node.tokens.input_tokens)} accent="var(--cl-secondary)" />
            <StatCard label="Output" value={fmtT(node.tokens.output_tokens)} accent="var(--cl-tertiary)" />
            <StatCard label="Cache Read" value={fmtT(node.tokens.cache_read_input_tokens || 0)} accent="var(--cl-secondary)" />
            <StatCard label="Cost" value={node.cost ? fmtC(node.cost) : '—'} accent="var(--cl-warning)" />
          </div>
        )}

        {/* Content section */}
        {/* User input */}
        {node.type === 'user-input' && (
          <Section title="User Message">
            <MarkdownContent text={node.detail} />
          </Section>
        )}

        {/* Thinking */}
        {node.type === 'thinking' && (
          <Section title="Thinking">
            <MarkdownContent text={node.detail} />
          </Section>
        )}

        {/* Text response */}
        {node.type === 'text-response' && (
          <Section title="Response">
            <MarkdownContent text={node.detail} />
          </Section>
        )}

        {/* Sub-agent */}
        {node.type === 'sub-agent' && (
          <Section title="Agent Configuration">
            <AgentPreview json={node.detail} />
          </Section>
        )}

        {/* Tool call input */}
        {node.type === 'tool-call' && (
          <Section title="Request Payload">
            {isJSON(node.detail) ? (
              <JsonVisualizer data={node.detail} />
            ) : (
              <pre className="text-xs font-mono whitespace-pre-wrap" style={{ color: 'var(--cl-text-secondary)' }}>{node.detail}</pre>
            )}
          </Section>
        )}

        {/* Tool result */}
        {node.toolResult != null && (
          <Section title={node.toolResultError ? 'Error' : 'Result'} error={node.toolResultError}>
            <ToolResultContent content={node.toolResult} isError={node.toolResultError} />
          </Section>
        )}

        {/* Context size */}
        {node.contextSize && node.contextSize > 0 && (
          <div className="p-4 rounded-xl" style={{ background: 'var(--cl-surface-dim)', border: '1px solid var(--cl-border-ghost)' }}>
            <div className="flex items-center justify-between mb-2">
              <span className="text-[9px] font-['Space_Grotesk'] font-bold uppercase tracking-wider" style={{ color: 'var(--cl-text-muted)' }}>Context Window</span>
              <span className="text-xs font-['Space_Grotesk'] font-bold" style={{ color: 'var(--cl-primary)' }}>{fmtT(node.contextSize)} / 200k</span>
            </div>
            <div className="h-2 rounded-full overflow-hidden" style={{ background: 'var(--cl-border)' }}>
              <div
                className="h-full rounded-full transition-all"
                style={{
                  width: `${Math.min(100, (node.contextSize / 200000) * 100)}%`,
                  background: (node.contextSize / 200000) * 100 >= 90 ? 'var(--cl-error)' : (node.contextSize / 200000) * 100 >= 70 ? 'var(--cl-warning)' : 'var(--cl-tertiary)',
                }}
              />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ── Section wrapper ─────────────────────────────────────

function Section({ title, error, children }: { title: string; error?: boolean; children: React.ReactNode }) {
  return (
    <div className="rounded-xl overflow-hidden" style={{
      background: 'var(--cl-surface)',
      border: error ? '1px solid var(--cl-error)' : '1px solid var(--cl-border-ghost)',
      boxShadow: 'var(--cl-shadow)',
    }}>
      <div className="flex items-center justify-between px-4 py-2.5" style={{ borderBottom: '1px solid var(--cl-border-ghost)' }}>
        <span className="text-[10px] font-['Space_Grotesk'] font-bold uppercase tracking-wider"
          style={{ color: error ? 'var(--cl-error)' : 'var(--cl-text-muted)' }}>
          {title}
        </span>
      </div>
      <div className="p-4 overflow-auto max-h-[500px]">
        {children}
      </div>
    </div>
  );
}

// ── Tool result content ─────────────────────────────────

function ToolResultContent({ content, isError }: { content: string; isError?: boolean }) {
  // Try to extract text from content blocks
  const extracted = extractTextFromBlocks(content);
  if (extracted) return <MarkdownContent text={extracted} />;

  // Try as JSON
  if (isJSON(content)) {
    return <JsonVisualizer data={content} />;
  }

  // Plain text
  return (
    <pre className="text-xs font-mono whitespace-pre-wrap leading-relaxed"
      style={{ color: isError ? 'var(--cl-error)' : 'var(--cl-text-secondary)' }}>
      {content.slice(0, 5000)}
    </pre>
  );
}
