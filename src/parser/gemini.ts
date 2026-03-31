import type { FlowNode } from '../types';

function truncate(s: string, n = 60) { return s.length > n ? s.slice(0, n) + '…' : s; }

export function parseGemini(raw: string): FlowNode[] {
  const nodes: FlowNode[] = [];
  let entries: any[];
  try { entries = JSON.parse(raw); } catch { return nodes; }
  if (!Array.isArray(entries)) return nodes;

  for (let i = 0; i < entries.length; i++) {
    const e = entries[i];
    const ts = e.timestamp ? new Date(e.timestamp) : new Date();
    const text = typeof e.message === 'string' ? e.message : '';
    if (!text.trim()) continue;

    if (e.type === 'user') {
      nodes.push({
        id: `gemini-${i}`,
        type: 'user-input',
        label: truncate(text),
        detail: text,
        timestamp: ts,
      });
    } else if (e.type === 'model') {
      // Check if it contains tool use markers
      if (text.includes('```tool_code') || text.includes('Tool call:')) {
        nodes.push({
          id: `gemini-${i}`,
          type: 'tool-call',
          label: 'Tool',
          toolName: 'Bash',
          detail: text,
          timestamp: ts,
        });
      } else {
        nodes.push({
          id: `gemini-${i}`,
          type: 'text-response',
          label: truncate(text),
          detail: text,
          timestamp: ts,
        });
      }
    }
  }

  return nodes;
}
