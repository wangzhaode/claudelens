import type { FlowNode } from '../types';

function truncate(s: string, n = 60) { return s.length > n ? s.slice(0, n) + '…' : s; }

export function parseCodex(raw: string): FlowNode[] {
  const nodes: FlowNode[] = [];
  const lines = raw.split('\n').filter(l => l.trim());
  let idx = 0;

  for (const line of lines) {
    let entry: any;
    try { entry = JSON.parse(line); } catch { continue; }

    const ts = entry.timestamp ? new Date(entry.timestamp) : new Date();
    const type = entry.type;
    const payload = entry.payload || {};

    if (type === 'response_item' && payload.role === 'user' && payload.type === 'message') {
      const text = extractText(payload.content);
      if (text) {
        nodes.push({
          id: `codex-${idx++}`,
          type: 'user-input',
          label: truncate(text),
          detail: text,
          timestamp: ts,
        });
      }
    } else if (type === 'response_item' && payload.role === 'assistant' && payload.type === 'message') {
      const text = extractText(payload.content);
      if (text) {
        nodes.push({
          id: `codex-${idx++}`,
          type: 'text-response',
          label: truncate(text),
          detail: text,
          timestamp: ts,
        });
      }
    } else if (type === 'response_item' && payload.type === 'reasoning') {
      const text = payload.summary || extractText(payload.content) || '';
      if (text) {
        nodes.push({
          id: `codex-${idx++}`,
          type: 'thinking',
          label: truncate(text, 40),
          detail: text,
          timestamp: ts,
        });
      }
    } else if (type === 'response_item' && payload.type === 'function_call') {
      nodes.push({
        id: `codex-${idx++}`,
        type: 'tool-call',
        label: payload.name || 'function',
        toolName: mapToolName(payload.name),
        detail: JSON.stringify(payload.arguments || payload, null, 2),
        timestamp: ts,
      });
    } else if (type === 'response_item' && payload.type === 'function_call_output') {
      // Attach to previous tool-call if possible
      const prev = nodes[nodes.length - 1];
      if (prev && prev.type === 'tool-call' && !prev.toolResult) {
        prev.toolResult = typeof payload.output === 'string' ? payload.output : JSON.stringify(payload.output);
      }
    } else if (type === 'event_msg' && payload.type === 'user_message') {
      const text = payload.message || '';
      if (text && !nodes.some(n => n.type === 'user-input' && n.detail === text)) {
        nodes.push({
          id: `codex-${idx++}`,
          type: 'user-input',
          label: truncate(text),
          detail: text,
          timestamp: ts,
        });
      }
    } else if (type === 'event_msg' && payload.type === 'agent_message') {
      const text = payload.message || '';
      if (text) {
        nodes.push({
          id: `codex-${idx++}`,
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

function extractText(content: any): string {
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content
      .filter((b: any) => b.type === 'input_text' || b.type === 'output_text' || b.type === 'text')
      .map((b: any) => b.text)
      .join('\n');
  }
  return '';
}

function mapToolName(name: string): string {
  if (!name) return 'Bash';
  const n = name.toLowerCase();
  if (n.includes('shell') || n.includes('exec') || n.includes('command')) return 'Bash';
  if (n.includes('read') || n.includes('file_read')) return 'Read';
  if (n.includes('write') || n.includes('file_write')) return 'Write';
  if (n.includes('edit') || n.includes('patch')) return 'Edit';
  if (n.includes('search') || n.includes('grep')) return 'Grep';
  if (n.includes('glob') || n.includes('list')) return 'Glob';
  if (n.includes('web') || n.includes('fetch')) return 'WebFetch';
  return name;
}
