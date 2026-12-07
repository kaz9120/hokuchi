// 言葉の定義 (design/words.yaml) と、防ぎたいこと (design/prevent.yaml)。
// 画面・書き手の Claude・レビュー役が同じものを読む。写しを持たず、毎回ファイルから読む
import { join } from 'node:path'
import YAML from 'yaml'
import type { Design, Prevent } from '../../shared/types.ts'
import { PREVENT_AT } from '../../shared/types.ts'
import { places } from '../infra/config.ts'
import { invalid } from '../infra/errors.ts'
import { readText, writeText, yamlText } from '../infra/files.ts'

const preventFile = () => join(places.design, 'prevent.yaml')

export function readDesign(): Design {
  const words = YAML.parse(readText(join(places.design, 'words.yaml')) ?? '') ?? {}
  const prevent = YAML.parse(readText(preventFile()) ?? '') ?? {}
  return { words: words.words ?? [], conditions: words.conditions ?? [], prevent: prevent.items ?? [] }
}

function cleanPrevent(p: Partial<Prevent>): Prevent {
  const t = (v: unknown) => String(v ?? '').replace(/\s+/g, ' ').trim()
  const out = { at: p.at as Prevent['at'], prevent: t(p.prevent), check: t(p.check), fail: t(p.fail) }
  if (!PREVENT_AT.includes(out.at)) throw invalid('どこで起きるかを選んでください')
  if (!out.prevent) throw invalid('防ぎたいことを入れてください')
  if (!out.check) throw invalid('見つけ方を入れてください。見つけ方が無いと、レビュー役が使えません')
  if (!out.fail) throw invalid('落ちた例を入れてください。例が無いと、読む人によって解釈が変わります')
  return out
}

/** 頭のコメントを残して書く */
function writePrevent(fn: (items: Prevent[]) => Prevent[]) {
  const text = readText(preventFile()) ?? ''
  const head = text.match(/^(#.*\n)*/)?.[0] ?? ''
  writeText(preventFile(), head + yamlText({ items: fn((YAML.parse(text) ?? {}).items ?? []) }))
}

export function addPrevent(p: Partial<Prevent>) {
  const item = cleanPrevent(p)
  if (readDesign().prevent.some((x) => x.prevent === item.prevent && x.at === item.at)) throw invalid('同じ項目がもうあります')
  writePrevent((items) => [...items, item])
}

/** 直す・消す。画面が読んだときの文 (key) で指す (番号だと、ほかで増減したときにずれる) */
export function editPrevent(key: string, p: Partial<Prevent> | null) {
  if (!readDesign().prevent.some((x) => x.prevent === key)) throw invalid('その項目はもうありません')
  const next = p ? cleanPrevent(p) : null
  writePrevent((items) => items.flatMap((x) => (x.prevent !== key ? [x] : next ? [next] : [])))
}

// ---------------------------------------------------------------- AI に渡す文

const wordsOf = (d: Design, names: string[]) =>
  d.words
    .filter((w) => names.includes(w.in))
    .map((w) => `### ${w.name}\n${w.what}\n- 見分け方: ${w.check}\n- 通る例: ${w.pass}\n- 落ちる例: ${w.fail}`)
    .join('\n\n')

/** 定義と条件と防ぎたいこと。段に関わるものだけを渡す */
export function designText(kinds: ('原案' | 'プロット' | '予告編')[], at: Prevent['at'][]): string {
  const d = readDesign()
  const parts: string[] = []
  if (kinds.length) parts.push(`## 言葉の定義\n\n${wordsOf(d, kinds)}`)
  if (kinds.includes('プロット')) parts.push(`## よい問いの ${d.conditions.length} つの条件\n\n${d.conditions.map((c, i) => `${i + 1}. ${c.name}: ${c.check}（防ぎたいこと: ${c.prevent}）`).join('\n')}`)
  const items = d.prevent.filter((p) => at.includes(p.at))
  if (items.length) parts.push(`## 防ぎたいこと\n\n${items.map((p) => `- ${p.prevent}\n  - 見つけ方: ${p.check}\n  - 落ちた例: ${p.fail}`).join('\n')}`)
  return parts.join('\n\n')
}
