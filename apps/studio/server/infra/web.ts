// 話者が貼った URL を、studio のブラウザで開いて本文を取る。
// Claude の WebFetch は、connpass で本文 0 文字の 202、LINE Developers のお知らせで題だけ、note で要約だけしか返らなかった (2026-12)。
// 撮影に使っている Chromium で開けば、JavaScript で描くページも人が見るのと同じ本文が取れる
import { theBrowser } from './site.ts'

export type Fetched = { url: string; title: string; text: string } | { url: string; error: string }

/** 本文の上限。長い記事でも 1 本で Claude の文脈を埋めないように */
const MAX_CHARS = 40_000

/** 文から URL を拾う。末尾の句読点と閉じかっこは URL に含めない */
export function urlsIn(text: string): string[] {
  const found = text.match(/https?:\/\/[^\s<>「」『』（）()、。]+/g) ?? []
  return [...new Set(found.map((u) => u.replace(/[.,;:!?'"）)\]]+$/, '')))].slice(0, 5)
}

export async function fetchPage(url: string): Promise<Fetched> {
  let page: import('playwright').Page | null = null
  try {
    page = await theBrowser().newPage({ viewport: { width: 1280, height: 900 } })
    const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 30_000 })
    // 本文を後から描くページのために、通信が落ち着くのを少しだけ待つ。待ちきれなくても、その時点の本文を取る
    await page.waitForLoadState('networkidle', { timeout: 8_000 }).catch(() => {})
    const { title, text } = await page.evaluate(() => {
      const pick = (el: Element | null) => ((el as HTMLElement | null)?.innerText ?? '').trim()
      const main = pick(document.querySelector('article')) || pick(document.querySelector('main'))
      return { title: document.title, text: main.length >= 200 ? main : pick(document.body) }
    })
    if (res && res.status() >= 400) return { url, error: `HTTP ${res.status()}` }
    if (!text) return { url, error: '本文が空でした' }
    return { url, title, text: text.length > MAX_CHARS ? `${text.slice(0, MAX_CHARS)}\n\n(ここで切った。全体は ${text.length} 字)` : text }
  } catch (e) {
    return { url, error: String((e as Error).message ?? e).split('\n')[0].slice(0, 200) }
  } finally {
    await page?.close().catch(() => {})
  }
}
