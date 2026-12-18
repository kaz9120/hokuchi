// 記事のインタビュー。話者から記事の材料を引き出す段の、欄の定義と「次に何を聞くか」「聞き終えたか」の判定。
// 次に聞く欄はこの表で決め、AI は問いの言い回しだけを作る。AI に選ばせると、深掘りが足りず、1 度に複数を聞く (AI 聞き手の研究で、深掘りの問いは発話の 4.9%、複数を 1 度に聞いたのは 28.7%)。
// 欄は物語の基礎 (Labov の物語の型、懸かっていること、認知面接) と、過去の記事 3 本の公開版と話した記録の差から作った (2026-12。話した記録に無く公開版にあった材料を、どの欄が拾えるかで確かめた)。
// 型ごとの必須の欄・問いの上限・場面の数は、代わりの AI で 3 本試しただけで、本人の答えでは確かめていない

/** 記事の型。必須の欄を決める */
export const ARTICLE_TYPES = ['体験記', '感謝', 'やり方', '考え', '振り返り', '紹介'] as const
export type ArticleType = (typeof ARTICLE_TYPES)[number]

/** 記事の重さ。山場の数と問いの上限を決める */
export const WEIGHTS = ['軽い', 'ふつう', '重い'] as const
export type Weight = (typeof WEIGHTS)[number]

/** 場面の欄 */
export const SLOTS = {
  happened: { label: '起きたこと', ask: '何が起き、本人が何をしたか。行動まで' },
  proof: { label: '資料', ask: 'その場面の写真・スライド・投稿があるか。あれば何が写っているか' },
  made: { label: '作った物・やったこと', ask: '何を作り、何をしたか' },
  routine: { label: '毎回の手順', ask: '1 回きりでなく、毎回どうしているか。順に' },
  before: { label: 'それまで', ask: 'それまで何を、どの手順でしていたか' },
  after: { label: '後の変化', ask: '結果として何を、どの手順でするようになったか' },
  stake: { label: '懸かっていたこと', ask: '何をしようとして、何が引っかかっていたか' },
  thought: { label: '考えていたこと', ask: 'そのとき何を考えていたか' },
  said: { label: '言われた言葉', ask: '言われた言葉や反応。原文で' },
  seen: { label: '見えていた物', ask: '見えていた物、手にしていた物' },
  occasion: { label: 'いつ・どこ', ask: '日付か、イベントの名前' },
  who: { label: '居合わせた人', ask: '居合わせた人と、名前を出してよいか' },
} as const
export type SlotId = keyof typeof SLOTS

/**
 * 聞く順。中身の欄を先に、確かめるだけの欄 (日付・人・公開してよいか) を後にする。
 * 確かめる欄を先に聞くと、問いの上限に先に達し、中身を聞けなかった (2026-12 のキャンプの記事: 写真の日付と公開の確認に 2 問使い、毎回の食べ方を聞けなかった)。
 * 資料は早めに聞く。写真を出してもらうと、話した記録に無い場面が出てきた (同じ記事)
 */
export const CONTENT_ORDER: SlotId[] = ['happened', 'proof', 'made', 'routine', 'before', 'after', 'stake', 'thought', 'said', 'seen']
export const CONFIRM_ORDER: SlotId[] = ['occasion', 'who']

/** 記事全体の欄 */
export const ARTICLE_SLOTS = {
  arc: { label: '変化の軸', ask: '立場か考えが、どう変わってきたか (例: 参加者 → 登壇 → 運営)' },
  link: { label: '前の回とのつながり', ask: '前に書いた記事や発表とのつながり' },
  common: { label: '読み手の常識', ask: 'この記事が覆すか確かめる、読み手の思い込み' },
  thanks: { label: 'お礼を言う相手', ask: 'お礼を言う相手と、名前を出してよいか' },
} as const
export type ArticleSlotId = keyof typeof ARTICLE_SLOTS

/** 型ごとの必須の欄。light は軽い記事のとき */
export const REQUIRED: Record<ArticleType, { full: SlotId[]; light: SlotId[]; article: ArticleSlotId[] }> = {
  体験記: { full: ['happened', 'proof', 'made', 'before', 'after', 'stake', 'thought', 'seen', 'occasion', 'who'], light: ['happened', 'proof', 'after', 'thought'], article: ['arc'] },
  // 感謝の記事は、懸かっていたことより、言われた言葉と立場の変化で立つ (2026-12 に感謝の記事 1 本で、話した記録と公開版を比べた: 公開版の見出しは立場の変化の軸で、懸かっていたことは使われなかった)
  感謝: { full: ['happened', 'proof', 'made', 'before', 'after', 'said', 'seen', 'occasion', 'who'], light: ['happened', 'proof', 'said'], article: ['arc', 'thanks'] },
  やり方: { full: ['routine', 'proof', 'made', 'before', 'after', 'occasion'], light: ['routine', 'proof', 'after'], article: ['common'] },
  考え: { full: ['happened', 'proof', 'before', 'after', 'stake', 'thought', 'said', 'occasion'], light: ['happened', 'proof', 'thought'], article: ['link'] },
  振り返り: { full: ['happened', 'proof', 'before', 'after', 'stake', 'thought', 'occasion'], light: ['happened', 'proof', 'after'], article: ['arc', 'link'] },
  紹介: { full: ['routine', 'proof', 'made', 'before', 'after', 'occasion'], light: ['routine', 'proof', 'after'], article: ['common'] },
}

/** 重さごとの山場の数と、話者への問いの上限 (どちらも見積もりで、本人の答えでは確かめていない) */
export const BUDGET: Record<Weight, { scenes: [number, number]; asks: number }> = {
  軽い: { scenes: [1, 2], asks: 6 },
  ふつう: { scenes: [2, 3], asks: 15 },
  重い: { scenes: [3, 5], asks: 25 },
}
/** 型と重さが決まる前の上限。範囲・型・年表の穴を聞くまで */
export const ASKS_BEFORE_SHAPE = 6
/** 同じ場面で「わからない」がこの数だけ続いたら、その場面の残りは聞かない (2026-12 の LINE DC の記事: 2020 年の場面で 4 問続けて「わからない」になり、上限に達した) */
export const UNKNOWN_STREAK = 2

/** 欄の値。null・欠けは「まだ聞いていない」 */
export type Filled = { text: string; quote: string }
export type Unknown = { unknown: true; quote: string }
export type Value = Filled | Unknown
export const isFilled = (v: unknown): v is Filled => !!v && typeof v === 'object' && typeof (v as Filled).text === 'string' && !!(v as Filled).text.trim()
export const isUnknown = (v: unknown): v is Unknown => !!v && typeof v === 'object' && (v as Unknown).unknown === true
const closed = (v: unknown) => isFilled(v) || isUnknown(v)

export type TimelineEvent = { id: string; when: string; what: string; quote: string }
export type Scene = {
  id: string
  /** 年表の出来事の id */
  event: string
  slots: Partial<Record<SlotId, Value | null>>
  /** 欄を閉じた順。「わからない」が続いたかを見る */
  trail?: SlotId[]
}

/** サーバが書くインタビューの状態 (works/<id>/interview.yaml) */
export type Interview = {
  type?: ArticleType
  weight?: Weight
  span?: { from: string; to: string; quote: string }
  timeline: TimelineEvent[]
  /** 聞き終えた年表の穴 (期間の名前) */
  gaps: string[]
  scenes: Scene[]
  article: Partial<Record<ArticleSlotId, Value | null>>
  /**
   * 外に出さない話。話者の言い方を『』で写す (原稿にその言い方があれば止める)。無いと答えたら items は空。
   * 原案の段を外したので、原案で聞いていた範囲をここで聞く
   */
  ng?: { items: string[]; quote: string }
  /** 最後に「聞き漏らしたことは」を聞き、答えた */
  closed?: Value
}
export const emptyInterview = (): Interview => ({ timeline: [], gaps: [], scenes: [], article: {} })

// ---------------------------------------------------------------- 引用の照合

const flat = (s: string) => String(s ?? '').replace(/\s|[、。，．,.!！?？「」『』（）()・…ー〜~\-:：]/g, '')
/** 引用の全体を必ず見る短さ。これより短い引用 (人名、「はい」) は 3 文字の並びの割合では照らせないので、そのまま含まれるかで見る */
const SHORT = 8

/**
 * 引用が話者の言葉にあるか。話者は音声入力で話すので、口癖を除いた写しも通すよう、3 文字の並びの 6 割があれば見つかったとする (プロットの話者の言葉と同じ基準)。
 * 短い引用はそのまま含まれるかで見る
 */
export function quoted(quote: string, source: string): boolean {
  const q = flat(quote)
  if (!q) return false
  const s = flat(source)
  if (q.length < SHORT) return s.includes(q)
  const grams = Array.from({ length: q.length - 2 }, (_, i) => q.slice(i, i + 3))
  return grams.filter((g) => s.includes(g)).length / grams.length >= 0.6
}

// ---------------------------------------------------------------- 年表の穴

const yearOf = (s: string) => Number(String(s ?? '').match(/(19|20)\d{2}/)?.[0] ?? NaN)

/** 範囲のうち、出来事が 1 つも無い年を、続く年ごとにまとめて返す (例: 2021〜2024 年)。範囲の年が読めなければ穴は無い */
export function gapsOf(iv: Interview): string[] {
  const from = yearOf(iv.span?.from ?? '')
  const to = yearOf(iv.span?.to ?? '')
  if (!from || !to || to < from) return []
  const have = new Set(iv.timeline.map((e) => yearOf(e.when)).filter(Boolean))
  const out: string[] = []
  let start = 0
  for (let y = from; y <= to + 1; y++) {
    const missing = y <= to && !have.has(y)
    if (missing && !start) start = y
    if (!missing && start) {
      out.push(start === y - 1 ? `${start} 年` : `${start}〜${y - 1} 年`)
      start = 0
    }
  }
  return out.filter((g) => !iv.gaps.includes(g))
}

// ---------------------------------------------------------------- 次に聞くこと

export type NextAsk =
  | { kind: 'span' }
  | { kind: 'ng' }
  | { kind: 'shape' }
  | { kind: 'gap'; period: string }
  | { kind: 'pick'; min: number; max: number }
  | { kind: 'slot'; scene: string; slot: SlotId }
  | { kind: 'article'; slot: ArticleSlotId }
  | { kind: 'close' }
  | { kind: 'done'; why: 'filled' | 'limit' }

export const requiredOf = (iv: Interview): { scene: SlotId[]; article: ArticleSlotId[] } => {
  if (!iv.type || !iv.weight) return { scene: [], article: [] }
  const r = REQUIRED[iv.type]
  return { scene: iv.weight === '軽い' ? r.light : r.full, article: iv.weight === '軽い' ? [] : r.article }
}

/** 場面の残りを飛ばすか。最後に閉じた欄が「わからない」で UNKNOWN_STREAK 回続いた */
export function givenUp(scene: Scene): boolean {
  const trail = scene.trail ?? []
  if (trail.length < UNKNOWN_STREAK) return false
  return trail.slice(-UNKNOWN_STREAK).every((s) => isUnknown(scene.slots[s]))
}

export const limitOf = (iv: Interview) => (iv.weight ? BUDGET[iv.weight].asks : ASKS_BEFORE_SHAPE)

/** 次に聞くこと。asked は、この段で話者に聞いた回数 (Claude の返事の数) */
export function nextAsk(iv: Interview, asked: number): NextAsk {
  if (asked >= limitOf(iv)) return { kind: 'done', why: 'limit' }
  if (!iv.span) return { kind: 'span' }
  if (!iv.ng) return { kind: 'ng' }
  if (!iv.type || !iv.weight) return { kind: 'shape' }
  const gap = gapsOf(iv)[0]
  if (gap) return { kind: 'gap', period: gap }
  const [min, max] = BUDGET[iv.weight].scenes
  const scenes = iv.scenes.filter((s) => iv.timeline.some((e) => e.id === s.event))
  if (scenes.length < min) return { kind: 'pick', min, max }
  const req = requiredOf(iv)
  for (const order of [CONTENT_ORDER, CONFIRM_ORDER])
    for (const scene of scenes) {
      if (givenUp(scene)) continue
      const slot = order.find((s) => req.scene.includes(s) && !closed(scene.slots[s]))
      if (slot) return { kind: 'slot', scene: scene.id, slot }
    }
  const art = req.article.find((s) => !closed(iv.article[s]))
  if (art) return { kind: 'article', slot: art }
  if (!closed(iv.closed)) return { kind: 'close' }
  return { kind: 'done', why: 'filled' }
}

/** 欄の数え。画面と「決める」の判定が使う */
export function coverage(iv: Interview) {
  const req = requiredOf(iv)
  let filled = 0
  let unknown = 0
  let empty = 0
  let skipped = 0
  const scenes = iv.scenes.filter((s) => iv.timeline.some((e) => e.id === s.event))
  for (const scene of scenes)
    for (const s of req.scene) {
      const v = scene.slots[s]
      if (isFilled(v)) filled++
      else if (isUnknown(v)) unknown++
      else if (givenUp(scene)) skipped++
      else empty++
    }
  for (const s of req.article) {
    const v = iv.article[s]
    if (isFilled(v)) filled++
    else if (isUnknown(v)) unknown++
    else empty++
  }
  return { filled, unknown, empty, skipped, total: filled + unknown + empty + skipped }
}

/** 聞き終えたか。終わるのは、必須の欄がすべて閉じて最後の問いに答えたときか、問いの上限に達したとき。どちらも、範囲・型・重さ・山場が決まっていること */
export function finished(iv: Interview, asked: number): { ok: true; why: 'filled' | 'limit' } | { ok: false; missing: string } {
  if (!iv.span) return { ok: false, missing: '話の範囲 (いつ・何から始まるか)' }
  if (!iv.ng) return { ok: false, missing: '外に出さない話' }
  if (!iv.type || !iv.weight) return { ok: false, missing: '記事の型と重さ' }
  const [min] = BUDGET[iv.weight].scenes
  if (iv.scenes.filter((s) => iv.timeline.some((e) => e.id === s.event)).length < min) return { ok: false, missing: `山場 (${min} つ以上)` }
  const next = nextAsk(iv, asked)
  if (next.kind === 'done') return { ok: true, why: next.why }
  return { ok: false, missing: describe(iv, next) }
}

/** 次に聞くことを、人が読む 1 行にする。Claude への頼みと画面が同じ文を使う */
export function describe(iv: Interview, next: NextAsk): string {
  switch (next.kind) {
    case 'span':
      return 'この話は、いつ・何から始まり、いつまでの話か'
    case 'ng':
      return '外に出さない話 (会社や他人に関わること、名前を出せない人や社内の呼び名)。無ければ無いと答えてもらう'
    case 'shape':
      return `記事の型 (${ARTICLE_TYPES.join(' / ')}) と重さ (${WEIGHTS.join(' / ')})`
    case 'gap':
      return `${next.period}に何があったか`
    case 'pick':
      return `山場にする出来事を、年表から ${next.min}〜${next.max} つ`
    case 'slot': {
      const scene = iv.scenes.find((s) => s.id === next.scene)
      const event = iv.timeline.find((e) => e.id === scene?.event)
      return `「${event?.what ?? next.scene}」の${SLOTS[next.slot].label} (${SLOTS[next.slot].ask})`
    }
    case 'article':
      return `${ARTICLE_SLOTS[next.slot].label} (${ARTICLE_SLOTS[next.slot].ask})`
    case 'close':
      return '聞き漏らしたことはないか'
    case 'done':
      return next.why === 'filled' ? '聞き終えた' : '問いの上限に達した'
  }
}

// ---------------------------------------------------------------- Claude の案を写す

/** Claude が proposals.yaml の interview に書く案。照らせたものだけをサーバが写す */
export type InterviewProposal = {
  type?: string
  weight?: string
  span?: { from?: string; to?: string; quote?: string }
  timeline?: Partial<TimelineEvent>[]
  /** 聞き終えた年表の穴。「無い」と答えたときは quote にその答えを写す */
  gaps?: { period?: string; quote?: string }[]
  /** 話者が選んだ山場 (年表の出来事の id) */
  scenes?: string[]
  slots?: { scene?: string; slot?: string; text?: string; unknown?: boolean; quote?: string }[]
  article?: { slot?: string; text?: string; unknown?: boolean; quote?: string }[]
  ng?: { items?: string[]; quote?: string }
  closed?: { text?: string; unknown?: boolean; quote?: string }
}

const str = (x: unknown) => (typeof x === 'string' ? x.trim() : x == null ? '' : String(x).trim())

/**
 * 案を状態に写す。引用が話者の言葉 (said) に無いものは写さず、rejected に理由を返す。
 * 型と重さ、山場の選択は、話者が選んだ値をそのまま写す (選択肢の名前なので引用は要らない)
 */
export function mergeInterview(now: Interview, p: InterviewProposal | undefined | null, said: string): { next: Interview; rejected: string[] } {
  const next: Interview = structuredClone({ ...emptyInterview(), ...now })
  const rejected: string[] = []
  if (!p || typeof p !== 'object') return { next, rejected }
  const value = (x: { text?: unknown; unknown?: unknown; quote?: unknown }, where: string): Value | null => {
    const quote = str(x.quote)
    if (!quoted(quote, said)) {
      rejected.push(`${where}: 引用が話者の言葉に見つからない「${quote.slice(0, 40)}」`)
      return null
    }
    if (x.unknown === true) return { unknown: true, quote }
    const text = str(x.text)
    if (!text) {
      rejected.push(`${where}: 中身が空`)
      return null
    }
    return { text, quote }
  }
  if (ARTICLE_TYPES.includes(p.type as ArticleType)) next.type = p.type as ArticleType
  if (WEIGHTS.includes(p.weight as Weight)) next.weight = p.weight as Weight
  if (p.span && str(p.span.from)) {
    if (quoted(str(p.span.quote), said)) next.span = { from: str(p.span.from), to: str(p.span.to) || '今', quote: str(p.span.quote) }
    else rejected.push(`範囲: 引用が話者の言葉に見つからない「${str(p.span.quote).slice(0, 40)}」`)
  }
  for (const e of Array.isArray(p.timeline) ? p.timeline : []) {
    const what = str(e?.what)
    if (!what) continue
    if (!quoted(str(e.quote), said)) {
      rejected.push(`年表「${what.slice(0, 30)}」: 引用が話者の言葉に見つからない`)
      continue
    }
    const id = str(e.id) || `e${next.timeline.length + 1}`
    const ev = { id, when: str(e.when) || '不明', what, quote: str(e.quote) }
    const at = next.timeline.findIndex((x) => x.id === id)
    if (at >= 0) next.timeline[at] = ev
    else next.timeline.push(ev)
  }
  for (const g of Array.isArray(p.gaps) ? p.gaps : []) {
    const period = str(g?.period)
    if (!period || next.gaps.includes(period)) continue
    // 穴に出来事が入っていれば、それで閉じる。「無い」と答えたなら、その答えを引用で照らす
    if (quoted(str(g.quote), said)) next.gaps.push(period)
    else rejected.push(`年表の穴「${period}」: 答えの引用が話者の言葉に見つからない`)
  }
  for (const id of Array.isArray(p.scenes) ? p.scenes.map(str) : []) {
    if (!next.timeline.some((e) => e.id === id)) {
      rejected.push(`山場「${id}」: 年表に無い出来事`)
      continue
    }
    if (!next.scenes.some((s) => s.event === id)) next.scenes.push({ id: `c${next.scenes.length + 1}`, event: id, slots: {} })
  }
  for (const s of Array.isArray(p.slots) ? p.slots : []) {
    const scene = next.scenes.find((x) => x.id === str(s?.scene))
    const slot = str(s?.slot) as SlotId
    if (!scene || !(slot in SLOTS)) {
      rejected.push(`欄「${str(s?.scene)}.${slot}」: 無い場面か欄`)
      continue
    }
    const v = value(s, `${scene.id}.${SLOTS[slot].label}`)
    if (!v) continue
    scene.slots[slot] = v
    scene.trail = [...(scene.trail ?? []).filter((x) => x !== slot), slot]
  }
  for (const a of Array.isArray(p.article) ? p.article : []) {
    const slot = str(a?.slot) as ArticleSlotId
    if (!(slot in ARTICLE_SLOTS)) continue
    const v = value(a, ARTICLE_SLOTS[slot].label)
    if (v) next.article[slot] = v
  }
  if (p.ng) {
    const quote = str(p.ng.quote)
    if (quoted(quote, said)) next.ng = { items: (Array.isArray(p.ng.items) ? p.ng.items : []).map(str).filter(Boolean), quote }
    else rejected.push(`外に出さない話: 答えの引用が話者の言葉に見つからない「${quote.slice(0, 40)}」`)
  }
  if (p.closed) {
    const v = value(p.closed, '聞き漏らし')
    if (v) next.closed = v
  }
  return { next, rejected }
}
