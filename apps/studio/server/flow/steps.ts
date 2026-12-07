// ステップの並びと、決めたあとの行き先。1 つのステップの中の動きは shared/flow.ts の表が受け持つ。
// 番は保存しない。表の状態と作品の記録から、ここで導く
import type { State } from '../../shared/flow.ts'
import { STATES } from '../../shared/flow.ts'
import type { Kind, Proposals, Step, Turn, Work } from '../../shared/types.ts'
import { STEPS } from '../../shared/types.ts'

/** 決める操作。押すと確定した値を書き、次のステップへ進め、新しいセッションで次を頼む */
/** to が無ければ、そこで終わる (原案)。prompt が空なら、ステップだけ進めて Claude は動かさない */
export type Advance = { action: string; from: Step; to?: Step; label: string; prompt: string }

export const ADVANCES: Record<Kind, Advance[]> = {
  genan: [{ action: 'decide-genan', from: 'genan', label: 'この原案で決める', prompt: '' }],
  // 記事は構成の段を挟まずに書く。先に見出しの順・厚く書く所・字数を決めて書かせると、決めずに書かせた原稿より伏せた比べで点が下がった (2026-11)。プロットが決めるのは、問いと答えと、どこが動くかだけ
  note: [
    { action: 'decide-plot', from: 'plot', to: 'draft', label: 'このプロットで書く', prompt: 'プロットが決まった。記事を書いて' },
    { action: 'to-publish', from: 'draft', to: 'publish', label: '公開の準備へ', prompt: '原稿はこれでよい。公開の準備に進んでほしい。タイトル・タグ・置き場の名前・見出し画像のモチーフの案を書いて' },
  ],
  talk: [
    { action: 'decide-plot', from: 'plot', to: 'storyboard', label: 'このプロットで絵コンテへ', prompt: 'プロットが決まった。トークのフォルダを用意したので、完全版の絵コンテを書き、下書きのシーンを置いて' },
    { action: 'decide-storyboard', from: 'storyboard', to: 'slides', label: 'この絵コンテで作る', prompt: '絵コンテが決まった。シーンを実装し、check で確かめて' },
    { action: 'ready', from: 'slides', to: 'present', label: '発表の準備ができた', prompt: '' },
  ],
  trailer: [{ action: 'decide-trailer', from: 'trailer', to: 'deliver', label: 'この予告編を流す', prompt: '' }],
}

export const advanceOf = (kind: Kind, step: Step) => ADVANCES[kind].find((a) => a.from === step) ?? null

/** 話者に求めることの既定の文。Claude が ask を書かなかったときに出す */
const DEFAULT_ASK: Record<Step, string> = {
  genan: '見方が合っているかを読み、足りない話を話す',
  plot: '誰に、どの問いで届けるかを選ぶ',
  draft: '原稿を読み、直したい所を指して話す',
  publish: 'タイトルと名前を選び、note に貼って公開した URL を貼る',
  storyboard: 'コマを読み、直したい所を指して話す',
  slides: 'スライドを通しで見て、直したい所を指して話す',
  present: '発表したら「発表した」を押す',
  trailer: '流す案を選ぶ',
  deliver: '流したら、投稿の URL を貼る',
}

/** 出している最中か (追記・手直しの間は、出す前と同じに扱う) */
export const isOut = (w: Work) => !!w.shipped && !w.revising && !w.reworking

/** 片付けで残っていること。出した記録があるときだけ */
export function choresOf(work: Work, dirty: boolean): string[] {
  return isOut(work) && !work.recorded && dirty ? ['変更を記録する'] : []
}

export function turnOf(work: Work, state: State, serverBusy: boolean, chores: string[]): Turn {
  if (state === 'dropped') return 'dropped'
  if (serverBusy || STATES[state].turn === 'ai') return 'claude'
  // 追記中・手直し中は、出したあとでも話者の番
  if (state === 'decided') return chores.length ? 'you' : 'shipped'
  return 'you'
}

export function askOf(work: Work, proposals: Proposals, state: State, turn: Turn, chores: string[]): string {
  if (turn === 'dropped') return 'やめた作品。話すと再開します'
  if (turn === 'shipped') {
    if (work.kind === 'genan') return '決まった原案。記事や発表にできます'
    if (work.kind === 'trailer') return '流した'
    return work.kind === 'note' ? '公開した' : work.decided.scope === 'public' ? 'サイトに出した' : '社内で発表した'
  }
  if (chores.length) return chores.join('・')
  if (state === 'checking') return '確かめてもらっています'
  if (turn === 'claude') return 'Claude が作業中'
  if (state === 'choosing') return '直す指摘を選ぶ'
  if (work.kind === 'talk' && work.step === 'present' && work.presented && work.decided.scope === 'public') return '変わった見た目を確かめて、サイトに出す'
  if (work.kind === 'talk' && work.step === 'present' && !work.presented && work.decided.event?.date && work.decided.event.date < today()) return '発表したか、日を直すかを決める'
  return proposals.ask?.text || DEFAULT_ASK[work.step]
}

export const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' })

export const stepIndex = (work: Work) => STEPS[work.kind].indexOf(work.step)
