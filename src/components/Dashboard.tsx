import { useEffect, useState } from 'react';
import { useTheme } from '../hooks/useTheme';

interface Session {
  id: string;
  size: number;
  mtime: number;
  title?: string;
}

interface Project {
  dirName: string;
  projectPath: string;
  sessionCount: number;
  totalSize: number;
  latestMtime: number;
  sessions: Session[];
}

interface ModelBreakdown {
  input: number;
  output: number;
  cacheRead: number;
  cacheCreate: number;
  cost: number;
}

interface ProjectStats {
  totalInput: number;
  totalOutput: number;
  totalCacheRead: number;
  totalCacheCreate: number;
  estimatedCost: number;
  totalDurationMs: number;
  modelBreakdown?: Record<string, ModelBreakdown>;
}

interface ToolInfo {
  id: string;
  name: string;
  icon: string;
  found: boolean;
}

interface Props {
  onSelectSession: (dirName: string, sessionId: string, tool: string) => void;
}

function fmt(n: number) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}k`;
  return String(n);
}

function fmtSize(bytes: number) {
  if (bytes >= 1_000_000) return `${(bytes / 1_000_000).toFixed(1)} MB`;
  if (bytes >= 1_000) return `${(bytes / 1_000).toFixed(0)} KB`;
  return `${bytes} B`;
}

function fmtCost(usd: number) {
  if (usd < 0.01) return `$${usd.toFixed(4)}`;
  if (usd < 1) return `$${usd.toFixed(3)}`;
  if (usd < 100) return `$${usd.toFixed(2)}`;
  return `$${usd.toFixed(0)}`;
}

function fmtDuration(ms: number) {
  if (ms <= 0) return '-';
  const s = ms / 1000;
  if (s < 60) return `${s.toFixed(0)}s`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m`;
  const h = Math.floor(m / 60);
  const rm = m % 60;
  if (h < 24) return `${h}h${rm}m`;
  const d = Math.floor(h / 24);
  return `${d}d${h % 24}h`;
}

function fmtDate(ms: number) {
  const now = Date.now();
  const diff = now - ms;
  if (diff < 3600_000) return `${Math.floor(diff / 60_000)}m ago`;
  if (diff < 86400_000) return `${Math.floor(diff / 3600_000)}h ago`;
  if (diff < 7 * 86400_000) return `${Math.floor(diff / 86400_000)}d ago`;
  return new Date(ms).toLocaleDateString();
}


export function Dashboard({ onSelectSession }: Props) {
  const { theme, toggle: toggleTheme } = useTheme();
  const [tools, setTools] = useState<ToolInfo[]>([]);
  const [activeTool, setActiveTool] = useState('claude');
  const [projects, setProjects] = useState<Project[]>([]);
  const [stats, setStats] = useState<Map<string, ProjectStats>>(new Map());
  const [loading, setLoading] = useState(true);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');
  const [showAll, setShowAll] = useState(false);
  const PAGE_SIZE = 20;

  // Fetch available tools
  useEffect(() => {
    fetch('/api/tools').then(r => r.json()).then((data: ToolInfo[]) => {
      setTools(data);
      // Default to first found tool
      const first = data.find(t => t.found);
      if (first) setActiveTool(first.id);
    });
  }, []);

  // Fetch projects when tool changes
  useEffect(() => {
    setLoading(true);
    setProjects([]);
    setStats(new Map());
    setExpanded(new Set());
    setShowAll(false);
    fetch(`/api/projects?tool=${activeTool}`)
      .then(r => r.json())
      .then((data: Project[]) => {
        setProjects(data);
        setLoading(false);
        for (const p of data.slice(0, 20)) {
          fetch(`/api/project-stats?dir=${encodeURIComponent(p.dirName)}&tool=${activeTool}`)
            .then(r => r.json())
            .then((s: ProjectStats) => setStats(prev => new Map(prev).set(p.dirName, s)));
        }
      });
  }, [activeTool]);

  const toggleExpand = (dir: string) => {
    setExpanded(prev => {
      const next = new Set(prev);
      next.has(dir) ? next.delete(dir) : next.add(dir);
      return next;
    });
  };

  // Filter projects & sessions by search
  const q = search.toLowerCase();
  const filteredProjects = q
    ? projects.map(p => {
        const projectMatch = p.projectPath.toLowerCase().includes(q);
        const matchedSessions = p.sessions.filter(s => (s.title || '').toLowerCase().includes(q) || s.id.toLowerCase().includes(q));
        if (projectMatch) return p; // show all sessions
        if (matchedSessions.length > 0) return { ...p, sessions: matchedSessions, sessionCount: matchedSessions.length };
        return null;
      }).filter((p): p is Project => p !== null)
    : projects;

  const globalInput = Array.from(stats.values()).reduce((a, s) => a + s.totalInput, 0);
  const globalOutput = Array.from(stats.values()).reduce((a, s) => a + s.totalOutput, 0);
  const globalTotal = globalInput + globalOutput;
  const globalCost = Array.from(stats.values()).reduce((a, s) => a + s.estimatedCost, 0);
  const totalSessions = projects.reduce((a, p) => a + p.sessionCount, 0);

  return (
    <div className="min-h-screen flex" style={{ background: 'var(--cl-bg)', color: 'var(--cl-text)' }}>
      {/* Sidebar */}
      <aside
        className="w-64 fixed left-0 top-0 bottom-0 flex flex-col z-50"
        style={{ background: 'var(--cl-surface)', borderRight: '1px solid var(--cl-border)' }}
      >
        {/* Logo */}
        <div className="px-5 py-5 flex items-center gap-3">
          <img src="/clawd_wave.svg" alt="ClaudeLens" className="w-8 h-8" />
          <div>
            <span className="text-sm font-bold font-['Manrope']" style={{ color: 'var(--cl-text)' }}>
              Claude<span style={{ color: 'var(--cl-primary)' }}>Lens</span>
            </span>
            <div className="text-[9px] font-['Space_Grotesk']" style={{ color: 'var(--cl-text-muted)' }}>
              v1.0.0
            </div>
          </div>
        </div>

        {/* Tool Nav */}
        <nav className="flex-1 px-3 mt-2 space-y-1">
          {tools.map(tool => (
            <button
              key={tool.id}
              onClick={() => tool.found && setActiveTool(tool.id)}
              className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors text-left"
              style={tool.id === activeTool ? {
                color: 'var(--cl-primary)',
                background: 'var(--cl-primary-soft)',
                borderLeft: '2px solid var(--cl-primary)',
              } : tool.found ? {
                color: 'var(--cl-text-secondary)',
              } : {
                color: 'var(--cl-text-muted)',
                opacity: 0.5,
                cursor: 'not-allowed',
              }}
            >
              <img src={`/${tool.icon}.svg`} alt={tool.name} className="w-6 h-6" style={!tool.found ? { filter: 'grayscale(1)' } : {}} />
              <span>{tool.name}</span>
              {!tool.found && <span className="text-[9px] ml-auto font-['Space_Grotesk']">N/A</span>}
            </button>
          ))}
        </nav>

        {/* Theme toggle + footer */}
        <div className="px-3 pb-5 space-y-2">
          <button
            onClick={toggleTheme}
            className="w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors text-left"
            style={{ color: 'var(--cl-text-secondary)' }}
          >
            <span className="text-base">{theme === 'dark' ? '☀️' : '🌙'}</span>
            <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 ml-64 min-h-screen">
        {/* Header */}
        <header
          className="h-14 flex items-center justify-between px-8 sticky top-0 z-40"
          style={{
            background: 'var(--cl-surface)',
            borderBottom: '1px solid var(--cl-border)',
            backdropFilter: 'blur(12px)',
          }}
        >
          <div className="flex items-center gap-6">
            <h2 className="text-sm font-bold font-['Manrope']" style={{ color: 'var(--cl-text)' }}>Projects</h2>
          </div>
          <div className="flex items-center gap-4">
            {/* Search */}
            <div
              className="flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm w-72"
              style={{ background: 'var(--cl-surface-dim)', border: '1px solid var(--cl-border)' }}
            >
              <svg className="w-4 h-4 shrink-0" style={{ color: 'var(--cl-text-muted)' }} viewBox="0 0 20 20" fill="currentColor">
                <path fillRule="evenodd" d="M8 4a4 4 0 100 8 4 4 0 000-8zM2 8a6 6 0 1110.89 3.476l4.817 4.817a1 1 0 01-1.414 1.414l-4.816-4.816A6 6 0 012 8z" clipRule="evenodd" />
              </svg>
              <input
                type="text"
                value={search}
                onChange={e => setSearch(e.target.value)}
                placeholder="Search projects & sessions..."
                className="bg-transparent outline-none text-xs font-['Space_Grotesk'] w-full"
                style={{ color: 'var(--cl-text)' }}
              />
              {search && (
                <button onClick={() => setSearch('')} className="text-xs shrink-0" style={{ color: 'var(--cl-text-muted)' }}>✕</button>
              )}
            </div>
            {/* Status */}
            <div className="flex items-center gap-1.5 text-[10px] font-['Space_Grotesk'] uppercase tracking-wider" style={{ color: 'var(--cl-text-muted)' }}>
              <div className="w-1.5 h-1.5 rounded-full" style={{ background: 'var(--cl-tertiary)' }} />
              API: OK
            </div>
          </div>
        </header>

        {/* Content */}
        <div className="p-8 max-w-6xl mx-auto">
          {/* Stats Grid */}
          <div className="grid grid-cols-3 lg:grid-cols-6 gap-4 mb-10">
            <StatCard label="Projects" value={String(projects.length)} />
            <StatCard label="Sessions" value={String(totalSessions)} />
            <StatCard label="Total Cost" value={fmtCost(globalCost)} accent="var(--cl-primary)" />
            <StatCard label="Total Tokens" value={fmt(globalTotal)} accent="var(--cl-text)" suffix={`In:${fmt(globalInput)} Out:${fmt(globalOutput)}`} />
            <StatCard label="Input" value={fmt(globalInput)} accent="var(--cl-secondary)" />
            <StatCard label="Output" value={fmt(globalOutput)} accent="var(--cl-tertiary)" />
          </div>

          {/* Project List */}
          {loading ? (
            <div className="text-center py-12" style={{ color: 'var(--cl-text-muted)' }}>Loading projects...</div>
          ) : projects.length === 0 ? (
            <div className="text-center py-12" style={{ color: 'var(--cl-text-muted)' }}>No projects found in ~/.claude/projects/</div>
          ) : (
            <div
              className="rounded-lg overflow-hidden"
              style={{ background: 'var(--cl-surface)', border: '1px solid var(--cl-border)' }}
            >
              {/* List header */}
              <div
                className="px-6 py-3 flex items-center justify-between"
                style={{ borderBottom: '1px solid var(--cl-border)', background: 'var(--cl-surface-dim)' }}
              >
                <span className="text-[10px] font-bold font-['Space_Grotesk'] uppercase tracking-wider" style={{ color: 'var(--cl-text-muted)' }}>
                  Directory Hierarchy
                </span>
                <span className="text-[10px] font-['Space_Grotesk']" style={{ color: 'var(--cl-text-muted)' }}>
                  {projects.length} projects
                </span>
              </div>

              {/* Project rows */}
              <div style={{ borderTop: 'none' }}>
                {(q || showAll ? filteredProjects : filteredProjects.slice(0, PAGE_SIZE)).map((p, idx) => {
                  const isOpen = expanded.has(p.dirName) || (q.length > 0);
                  const st = stats.get(p.dirName);
                  const projectTokens = st ? st.totalInput + st.totalOutput : 0;

                  return (
                    <div key={p.dirName}>
                      {/* Project row */}
                      <button
                        onClick={() => toggleExpand(p.dirName)}
                        className="w-full flex items-center gap-4 px-6 py-4 transition-colors text-left"
                        style={{
                          borderBottom: '1px solid var(--cl-border)',
                          ...(isOpen ? {
                            borderLeft: '2px solid var(--cl-primary)',
                            background: 'var(--cl-primary-soft)',
                          } : {}),
                        }}
                        onMouseEnter={e => { if (!isOpen) e.currentTarget.style.background = 'var(--cl-surface-dim)'; }}
                        onMouseLeave={e => { if (!isOpen) e.currentTarget.style.background = ''; }}
                      >
                        {/* Chevron */}
                        <span
                          className={`transition-transform text-xs shrink-0 ${isOpen ? 'rotate-90' : ''}`}
                          style={{ color: 'var(--cl-text-muted)' }}
                        >
                          ▶
                        </span>

                        {/* Folder icon */}
                        <svg className="w-5 h-5 shrink-0" style={{ color: isOpen ? 'var(--cl-primary)' : 'var(--cl-text-muted)' }} viewBox="0 0 20 20" fill="currentColor">
                          <path d="M2 6a2 2 0 012-2h5l2 2h5a2 2 0 012 2v6a2 2 0 01-2 2H4a2 2 0 01-2-2V6z" />
                        </svg>

                        {/* Name + meta */}
                        <div className="flex-1 min-w-0">
                          <div className="text-sm font-medium truncate" style={{ color: 'var(--cl-text)' }}>
                            {p.projectPath.split('/').filter(Boolean).pop() || p.projectPath}
                          </div>
                          <div className="text-[11px] mt-0.5 font-['Space_Grotesk'] truncate" style={{ color: 'var(--cl-text-muted)' }}>
                            {p.projectPath} · {p.sessionCount} sessions · {fmtSize(p.totalSize)} · {fmtDate(p.latestMtime)}
                          </div>
                        </div>

                        {/* Stats */}
                        <div className="flex items-center gap-3 shrink-0">
                          {st && (
                            <>
                              <span className="text-[11px] font-bold font-['Space_Grotesk']" style={{ color: 'var(--cl-primary)' }}>
                                {fmtCost(st.estimatedCost)}
                              </span>
                              <span className="text-[11px] font-['Space_Grotesk']" style={{ color: 'var(--cl-text-muted)' }}>
                                {fmt(projectTokens)} tok
                              </span>
                            </>
                          )}
                        </div>
                      </button>

                      {/* Expanded: model breakdown + sessions */}
                      {isOpen && (
                        <div style={{ borderBottom: '1px solid var(--cl-border)' }}>
                          {/* Model breakdown */}
                          {st?.modelBreakdown && Object.keys(st.modelBreakdown).length > 0 && (
                            <div
                              className="px-6 py-3 pl-16"
                              style={{ background: 'var(--cl-surface-dim)', borderBottom: '1px solid var(--cl-border)' }}
                            >
                              <div className="text-[9px] font-bold uppercase tracking-wider mb-2 font-['Space_Grotesk']" style={{ color: 'var(--cl-text-muted)' }}>
                                Model Breakdown
                              </div>
                              <div className="flex flex-wrap gap-2">
                                {Object.entries(st.modelBreakdown)
                                  .sort(([, a], [, b]) => b.cost - a.cost)
                                  .map(([model, mb]) => (
                                    <div
                                      key={model}
                                      className="text-[11px] font-['Space_Grotesk'] flex items-center gap-2 rounded px-2 py-1"
                                      style={{ background: 'var(--cl-surface)', border: '1px solid var(--cl-border)' }}
                                    >
                                      <span style={{ color: 'var(--cl-text-secondary)' }}>{model}</span>
                                      <span className="font-bold" style={{ color: 'var(--cl-primary)' }}>{fmtCost(mb.cost)}</span>
                                      <span style={{ color: 'var(--cl-text-muted)' }}>in:{fmt(mb.input)} out:{fmt(mb.output)}</span>
                                    </div>
                                  ))}
                              </div>
                            </div>
                          )}

                          {/* Session list */}
                          <div className="pl-16 pr-6 py-2 space-y-0">
                            {p.sessions.map(s => (
                              <button
                                key={s.id}
                                onClick={() => onSelectSession(p.dirName, s.id, activeTool)}
                                className="w-full flex items-center gap-4 py-2.5 transition-colors text-left group"
                                style={{ borderBottom: '1px solid var(--cl-border)' }}
                                onMouseEnter={e => (e.currentTarget.style.background = 'var(--cl-surface-dim)')}
                                onMouseLeave={e => (e.currentTarget.style.background = '')}
                              >
                                {/* Session dot */}
                                <div className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: 'var(--cl-primary)' }} />

                                {/* Title + meta */}
                                <span className="text-[11px] font-medium truncate flex-1 min-w-0" style={{ color: 'var(--cl-text-secondary)' }}>
                                  {s.title || s.id.slice(0, 8)}
                                </span>
                                <span className="text-[11px] font-['Space_Grotesk'] shrink-0" style={{ color: 'var(--cl-text-muted)' }}>
                                  {fmtSize(s.size)}
                                </span>
                                <span className="text-[11px] font-['Space_Grotesk'] ml-auto" style={{ color: 'var(--cl-text-muted)' }}>
                                  {fmtDate(s.mtime)}
                                </span>

                                {/* Open button */}
                                <span
                                  className="text-[10px] font-bold font-['Space_Grotesk'] uppercase tracking-wider px-3 py-1 rounded transition-colors"
                                  style={{ background: 'var(--cl-primary)', color: '#fff' }}
                                >
                                  OPEN
                                </span>
                              </button>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Footer */}
              <div
                className="px-6 py-3 flex justify-center"
                style={{ background: 'var(--cl-surface-dim)', borderTop: '1px solid var(--cl-border)' }}
              >
                {q ? (
                  <span className="text-[11px] font-['Space_Grotesk']" style={{ color: 'var(--cl-text-muted)' }}>
                    {filteredProjects.length} of {projects.length} projects
                  </span>
                ) : !showAll && filteredProjects.length > PAGE_SIZE ? (
                  <button
                    onClick={() => setShowAll(true)}
                    className="text-[11px] font-['Space_Grotesk'] font-medium transition-colors hover:underline"
                    style={{ color: 'var(--cl-primary)' }}
                  >
                    View All {filteredProjects.length} Projects
                  </button>
                ) : (
                  <span className="text-[11px] font-['Space_Grotesk']" style={{ color: 'var(--cl-text-muted)' }}>
                    {filteredProjects.length} projects
                  </span>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function StatCard({ label, value, accent, suffix }: { label: string; value: string; accent?: string; suffix?: string }) {
  return (
    <div
      className="p-4 rounded-lg"
      style={{ background: 'var(--cl-surface)', border: '1px solid var(--cl-border)' }}
    >
      <div className="text-[9px] font-bold font-['Space_Grotesk'] uppercase tracking-wider mb-2" style={{ color: 'var(--cl-text-muted)' }}>
        {label}
      </div>
      <div className="text-2xl font-bold font-['Space_Grotesk'] leading-none" style={{ color: accent || 'var(--cl-text)' }}>
        {value}
      </div>
      {suffix && (
        <div className="text-[10px] font-['Space_Grotesk'] mt-1.5" style={{ color: 'var(--cl-text-muted)' }}>
          {suffix}
        </div>
      )}
    </div>
  );
}
