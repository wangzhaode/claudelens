import { useState } from 'react';

// Visual JSON renderer inspired by stitch design
// Keys in primary color, strings in secondary, numbers bold, nested with border-l

function JsonValue({ data, depth = 0 }: { data: any; depth?: number }) {
  if (data === null || data === undefined) {
    return <span style={{ color: 'var(--cl-text-muted)', fontStyle: 'italic' }}>null</span>;
  }

  if (typeof data === 'string') {
    // Long strings get wrapped
    if (data.length > 120) {
      return (
        <span className="text-xs leading-relaxed" style={{ color: 'var(--cl-secondary)' }}>
          "{data}"
        </span>
      );
    }
    return <span style={{ color: 'var(--cl-secondary)' }}>"{data}"</span>;
  }

  if (typeof data === 'number') {
    return <span className="font-bold" style={{ color: 'var(--cl-primary)' }}>{data}</span>;
  }

  if (typeof data === 'boolean') {
    return <span className="font-bold" style={{ color: 'var(--cl-warning)' }}>{String(data)}</span>;
  }

  if (Array.isArray(data)) {
    return <JsonArray items={data} depth={depth} />;
  }

  if (typeof data === 'object') {
    return <JsonObject obj={data} depth={depth} />;
  }

  return <span style={{ color: 'var(--cl-text-secondary)' }}>{String(data)}</span>;
}

function JsonArray({ items, depth }: { items: any[]; depth: number }) {
  const [collapsed, setCollapsed] = useState(depth > 2);

  if (items.length === 0) {
    return <span style={{ color: 'var(--cl-text-muted)' }}>[]</span>;
  }

  // Simple primitive arrays can be shown inline
  if (items.every(i => typeof i !== 'object' || i === null) && items.length <= 5) {
    return (
      <span>
        <span style={{ color: 'var(--cl-text-muted)' }}>[</span>
        {items.map((item, i) => (
          <span key={i}>
            {i > 0 && <span style={{ color: 'var(--cl-text-muted)' }}>, </span>}
            <JsonValue data={item} depth={depth + 1} />
          </span>
        ))}
        <span style={{ color: 'var(--cl-text-muted)' }}>]</span>
      </span>
    );
  }

  if (collapsed) {
    return (
      <button
        onClick={() => setCollapsed(false)}
        className="text-xs transition-colors"
        style={{ color: 'var(--cl-text-muted)' }}
      >
        [{items.length} items] ▸
      </button>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      <button onClick={() => setCollapsed(true)} className="text-left" style={{ color: 'var(--cl-text-muted)' }}>
        <span className="text-[10px]">▾</span>
      </button>
      <div className="pl-4 flex flex-col gap-1" style={{ borderLeft: '2px solid var(--cl-border-ghost)' }}>
        {items.map((item, i) => (
          <div key={i} className="flex gap-2">
            <span className="text-[10px] w-4 text-right shrink-0" style={{ color: 'var(--cl-text-muted)' }}>{i}</span>
            <JsonValue data={item} depth={depth + 1} />
          </div>
        ))}
      </div>
    </div>
  );
}

function JsonObject({ obj, depth }: { obj: Record<string, any>; depth: number }) {
  const [collapsed, setCollapsed] = useState(depth > 2);
  const keys = Object.keys(obj);

  if (keys.length === 0) {
    return <span style={{ color: 'var(--cl-text-muted)' }}>{'{}'}</span>;
  }

  if (collapsed) {
    return (
      <button
        onClick={() => setCollapsed(false)}
        className="text-xs transition-colors"
        style={{ color: 'var(--cl-text-muted)' }}
      >
        {'{'}...{keys.length} keys{'}'} ▸
      </button>
    );
  }

  // Max key length for alignment
  const maxKeyLen = Math.min(20, Math.max(...keys.map(k => k.length)));

  return (
    <div className="flex flex-col gap-1.5">
      {depth > 0 && (
        <button onClick={() => setCollapsed(true)} className="text-left" style={{ color: 'var(--cl-text-muted)' }}>
          <span className="text-[10px]">▾</span>
        </button>
      )}
      {keys.map(key => {
        const value = obj[key];
        const isComplex = typeof value === 'object' && value !== null;

        return (
          <div key={key} className="group flex gap-3">
            <span
              className="shrink-0 font-['Space_Grotesk'] text-xs font-medium transition-colors"
              style={{
                color: 'var(--cl-primary)',
                width: `${maxKeyLen}ch`,
                minWidth: `${Math.min(maxKeyLen, 12)}ch`,
              }}
            >
              {key}
            </span>
            <span style={{ color: 'var(--cl-text-muted)', opacity: 0.4 }} className="select-none shrink-0">:</span>
            {isComplex ? (
              <div className="flex-1 min-w-0 pl-2" style={{ borderLeft: '2px solid var(--cl-border-ghost)' }}>
                <JsonValue data={value} depth={depth + 1} />
              </div>
            ) : (
              <div className="flex-1 min-w-0 text-xs font-mono">
                <JsonValue data={value} depth={depth + 1} />
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

interface Props {
  data: string; // JSON string
}

export function JsonVisualizer({ data }: Props) {
  const [mode, setMode] = useState<'visual' | 'raw'>('visual');

  let parsed: any;
  try {
    parsed = JSON.parse(data);
  } catch {
    // Not valid JSON, just show as text
    return <pre className="text-xs font-mono whitespace-pre-wrap" style={{ color: 'var(--cl-text-secondary)' }}>{data}</pre>;
  }

  return (
    <div>
      {/* Visual/RAW toggle */}
      <div className="flex items-center justify-between mb-3">
        <div className="flex gap-1 p-0.5 rounded-lg" style={{ background: 'var(--cl-surface-dim)' }}>
          <button
            onClick={() => setMode('visual')}
            className="px-3 py-1 text-[10px] font-bold font-['Space_Grotesk'] uppercase tracking-wider rounded-md transition-all"
            style={{
              background: mode === 'visual' ? 'var(--cl-primary)' : 'transparent',
              color: mode === 'visual' ? '#fff' : 'var(--cl-text-muted)',
            }}
          >
            Visual
          </button>
          <button
            onClick={() => setMode('raw')}
            className="px-3 py-1 text-[10px] font-bold font-['Space_Grotesk'] uppercase tracking-wider rounded-md transition-all"
            style={{
              background: mode === 'raw' ? 'var(--cl-primary)' : 'transparent',
              color: mode === 'raw' ? '#fff' : 'var(--cl-text-muted)',
            }}
          >
            RAW
          </button>
        </div>
        <div className="flex items-center gap-2" style={{ color: 'var(--cl-text-muted)' }}>
          <span className="text-[10px] font-['Space_Grotesk'] uppercase tracking-wider">JSON</span>
        </div>
      </div>

      {/* Content */}
      {mode === 'visual' ? (
        <div className="text-xs font-mono leading-relaxed">
          <JsonValue data={parsed} depth={0} />
        </div>
      ) : (
        <pre className="text-xs font-mono leading-relaxed whitespace-pre-wrap overflow-auto max-h-[400px]" style={{ color: 'var(--cl-text-secondary)' }}>
          {JSON.stringify(parsed, null, 2)}
        </pre>
      )}
    </div>
  );
}
