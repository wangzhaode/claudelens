import { useReducer, useCallback } from 'react';
import type { ConversationData, TokenAnalysis } from '../types';
import { parseJSONL, buildConversation } from '../parser/jsonl';
import { parseCodex } from '../parser/codex';
import { parseGemini } from '../parser/gemini';
import { parseOpenCode } from '../parser/opencode';
import { analyzeTokens, detectStuckPatterns, computeDurations, computeCosts, computeContextSizes } from '../parser/analyzer';

interface State {
  conversation: ConversationData | null;
  analysis: TokenAnalysis | null;
  selectedNodeId: string | null;
  loading: boolean;
  error: string | null;
}

type Action =
  | { type: 'LOAD_START' }
  | { type: 'LOAD_SUCCESS'; conversation: ConversationData; analysis: TokenAnalysis }
  | { type: 'LOAD_ERROR'; error: string }
  | { type: 'SELECT_NODE'; id: string | null };

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'LOAD_START': return { ...state, loading: true, error: null };
    case 'LOAD_SUCCESS': return { ...state, loading: false, conversation: action.conversation, analysis: action.analysis, selectedNodeId: null };
    case 'LOAD_ERROR': return { ...state, loading: false, error: action.error };
    case 'SELECT_NODE': return { ...state, selectedNodeId: action.id };
  }
}

export function useConversation() {
  const [state, dispatch] = useReducer(reducer, {
    conversation: null, analysis: null, selectedNodeId: null, loading: false, error: null,
  });

  const loadFile = useCallback((text: string, tool: string = 'claude') => {
    dispatch({ type: 'LOAD_START' });
    try {
      let conversation: ConversationData;

      if (tool === 'codex') {
        const nodes = parseCodex(text);
        if (nodes.length === 0) throw new Error('No valid entries found');
        conversation = { sessionId: 'codex-session', nodes };
      } else if (tool === 'gemini') {
        const nodes = parseGemini(text);
        if (nodes.length === 0) throw new Error('No valid entries found');
        conversation = { sessionId: 'gemini-session', nodes };
      } else if (tool === 'opencode') {
        const nodes = parseOpenCode(text);
        if (nodes.length === 0) throw new Error('No valid entries found');
        conversation = { sessionId: 'opencode-session', nodes };
      } else {
        const entries = parseJSONL(text);
        if (entries.length === 0) throw new Error('No valid entries found');
        conversation = buildConversation(entries);
      }

      detectStuckPatterns(conversation.nodes);
      computeDurations(conversation.nodes);
      computeCosts(conversation.nodes);
      computeContextSizes(conversation.nodes);
      const analysis = analyzeTokens(conversation.nodes);
      dispatch({ type: 'LOAD_SUCCESS', conversation, analysis });
    } catch (e: any) {
      dispatch({ type: 'LOAD_ERROR', error: e.message });
    }
  }, []);

  const selectNode = useCallback((id: string | null) => {
    dispatch({ type: 'SELECT_NODE', id });
  }, []);

  return { ...state, loadFile, selectNode };
}
