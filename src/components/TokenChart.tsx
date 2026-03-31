import {
  AreaChart, Area, BarChart, Bar, LineChart, Line, XAxis, YAxis, Tooltip,
  ResponsiveContainer, CartesianGrid, ReferenceDot
} from 'recharts';
import type { TokenAnalysis } from '../types';

interface Props {
  analysis: TokenAnalysis;
  onSelectNode?: (nodeId: string) => void;
}

const tooltipStyle = { background: 'var(--cl-surface)', border: '1px solid var(--cl-border)', borderRadius: 8, fontSize: 12, color: 'var(--cl-text)', fontFamily: "'Space Grotesk', monospace" };
const tickFmt = (v: any) => Number(v) > 1000 ? `${(Number(v)/1000).toFixed(0)}k` : String(v);

export function TokenChart({ analysis, onSelectNode }: Props) {
  const compressionPoints = analysis.contextTimeline.filter(p => p.isCompression);

  const handleContextClick = (data: any) => {
    if (!onSelectNode || !data?.activePayload?.[0]) return;
    const step = data.activePayload[0].payload.step;
    const pt = analysis.contextTimeline.find(p => p.step === step);
    if (pt) onSelectNode(pt.nodeId);
  };

  const handleCumulativeClick = (data: any) => {
    if (!onSelectNode || !data?.activePayload?.[0]) return;
    const step = data.activePayload[0].payload.step;
    const pt = analysis.cumulative.find(p => p.step === step);
    if (pt) onSelectNode(pt.nodeId);
  };

  const handleBarClick = (data: any) => {
    if (!onSelectNode || !data?.id) return;
    onSelectNode(data.id);
  };

  return (
    <div className="grid grid-cols-3 gap-4 p-4">
      {/* Context Window Timeline */}
      <div>
        <h4 className="cl-label font-['Space_Grotesk'] mb-2">
          Context Window Usage
          {analysis.compressionCount > 0 && (
            <span className="ml-2 normal-case" style={{ color: 'var(--cl-error)' }}>
              {analysis.compressionCount} compression{analysis.compressionCount > 1 ? 's' : ''}
            </span>
          )}
        </h4>
        <ResponsiveContainer width="100%" height={200}>
          <LineChart data={analysis.contextTimeline} onClick={handleContextClick} style={{ cursor: 'pointer' }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--cl-border)" />
            <XAxis dataKey="step" tick={{ fontSize: 10, fill: 'var(--cl-text-muted)' }} />
            <YAxis tick={{ fontSize: 10, fill: 'var(--cl-text-muted)' }} tickFormatter={tickFmt} />
            <Tooltip
              contentStyle={tooltipStyle}
              labelStyle={{ color: 'var(--cl-text-muted)' }}
              formatter={(value: any) => [Number(value).toLocaleString() + ' tokens', 'Context']}
              labelFormatter={(step) => {
                const pt = analysis.contextTimeline.find(p => p.step === step);
                return pt?.isCompression ? `Step ${step} (COMPRESSED) — click to jump` : `Step ${step} — click to jump`;
              }}
            />
            <Line
              type="monotone"
              dataKey="contextSize"
              stroke="#D97757"
              strokeWidth={2}
              dot={false}
              activeDot={{ r: 5, fill: '#D97757', stroke: '#fff', strokeWidth: 2, cursor: 'pointer' }}
              name="Context"
            />
            {compressionPoints.map((pt) => (
              <ReferenceDot
                key={pt.step}
                x={pt.step}
                y={pt.contextSize}
                r={7}
                fill="#D44333"
                stroke="#f87171"
                strokeWidth={2}
                style={{ cursor: 'pointer' }}
                onClick={() => onSelectNode?.(pt.nodeId)}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </div>

      {/* Cumulative Tokens */}
      <div>
        <h4 className="cl-label font-['Space_Grotesk'] mb-2">Cumulative Tokens</h4>
        <ResponsiveContainer width="100%" height={200}>
          <AreaChart data={analysis.cumulative} onClick={handleCumulativeClick} style={{ cursor: 'pointer' }}>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--cl-border)" />
            <XAxis dataKey="step" tick={{ fontSize: 10, fill: 'var(--cl-text-muted)' }} />
            <YAxis tick={{ fontSize: 10, fill: 'var(--cl-text-muted)' }} tickFormatter={tickFmt} />
            <Tooltip
              contentStyle={tooltipStyle}
              labelStyle={{ color: 'var(--cl-text-muted)' }}
              formatter={(value: any) => [Number(value).toLocaleString(), '']}
              labelFormatter={(step) => `Step ${step} — click to jump`}
            />
            <Area type="monotone" dataKey="input" stackId="1" stroke="#D97757" fill="rgba(217,119,87,0.5)" name="Input" />
            <Area type="monotone" dataKey="output" stackId="1" stroke="#4ade80" fill="rgba(74,222,128,0.5)" name="Output" />
          </AreaChart>
        </ResponsiveContainer>
      </div>

      {/* Top Token Consumers */}
      <div>
        <h4 className="cl-label font-['Space_Grotesk'] mb-2">Top Token Consumers</h4>
        <ResponsiveContainer width="100%" height={200}>
          <BarChart data={analysis.topN} layout="vertical">
            <CartesianGrid strokeDasharray="3 3" stroke="var(--cl-border)" />
            <XAxis type="number" tick={{ fontSize: 10, fill: 'var(--cl-text-muted)' }} tickFormatter={tickFmt} />
            <YAxis type="category" dataKey="label" width={100} tick={{ fontSize: 10, fill: 'var(--cl-text-muted)' }} />
            <Tooltip
              contentStyle={tooltipStyle}
              formatter={(value: any) => [Number(value).toLocaleString(), 'Tokens']}
            />
            <Bar
              dataKey="tokens"
              fill="#D97757"
              radius={[0, 4, 4, 0]}
              cursor="pointer"
              onClick={handleBarClick}
            />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </div>
  );
}
