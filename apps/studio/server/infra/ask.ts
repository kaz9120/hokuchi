// 道具を使わずに答えだけを返してほしいときに、AI を 1 回呼ぶ。Claude は claude -p、Gemini は agy (Antigravity の CLI)。
// リポジトリの文脈を拾わせないよう、空のフォルダで起こす。答えの中の JSON を取り出して返す
import { spawn } from 'node:child_process'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { AGY_BIN, CLAUDE_BIN } from './config.ts'
import { runEnv } from '../claude/runner.ts'

export type Asked = { answer: any; costUsd: number }
export type Asking = { done: Promise<Asked>; stop: () => void }

const TIMEOUT_MS = 10 * 60_000

/** 答えの文から JSON を取り出す。前後に説明や ``` が付いていても読む */
export function jsonIn(text: string): any {
  const from = text.indexOf('{')
  const to = text.lastIndexOf('}')
  if (from < 0 || to < from) throw new Error('JSON が見つかりません')
  return JSON.parse(text.slice(from, to + 1))
}

function call(bin: string, args: string[], stdin: string | null, label: string, read: (out: string) => Asked): Asking {
  let stop = () => {}
  const done = new Promise<Asked>((ok, ng) => {
    const p = spawn(bin, args, { cwd: mkdtempSync(join(tmpdir(), 'hokuchi-ask-')), stdio: ['pipe', 'pipe', 'pipe'], env: runEnv() })
    let out = ''
    let err = ''
    const timer = setTimeout(() => {
      p.kill('SIGTERM')
      ng(new Error(`${label}: ${TIMEOUT_MS / 60_000} 分たっても答えが返りませんでした`))
    }, TIMEOUT_MS)
    stop = () => p.kill('SIGTERM')
    p.stdout.on('data', (d) => (out += d))
    p.stderr.on('data', (d) => (err += d))
    p.on('error', (e) => {
      clearTimeout(timer)
      ng(new Error(`${label} を起動できませんでした (${e.message})`))
    })
    p.on('close', (code) => {
      clearTimeout(timer)
      try {
        ok(read(out))
      } catch (e) {
        ng(new Error(`${label} の答えを読めませんでした (終了コード ${code}): ${(err.trim() || out.trim() || (e as Error).message).slice(0, 300)}`))
      }
    })
    p.stdin.on('error', () => {})
    p.stdin.end(stdin ?? '')
  })
  return { done, stop: () => stop() }
}

export function askClaude(prompt: string, model: string, label: string): Asking {
  return call(CLAUDE_BIN, ['-p', '--model', model, '--output-format', 'json', '--setting-sources', 'project', '--permission-mode', 'dontAsk'], prompt, label, (out) => {
    const res = JSON.parse(out)
    if (res.is_error) throw new Error(String(res.result ?? '失敗しました'))
    return { answer: jsonIn(String(res.result ?? '')), costUsd: Number(res.total_cost_usd ?? 0) }
  })
}

/** agy はプロンプトを -p の直後の引数で受け取る (標準入力は読まない)。費用は返さない */
export function askGemini(prompt: string, model: string, label: string): Asking {
  return call(AGY_BIN, ['--model', model, '--output-format', 'text', '--print-timeout', '600s', '--disable-slash-commands', '-p', prompt], null, label, (out) => ({ answer: jsonIn(out), costUsd: 0 }))
}
