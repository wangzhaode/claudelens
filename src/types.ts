// Raw JSONL entry from Claude Code conversation files
export interface RawEntry {
  type: 'user' | 'assistant' | 'progress' | 'file-history-snapshot' | 'system' | 'last-prompt';
  uuid: string;
  parentUuid: string | null;
  timestamp: string;
  sessionId: string;
  cwd?: string;
  version?: string;
  gitBranch?: string;
  agentId?: string;
  slug?: string;
  isSidechain?: boolean;
  message?: {
    role: string;
    content: string | ContentBlock[];
    model?: string;
    stop_reason?: string | null;
    usage?: TokenUsage;
  };
}

export interface TokenUsage {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number;
  cache_read_input_tokens?: number;
}

export type ContentBlock =
  | { type: 'text'; text: string }
  | { type: 'thinking'; thinking: string }
  | { type: 'tool_use'; id: string; name: string; input: Record<string, any> }
  | { type: 'tool_result'; tool_use_id: string; content: any; is_error?: boolean };

export type FlowNodeType =
  | 'user-input'
  | 'thinking'
  | 'tool-call'
  | 'tool-result'
  | 'text-response'
  | 'sub-agent';

export interface FlowNode {
  id: string;
  parentId: string | null;
  timestamp: Date;
  type: FlowNodeType;
  label: string;
  detail: string;
  toolName?: string;
  isError: boolean;
  isStuck: boolean;
  isCompression: boolean;  // context compression event
  stuckGroup?: string;
  tokens: TokenUsage | null;
  model?: string;
  agentId?: string;
  children: FlowNode[];
  durationMs?: number;
  cost?: number;
  contextSize?: number;
  toolResult?: string;       // tool result content (merged into tool-call node)
  toolResultError?: boolean; // whether the tool result was an error
}

export interface ConversationData {
  sessionId: string;
  nodes: FlowNode[];
  timeline: FlowNode[];
  totalTokens: TokenUsage;
  subAgents: Map<string, { slug: string; nodes: FlowNode[] }>;
}

export interface ContextPoint {
  step: number;
  nodeId: string;
  label: string;
  contextSize: number;
  isCompression: boolean;
}

export interface TokenAnalysis {
  total: TokenUsage;
  cumulative: { step: number; nodeId: string; label: string; input: number; output: number }[];
  topN: { id: string; label: string; tokens: number }[];
  cacheHitRatio: number;
  totalCost: number;
  totalDurationMs: number;
  contextTimeline: ContextPoint[];
  compressionCount: number;
}
