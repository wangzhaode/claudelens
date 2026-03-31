import type { FlowNode } from '../types';

function truncate(s: string, n = 60) { return s.length > n ? s.slice(0, n) + '…' : s; }

/**
 * Parse OpenCode session data.
 * Input format: JSON with { messages: [...], parts: [...] }
 * messages have: { id, role, data }
 * parts have: { id, message_id, data: { type, text?, tool?, ... } }
 */
export function parseOpenCode(raw: string): FlowNode[] {
  const nodes: FlowNode[] = [];
  let data: { messages: any[]; parts: any[] };
  try { data = JSON.parse(raw); } catch { return nodes; }

  const { messages = [], parts = [] } = data;

  // Group parts by message_id
  const partsByMsg = new Map<string, any[]>();
  for (const p of parts) {
    const msgId = p.message_id;
    if (!partsByMsg.has(msgId)) partsByMsg.set(msgId, []);
    partsByMsg.get(msgId)!.push(typeof p.data === 'string' ? JSON.parse(p.data) : p.data);
  }

  let idx = 0;
  for (const msg of messages) {
    const msgData = typeof msg.data === 'string' ? JSON.parse(msg.data) : msg.data;
    const role = msgData.role;
    const ts = new Date(msgData.time?.created || msg.time_created || Date.now());
    const msgParts = partsByMsg.get(msg.id) || [];

    if (role === 'user') {
      // Find text parts for user message
      const texts = msgParts.filter(p => p.type === 'text').map(p => p.text).join('\n');
      const summary = msgData.summary?.title || '';
      const text = texts || summary || 'User message';
      nodes.push({
        id: `oc-${idx++}`,
        type: 'user-input',
        label: truncate(text),
        detail: text,
        timestamp: ts,
      });
    } else if (role === 'assistant') {
      // Process parts: text, tool, reasoning, step-finish (tokens)
      let tokens: any = null;

      for (const part of msgParts) {
        if (part.type === 'text' && part.text && !part.synthetic) {
          nodes.push({
            id: `oc-${idx++}`,
            type: 'text-response',
            label: truncate(part.text),
            detail: part.text,
            timestamp: ts,
          });
        } else if (part.type === 'reasoning' && part.text) {
          nodes.push({
            id: `oc-${idx++}`,
            type: 'thinking',
            label: truncate(part.text, 40),
            detail: part.text,
            timestamp: ts,
          });
        } else if (part.type === 'tool') {
          const toolName = mapToolName(part.tool);
          const input = part.state?.input || {};
          const output = part.state?.output || '';
          const node: FlowNode = {
            id: `oc-${idx++}`,
            type: 'tool-call',
            label: part.tool || 'tool',
            toolName,
            detail: JSON.stringify(input, null, 2),
            timestamp: ts,
            toolResult: typeof output === 'string' ? output : JSON.stringify(output),
            toolResultError: part.state?.status === 'error',
            isError: part.state?.status === 'error',
          };
          nodes.push(node);
        } else if (part.type === 'step-finish' && part.tokens) {
          tokens = {
            input_tokens: part.tokens.input || 0,
            output_tokens: part.tokens.output || 0,
            cache_read_input_tokens: part.tokens.cache?.read || 0,
            cache_creation_input_tokens: part.tokens.cache?.write || 0,
          };
        }
      }

      // Attach tokens to the last node from this message
      if (tokens) {
        for (let i = nodes.length - 1; i >= 0; i--) {
          if (nodes[i].id.startsWith('oc-')) {
            nodes[i].tokens = tokens;
            break;
          }
        }
      }
    }
  }

  return nodes;
}

function mapToolName(name: string): string {
  if (!name) return 'Bash';
  switch (name) {
    case 'bash': return 'Bash';
    case 'read': return 'Read';
    case 'write': return 'Write';
    case 'edit': return 'Edit';
    case 'glob': return 'Glob';
    case 'grep': return 'Grep';
    case 'fetch': return 'WebFetch';
    case 'lsp': return 'LSP';
    default: return name;
  }
}
