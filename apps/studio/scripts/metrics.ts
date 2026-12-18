// 記事づくりの手間を、作品ごとに数える。工程を変えたら、前後でこの数字を比べる。
//
//   書く段      書く段で Claude を動かした回数
//   原稿の発言  原稿の段で話者が話した回数 (往復の目安)
//   いまいち    原稿の段の発言のうち「いまいち」を含むもの。全体への感想は直す手がかりにならないので、減らしたい
//   初稿の残り  公開版の文のうち、初稿に元の文があるものの割合 (3 文字ずつの重なりが 6 割以上)。
//               初稿は first.md。2026-12 より前の作品には無いので、最終原稿 (made/index.md) で代わりに測り、「最終」と書く
//
// 使い方: node --experimental-strip-types apps/studio/scripts/metrics.ts [作品の id ...]
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import YAML from 'yaml'
import { places } from '../server/infra/config.ts'

const read = (f: string) => (existsSync(f) ? readFileSync(f, 'utf8') : '')
const lines = (f: string) => read(f).split('\n').filter((l) => l.trim()).map((l) => JSON.parse(l))

/** 本文だけにする。front matter・画像・印・URL は比べない */
const body = (t: string) =>
  t
    .replace(/^---[\s\S]*?---\n/, '')
    .replace(/!\[.*?\]\(.*?\)/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/https?:\/\/\S+/g, '')
const sentences = (t: string) => body(t).split(/(?<=[。！？])|\n/).map((s) => s.trim()).filter((s) => s.length > 4)
const flat = (s: string) => s.replace(/\s|[、。，．,.!！?？「」『』（）()#*>-]/g, '')
const grams = (s: string) => Array.from({ length: Math.max(0, s.length - 2) }, (_, i) => s.slice(i, i + 3))

/** 公開版の文のうち、原稿に元の文があるものの割合 */
export function kept(draft: string, published: string): { kept: number; of: number } {
  const all = flat(body(draft))
  const ss = sentences(published).map(flat).filter((s) => s.length >= 5)
  const hit = ss.filter((s) => {
    const g = grams(s)
    return g.filter((x) => all.includes(x)).length / g.length >= 0.6
  })
  return { kept: hit.length, of: ss.length }
}

function measure(id: string) {
  const dir = join(places.works, id)
  const work = YAML.parse(read(join(dir, 'work.yaml')) || '{}') ?? {}
  if (work.kind !== 'note') return null
  const runs = lines(join(dir, 'runs.jsonl'))
  const drafts = runs.filter((r) => r.type === 'start' && r.step === 'draft' && r.what === 'claude').length
  let step = ''
  const said: string[] = []
  for (const c of lines(join(dir, 'chat.jsonl'))) {
    if (c.role === 'system' && /「(.+?)」に進みました/.test(c.text)) step = c.text.match(/「(.+?)」/)[1]
    // ターミナルで書いた原稿を取り込んだ作品は、原稿の段から始まる
    if (c.role === 'system' && /原稿のステップから始めます/.test(c.text)) step = '原稿'
    if (c.role === 'you' && step === '原稿') said.push(c.text)
  }
  const meh = said.filter((t) => /いまいち|イマイチ/.test(t)).length
  const ref = work.shipped?.ref
  const published = ref ? read(join(places.archive, ref, 'index.md')) : ''
  // 2026-12-15 の作品だけは、初稿を手で history/ に残していた
  const hist = join(dir, 'history')
  const v1 = existsSync(hist) ? readdirSync(hist).map((d) => join(hist, d, 'draft-v1.md')).find(existsSync) : undefined
  const first = read(join(dir, 'first.md')) || (v1 ? read(v1) : '')
  const draft = first || read(join(dir, 'made', 'index.md'))
  const k = published && draft ? kept(draft, published) : null
  return { id, drafts, said: said.length, meh, kept: k ? `${k.kept}/${k.of} (${Math.round((100 * k.kept) / k.of)}%)${first ? '' : ' 最終'}` : '-' }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
const ids = process.argv.slice(2).length ? process.argv.slice(2) : readdirSync(places.works).filter((d) => /^\d{4}-\d{2}-\d{2}-[a-z0-9]{4}$/.test(d)).sort()
console.log(['作品', '書く段', '原稿の発言', 'いまいち', '初稿の残り'].join('\t'))
for (const id of ids) {
  const m = measure(id)
  if (m) console.log([m.id, m.drafts, m.said, m.meh, m.kept].join('\t'))
}
}
