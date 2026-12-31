// Hokuchi へ移すための、一度だけ使う Worker。毎分動き、まだ入っていないファイルを少しずつ入れる。
// 全部入ると、発表を公開の状態にする。本番の Worker の RELEASE_FILES をつないで置き直すと、
// 公開した発表の画像と PDF を作らせる。外から呼ぶ口はない。

import { Store } from '../../hidoko/apps/hokuchi/workers/store'
import { publish, releaseKey, releaseOf } from '../../hidoko/apps/hokuchi/workers/talks/release'
import type { Env as AppEnv } from '../../hidoko/apps/hokuchi/workers/types'
import { assetType } from '../../hidoko/apps/hokuchi/workers/paths'

interface Env extends AppEnv {
  /** 一覧とファイルを読む場所 */
  SOURCE: string
  USER_ID: string
}

/** 1 回に外から読めるのは 50 個まで (無料プラン) */
const FILES_PER_RUN = 30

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
  async scheduled(_: unknown, env: Env): Promise<void> {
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
    for (const { work: w, path, from } of rest.slice(0, FILES_PER_RUN)) {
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
    const left = Math.max(0, rest.length - FILES_PER_RUN)
    console.log(`残り ${left}`)
    if (left > 0) return
    const RELEASE_FILES = env.RELEASE_FILES ?? { idFromName: (n: string) => n, get: () => ({ start: async () => {} }) }
    for (const w of works) {
      if (!w.release) continue
      const release = await releaseOf(env, w.id)
      if (!release) await publish({ ...env, RELEASE_FILES } as AppEnv, store, w.id, { ...w.release, listed: true })
      else if (env.RELEASE_FILES && release.pages === null) {
        // 1 つずつ。撮り始めたもの (最初に talk.md ができる) は、終わるのを待つ
        if (await env.FILES.head(`${releaseKey(release)}/talk.md`)) return
        await env.RELEASE_FILES.get(env.RELEASE_FILES.idFromName(w.id)).start(w.id)
        return
      }
    }
  },
}
