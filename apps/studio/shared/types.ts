// 画面とサーバで共有する型 (API の契約)。片側だけで変えない。
// 作品の正は hokuchi-private/works/<id>/work.yaml。番は保存せず、実行の記録と作品の記録からサーバが導く

import type { Reviewer, State } from './flow.ts'
import type { Interview, InterviewProposal } from './interview.ts'

/** 原案から、記事・発表 (本編) と予告編を作る。どれも会話を 1 本持つ「作品」として扱う */
export type Kind = 'genan' | 'note' | 'talk' | 'trailer'
export const KIND_LABEL: Record<Kind, string> = { genan: '原案', note: '記事', talk: '発表', trailer: '予告編' }

/** ステップ。1 つのステップが 1 つのワークフローで、その中の状態は flow.ts の表で動く。話者が決めたときだけ次へ進む */
export type Step = 'genan' | 'interview' | 'decide' | 'plot' | 'draft' | 'publish' | 'storyboard' | 'slides' | 'present' | 'trailer' | 'deliver'

export const STEPS: Record<Kind, Step[]> = {
  genan: ['genan'],
  // 記事は、話者に聞いて材料を集め (インタビュー)、守ることと核を選び (決める)、書く。プロットのカードに縮めてから書くと、中身を落とした (2026-12: 話した記録だけから書いた 19 の工程のどれも、カードから書いた初稿より公開版に近かった)
  note: ['interview', 'decide', 'draft', 'publish'],
  talk: ['plot', 'storyboard', 'slides', 'present'],
  trailer: ['trailer', 'deliver'],
}

export const STEP_LABEL: Record<Step, string> = {
  genan: '原案',
  interview: 'インタビュー',
  decide: '決める',
  plot: 'プロット',
  draft: '原稿',
  publish: '公開',
  storyboard: '絵コンテ',
  slides: 'スライド',
  present: '公開',
  trailer: '予告編',
  deliver: '流す',
}

/** 段の名前。発表の最後の段は、公開範囲で中身が違うので名前も分ける (公開はサイトに出す、社内は HTML と PDF に書き出す) */
export const stepLabelOf = (step: Step, scope?: Scope | null) => (step === 'present' && scope !== 'public' ? '書き出し' : STEP_LABEL[step])

export type Scope = 'public' | 'internal'

export type EventInfo = { name?: string; url?: string; date?: string; minutes?: number; venue?: string }
export type Option = { text: string; note?: string }

/** 支える話。from は話した記録のどこから取ったか */
export type Story = { text: string; from?: string }
/** 原案。言葉の定義は design/words.yaml */
/** 外に出さない範囲を、空行を落として返す。画面の入力欄は改行のたびに空の行を持つため */
/** 欄の 1 行を文字列にする。Claude が「答えが出るまで伏せる: 〜」と書くと、YAML ではコロンで対応表になる。文字列として扱うと studio が落ちた */
export const lineOf = (x: unknown): string =>
  typeof x === 'string' ? x : x && typeof x === 'object' ? Object.entries(x).map(([k, v]) => `${k}: ${lineOf(v)}`).join(' / ') : x == null ? '' : String(x)
const linesOf = (xs: unknown) => (Array.isArray(xs) ? xs : xs == null ? [] : [xs]).map((x) => lineOf(x).trim()).filter(Boolean)
export const ngOf = (g?: { ng?: unknown } | null) => linesOf(g?.ng)
export const wantsOf = (g?: { wants?: unknown } | null) => linesOf(g?.wants)
/** 作品で外に出さない範囲。原案の ng (原案から作った作品)、記事のインタビューで聞いた範囲、発表のプロットの段で聞いた範囲 */
export const ngOfWork = (w: { decided: { genan?: { ng?: unknown } | null; interview?: { ng?: { items: string[] } }; ng?: unknown } }) => [
  ...ngOf(w.decided.genan),
  ...linesOf(w.decided.interview?.ng?.items),
  ...linesOf(w.decided.ng),
]

/** プロットの直し案を重ねる。空の値 (null・空文字) は省いたものとして元を残し、届けたい人と動くところは中の欄ごとに重ねる。サーバと画面が同じ重ね方を使う */
export function mergePlot(now: Plot, fix: Partial<Plot>): Plot {
  // 欄ではなく 1 つの文で書かれた届けたい人・動くところは、重ねずに捨てる (文字ごとに分けて重ねないように)
  const keep = <T extends object>(o: T | undefined): Partial<T> => (o && typeof o === 'object' ? (Object.fromEntries(Object.entries(o).filter(([, v]) => v != null && v !== '')) as Partial<T>) : {})
  const { reader: _r, move: _m, ...given } = keep(fix)
  return { ...now, ...given, reader: { ...now.reader, ...keep(fix.reader) }, move: { ...now.move, ...keep(fix.move) } }
}

export type Genan = {
  view: string
  stories: Story[]
  conflicts?: string[]
  /** 外に出してはいけない範囲 (社名・人名・日付・社内のやり取り)。プロット・絵コンテ・スライド・レビュー役にも渡る */
  ng?: string[]
  /** 話者が「入れたい」「盛り込みたい」と言った話。プロットは、これを path か move に入れる。外すなら話者に聞く */
  wants?: string[]
}
/** 1 本で答える問いと、答えまでの道筋 */
export type Plot = {
  reader: { who: string; knows?: string; stuck?: string }
  question: string
  opening: string
  move: { before: string; event: string; after: string }
  ending: string
  path?: string[]
  /** 長さと力の入れ方を 1 行で。記事のプロットにあった欄で、2026-12 より前の作品にだけある */
  weight?: string
  /** 記事や発表に置く背景・リンク・画像 */
  put?: string[]
  /**
   * 話者の言葉。動くところと終わりに使う話者の発言を、言い換えずに 5〜10 文。
   * 話した記録にあるかを照らす (review.ts の unsaidVoice)。カードだけから書いた記事は説明の文しか書けず、話者が公開前に気持ちを書き足していた (2026-12) ので、声を欄で持つ
   */
  voice?: string[]
  /** 元になった支える話 */
  from?: string
  /** 発表だけ。持ち時間での流れ (5 行まで。1 行に出来事 1 つと秒数)。絵コンテはこれを最終の姿として書く */
  flow?: string[]
  /** 発表だけ。画面に要る実物 (写真・画面・QR の行き先) と、手元にあるか・公開してよいか */
  need?: string[]
  /** 入れない話。合意しておくと、後の段で話が増えない */
  out?: string[]
}
export type TrailerForm = 'x' | 'note' | 'video'
export const FORM_LABEL: Record<TrailerForm, string> = { x: 'X の投稿', note: '告知の記事', video: 'ショート動画' }
/** 予告編。text はそのまま流す文。動画のときは場面の並び */
export type Trailer = { to: string; action: string; fact: string; leave: string; form: TrailerForm; text: string }

/** 防ぎたいこと (design/prevent.yaml の 1 項目) */
export const PREVENT_AT = ['原案', 'プロット', '本文', '予告編'] as const
export type Prevent = { at: (typeof PREVENT_AT)[number]; prevent: string; check: string; fail: string }
export type Word = { id: string; in: string; name: string; what: string; check: string; pass: string; fail: string }
export type Condition = { name: string; check: string; prevent: string }
export type Design = { words: Word[]; conditions: Condition[]; prevent: Prevent[] }

/** シリーズ。答えがまだ出ていない 1 つの問いを、複数の本編で追う */
export type Milestone = { date: string; what: string; url?: string }
export type Series = { id: string; name: string; question: string; milestones: Milestone[] }
export type SeriesView = Series & { works: { id: string; kind: Kind; title: string; date?: string; url?: string; shipped: boolean }[] }

/** 話者が押して確定した値。Claude は書き換えられない */
export type Decided = {
  /** 決まった原案。記事と発表では、始めたときの写し (あとで原案が変わっても、作りかけのものは変わらない) */
  genan?: Genan
  plot?: Plot
  trailer?: Trailer
  scope?: Scope
  event?: EventInfo
  /**
   * 外に出さない範囲。原案を挟まずに始めた発表で、プロットの段で話者に聞いた答え (話者の言い方を『』で)。無いと答えたら空の配列。
   * 原案の段を外したので、原案で聞いていた範囲をここで聞く
   */
  ng?: string[]
  /** 何の記事かの一文。記事は「決める」の段で話者が候補から選ぶ (2026-12 より前の作品では「伝えたいこと」) */
  core?: string
  /** 記事のインタビューで集めた材料。「決める」に進んだときの写し */
  interview?: Interview
  /** この記事で守ること。話者が候補から 5 つ選ぶ。書いたあと、書き手と別の AI が 1 つずつ はい / いいえ で判定する */
  criteria?: Criterion[]
}

/** 記事で守ること。check は、書き手と別の AI が原稿を読んで はい / いいえ で答える問い */
export type Criterion = { text: string; check: string }
/** 守ることを選ぶ数。候補はこの倍よりやや多く出す */
export const CRITERIA_COUNT = 5

/** Claude が書く候補。画面はカードにして、選ぶ・直す・押すを出す */
export type Proposals = {
  /** 話者に求めること。Claude が返事の終わりに書く */
  ask?: Ask | null
  /** 話者の発言が明らかに選んだ候補の番号 */
  picked?: { plot?: number; title?: number; slug?: number; trailer?: number }
  genan?: Genan
  /** まだ無い話。話者に聞きたいこと (3 つまで) */
  asks?: string[]
  /** 条件を満たすプロット (3 つまで) */
  plots?: Plot[]
  /** 原案を挟まずに始めた発表で聞いた、外に出さない範囲。「このプロットで絵コンテへ」で確定する */
  ng?: string[]
  trailers?: Trailer[]
  event?: EventInfo
  scope?: Scope
  /** 記事の置き場の名前の案 (英語の短い名前) */
  slug?: Option[]
  /** 発表のフォルダの名前の案 (YYYY_MM_DD_タグ_演題) */
  talkDir?: string
  /** 見出し画像のモチーフの案 */
  motif?: Option[]
  title?: Option[]
  tags?: string[]
  /** 後の段 (絵コンテ・原稿) で、問いや流れが変わったときのプロットの直し案。話者が押すと決まったプロットが差し替わる */
  plotFix?: Plot | null
  /** 公開した本編で足した話のうち、原案に無いもの */
  back?: string[]
  /** 話者の直しから見つけた、新しい「防ぎたいこと」の案 (1 つまで) */
  prevent?: Prevent | null
  /** 要らなくなったファイル (中身のフォルダからの相対パス)。Claude は消せないので、話者が押してごみ箱へ移す */
  trash?: { path: string; note?: string }[]
  /** 記事のインタビューで、最新の答えから分かったこと。サーバが引用を照らして interview.yaml に写し、消す */
  interview?: InterviewProposal
  /** 記事で守ることの候補 (12 個)。話者が 5 つ選ぶ */
  criteria?: Criterion[]
  /** 何の記事かの候補 (3 つ) */
  cores?: { text: string; from?: string }[]
}

/** レビュー役の指摘。採るか見送るかを話者が選ぶ */
export type ReviewFinding = { id: string; where?: string; quote?: string; rule: string; problem: string; fix?: string }
export type Review = { by: Reviewer; at: string; step: Step; findings: ReviewFinding[]; /** 事情を知らない AI が読み取ったことなど、指摘のほかに見せる文 */ note?: string }

export type AskKind = 'choose' | 'answer' | 'read' | 'press'
/** Claude が返事の終わりに書く「話者に求めること」 */
export type Ask = { kind: AskKind; text: string }

export type Shipped = { at: string; by: 'note' | 'site' | 'exported' | 'presented' | 'posted'; ref?: string }

/** work.yaml の中身 */
export type Work = {
  id: string
  kind: Kind
  title: string
  createdAt: string
  updatedAt: string
  step: Step
  decided: Decided
  /** 記事の原稿の名前 (notes/<slug>/) と、公開後の note の key・URL */
  note?: { slug: string; key?: string; url?: string; revises?: string }
  /** 発表のトークの名前 (talk.tsx の slug) とフォルダ */
  talk?: { slug?: string; dir?: string }
  /** 記事と発表は元の原案、予告編は連れていく先の本編の id */
  from?: string
  /** 原案が決まった日時。そのあと話したら null に戻る。decided.genan は前に決めた中身のまま残す */
  settledAt?: string | null
  /** 始めたときに写した原案の settledAt。元の原案が新しくなったかを見る */
  genanAt?: string
  /** 原案が属するシリーズの id */
  series?: string
  /** 予告編は作らないと話者が決めた */
  noTrailer?: boolean
  /** ステップごとの Claude のセッション。サーバだけが書く */
  sessions?: Partial<Record<Step | 'shipped', string>>
  /** 社内でも公開でも、発表した記録 */
  presented?: { at: string } | null
  shipped?: Shipped | null
  dropped?: { at: string } | null
  /** サイトの組み立てが見た目の変化で止まった件数 */
  deployBlocked?: number
  /** 出した発表のスライドを手直ししている (直したらもう一度サイトに出す) */
  reworking?: boolean
  /** 公開済みの記事に追記している */
  revising?: boolean
  /** 片付け: 変更を記録したか */
  recorded?: boolean
  /** この作品が変えた、リポジトリの中のファイル (リポジトリからの相対パス)。記録の対象 */
  touched?: string[]
  /** 話者が直した所・外で変わったファイル。次の実行の頭に添えて消す */
  changes?: Change[]
  /** 作品を始めたネタ */
  seed?: string
  /** 記事のインタビューに入った日時。問いの数はここから数える (決める段から戻ったら数え直す) */
  interviewSince?: string
  /** 記事の原稿の判定。サーバだけが書く。rounds は話者の 1 回の頼みのあとに自動で直した回数 */
  judge?: Judge
}

/** 原稿の判定。from は段落の材料の照合、criteria は守ることの判定。hash の原稿に対する結果 */
export type Judge = { hash?: string; rounds: number; fromOk?: boolean; criteriaOk?: boolean; failed?: string[]; /** 話者が自分で書いた段落。話者の言葉なので、材料の照合から外す */ mine?: string[] }

/** 番。保存しない */
export type Turn = 'claude' | 'you' | 'shipped' | 'dropped'

export type Anchor = { ref: string; label: string; quote?: string }

export type ChatEntry = {
  id: string
  at: string
  role: 'you' | 'claude' | 'system'
  text: string
  /** 作品のフォルダからの相対パス */
  files?: string[]
  anchors?: Anchor[]
  tools?: string[]
  costUsd?: number
  /** system の知らせの種類。error は赤く出す */
  tone?: 'info' | 'error' | 'step'
  /** 失敗したときに、もう一度押せる操作 (取り込み・記録・デプロイなど)。無ければ Claude に続けてもらう */
  retry?: { action: string; label: string; payload?: unknown }
}

export type RunState = 'running' | 'queued' | 'idle'

/** 実行中の様子。画面に流す */
export type Live = { state: RunState; text: string; tools: string[]; startedAt?: string; queuedText?: string | null; /** 前の実行が止まったので、待っている文を送らずに残している */ held?: boolean }

export type Change = { kind: 'you' | 'outside'; where: string; at: string }

export type Card = {
  id: string
  kind: Kind
  title: string
  step: Step
  turn: Turn
  /** やることの 1 行 */
  ask: string
  scope: Scope
  date?: string
  updatedAt: string
  /** 実行中なら、いまの道具の 1 行 */
  doing?: string
  failed?: boolean
  cover?: string
}

export type ShelfItem = {
  key: string
  kind: Kind
  title: string
  date: string
  scope: Scope
  url?: string
  cover?: string
  workId?: string
  event?: string
}

export type Neta = { file: string; title: string; text: string; at: string; workId?: string }

/** 公開したか登壇が決まったのに、予告編をまだ作っていない本編 */
export type Undelivered = { id: string; kind: Kind; title: string; why: string }

export type HomeView = { todo: Card[]; working: Card[]; neta: Neta[]; undelivered: Undelivered[]; /** これから来る、シリーズのいちばん近い日付 */ next: { series: string; date: string; what: string; days: number } | null; shelfCount: number; siteUrl: string; /** 記録していない変更 (取り込み・公開の発表・部品) の件数と、記録できる作品 */ uncommitted: { count: number; workId?: string } }

/** 記事の段落 */
export type BlockKind = 'heading' | 'image' | 'code' | 'embed' | 'quote' | 'list' | 'comment' | 'prose'
export type Block = { n: number; kind: BlockKind; text: string; head: string; chars: number }
export type Finding = { rule: string; level: 'error' | 'warn' | 'info'; message: string; n: number | null }

export type NoteView = {
  slug: string
  dir: string
  exists: boolean
  version: string
  title: string
  tags: string[]
  eyecatch?: string
  blocks: Block[]
  findings: Finding[]
  /** 見出しごとの実際の字数 (空白を除く)。冒頭を含む */
  chars: { title: string; chars: number }[]
  total: number
  images: string[]
  /** 見出し画像の下地 (hokuchi-private/eyecatch/) ができている */
  eyecatchReady?: boolean
  archived?: { dir: string; url?: string; publishedAt?: string }
}

export type Koma = { n: number; note: string; screen: string }
export type SceneView = { id: string; title: string; chapter: string; message: string; seconds: number | null; grain: string; koma: Koma[] }

export type TalkView = {
  slug?: string
  dir?: string
  exists: boolean
  version: string
  title: string
  scenes: SceneView[]
  totalSeconds: number
  minutes?: number
  stageUrl?: string
  thumbsVersion: number
  thumbErrors: string[]
  onSite: boolean
}

export type FileChange = { path: string; status: string }

export type WorkView = {
  work: Work
  proposals: Proposals
  version: string
  turn: Turn
  /** 表 (flow.ts) のどの状態か。出したあとは使わない */
  state: State
  ask: string
  live: Live
  /** 選んでいない指摘 */
  review?: Review
  /** 頼めるレビュー役 */
  reviewers: Reviewer[]
  /** 元の原案・本編と、ここから作ったもの */
  family: { id: string; kind: Kind; title: string; status: string; rel: 'from' | 'made' }[]
  /** 元の原案が、始めたときより新しくなっている */
  genanNewer?: boolean
  chat: ChatEntry[]
  costUsd: number
  /** 片付けで残っていること */
  chores: string[]
  note?: NoteView
  talk?: TalkView
  /** 出したあとに記録できる変更 */
  uncommitted?: FileChange[]
  /** GitHub にまだ送っていないコミットの数 (記録したあとだけ数える) */
  unpushed?: number
  /** 公開済みの記事に追記中 */
  revising?: boolean
  /** 記事のインタビューの段の様子 */
  interview?: InterviewView
}

export type InterviewView = {
  state: Interview
  /** 次に聞くことの 1 行 */
  next: string
  done: boolean
  asked: number
  limit: number
  coverage: { filled: number; unknown: number; empty: number; skipped: number; total: number }
  /** 前の実行で写せなかった案と理由 */
  rejected: string[]
}
