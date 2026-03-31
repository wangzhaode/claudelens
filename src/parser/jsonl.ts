import type { RawEntry, ContentBlock, FlowNode, ConversationData, TokenUsage } from '../types';

function zerousage(): TokenUsage {
  return { input_tokens: 0, output_tokens: 0, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 };
}

function addUsage(a: TokenUsage, b: TokenUsage | undefined | null): TokenUsage {
  if (!b) return { ...a };
  return {
    input_tokens: a.input_tokens + (b.input_tokens || 0),
    output_tokens: a.output_tokens + (b.output_tokens || 0),
    cache_creation_input_tokens: (a.cache_creation_input_tokens || 0) + (b.cache_creation_input_tokens || 0),
    cache_read_input_tokens: (a.cache_read_input_tokens || 0) + (b.cache_read_input_tokens || 0),
  };
}

function truncate(s: string, n = 60): string {
  return s.length > n ? s.slice(0, n) + '…' : s;
}

export function parseJSONL(text: string): RawEntry[] {
  const entries: RawEntry[] = [];
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      entries.push(JSON.parse(trimmed));
    } catch { /* skip malformed */ }
  }
  return entries;
}

// Build a tool_use_id -> tool_result map from user messages
function buildToolResultMap(entries: RawEntry[]): Map<string, { content: string; isError: boolean }> {
  const map = new Map<string, { content: string; isError: boolean }>();
  for (const entry of entries) {
    if (entry.type !== 'user' || !entry.message) continue;
    const content = entry.message.content;
    if (!Array.isArray(content)) continue;
    for (const block of content as ContentBlock[]) {
      if (block.type === 'tool_result') {
        const text = typeof block.content === 'string' ? block.content : JSON.stringify(block.content ?? '');
        const isError = block.is_error === true || text.includes('<tool_use_error>');
        map.set(block.tool_use_id, { content: text.slice(0, 2000), isError });
      }
    }
  }
  return map;
}

export function buildConversation(entries: RawEntry[]): ConversationData {
  const relevant = entries.filter(e =>
    e.type === 'user' || e.type === 'assistant'
  );

  const toolResults = buildToolResultMap(relevant);
  const nodes: FlowNode[] = [];
  const subAgentNodes = new Map<string, FlowNode[]>();
  let nodeCounter = 0;

  // Track parentUuid -> generated node id mapping for edge linking
  const uuidToLastNodeId = new Map<string, string>();

  for (const entry of relevant) {
    if (!entry.message) continue;
    const isSubAgent = !!entry.agentId;
    const ts = new Date(entry.timestamp);

    if (entry.type === 'user') {
      const content = entry.message.content;
      const text = typeof content === 'string' ? content : '';
      // Skip pure tool_result user messages (they become tool-result nodes from assistant side)
      if (Array.isArray(content) && (content as ContentBlock[]).every(b => b.type === 'tool_result')) {
        continue;
      }
      if (!text.trim()) continue;
      // Skip internal system messages (task notifications, hook outputs, system reminders)
      if (text.includes('<task-notification>') || text.includes('<system-reminder>') ||
          text.includes('<local-command-') || text.includes('<command-name>') ||
          text.includes('<user-prompt-submit-hook>')) {
        continue;
      }

      const id = `node-${nodeCounter++}`;
      const parentNodeId = entry.parentUuid ? uuidToLastNodeId.get(entry.parentUuid) ?? null : null;
      const node: FlowNode = {
        id, parentId: parentNodeId, timestamp: ts,
        type: 'user-input', label: truncate(text), detail: text,
        isError: false, isStuck: false, isCompression: false, tokens: null,
        children: [], agentId: entry.agentId,
      };
      nodes.push(node);
      uuidToLastNodeId.set(entry.uuid, id);
      if (isSubAgent) {
        if (!subAgentNodes.has(entry.agentId!)) subAgentNodes.set(entry.agentId!, []);
        subAgentNodes.get(entry.agentId!)!.push(node);
      }
      continue;
    }

    // Assistant message: explode content blocks
    const content = entry.message.content;
    if (!Array.isArray(content)) {
      // Simple text response
      const text = typeof content === 'string' ? content : '';
      if (!text.trim()) continue;
      const id = `node-${nodeCounter++}`;
      const parentNodeId = entry.parentUuid ? uuidToLastNodeId.get(entry.parentUuid) ?? null : null;
      nodes.push({
        id, parentId: parentNodeId, timestamp: ts,
        type: 'text-response', label: truncate(text), detail: text,
        isError: false, isStuck: false, isCompression: false, tokens: entry.message.usage ?? null,
        model: entry.message.model, children: [], agentId: entry.agentId,
      });
      uuidToLastNodeId.set(entry.uuid, id);
      continue;
    }

    const blocks = content as ContentBlock[];
    let prevId = entry.parentUuid ? uuidToLastNodeId.get(entry.parentUuid) ?? null : null;
    // Distribute tokens to the first block only (to avoid double counting)
    let tokensAssigned = false;

    for (const block of blocks) {
      const id = `node-${nodeCounter++}`;
      const tokens = !tokensAssigned ? (entry.message.usage ?? null) : null;
      tokensAssigned = true;

      if (block.type === 'thinking') {
        nodes.push({
          id, parentId: prevId, timestamp: ts,
          type: 'thinking', label: truncate(block.thinking, 40),
          detail: block.thinking,
          isError: false, isStuck: false, isCompression: false, tokens,
          model: entry.message.model, children: [], agentId: entry.agentId,
        });
      } else if (block.type === 'text') {
        if (!block.text.trim()) continue;
        nodes.push({
          id, parentId: prevId, timestamp: ts,
          type: 'text-response', label: truncate(block.text),
          detail: block.text,
          isError: false, isStuck: false, isCompression: false, tokens,
          model: entry.message.model, children: [], agentId: entry.agentId,
        });
      } else if (block.type === 'tool_use') {
        // Check if this is a sub-agent spawn (Agent tool)
        const nodeType: FlowNode['type'] = block.name === 'Agent' ? 'sub-agent' : 'tool-call';
        const result = toolResults.get(block.id);
        nodes.push({
          id, parentId: prevId, timestamp: ts,
          type: nodeType, label: block.name, detail: JSON.stringify(block.input, null, 2),
          toolName: block.name,
          isError: result?.isError || false, isStuck: false, isCompression: false, tokens,
          model: entry.message.model, children: [], agentId: entry.agentId,
          toolResult: result?.content,
          toolResultError: result?.isError,
        });
      } else {
        continue;
      }

      prevId = id;
      uuidToLastNodeId.set(entry.uuid, id);
      if (isSubAgent) {
        subAgentNodes.get(entry.agentId!)?.push(nodes[nodes.length - 1]);
      }
    }
  }

  // Build parent-child relationships
  const nodeMap = new Map(nodes.map(n => [n.id, n]));
  for (const node of nodes) {
    if (node.parentId) {
      nodeMap.get(node.parentId)?.children.push(node);
    }
  }

  const totalTokens = nodes.reduce((acc, n) => addUsage(acc, n.tokens), zerousage());
  const timeline = [...nodes].sort((a, b) => a.timestamp.getTime() - b.timestamp.getTime());

  const subAgents = new Map<string, { slug: string; nodes: FlowNode[] }>();
  for (const [agentId, agentNodes] of subAgentNodes) {
    const entry = entries.find(e => e.agentId === agentId);
    subAgents.set(agentId, { slug: entry?.slug || agentId, nodes: agentNodes });
  }

  return {
    sessionId: entries[0]?.sessionId || 'unknown',
    nodes,
    timeline,
    totalTokens,
    subAgents,
  };
}
