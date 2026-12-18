// 記事のインタビューで、Claude が次に聞くことを確かめるコマンド。studio の中の Claude だけが動かす。
//   node --experimental-strip-types apps/studio/scripts/interview.ts <作品のフォルダの絶対パス>
// proposals.yaml の interview (最新の答えから分かったこと) を、サーバと同じ計算で状態に重ね、写せない案と、次に聞くことを出す。ファイルは書かない
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import YAML from 'yaml'
import { coverage, describe } from '../shared/interview.ts'
import { preview } from '../server/store/interview.ts'

const dir = process.argv[2]
if (!dir) {
  console.error('使い方: interview.ts <作品のフォルダの絶対パス>')
  process.exit(2)
}
const read = (f: string) => {
  try {
    return YAML.parse(readFileSync(join(dir, f), 'utf8')) ?? {}
  } catch (e) {
    console.error(`${f} を読めません: ${(e as Error).message}`)
    process.exit(2)
  }
}
const work = read('work.yaml')
const proposals = read('proposals.yaml')
const r = preview(dir, proposals.interview, work.interviewSince)
const c = coverage(r.state)
const out = [
  r.rejected.length ? `写せない案 (引用を話者の言葉そのままに直すか、案から外す):\n${r.rejected.map((x) => `- ${x}`).join('\n')}` : '写せない案: なし',
  `聞いた問い: ${r.asked}`,
  `必須の欄: ${c.total} のうち、埋まった ${c.filled}・わからない ${c.unknown}・飛ばした ${c.skipped}・まだ ${c.empty}`,
  r.next.kind === 'done' ? `次に聞くこと: なし (${describe(r.state, r.next)})。問いを書かず、聞き終えたと伝える` : `次に聞くこと: ${describe(r.state, r.next)}`,
]
console.log(out.join('\n'))
