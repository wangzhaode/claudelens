import type { TokenAnalysis } from '../types';

interface Props {
  analysis: TokenAnalysis;
  nodeCount: number;
  errorCount: number;
  stuckCount: number;
}

function Stat({ label, value, color }: { label: string; value: string; color: string }) {
  return (
    <div className="flex flex-col items-center px-4">
      <span
        style={{ color, fontFamily: "'Manrope', sans-serif" }}
        className="text-lg font-bold"
      >
        {value}
      </span>
      <span
        className="cl-label"
        style={{
          color: 'var(--cl-text-muted)',
          fontFamily: "'Space Grotesk', monospace",
          fontSize: '10px',
          textTransform: 'uppercase',
          letterSpacing: '0.08em',
        }}
      >
        {label}
      </span>
    </div>
  );
}

function fmtDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(1)}s`;
  const m = Math.floor(s / 60);
  const rs = Math.floor(s % 60);
  if (m < 60) return `${m}m${rs}s`;
  const h = Math.floor(m / 60);
  const rm = m % 60;
  return `${h}h${rm}m`;
}

function fmtCost(usd: number): string {
  if (usd < 0.01) return `$${usd.toFixed(4)}`;
  if (usd < 1) return `$${usd.toFixed(3)}`;
  return `$${usd.toFixed(2)}`;
}

export function TokenSummary({ analysis, nodeCount, errorCount, stuckCount }: Props) {
  const total = analysis.total.input_tokens + analysis.total.output_tokens;
  const fmt = (n: number) => n > 1000 ? `${(n / 1000).toFixed(1)}k` : String(n);

  return (
    <div
      className="flex items-center justify-center gap-6 py-3"
      style={{
        background: 'var(--cl-surface)',
        borderBottom: '1px solid var(--cl-border-ghost)',
      }}
    >
      <Stat label="Cost" value={fmtCost(analysis.totalCost)} color="var(--cl-warning)" />
      <Stat label="Duration" value={fmtDuration(analysis.totalDurationMs)} color="var(--cl-tertiary)" />
      <div className="w-px h-8" style={{ background: 'var(--cl-border-ghost)' }} />
      <Stat label="Total Tokens" value={fmt(total)} color="var(--cl-primary)" />
      <Stat label="Input" value={fmt(analysis.total.input_tokens)} color="var(--cl-secondary)" />
      <Stat label="Output" value={fmt(analysis.total.output_tokens)} color="var(--cl-tertiary)" />
      <Stat label="Cache Hit" value={`${(analysis.cacheHitRatio * 100).toFixed(0)}%`} color="var(--cl-primary-soft)" />
      <div className="w-px h-8" style={{ background: 'var(--cl-border-ghost)' }} />
      <Stat label="Steps" value={String(nodeCount)} color="var(--cl-text-secondary)" />
      <Stat label="Errors" value={String(errorCount)} color={errorCount > 0 ? "var(--cl-error)" : "var(--cl-text-muted)"} />
      <Stat label="Stuck" value={String(stuckCount)} color={stuckCount > 0 ? "var(--cl-warning)" : "var(--cl-text-muted)"} />
      <Stat label="Compress" value={String(analysis.compressionCount)} color={analysis.compressionCount > 0 ? "var(--cl-error)" : "var(--cl-text-muted)"} />
    </div>
  );
}
