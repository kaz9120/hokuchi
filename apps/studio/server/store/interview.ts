// 記事のインタビューの状態 (works/<id>/interview.yaml)。サーバだけが書く。
// Claude は proposals.yaml の interview に、最新の答えから分かったことを書く。サーバが実行のあとに引用を照らし、照らせたものだけをここに写す
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import YAML from 'yaml'
import { coverage, describe, emptyInterview, finished, limitOf, mergeInterview, nextAsk, type Interview, type InterviewProposal } from '../../shared/interview.ts'
import type { InterviewView } from '../../shared/types.ts'
import { writeText, yamlText } from '../infra/files.ts'

export const interviewFile = (dir: string) => join(dir, 'interview.yaml')

const HEADER = '# 記事のインタビューの状態。studio のサーバだけが書く。Claude は proposals.yaml の interview に案を書く\n'

type Stored = Interview & { rejected?: string[] }

export function readInterview(dir: string): { state: Interview; rejected: string[] } {
  const file = interviewFile(dir)
  if (!existsSync(file)) return { state: emptyInterview(), rejected: [] }
  const { rejected = [], ...state } = (YAML.parse(readFileSync(file, 'utf8')) ?? {}) as Stored
  return { state: { ...emptyInterview(), ...state }, rejected }
}

export function writeInterview(dir: string, state: Interview, rejected: string[] = []) {
  writeText(interviewFile(dir), HEADER + yamlText({ ...state, ...(rejected.length ? { rejected } : {}) }))
}

/** 話者の言葉。引用はここに無ければ写さない。原案から写した話した記録と、この作品で話したこと (Claude の問いは入らない) */
export function spokenIn(dir: string): string {
  return ['genan.md', 'material.md'].map((f) => join(dir, f)).filter(existsSync).map((f) => readFileSync(f, 'utf8')).join('\n\n')
}

/** この段で話者に聞いた回数。インタビューの段で Claude が返事を終えた回数を、段に入った時から数える (1 回の返事で 1 問だけ聞く) */
export function askedIn(dir: string, since?: string): number {
  const file = join(dir, 'runs.jsonl')
  if (!existsSync(file)) return 0
  return readFileSync(file, 'utf8')
    .split('\n')
    .filter(Boolean)
    .flatMap((l) => {
      try {
        return [JSON.parse(l)]
      } catch {
        return []
      }
    })
    .filter((r) => r.type === 'end' && r.what === 'claude' && r.step === 'interview' && r.result === 'done' && (!since || r.at >= since)).length
}

/** 案を写したらどうなるか。写すのはサーバ (mergeProposed)。Claude が次の問いを決める前に、同じ計算で確かめる */
export function preview(dir: string, proposal: InterviewProposal | undefined, since?: string) {
  const { state } = readInterview(dir)
  const { next, rejected } = mergeInterview(state, proposal, spokenIn(dir))
  // 返事を終えると 1 問と数えるので、これから聞く問いは asked + 1 問目
  const asked = askedIn(dir, since)
  return { state: next, rejected, asked, next: nextAsk(next, asked) }
}

export function viewOf(dir: string, since?: string): InterviewView {
  const { state, rejected } = readInterview(dir)
  const asked = askedIn(dir, since)
  const next = nextAsk(state, asked)
  return { state, next: describe(state, next), done: finished(state, asked).ok, asked, limit: limitOf(state), coverage: coverage(state), rejected }
}
