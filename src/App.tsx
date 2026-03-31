import { useState, useCallback, useMemo } from 'react';
import { useConversation } from './hooks/useConversation';
import { useTheme } from './hooks/useTheme';
import { Dashboard } from './components/Dashboard';
import { FlowView } from './components/FlowView';
import { TimelineView } from './components/TimelineView';
import { DetailPanel } from './components/DetailPanel';
import { TokenChart } from './components/TokenChart';
import { TokenSummary } from './components/TokenSummary';

type ViewMode = 'timeline' | 'flow';

export default function App() {
  const { conversation, analysis, selectedNodeId, loading, error, loadFile, selectNode } = useConversation();
  const { theme, toggle: toggleTheme } = useTheme();
  const [showChart, setShowChart] = useState(false);
  const [viewMode, setViewMode] = useState<ViewMode>('timeline');
  const [sessionInfo, setSessionInfo] = useState<{ dir: string; id: string } | null>(null);

  const [activeTool, setActiveTool] = useState('claude');

  const handleSelectSession = useCallback((dirName: string, sessionId: string, tool: string = 'claude') => {
    setSessionInfo({ dir: dirName, id: sessionId });
    setActiveTool(tool);
    fetch(`/api/session?tool=${tool}&dir=${encodeURIComponent(dirName)}&id=${encodeURIComponent(sessionId)}`)
      .then(r => r.json())
      .then(data => {
        if (data.content) loadFile(data.content, tool);
      });
  }, [loadFile]);

  const handleBack = useCallback(() => {
    setSessionInfo(null);
    selectNode(null);
    window.location.reload();
  }, [selectNode]);

  const selectedNode = useMemo(() => {
    if (!conversation || !selectedNodeId) return null;
    return conversation.nodes.find(n => n.id === selectedNodeId) || null;
  }, [conversation, selectedNodeId]);

  // Dashboard view
  if (!conversation) {
    return (
      <div className="min-h-screen" style={{ background: 'var(--cl-bg)' }}>
        {loading && (
          <div className="fixed inset-0 flex items-center justify-center z-50"
            style={{ background: 'color-mix(in srgb, var(--cl-bg) 80%, transparent)' }}>
            <div className="text-lg" style={{ color: 'var(--cl-primary)', fontFamily: "'Manrope', sans-serif", fontWeight: 600 }}>
              Loading session...
            </div>
          </div>
        )}
        {error && (
          <div className="fixed top-4 right-4 px-4 py-2 rounded-lg text-sm z-50"
            style={{ background: 'var(--cl-surface)', border: '1px solid var(--cl-error)', color: 'var(--cl-error)', boxShadow: 'var(--cl-shadow)' }}>
            {error}
          </div>
        )}
        <Dashboard onSelectSession={handleSelectSession} />
      </div>
    );
  }

  const errorCount = conversation.nodes.filter(n => n.isError).length;
  const stuckCount = conversation.nodes.filter(n => n.isStuck).length;

  return (
    <div className="h-screen flex flex-col" style={{ background: 'var(--cl-bg)' }}>
      {/* Header */}
      <div className="cl-glass flex items-center justify-between px-5 py-2.5 shrink-0"
        style={{ borderBottom: '1px solid var(--cl-border-ghost)', boxShadow: 'var(--cl-shadow)' }}>
        <div className="flex items-center gap-4">
          <button onClick={handleBack} className="text-sm hover:opacity-80 transition-opacity"
            style={{ color: 'var(--cl-text-muted)' }}>
            ← Back
          </button>
          <h1 className="text-lg font-extrabold tracking-tight"
            style={{ fontFamily: "'Manrope', sans-serif", color: 'var(--cl-text)' }}>
            Claude<span style={{ color: 'var(--cl-primary)' }}>Lens</span>
          </h1>
          <div className="h-4 w-px" style={{ background: 'var(--cl-border)' }} />
          {/* Inline stats */}
          <div className="flex items-center gap-4">
            {analysis && (
              <>
                <span className="text-[11px] font-['Space_Grotesk'] font-bold" style={{ color: 'var(--cl-warning)' }}>
                  ${analysis.totalCost.toFixed(2)}
                </span>
                <span className="text-[11px] font-['Space_Grotesk'] font-bold" style={{ color: 'var(--cl-tertiary)' }}>
                  {(() => { const s = analysis.totalDurationMs / 1000; return s < 60 ? `${s.toFixed(1)}s` : `${Math.floor(s/60)}m${Math.floor(s%60)}s`; })()}
                </span>
                <span className="text-[11px] font-['Space_Grotesk'] font-bold" style={{ color: 'var(--cl-primary)' }}>
                  {((analysis.total.input_tokens + analysis.total.output_tokens) / 1000).toFixed(1)}k tok
                </span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-3">
          <span className="text-[10px] font-['Space_Grotesk'] truncate max-w-[200px]" style={{ color: 'var(--cl-text-muted)' }}>
            {conversation.sessionId.slice(0, 8)}
            {sessionInfo && ` · ${sessionInfo.dir.replace(/-/g, '/').slice(0, 30)}`}
          </span>
          <div className="h-4 w-px" style={{ background: 'var(--cl-border)' }} />
          {/* Theme toggle */}
          <button onClick={toggleTheme} className="text-xs px-2 py-1 rounded-md transition-colors hover:opacity-80"
            style={{ background: 'var(--cl-surface-dim)', color: 'var(--cl-text-secondary)' }}>
            {theme === 'dark' ? '☀️' : '🌙'}
          </button>
          {/* View mode toggle */}
          <div className="flex rounded-lg p-0.5" style={{ background: 'var(--cl-surface-dim)' }}>
            <button onClick={() => setViewMode('timeline')}
              className="text-[11px] font-bold font-['Space_Grotesk'] uppercase tracking-wider px-3 py-1 rounded-md transition-all"
              style={{
                background: viewMode === 'timeline' ? 'var(--cl-primary)' : 'transparent',
                color: viewMode === 'timeline' ? '#fff' : 'var(--cl-text-muted)',
              }}>
              Timeline
            </button>
            <button onClick={() => setViewMode('flow')}
              className="text-[11px] font-bold font-['Space_Grotesk'] uppercase tracking-wider px-3 py-1 rounded-md transition-all"
              style={{
                background: viewMode === 'flow' ? 'var(--cl-primary)' : 'transparent',
                color: viewMode === 'flow' ? '#fff' : 'var(--cl-text-muted)',
              }}>
              Flow
            </button>
          </div>
          <button onClick={() => setShowChart(c => !c)}
            className="text-[11px] font-bold font-['Space_Grotesk'] uppercase tracking-wider px-3 py-1 rounded-md transition-all"
            style={{
              background: showChart ? 'var(--cl-primary)' : 'var(--cl-surface-dim)',
              color: showChart ? '#fff' : 'var(--cl-text-muted)',
            }}>
            Charts
          </button>
        </div>
      </div>

      {/* Main workspace */}
      <div className="flex-1 min-h-0 flex">
        {viewMode === 'timeline' ? (
          <>
            {/* Left: Timeline */}
            <div className="w-[480px] shrink-0">
              <TimelineView nodes={conversation.nodes} selectedNodeId={selectedNodeId} onSelectNode={selectNode} />
            </div>
            {/* Right: Detail Panel */}
            <div className="flex-1 min-w-0">
              <DetailPanel node={selectedNode} analysis={analysis} nodeCount={conversation.nodes.length} />
            </div>
          </>
        ) : (
          <div className="flex-1">
            <FlowView nodes={conversation.nodes} onSelectNode={selectNode} />
          </div>
        )}
      </div>

      {/* Charts */}
      {showChart && analysis && (
        <div style={{ borderTop: '1px solid var(--cl-border-ghost)', background: 'var(--cl-surface)' }}>
          <TokenChart analysis={analysis} onSelectNode={selectNode} />
        </div>
      )}
    </div>
  );
}
