// 記事と公開済みの発表を、Hokuchi (hokuchi.y-kaz.com) へ移すための一覧を作る。移したら消す。
//
//   node migration/build.mjs   → migration/works.json と、書き換えたファイル (migration/files/)
//
// 画像と、そのまま移す文字のファイルは、一覧からもとの場所を指す。

import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, join, relative } from 'node:path'

const root = join(import.meta.dirname, '..')
const read = (p) => readFileSync(join(root, p), 'utf8')
const walk = (dir) =>
  readdirSync(join(root, dir), { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile())
    .map((e) => relative(root, join(e.parentPath, e.name)))
    .sort()

rmSync(join(root, 'migration/files'), { recursive: true, force: true })
/** 何度作っても同じ ID にする。途中で止まっても、続きから入れられる */
const idOf = (key) => createHash('sha256').update(key).digest('base64url').replace(/[-_]/g, '').slice(0, 12)
/** 書き換えた文字を置き、その場所を返す */
const put = (id, path, body) => {
  const to = join('migration/files', id, path)
  mkdirSync(dirname(join(root, to)), { recursive: true })
  writeFileSync(join(root, to), body)
  return to
}

function article(dir) {
  const md = read(`${dir}/index.md`)
  const [, front, body] = md.match(/^---\n([\s\S]*?)\n---\n\n?([\s\S]*)$/)
  const value = (key) => {
    const v = front.match(new RegExp(`^${key}: (.*)$`, 'm'))?.[1]
    return v?.startsWith('"') ? JSON.parse(v) : (v ?? null)
  }
  const tags = [...(front.split(/^hashtags:\n/m)[1] ?? '').matchAll(/^ {2}- (.*)$/gm)].map((m) =>
    m[1].startsWith('"') ? JSON.parse(m[1]) : m[1],
  )
  const id = idOf(value('note_key'))
  const assets = walk(dir).filter((p) => p.includes('/assets/'))
  return {
    id,
    kind: 'article',
    title: value('title'),
    tags,
    cover: value('eyecatch'),
    url: value('note_url'),
    date: value('published_at').slice(0, 10),
    files: [
      { path: 'article.md', from: put(id, 'article.md', body) },
      { path: 'source.json', from: `${dir}/source.json` },
      ...assets.map((from) => ({ path: relative(dir, from), from })),
    ],
  }
}

const THEME = 'packages/stage/src/themes/mosh'
/** 発表の外にあった部品とテーマを、作品の中のファイルとして読むように書き換える */
function rewrite(path, body) {
  const up = path.includes('/') ? '../' : './'
  return body
    .replace(/'(?:\.\.\/)+parts\//g, `'${up}parts/`)
    .replace(/'@hokuchi\/stage\/themes\/mosh\//g, `'${up}theme-mosh/`)
    .replace(/'@hokuchi\/stage\/themes\/mosh'/g, `'${up}theme-mosh'`)
    .replace(/'\.\.\/\.\.\/runtime\/types'/g, "'@hokuchi/stage'")
    .replace(/^\/\/\/ <reference types="vite\/client" \/>\n/m, '')
}

const USER_ROUND = `import type { CSSProperties } from 'react'

/** 人型。Lucide の UserRound (ISC License) */
export const UserRound = ({ size = 24, strokeWidth = 2, color = 'currentColor', style }: { size?: number; strokeWidth?: number; color?: string; style?: CSSProperties }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke={color} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round" style={style} aria-hidden>
    <circle cx="12" cy="8" r="5" />
    <path d="M20 21a8 8 0 0 0-16 0" />
  </svg>
)
`

function talk(dir) {
  const [, y, m, d, tag] = dir.match(/^talks\/(\d{4})_(\d\d)_(\d\d)_([^_]+)_/)
  const id = idOf(dir)
  const sources = new Map()
  for (const from of walk(dir)) {
    const path = relative(dir, from)
    // 聴衆役の記録と作業の出力は、もう使わない
    if (/^(out|reads|archive)\/|^(feedback|readers)\.yaml$/.test(path)) continue
    sources.set(path, from)
  }
  const texts = [...sources.values()].filter((p) => /\.tsx?$/.test(p)).map(read).join('\n')
  if (texts.includes('parts/cover') || texts.includes('parts/profile')) {
    for (const from of walk('parts')) {
      if (texts.includes(`parts/${from.split('/')[1]}`)) sources.set(from, from)
    }
  }
  if (texts.includes('themes/mosh')) {
    for (const from of walk(THEME)) sources.set(`theme-mosh/${relative(THEME, from)}`, from)
  }
  const files = []
  for (const [path, from] of sources) {
    if (!/\.(tsx?|css)$/.test(path)) {
      files.push({ path, from })
      continue
    }
    let body = rewrite(path, read(from))
    if (body.includes("from 'lucide-react'")) {
      body = body.replace("from 'lucide-react'", "from './_user-round'")
      files.push({ path: 'scenes/_user-round.tsx', from: put(id, 'scenes/_user-round.tsx', USER_ROUND) })
    }
    if (body.includes('import.meta.glob')) {
      const scenes = [...sources.keys()].filter((p) => /^scenes\/[^_][^/]*\.tsx$/.test(p))
      const name = (p) => p.slice(7, -4).replace(/-(\w)/g, (_, c) => c.toUpperCase())
      const imports = scenes.map((p) => `import ${name(p)} from './${p.slice(0, -4)}'`).join('\n')
      body = body
        .replace(/^import \{ coverBackground.*$/m, (line) => `${line}\n${imports}`)
        .replace(/^const modules = import\.meta\.glob.*$/m, `const modules: SceneDef[] = [${scenes.map(name).join(', ')}]`)
        .replace('Object.values(modules).map((m) => [m.default.id, m.default])', 'modules.map((scene) => [scene.id, scene])')
    }
    const same = body === read(from)
    files.push({ path, from: same ? from : put(id, path, body) })
  }
  const entry = read(`${dir}/talk.tsx`)
  // 題は talk.tsx の、defineTalk の中のもの
  const title = entry.slice(entry.indexOf('defineTalk({')).match(/\n {2}title: '(.*)',/)[1]
  const description = entry.match(/\n {2}description:\s*'(.*)',/)[1]
  const event = entry.match(/\n {2}event: \{ name: (?:'([^']*)'|"([^"]*)")/)
  const date = `${y}-${m}-${d}`
  return {
    id,
    kind: 'talk',
    title,
    tags: [tag],
    cover: null,
    url: null,
    date,
    files,
    release: { slug: `${date}-${tag.toLowerCase()}`, title, description, date, event: event?.[1] ?? event?.[2] ?? null },
  }
}

const dirs = (base, test) =>
  readdirSync(join(root, base), { withFileTypes: true })
    .filter((e) => e.isDirectory() && test.test(e.name))
    .map((e) => `${base}/${e.name}`)
    .sort()

const works = [
  ...dirs('articles/note', /^\d{4}-/).map(article),
  ...dirs('talks', /^\d{4}_/).map(talk),
  // 書き手の手引き。1 人に 1 つで、画面の「書き方の手引き」に出る
  { id: idOf('guides'), kind: 'guide', title: 'Guides', tags: [], cover: null, url: null, date: null, files: walk('migration/guides').map((from) => ({ path: relative('migration/guides', from), from })) },
]
writeFileSync(join(root, 'migration/works.json'), `${JSON.stringify(works, null, 1)}\n`)
console.log(`記事 ${works.filter((w) => w.kind === 'article').length} 本、発表 ${works.filter((w) => w.kind === 'talk').length} 本、ファイル ${works.reduce((n, w) => n + w.files.length, 0)} 個`)
