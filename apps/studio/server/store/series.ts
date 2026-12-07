// シリーズ (hokuchi-private/series.yaml)。大きな問いと、答えに近づく日付だけを持つ。
// どの作品が属するかは原案の側 (work.series) に持ち、ここには写さない
import YAML from 'yaml'
import type { Series } from '../../shared/types.ts'
import { places } from '../infra/config.ts'
import { invalid } from '../infra/errors.ts'
import { readText, writeText, yamlText } from '../infra/files.ts'

const HEAD = '# シリーズ。答えがまだ出ていない 1 つの問いを、複数の本編で追う。studio の「シリーズ」の画面が書く\n'

export function listSeries(): Series[] {
  const raw = (YAML.parse(readText(places.series) ?? '') ?? {}).series ?? []
  return raw.map((s: any) => ({ id: String(s.id), name: String(s.name ?? ''), question: String(s.question ?? ''), milestones: (s.milestones ?? []).map((m: any) => ({ date: String(m.date ?? ''), what: String(m.what ?? ''), ...(m.url ? { url: String(m.url) } : {}) })) }))
}

export function saveSeries(input: Partial<Series>): Series {
  const name = String(input.name ?? '').trim()
  const question = String(input.question ?? '').trim()
  if (!name) throw invalid('シリーズの名前を入れてください')
  if (!question) throw invalid('大きな問いを入れてください')
  const milestones = (input.milestones ?? []).filter((m) => m.date && m.what.trim()).sort((a, b) => a.date.localeCompare(b.date))
  const all = listSeries()
  const s: Series = { id: input.id ?? `s${Date.now().toString(36)}`, name, question, milestones }
  const i = all.findIndex((x) => x.id === s.id)
  if (i >= 0) all[i] = s
  else all.push(s)
  writeText(places.series, HEAD + yamlText({ series: all }))
  return s
}
