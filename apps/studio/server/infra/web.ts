// 話者が貼った URL を、studio のブラウザで開いて本文を取る。
// Claude の WebFetch は、connpass で本文 0 文字の 202、LINE Developers のお知らせで題だけ、note で要約だけしか返らなかった (2026-12)。
// 撮影に使っている Chromium で開けば、JavaScript で描くページも人が見るのと同じ本文が取れる
import { theBrowser } from './site.ts'

/** shot は、ページを開いたときの最初の画面 (1280×800)。発表にお知らせや記事の画面を実物として置けるように撮る */
export type Fetched = { url: string; title: string; text: string; shot?: Buffer } | { url: string; error: string }

/** 本文の上限。長い記事でも 1 本で Claude の文脈を埋めないように */
const MAX_CHARS = 40_000

/** 一度に開くページの数。これを超えた URL は、開けなかった URL として Claude に伝える */
export const MAX_PAGES = 8

/** 文から、開いて読む URL を拾う。末尾の句読点と閉じかっこは含めない。手元のサーバと画像は開かない */
export function urlsIn(text: string): string[] {
  const found = text.match(/https?:\/\/[^\s<>「」『』（）()、。・，]+/g) ?? []
  return [...new Set(found.map((u) => u.replace(/[.,;:!?'"）)\]]+$/, '')))].filter((u) => !/^https?:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|\/|$)/i.test(u) && !/\.(png|jpe?g|gif|webp|svg)([?#]|$)/i.test(u))
}

export async function fetchPage(url: string): Promise<Fetched> {
  let page: import('playwright').Page | null = null
  try {
    page = await theBrowser().newPage({ viewport: { width: 1280, height: 800 } })
    const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 })
    // 本文を後から描くページのために、通信が落ち着くのを少しだけ待つ。待ちきれなくても、その時点の本文を取る
    await page.waitForLoadState('networkidle', { timeout: 3_000 }).catch(() => {})
    const { title, text } = await page.evaluate(() => {
      const pick = (el: Element | null) => ((el as HTMLElement | null)?.innerText ?? '').trim()
      const main = pick(document.querySelector('article')) || pick(document.querySelector('main'))
      return { title: document.title, text: main.length >= 200 ? main : pick(document.body) }
    })
    if (res && res.status() >= 400) return { url, error: `HTTP ${res.status()}` }
    if (!text) return { url, error: '本文が空でした' }
    const shot = await page.screenshot({ type: 'png', clip: { x: 0, y: 0, width: 1280, height: 800 } }).catch(() => undefined)
    return { url, title, shot, text: text.length > MAX_CHARS ? `${text.slice(0, MAX_CHARS)}\n\n(ここで切った。全体は ${text.length} 字)` : text }
  } catch (e) {
    return { url, error: String((e as Error).message ?? e).split('\n')[0].slice(0, 200) }
  } finally {
    await page?.close().catch(() => {})
  }
}
