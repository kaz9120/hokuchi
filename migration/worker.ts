// Hokuchi へ移すための、一度だけ使う Worker。GET /?token=…&n=20 を呼ぶたびに、まだ入っていない
// ファイルを n 個入れて、残りの数を返す。全部入ると、発表を公開の状態にする。

import { Store } from '../../hidoko/apps/hokuchi/workers/store'
import { publish, releaseOf } from '../../hidoko/apps/hokuchi/workers/talks/release'
import type { Env as AppEnv } from '../../hidoko/apps/hokuchi/workers/types'
import { assetType } from '../../hidoko/apps/hokuchi/workers/paths'

interface Env extends AppEnv {
  /** 一覧とファイルを読む場所 */
  SOURCE: string
  USER_ID: string
  TOKEN: string
}

interface Item {
  id: string
  kind: string
  title: string
  tags: string[]
  cover: string | null
  url: string | null
  date: string | null
  files: { path: string; from: string }[]
  release?: { slug: string; title: string; description: string; date: string; event: string | null }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const params = new URL(request.url).searchParams
    if (!env.TOKEN || params.get('token') !== env.TOKEN) return new Response(null, { status: 404 })
    const get = async (path: string) => {
      const res = await fetch(`${env.SOURCE}/${path.split('/').map(encodeURIComponent).join('/')}`)
      if (!res.ok) throw new Error(`${path}: ${res.status}`)
      return res
    }
    const works = (await (await get('migration/works.json')).json()) as Item[]
    const store = new Store(env, env.USER_ID)
    // 手引きは、画面を開いたときにもう作られていることがある
    const guides = (await store.guides()).id
    for (const w of works) if (w.kind === 'guide') w.id = guides
    const { results } = await env.DB.prepare('SELECT work_id, path FROM files').all<{ work_id: string; path: string }>()
    const done = new Set(results.map((r) => `${r.work_id}/${r.path}`))
    const rest = works.flatMap((w) => w.files.filter((f) => !done.has(`${w.id}/${f.path}`)).map((f) => ({ ...f, work: w })))
    const now = Date.now()
    for (const { work: w, path, from } of rest.slice(0, Number(params.get('n') ?? 10))) {
      await env.DB.prepare(
        `INSERT OR IGNORE INTO works (id, user_id, kind, title, tags, cover, url, date, preview_key, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      )
        .bind(w.id, env.USER_ID, w.kind, w.title, JSON.stringify(w.tags), w.cover, w.url, w.date, crypto.randomUUID().replaceAll('-', ''), now, now)
        .run()
      const bytes = new Uint8Array(await (await get(from)).arrayBuffer())
      if (assetType(path)) await store.putAsset(w.id, path, bytes)
      else await store.write(w.id, path, new TextDecoder().decode(bytes))
    }
    const left = Math.max(0, rest.length - Number(params.get('n') ?? 10))
    const published: string[] = []
    if (left === 0) {
      const RELEASE_FILES = env.RELEASE_FILES ?? { idFromName: (n: string) => n, get: () => ({ start: async () => {} }) }
      for (const w of works) {
        if (!w.release || (await releaseOf(env, w.id))) continue
        await publish({ ...env, RELEASE_FILES } as AppEnv, store, w.id, { ...w.release, listed: true })
        published.push(w.release.slug)
      }
    }
    return Response.json({ total: works.flatMap((w) => w.files).length, left, published })
  },
}
