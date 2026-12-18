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
  // 記事は構成の段を挟まずに書く。先に見出しの順・厚く書く所・字数を決めて書かせると、決めずに書かせた原稿より伏せた比べで点が下がった (2026-11)。
  // 書く前に決めるのは、守ること 5 つと何の記事か (核) だけ。守ることを話者が先に選ぶ工程は、話した記録から書いた 19 の工程の比べで、3 本の記事とも上位だった (2026-12)
  note: [
    { action: 'decide-interview', from: 'interview', to: 'decide', label: '聞き終えて、決める段へ', prompt: 'インタビューを終えた。集めた材料から、この記事で守ることの候補 12 個と、何の記事かの候補 3 つを書いて' },
    { action: 'decide-criteria', from: 'decide', to: 'draft', label: 'この 5 つと核で書く', prompt: '守ることと、何の記事かが決まった。記事を書いて' },
    { action: 'to-publish', from: 'draft', to: 'publish', label: '公開の準備へ', prompt: '原稿はこれでよい。公開の準備に進んでほしい。タイトル・タグ・置き場の名前・見出し画像のモチーフの案を書いて' },
  ],
  talk: [
    { action: 'decide-plot', from: 'plot', to: 'storyboard', label: 'このプロットで絵コンテへ', prompt: 'プロットが決まった。トークのフォルダを用意したので、絵コンテを書き、下書きのシーンを置いて' },
    { action: 'decide-storyboard', from: 'storyboard', to: 'slides', label: 'この絵コンテで作る', prompt: '絵コンテが決まった。シーンを実装し、check で確かめて' },
    // 出す前に、ノートを公開物・配布物として読み直す。発表した後ではなく出す前に読み直すのは、話者が登壇の前に資料を出して共有するため
    { action: 'ready', from: 'slides', to: 'present', label: 'このスライドで出す', prompt: 'スライドが決まった。出す前に、ノートを会場にいなかった人が読んでも通じる形に読み直して直し、原案に足す話があれば書いて' },
  ],
  trailer: [{ action: 'decide-trailer', from: 'trailer', to: 'deliver', label: 'この予告編を流す', prompt: '' }],
}

export const advanceOf = (kind: Kind, step: Step) => ADVANCES[kind].find((a) => a.from === step) ?? null

/** 話者に求めることの既定の文。Claude が ask を書かなかったときに出す */
const DEFAULT_ASK: Record<Step, string> = {
  genan: '見方が合っているかを読み、足りない話を話す',
  interview: '問いに答える',
  decide: '守ることを 5 つと、何の記事かを 1 つ選ぶ',
  plot: '誰に、どの問いで届けるかを選ぶ',
  draft: '原稿を読み、直したい所を指して話す',
  publish: 'タイトルと名前を選び、note に貼って公開した URL を貼る',
  storyboard: 'コマを読み、直したい所を指して話す',
  slides: 'スライドを通しで見て、直したい所を指して話す',
  present: 'ノートの直しを読み、出す',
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
    return work.kind === 'note' ? '公開した' : work.decided.scope === 'public' ? 'サイトに出した' : '書き出した'
  }
  if (chores.length) return chores.join('・')
  if (state === 'checking') return '確かめてもらっています'
  if (turn === 'claude') return 'Claude が作業中'
  if (state === 'choosing') return '直す指摘を選ぶ'
  if (work.kind === 'talk' && work.step === 'present' && work.deployBlocked) return '変わった見た目を確かめて、サイトに出す'
  return proposals.ask?.text || DEFAULT_ASK[work.step]
}

export const today = () => new Date().toLocaleDateString('sv-SE', { timeZone: 'Asia/Tokyo' })

export const stepIndex = (work: Work) => STEPS[work.kind].indexOf(work.step)
