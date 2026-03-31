import { useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { Prism as SyntaxHighlighter } from 'react-syntax-highlighter';
import { oneDark } from 'react-syntax-highlighter/dist/esm/styles/prism';
import type { FlowNode } from '../types';
import { ToolIcon } from './ToolIcons';

interface Props {
  node: FlowNode;
  onClose: () => void;
}

const TYPE_LABELS: Record<string, { label: string; color: string }> = {
  'user-input':    { label: 'User Input', color: 'text-blue-400' },
  'thinking':      { label: 'Thinking', color: 'text-gray-400' },
  'tool-call':     { label: 'Tool Call', color: 'text-amber-400' },
  'tool-result':   { label: 'Tool Result', color: 'text-green-400' },
  'text-response': { label: 'Text Response', color: 'text-gray-300' },
  'sub-agent':     { label: 'Sub-Agent', color: 'text-purple-400' },
};

function fmtDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(1)}s`;
  const m = Math.floor(s / 60);
  return `${m}m${Math.floor(s % 60)}s`;
}

function fmtCost(usd: number): string {
  if (usd < 0.01) return `$${usd.toFixed(4)}`;
  if (usd < 1) return `$${usd.toFixed(3)}`;
  return `$${usd.toFixed(2)}`;
}

function fmtTokens(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}k`;
  return String(n);
}

// Try to detect if content is JSON
function isJSON(s: string): boolean {
  const t = s.trim();
  return (t.startsWith('{') || t.startsWith('[')) && (t.endsWith('}') || t.endsWith(']'));
}

// Pretty-print JSON
function tryFormatJSON(s: string): string | null {
  try {
    return JSON.stringify(JSON.parse(s), null, 2);
  } catch {
    return null;
  }
}

function ContentRenderer({ content, type }: { content: string; type: string }) {
  // Tool call input: always JSON
  if (type === 'tool-call' && isJSON(content)) {
    const formatted = tryFormatJSON(content);
    if (formatted) {
      return (
        <SyntaxHighlighter language="json" style={oneDark} customStyle={{ background: 'transparent', margin: 0, padding: '12px', fontSize: '12px', borderRadius: '8px' }}>
          {formatted}
        </SyntaxHighlighter>
      );
    }
  }

  // Tool result that looks like JSON
  if (type === 'tool-result' && isJSON(content)) {
    const formatted = tryFormatJSON(content);
    if (formatted) {
      return (
        <SyntaxHighlighter language="json" style={oneDark} customStyle={{ background: 'transparent', margin: 0, padding: '12px', fontSize: '12px', borderRadius: '8px' }}>
          {formatted}
        </SyntaxHighlighter>
      );
    }
  }

  // Text responses / thinking: render as Markdown
  if (type === 'text-response' || type === 'thinking' || type === 'user-input') {
    return (
      <div className="prose prose-sm prose-invert max-w-none prose-pre:bg-transparent prose-pre:p-0 prose-code:text-purple-300 prose-code:bg-gray-800 prose-code:px-1 prose-code:py-0.5 prose-code:rounded prose-code:text-xs prose-headings:text-gray-200 prose-p:text-gray-300 prose-a:text-blue-400 prose-li:text-gray-300 prose-strong:text-gray-200">
        <ReactMarkdown
          remarkPlugins={[remarkGfm]}
          components={{
            code({ className, children, ...props }) {
              const match = /language-(\w+)/.exec(className || '');
              const code = String(children).replace(/\n$/, '');
              if (match) {
                return (
                  <SyntaxHighlighter language={match[1]} style={oneDark} customStyle={{ background: '#1a1b26', borderRadius: '8px', fontSize: '12px', margin: '8px 0' }}>
                    {code}
                  </SyntaxHighlighter>
                );
              }
              return <code className={className} {...props}>{children}</code>;
            },
          }}
        >
          {content}
        </ReactMarkdown>
      </div>
    );
  }

  // Fallback: plain text with basic formatting
  return (
    <pre className="text-xs text-gray-300 whitespace-pre-wrap break-words leading-relaxed">
      {content}
    </pre>
  );
}

export function NodeDetail({ node, onClose }: Props) {
  const [showRaw, setShowRaw] = useState(false);
  const totalTokens = node.tokens ? (node.tokens.input_tokens || 0) + (node.tokens.output_tokens || 0) : 0;
  const typeInfo = TYPE_LABELS[node.type] || { label: node.type, color: 'text-gray-400' };

  return (
    <div className="h-full flex flex-col bg-gray-900/95 backdrop-blur-sm border-l border-gray-700/50">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-gray-700/50 bg-gray-800/30">
        <div className="flex items-center gap-2">
          {node.toolName && <ToolIcon name={node.toolName} className="w-5 h-5" />}
          <h3 className={`text-sm font-semibold ${typeInfo.color}`}>{typeInfo.label}</h3>
          {node.toolName && <span className="text-xs text-gray-400 font-mono">{node.toolName}</span>}
        </div>
        <button onClick={onClose} className="text-gray-500 hover:text-white transition-colors w-6 h-6 flex items-center justify-center rounded hover:bg-gray-700">&times;</button>
      </div>

      <div className="flex-1 overflow-y-auto">
        {/* Stats grid */}
        <div className="grid grid-cols-3 gap-px bg-gray-700/30 border-b border-gray-700/50">
          {node.model && (
            <div className="bg-gray-800/50 px-3 py-2">
              <div className="text-[9px] uppercase text-gray-500 tracking-wider">Model</div>
              <div className="text-xs text-gray-300 font-mono truncate">{node.model}</div>
            </div>
          )}
          <div className="bg-gray-800/50 px-3 py-2">
            <div className="text-[9px] uppercase text-gray-500 tracking-wider">Time</div>
            <div className="text-xs text-gray-300">{node.timestamp.toLocaleTimeString()}</div>
          </div>
          {(node.durationMs ?? 0) > 0 && (
            <div className="bg-gray-800/50 px-3 py-2">
              <div className="text-[9px] uppercase text-gray-500 tracking-wider">Duration</div>
              <div className="text-xs text-teal-400 font-mono">{fmtDuration(node.durationMs!)}</div>
            </div>
          )}
          {(node.cost ?? 0) > 0 && (
            <div className="bg-gray-800/50 px-3 py-2">
              <div className="text-[9px] uppercase text-gray-500 tracking-wider">Cost</div>
              <div className="text-xs text-orange-400 font-mono">{fmtCost(node.cost!)}</div>
            </div>
          )}
        </div>

        {/* Token breakdown */}
        {node.tokens && (
          <div className="px-4 py-3 border-b border-gray-700/50">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-1.5">
                <div className="w-2 h-2 rounded-full bg-blue-500" />
                <span className="text-[10px] text-gray-500">IN</span>
                <span className="text-xs font-mono text-blue-400">{fmtTokens(node.tokens.input_tokens)}</span>
              </div>
              <div className="flex items-center gap-1.5">
                <div className="w-2 h-2 rounded-full bg-green-500" />
                <span className="text-[10px] text-gray-500">OUT</span>
                <span className="text-xs font-mono text-green-400">{fmtTokens(node.tokens.output_tokens)}</span>
              </div>
              {(node.tokens.cache_read_input_tokens ?? 0) > 0 && (
                <div className="flex items-center gap-1.5">
                  <div className="w-2 h-2 rounded-full bg-cyan-500" />
                  <span className="text-[10px] text-gray-500">CACHE</span>
                  <span className="text-xs font-mono text-cyan-400">{fmtTokens(node.tokens.cache_read_input_tokens!)}</span>
                </div>
              )}
              <span className="text-[10px] text-gray-600 ml-auto">= {fmtTokens(totalTokens)}</span>
            </div>
          </div>
        )}

        {/* Context window */}
        {(node.contextSize ?? 0) > 0 && (
          <div className={`px-4 py-2 border-b ${node.isCompression ? 'bg-red-950/30 border-red-800/30' : 'border-gray-700/50'}`}>
            <div className="flex items-center gap-2">
              <span className="text-[9px] uppercase text-gray-500 tracking-wider">Context</span>
              <span className={`text-xs font-mono ${node.isCompression ? 'text-red-400' : 'text-teal-400'}`}>
                {fmtTokens(node.contextSize!)}
              </span>
              {node.isCompression && (
                <span className="text-[9px] bg-red-600/30 text-red-300 px-1.5 py-0.5 rounded">Compressed</span>
              )}
            </div>
          </div>
        )}

        {/* Status badges */}
        {(node.isError || node.isStuck) && (
          <div className="px-4 py-2 flex gap-2 border-b border-gray-700/50">
            {node.isError && (
              <span className="text-[10px] bg-red-600/20 text-red-400 border border-red-600/30 px-2 py-0.5 rounded-full">Error</span>
            )}
            {node.isStuck && (
              <span className="text-[10px] bg-yellow-600/20 text-yellow-400 border border-yellow-600/30 px-2 py-0.5 rounded-full">Stuck Pattern</span>
            )}
          </div>
        )}

        {/* Content */}
        <div className="px-4 py-3">
          <div className="flex items-center justify-between mb-2">
            <span className="text-[9px] uppercase text-gray-500 tracking-wider">Content</span>
            <button
              onClick={() => setShowRaw(r => !r)}
              className={`text-[10px] px-2 py-0.5 rounded transition-colors ${showRaw ? 'bg-gray-700 text-gray-300' : 'bg-gray-800 text-gray-500 hover:text-gray-300'}`}
            >
              {showRaw ? 'Rendered' : 'Raw'}
            </button>
          </div>
          <div className="bg-gray-800/50 rounded-lg overflow-auto max-h-[500px]">
            {showRaw ? (
              <pre className="text-xs text-gray-400 whitespace-pre-wrap break-words p-3 font-mono">{node.detail}</pre>
            ) : (
              <div className="p-3">
                <ContentRenderer content={node.detail} type={node.type} />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
