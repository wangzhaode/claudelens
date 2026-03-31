// Tool icons using clawd SVG assets from /public/

// Map tool names to clawd icon filenames
const iconMap: Record<string, string> = {
  Bash: 'clawd_bash',
  Read: 'clawd_read',
  Write: 'clawd_write',
  Edit: 'clawd_edit',
  Grep: 'clawd_grep',
  Glob: 'clawd_glob',
  Agent: 'clawd_agent',
  WebSearch: 'clawd_websearch',
  WebFetch: 'clawd_webfetch',
  LSP: 'clawd_lsp',
  NotebookEdit: 'clawd_notebook',
  AskUserQuestion: 'clawd_ask',
  TaskCreate: 'clawd_plan',
  TaskUpdate: 'clawd_plan',
  EnterPlanMode: 'clawd_plan',
  ExitPlanMode: 'clawd_plan',
  Skill: 'clawd_run',
  TodoWrite: 'clawd_plan',
};

// Special icons for non-tool node types
export const clawdIcons = {
  thinking: 'clawd_think',
  userInput: 'clawd_ask',
  textResponse: 'clawd_answer',
  subAgent: 'clawd_agent',
  error: 'clawd_error',
  happy: 'clawd_happy',
  wave: 'clawd_wave',
  explore: 'clawd_explore',
  wait: 'clawd_wait',
  coffee: 'clawd_coffee',
  sleep: 'clawd_sleep',
  sad: 'clawd_sad',
};

export function ToolIcon({ name, className = 'w-4 h-4' }: { name: string; className?: string }) {
  const iconFile = iconMap[name] || 'clawd_run';
  return <img src={`/${iconFile}.svg`} alt={name} className={className} />;
}

export function ClawdIcon({ icon, className = 'w-6 h-6' }: { icon: string; className?: string }) {
  return <img src={`/${icon}.svg`} alt={icon} className={className} />;
}

// Color mapping for tool categories
export function getToolColor(name: string): string {
  const colors: Record<string, string> = {
    Bash: '#22c55e', Read: '#60a5fa', Write: '#a78bfa', Edit: '#f59e0b',
    Grep: '#f472b6', Glob: '#fb923c', Agent: '#c084fc',
    WebSearch: '#38bdf8', WebFetch: '#38bdf8', LSP: '#34d399',
    AskUserQuestion: '#fbbf24', TaskCreate: '#4ade80', TaskUpdate: '#4ade80',
    EnterPlanMode: '#818cf8', ExitPlanMode: '#818cf8', Skill: '#fbbf24',
  };
  return colors[name] || '#94a3b8';
}
