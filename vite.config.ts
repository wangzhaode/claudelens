import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import fs from 'fs'
import path from 'path'
import os from 'os'
import type { Connect, Plugin } from 'vite'

import { execSync } from 'child_process'

const HOME = os.homedir()
const CLAUDE_DIR = path.join(HOME, '.claude', 'projects')
const CODEX_DIR = path.join(HOME, '.codex', 'sessions')
const GEMINI_DIR = path.join(HOME, '.gemini', 'tmp')
const OPENCODE_DB = path.join(HOME, '.local', 'share', 'opencode', 'opencode.db')

// Pricing per 1M tokens: [input, output, cache_read, cache_create]
const MODEL_PRICING: Record<string, [number, number, number, number]> = {
  'opus':   [15, 75, 1.5, 18.75],
  'sonnet': [3, 15, 0.3, 3.75],
  'haiku':  [0.8, 4, 0.08, 1],
}

function getModelKey(model: string): string {
  if (!model) return 'sonnet'
  const m = model.toLowerCase()
  if (m.includes('opus')) return 'opus'
  if (m.includes('haiku')) return 'haiku'
  if (m.includes('sonnet')) return 'sonnet'
  return 'unknown'
}

function calcCost(model: string, input: number, output: number, cacheRead: number, cacheCreate: number): number {
  const key = getModelKey(model)
  const p = MODEL_PRICING[key] || MODEL_PRICING['sonnet']
  return input * p[0] / 1e6 + output * p[1] / 1e6 + cacheRead * p[2] / 1e6 + cacheCreate * p[3] / 1e6
}

function extractFirstUserMessage(lines: string[], type: 'claude' | 'codex'): string {
  for (const line of lines.slice(0, 50)) {
    if (!line.trim()) continue
    try {
      const obj = JSON.parse(line)
      if (type === 'claude') {
        if ((obj.type === 'human' || obj.type === 'user') && obj.message?.content) {
          const text = typeof obj.message.content === 'string'
            ? obj.message.content
            : Array.isArray(obj.message.content)
              ? obj.message.content.filter((b: any) => b.type === 'text').map((b: any) => b.text).join(' ')
              : ''
          if (text.trim()) return text.trim().slice(0, 80)
        }
      } else if (type === 'codex') {
        if (obj.type === 'event_msg' && obj.payload?.type === 'user_message' && obj.payload?.message) {
          return obj.payload.message.trim().slice(0, 80)
        }
        if (obj.type === 'response_item' && obj.payload?.role === 'user') {
          const content = obj.payload.content
          if (Array.isArray(content)) {
            const text = content
              .filter((b: any) => b.type === 'input_text')
              .map((b: any) => b.text)
              .join(' ')
              .replace(/<[^>]+>/g, '') // strip XML tags like <environment_context>
              .trim()
            if (text && text.length > 5) return text.slice(0, 80)
          }
        }
      }
    } catch {}
  }
  return ''
}

// ── SQLite helper (uses sqlite3 CLI) ───────────────────
function sqlite3Query(dbPath: string, sql: string): string {
  try {
    return execSync(`sqlite3 "${dbPath}" "${sql}"`, { encoding: 'utf-8', timeout: 5000 })
  } catch { return '' }
}

// ── OpenCode projects listing ──────────────────────────
function listOpenCodeProjects(): any[] {
  if (!fs.existsSync(OPENCODE_DB)) return []
  const projectRows = sqlite3Query(OPENCODE_DB,
    "SELECT id, name, worktree FROM project ORDER BY time_updated DESC"
  ).trim().split('\n').filter(Boolean)

  const projects: any[] = []
  for (const row of projectRows) {
    const [id, name, worktree] = row.split('|')
    if (!id) continue
    const sessionRows = sqlite3Query(OPENCODE_DB,
      `SELECT id, title, time_created, time_updated FROM session WHERE project_id='${id}' ORDER BY time_updated DESC`
    ).trim().split('\n').filter(Boolean)

    const sessions = sessionRows.map(sr => {
      const [sid, title, tc, tu] = sr.split('|')
      return { id: sid, size: 0, mtime: Number(tu) || Number(tc) || 0, title: title || '' }
    })
    if (sessions.length === 0) continue

    projects.push({
      dirName: id,
      projectPath: worktree || name || id,
      sessionCount: sessions.length,
      totalSize: 0,
      latestMtime: sessions[0]?.mtime || 0,
      sessions,
    })
  }
  return projects
}

// ── Codex projects listing ─────────────────────────────
function listCodexProjects(): any[] {
  if (!fs.existsSync(CODEX_DIR)) return []
  const projects = new Map<string, { sessions: any[]; totalSize: number; latestMtime: number }>()

  function scanDir(dir: string) {
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const fp = path.join(dir, entry.name)
      if (entry.isDirectory()) { scanDir(fp); continue }
      if (!entry.name.endsWith('.jsonl')) continue
      const stat = fs.statSync(fp)
      // Extract cwd from session_meta
      let cwd = 'unknown'
      let title = ''
      try {
        const content = fs.readFileSync(fp, 'utf-8')
        const lines = content.split('\n')
        for (const line of lines.slice(0, 5)) {
          if (!line.trim()) continue
          try {
            const obj = JSON.parse(line)
            if (obj.type === 'session_meta' && obj.payload?.cwd) {
              cwd = obj.payload.cwd
              break
            }
          } catch {}
        }
        title = extractFirstUserMessage(lines, 'codex')
      } catch {}

      const dirKey = cwd.replace(/\//g, '-').replace(/^-/, '')
      if (!projects.has(dirKey)) projects.set(dirKey, { sessions: [], totalSize: 0, latestMtime: 0 })
      const p = projects.get(dirKey)!
      p.sessions.push({ id: fp, size: stat.size, mtime: stat.mtimeMs, title })
      p.totalSize += stat.size
      if (stat.mtimeMs > p.latestMtime) p.latestMtime = stat.mtimeMs
    }
  }
  scanDir(CODEX_DIR)

  return Array.from(projects.entries()).map(([dirKey, p]) => {
    p.sessions.sort((a, b) => b.mtime - a.mtime)
    return {
      dirName: dirKey,
      projectPath: dirKey.replace(/-/g, '/'),
      sessionCount: p.sessions.length,
      totalSize: p.totalSize,
      latestMtime: p.latestMtime,
      sessions: p.sessions,
    }
  }).sort((a, b) => b.latestMtime - a.latestMtime)
}

// ── Gemini projects listing ────────────────────────────
function listGeminiProjects(): any[] {
  if (!fs.existsSync(GEMINI_DIR)) return []
  const sessions: any[] = []

  for (const entry of fs.readdirSync(GEMINI_DIR, { withFileTypes: true })) {
    if (!entry.isDirectory()) continue
    const logsPath = path.join(GEMINI_DIR, entry.name, 'logs.json')
    if (!fs.existsSync(logsPath)) continue
    const stat = fs.statSync(logsPath)
    let title = ''
    try {
      const data = JSON.parse(fs.readFileSync(logsPath, 'utf-8'))
      if (Array.isArray(data)) {
        const first = data.find((e: any) => e.type === 'user' && e.message)
        if (first) title = first.message.trim().slice(0, 80)
      }
    } catch {}
    sessions.push({ id: entry.name, size: stat.size, mtime: stat.mtimeMs, title })
  }
  sessions.sort((a, b) => b.mtime - a.mtime)

  // Single "project" containing all sessions
  if (sessions.length === 0) return []
  return [{
    dirName: 'gemini-sessions',
    projectPath: '~/.gemini/tmp',
    sessionCount: sessions.length,
    totalSize: sessions.reduce((a, s) => a + s.size, 0),
    latestMtime: sessions[0]?.mtime || 0,
    sessions,
  }]
}

function claudeApiPlugin(): Plugin {
  return {
    name: 'claude-api',
    configureServer(server) {
      server.middlewares.use(((req, res, next) => {
        if (!req.url?.startsWith('/api/')) return next()
        res.setHeader('Content-Type', 'application/json')

        // GET /api/tools
        if (req.url === '/api/tools') {
          const tools = [
            { id: 'claude', name: 'Claude Code', icon: 'icon_claude', found: fs.existsSync(CLAUDE_DIR) },
            { id: 'codex', name: 'Codex', icon: 'icon_codex', found: fs.existsSync(CODEX_DIR) },
            { id: 'gemini', name: 'Gemini CLI', icon: 'icon_gemini', found: fs.existsSync(GEMINI_DIR) },
            { id: 'opencode', name: 'OpenCode', icon: 'icon_opencode', found: fs.existsSync(OPENCODE_DB) },
          ]
          res.end(JSON.stringify(tools))
          return
        }

        // GET /api/projects?tool=xxx
        if (req.url.startsWith('/api/projects')) {
          const url = new URL(req.url, 'http://localhost')
          const tool = url.searchParams.get('tool') || 'claude'
          try {
            if (tool === 'codex') {
              res.end(JSON.stringify(listCodexProjects()))
            } else if (tool === 'opencode') {
              res.end(JSON.stringify(listOpenCodeProjects()))
            } else if (tool === 'gemini') {
              res.end(JSON.stringify(listGeminiProjects()))
            } else {
              // Claude - existing logic
              const projects: any[] = []
              if (!fs.existsSync(CLAUDE_DIR)) { res.end('[]'); return }
              for (const dir of fs.readdirSync(CLAUDE_DIR)) {
                const dirPath = path.join(CLAUDE_DIR, dir)
                if (!fs.statSync(dirPath).isDirectory()) continue
                const jsonlFiles = fs.readdirSync(dirPath).filter(f => f.endsWith('.jsonl'))
                if (jsonlFiles.length === 0) continue
                const projectPath = dir.replace(/-/g, '/')
                let totalSize = 0, latestMtime = 0
                const sessions: any[] = []
                for (const f of jsonlFiles) {
                  const fp = path.join(dirPath, f)
                  const stat = fs.statSync(fp)
                  totalSize += stat.size
                  if (stat.mtimeMs > latestMtime) latestMtime = stat.mtimeMs
                  const lines = fs.readFileSync(fp, 'utf-8').split('\n')
                  const title = extractFirstUserMessage(lines, 'claude')
                  sessions.push({ id: f.replace('.jsonl', ''), size: stat.size, mtime: stat.mtimeMs, title })
                }
                sessions.sort((a, b) => b.mtime - a.mtime)
                projects.push({ dirName: dir, projectPath, sessionCount: jsonlFiles.length, totalSize, latestMtime, sessions })
              }
              projects.sort((a, b) => b.latestMtime - a.latestMtime)
              res.end(JSON.stringify(projects))
            }
          } catch (e: any) { res.statusCode = 500; res.end(JSON.stringify({ error: e.message })) }
          return
        }

        // GET /api/session?tool=xxx&dir=xxx&id=yyy
        if (req.url.startsWith('/api/session?')) {
          const url = new URL(req.url, 'http://localhost')
          const tool = url.searchParams.get('tool') || 'claude'
          const dir = url.searchParams.get('dir'), id = url.searchParams.get('id')
          if (!id) { res.statusCode = 400; res.end(JSON.stringify({ error: 'Missing id' })); return }
          try {
            if (tool === 'opencode') {
              // Query messages and parts from SQLite
              const msgRows = sqlite3Query(OPENCODE_DB,
                `SELECT id, data FROM message WHERE session_id='${id}' ORDER BY time_created ASC`
              ).trim().split('\n').filter(Boolean)
              const messages = msgRows.map(r => {
                const idx = r.indexOf('|')
                return { id: r.slice(0, idx), data: r.slice(idx + 1) }
              })
              const partRows = sqlite3Query(OPENCODE_DB,
                `SELECT id, message_id, data FROM part WHERE session_id='${id}' ORDER BY time_created ASC`
              ).trim().split('\n').filter(Boolean)
              const parts = partRows.map(r => {
                const [pid, ...rest] = r.split('|')
                const mid = rest[0]
                const data = rest.slice(1).join('|')
                return { id: pid, message_id: mid, data }
              })
              res.end(JSON.stringify({ content: JSON.stringify({ messages, parts }) }))
              return
            }

            let fp: string
            if (tool === 'codex') {
              fp = id // codex stores full path as id
            } else if (tool === 'gemini') {
              fp = path.join(GEMINI_DIR, id, 'logs.json')
            } else {
              if (!dir) { res.statusCode = 400; res.end(JSON.stringify({ error: 'Missing dir' })); return }
              fp = path.join(CLAUDE_DIR, dir, `${id}.jsonl`)
            }
            if (!fs.existsSync(fp)) { res.statusCode = 404; res.end(JSON.stringify({ error: 'Not found' })); return }
            res.end(JSON.stringify({ content: fs.readFileSync(fp, 'utf-8') }))
          } catch (e: any) { res.statusCode = 500; res.end(JSON.stringify({ error: e.message })) }
          return
        }

        // GET /api/project-stats?dir=xxx&tool=xxx
        if (req.url.startsWith('/api/project-stats?')) {
          const url = new URL(req.url, 'http://localhost')
          const tool = url.searchParams.get('tool') || 'claude'
          const dir = url.searchParams.get('dir')
          if (!dir) { res.statusCode = 400; res.end(JSON.stringify({ error: 'Missing dir' })); return }

          // For non-claude tools, return minimal stats
          if (tool !== 'claude') {
            res.end(JSON.stringify({ totalInput: 0, totalOutput: 0, totalCacheRead: 0, totalCacheCreate: 0, estimatedCost: 0, totalDurationMs: 0, modelBreakdown: {} }))
            return
          }

          const dirPath = path.join(CLAUDE_DIR, dir)
          if (!fs.existsSync(dirPath)) { res.statusCode = 404; res.end(JSON.stringify({ error: 'Not found' })); return }
          try {
            let totalInput = 0, totalOutput = 0, totalCacheRead = 0, totalCacheCreate = 0
            let minTs = Infinity, maxTs = 0
            let totalCost = 0
            const modelBreakdown: Record<string, { input: number; output: number; cacheRead: number; cacheCreate: number; cost: number }> = {}
            for (const f of fs.readdirSync(dirPath).filter(f => f.endsWith('.jsonl'))) {
              for (const line of fs.readFileSync(path.join(dirPath, f), 'utf-8').split('\n')) {
                if (!line.trim()) continue
                try {
                  const entry = JSON.parse(line)
                  const u = entry.message?.usage
                  const model = entry.message?.model || 'unknown'
                  if (u) {
                    const inp = u.input_tokens || 0, out = u.output_tokens || 0
                    const cr = u.cache_read_input_tokens || 0, cc = u.cache_creation_input_tokens || 0
                    totalInput += inp; totalOutput += out; totalCacheRead += cr; totalCacheCreate += cc
                    const cost = calcCost(model, inp, out, cr, cc)
                    totalCost += cost
                    const key = getModelKey(model)
                    const displayName = model === 'unknown' ? 'unknown' : model
                    const bk = key === 'unknown' ? displayName : key
                    if (!modelBreakdown[bk]) modelBreakdown[bk] = { input: 0, output: 0, cacheRead: 0, cacheCreate: 0, cost: 0 }
                    modelBreakdown[bk].input += inp; modelBreakdown[bk].output += out
                    modelBreakdown[bk].cacheRead += cr; modelBreakdown[bk].cacheCreate += cc
                    modelBreakdown[bk].cost += cost
                  }
                  if (entry.timestamp) {
                    const t = new Date(entry.timestamp).getTime()
                    if (t < minTs) minTs = t
                    if (t > maxTs) maxTs = t
                  }
                } catch {}
              }
            }
            const totalDurationMs = maxTs > minTs ? maxTs - minTs : 0
            res.end(JSON.stringify({ totalInput, totalOutput, totalCacheRead, totalCacheCreate, estimatedCost: totalCost, totalDurationMs, modelBreakdown }))
          } catch (e: any) { res.statusCode = 500; res.end(JSON.stringify({ error: e.message })) }
          return
        }

        next()
      }) as Connect.NextHandleFunction)
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), claudeApiPlugin()],
})
