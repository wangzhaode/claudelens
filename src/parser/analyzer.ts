import type { FlowNode, TokenAnalysis, TokenUsage } from '../types';

// Pricing per 1M tokens (USD) — input / output / cache_read / cache_create
const MODEL_PRICING: Record<string, { input: number; output: number; cacheRead: number; cacheCreate: number }> = {
  'claude-opus-4-6':           { input: 15, output: 75, cacheRead: 1.5, cacheCreate: 18.75 },
  'claude-opus-4-5-20250620':  { input: 15, output: 75, cacheRead: 1.5, cacheCreate: 18.75 },
  'claude-sonnet-4-6':         { input: 3,  output: 15, cacheRead: 0.3, cacheCreate: 3.75 },
  'claude-sonnet-4-5-20250514':{ input: 3,  output: 15, cacheRead: 0.3, cacheCreate: 3.75 },
  'claude-haiku-4-5-20251001': { input: 0.8, output: 4, cacheRead: 0.08, cacheCreate: 1 },
};

const DEFAULT_PRICING = { input: 3, output: 15, cacheRead: 0.3, cacheCreate: 3.75 };

function getPricing(model?: string) {
  if (!model) return DEFAULT_PRICING;
  for (const [key, pricing] of Object.entries(MODEL_PRICING)) {
    if (model.includes(key) || key.includes(model)) return pricing;
  }
  // Match partial: opus, sonnet, haiku
  if (model.includes('opus')) return MODEL_PRICING['claude-opus-4-6'];
  if (model.includes('haiku')) return MODEL_PRICING['claude-haiku-4-5-20251001'];
  if (model.includes('sonnet')) return MODEL_PRICING['claude-sonnet-4-6'];
  return DEFAULT_PRICING;
}

export function calcNodeCost(tokens: TokenUsage | null, model?: string): number {
  if (!tokens) return 0;
  const p = getPricing(model);
  return (
    (tokens.input_tokens || 0) * p.input / 1_000_000 +
    (tokens.output_tokens || 0) * p.output / 1_000_000 +
    (tokens.cache_read_input_tokens || 0) * p.cacheRead / 1_000_000 +
    (tokens.cache_creation_input_tokens || 0) * p.cacheCreate / 1_000_000
  );
}

function totalTokens(u: TokenUsage | null): number {
  if (!u) return 0;
  return (u.input_tokens || 0) + (u.output_tokens || 0);
}

// Compute duration for each node (time since previous node in timeline)
export function computeDurations(nodes: FlowNode[]): void {
  const sorted = [...nodes].sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
  for (let i = 0; i < sorted.length; i++) {
    if (i === 0) {
      sorted[i].durationMs = 0;
    } else {
      sorted[i].durationMs = sorted[i].timestamp.getTime() - sorted[i - 1].timestamp.getTime();
    }
  }
}

// Compute cost for each node
export function computeCosts(nodes: FlowNode[]): void {
  for (const n of nodes) {
    n.cost = calcNodeCost(n.tokens, n.model);
  }
}

// Compute context sizes and detect compression events
export function computeContextSizes(nodes: FlowNode[]): void {
  const sorted = [...nodes].sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());
  let prevCtx = 0;
  for (const n of sorted) {
    if (n.tokens) {
      const ctx = (n.tokens.input_tokens || 0) + (n.tokens.cache_read_input_tokens || 0) + (n.tokens.cache_creation_input_tokens || 0);
      if (ctx > 0) {
        n.contextSize = ctx;
        // Detect compression: context drops > 30% from previous non-zero value
        if (prevCtx > 10000 && ctx < prevCtx * 0.7) {
          n.isCompression = true;
        }
        prevCtx = ctx;
      }
    }
  }
}

export function analyzeTokens(nodes: FlowNode[]): TokenAnalysis {
  const total: TokenUsage = { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
  const cumulative: TokenAnalysis['cumulative'] = [];
  let cumInput = 0, cumOutput = 0;

  const sorted = [...nodes].sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());

  for (let i = 0; i < sorted.length; i++) {
    const n = sorted[i];
    if (n.tokens) {
      total.input_tokens += n.tokens.input_tokens || 0;
      total.output_tokens += n.tokens.output_tokens || 0;
      total.cache_creation_input_tokens! += n.tokens.cache_creation_input_tokens || 0;
      total.cache_read_input_tokens! += n.tokens.cache_read_input_tokens || 0;
      cumInput += n.tokens.input_tokens || 0;
      cumOutput += n.tokens.output_tokens || 0;
    }
    cumulative.push({ step: i, nodeId: n.id, label: n.label, input: cumInput, output: cumOutput });
  }

  const ranked = nodes
    .filter(n => n.tokens)
    .map(n => ({ id: n.id, label: n.label, tokens: totalTokens(n.tokens) }))
    .sort((a, b) => b.tokens - a.tokens)
    .slice(0, 10);

  const cacheRead = total.cache_read_input_tokens || 0;
  const totalInput = total.input_tokens || 0;
  const cacheHitRatio = totalInput > 0 ? cacheRead / (cacheRead + totalInput) : 0;

  const totalCost = nodes.reduce((sum, n) => sum + (n.cost || 0), 0);

  // Total duration: first node to last node
  let totalDurationMs = 0;
  if (sorted.length >= 2) {
    totalDurationMs = sorted[sorted.length - 1].timestamp.getTime() - sorted[0].timestamp.getTime();
  }

  // Context timeline
  const contextTimeline: TokenAnalysis['contextTimeline'] = [];
  let compressionCount = 0;
  for (let i = 0; i < sorted.length; i++) {
    const n = sorted[i];
    if (n.contextSize != null && n.contextSize > 0) {
      contextTimeline.push({
        step: i,
        nodeId: n.id,
        label: n.label,
        contextSize: n.contextSize,
        isCompression: n.isCompression,
      });
      if (n.isCompression) compressionCount++;
    }
  }

  return { total, cumulative, topN: ranked, cacheHitRatio, totalCost, totalDurationMs, contextTimeline, compressionCount };
}

// Detect stuck patterns: repeated similar tool calls
export function detectStuckPatterns(nodes: FlowNode[]): void {
  const toolCalls = nodes.filter(n => n.type === 'tool-call');

  for (let i = 0; i < toolCalls.length - 2; i++) {
    const a = toolCalls[i], b = toolCalls[i + 1], c = toolCalls[i + 2];
    if (a.toolName === b.toolName && b.toolName === c.toolName) {
      const simAB = jaccardSimilarity(a.detail, b.detail);
      const simBC = jaccardSimilarity(b.detail, c.detail);
      if (simAB > 0.6 && simBC > 0.6) {
        const groupId = `stuck-${i}`;
        a.isStuck = true; a.stuckGroup = groupId;
        b.isStuck = true; b.stuckGroup = groupId;
        c.isStuck = true; c.stuckGroup = groupId;
        for (let j = i + 3; j < toolCalls.length; j++) {
          if (toolCalls[j].toolName === a.toolName && jaccardSimilarity(a.detail, toolCalls[j].detail) > 0.6) {
            toolCalls[j].isStuck = true; toolCalls[j].stuckGroup = groupId;
          } else break;
        }
      }
    }
  }

  for (let i = 0; i <= nodes.length - 10; i++) {
    const window = nodes.slice(i, i + 10);
    const counts = new Map<string, FlowNode[]>();
    for (const n of window) {
      if (n.type === 'tool-call' && n.toolName) {
        if (!counts.has(n.toolName)) counts.set(n.toolName, []);
        counts.get(n.toolName)!.push(n);
      }
    }
    for (const [, group] of counts) {
      if (group.length > 5) {
        const groupId = `stuck-window-${i}`;
        group.forEach(n => { n.isStuck = true; n.stuckGroup = n.stuckGroup || groupId; });
      }
    }
  }
}

function jaccardSimilarity(a: string, b: string): number {
  const tokensA = new Set(a.toLowerCase().split(/\s+/).filter(Boolean));
  const tokensB = new Set(b.toLowerCase().split(/\s+/).filter(Boolean));
  if (tokensA.size === 0 && tokensB.size === 0) return 1;
  let intersection = 0;
  for (const t of tokensA) if (tokensB.has(t)) intersection++;
  return intersection / (tokensA.size + tokensB.size - intersection);
}
