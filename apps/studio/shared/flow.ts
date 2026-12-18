// 1 つのワークフロー (原案にまとめる・プロットを選ぶ・記事にする…) の、状態 × イベントの表。設計の正はこの表で、サーバはこの表にあるとおりにしか動かない。
// 状態は保存しない。実行の記録・レビューの結果・作品の記録から stateOf で導く。
//
// 「レビューする」は確かめている (checking) という状態で、「直す」は話すか指摘を選んで、つくっている (making) に戻ること。どちらも独立したワークフローではない。
// 出したあと (取り込み・サイトに出す・記録) の操作は、ここではなく service.ts の refuseAction が見る

export type State = 'making' | 'reading' | 'checking' | 'choosing' | 'decided' | 'dropped'
export type Turn = 'ai' | 'you' | 'done'
export type Event = 'talk' | 'review' | 'chose' | 'decide' | 'stop' | 'drop' | 'made' | 'found' | 'failed'

export const STATES: Record<State, { label: string; turn: Turn }> = {
  making: { label: 'つくっている', turn: 'ai' },
  reading: { label: '読んで答える', turn: 'you' },
  checking: { label: '確かめている', turn: 'ai' },
  choosing: { label: '指摘を選ぶ', turn: 'you' },
  decided: { label: '決まった', turn: 'done' },
  dropped: { label: 'やめた', turn: 'done' },
}

export const EVENTS: Record<Event, { label: string; by: 'you' | 'ai' | 'server' }> = {
  talk: { label: '話す', by: 'you' },
  review: { label: '見てもらう', by: 'you' },
  chose: { label: '指摘を選び終えた', by: 'you' },
  decide: { label: '決める', by: 'you' },
  stop: { label: '止める', by: 'you' },
  drop: { label: 'やめる', by: 'you' },
  made: { label: 'できた', by: 'ai' },
  found: { label: '指摘が出た', by: 'ai' },
  failed: { label: '失敗した', by: 'server' },
}

/** 1 マス。起きないマスには理由を書く (そのまま話者への断りの文になる)。行き先が分かれるときは to を並べ、条件を when に書く */
export type Cell = { to: State[]; when?: string; does?: string } | { never: string }

const LATE = { never: '止めた回の結果なので捨てる' }
const IDLE = { never: 'AI は動いていません' }

export const TABLE: Record<Event, Record<State, Cell>> = {
  talk: {
    making: { to: ['making'], does: '状態は変えない。記録に残し、次の回で使う' },
    reading: { to: ['making'] },
    checking: { to: ['making'], does: '確認は止める。確かめているものが古くなるため' },
    choosing: { to: ['making'], does: '選んでいない指摘は、見送りとして記録に残す' },
    decided: { to: ['making'], does: 'この原案から作り終えた記事や発表は変えない' },
    dropped: { to: ['making'], does: '話せば再開する' },
  },
  review: {
    making: { never: '書きかけは見せません。できてから頼んでください' },
    reading: { to: ['checking'] },
    checking: { never: 'もう頼んでいます' },
    choosing: { never: '先に出た指摘を選んでください' },
    decided: { to: ['checking'], when: '原案のとき。出した記事・発表・予告編は、出したあとに直さないので断る' },
    dropped: { never: 'やめた作品です。話すと再開します' },
  },
  chose: {
    making: { never: '選ぶ指摘がありません' },
    reading: { never: '選ぶ指摘がありません' },
    checking: { never: 'まだ指摘が出ていません' },
    choosing: { to: ['making', 'reading'], when: '1 件以上採ったら直しに進み、すべて見送ったら読む番に戻る' },
    decided: { never: '選ぶ指摘がありません' },
    dropped: { never: 'やめた作品です。話すと再開します' },
  },
  decide: {
    making: { never: 'Claude が作業中です。終わってから決めてください' },
    reading: { to: ['decided', 'making', 'reading'], when: '決めるのに要る欄がそろっているとき。足りなければ、足りない欄を示す。原案は決まって終わる。ほかは次のステップに進み、Claude がつくり始めるか、話者の番になる' },
    checking: { never: '確認を止めてから決めてください' },
    choosing: { never: '先に出た指摘を選んでください。すべて見送ることもできます' },
    decided: { never: 'もう決まっています' },
    dropped: { never: 'やめた作品です。話すと再開します' },
  },
  stop: {
    making: { to: ['reading'], does: '書かれた所まで残して、読む番に戻す' },
    reading: IDLE,
    checking: { to: ['reading'] },
    choosing: IDLE,
    decided: IDLE,
    dropped: IDLE,
  },
  drop: {
    making: { to: ['dropped'], does: 'AI も止める' },
    reading: { to: ['dropped'] },
    checking: { to: ['dropped'], does: 'AI も止める' },
    choosing: { to: ['dropped'] },
    decided: { to: ['dropped'], when: 'ここから何も作っていない原案のとき。作っていれば出どころとして残し、出したものもやめられない' },
    dropped: { never: 'もうやめています' },
  },
  made: {
    making: { to: ['reading', 'making'], when: '待たせている話があれば、続けてつくる' },
    reading: LATE,
    checking: LATE,
    choosing: LATE,
    decided: LATE,
    dropped: LATE,
  },
  found: {
    making: LATE,
    reading: LATE,
    checking: { to: ['choosing', 'reading'], when: '指摘が 1 件以上なら選び、0 件なら読む番に戻る' },
    choosing: LATE,
    decided: LATE,
    dropped: LATE,
  },
  failed: {
    making: { to: ['reading'], does: '失敗した理由を会話に出す' },
    reading: IDLE,
    checking: { to: ['reading'], does: '失敗した理由を会話に出す' },
    choosing: IDLE,
    decided: IDLE,
    dropped: IDLE,
  },
}

/** そのイベントを断る理由。起こしてよければ null */
export function refusal(state: State, event: Event): string | null {
  const cell = TABLE[event][state]
  return 'never' in cell ? cell.never : null
}

/** 状態を導く材料 */
export type Facts = {
  dropped: boolean
  /** 会話の Claude が動いている・順番を待っている */
  making: boolean
  /** レビュー役が確かめている */
  checking: boolean
  /** 選んでいない指摘がある */
  findings: boolean
  /** 原案が決まっていて、そのあと話していない */
  decided: boolean
}

export function stateOf(f: Facts): State {
  if (f.dropped) return 'dropped'
  if (f.checking) return 'checking'
  if (f.making) return 'making'
  if (f.findings) return 'choosing'
  if (f.decided) return 'decided'
  return 'reading'
}

// ---------------------------------------------------------------- レビュー役

export type Reviewer = 'facts' | 'blind' | 'fable' | 'gemini' | 'criteria'
export const REVIEWERS: Record<Reviewer, { label: string; hint: string }> = {
  facts: { label: '話した記録と照らす', hint: '記録に無い事実と、強めた言い切りを挙げます' },
  blind: { label: '事情を知らない AI に読んでもらう', hint: '問いと答えを隠して読ませ、伝わったかを見ます' },
  fable: { label: 'Fable に崩してもらう', hint: '定義と「防ぎたいこと」に外れている所を挙げます' },
  gemini: { label: 'Gemini に見てもらう', hint: '別の会社の AI の目で見ます' },
  criteria: { label: '守ることで判定する', hint: '話者が選んだ 5 つを、書き手と別の AI が はい / いいえ で判定します' },
}
