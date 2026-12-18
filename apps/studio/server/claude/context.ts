// Claude に渡す作品の文脈。毎回の実行の頭に、ファイルから組み立てる (会話の記録は表示用で、Claude の記憶の正はファイル)。
// --append-system-prompt に渡す文と、書いてよい場所を返す
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import YAML from 'yaml'
import type { Change, Step, Work } from '../../shared/types.ts'
import { KIND_LABEL, STEP_LABEL, ngOfWork, wantsOf } from '../../shared/types.ts'
import { PRIVATE, places, repoRoot, shownDir } from '../infra/config.ts'
import { designText } from '../store/design.ts'
import { readRuns } from '../store/works.ts'
import { chatFile, genanMaterialFile, listWorkIds, materialFile, proposalsFile, readChat, readGenanMaterial, readMaterial, readWork, reviewFile, runsFile, workDir, workFile } from '../store/works.ts'
import { noteDir, talkDirOf } from '../store/places.ts'
import { readInterview } from '../store/interview.ts'

/** 材料ファイルを全文で渡す上限。超えたら頭を落として、ファイルを読むよう伝える */
const MATERIAL_LIMIT = 60_000

/** 段ごとに、その段の手順のファイル (dir の steps/ の中) だけを読ませる (1 つの段で読む規則が多いほど、出てくるものが規則の挿絵になる) */
type Phase = { dir: 'shaping-ideas' | 'writing-note' | 'crafting-presentation'; file: string; then?: string; todo: string }

/** ステップごとに、どの手順を使い、何を書いてほしいか */
function phaseOf(work: Work, step: Step | 'shipped'): Phase {
  const note = work.note?.slug ? shownDir(noteDir(work.note.slug)) : ''
  const talk = talkDirOf(work)
  switch (step) {
    case 'genan':
      return { dir: 'shaping-ideas', file: 'genan', todo: '話した記録を原案にまとめ、proposals.yaml の genan に書く。深掘りの問いがあれば asks に 3 つまで書く (steps/genan.md の 4)。原案がもうあれば、話が増えた所と直された所だけを変える' }
    case 'interview':
      return {
        dir: 'writing-note',
        file: 'interview',
        todo: [
          '話者に 1 問ずつ聞いて、記事の材料を集める。1 回の返事で聞くのは 1 問だけ。',
          `1. 話者の最新の答えと話した記録から分かったことを、proposals.yaml の interview に書く (形は下。引用は話者の言葉をそのまま写す)`,
          `2. node --experimental-strip-types apps/studio/scripts/interview.ts ${workDir(work.id)} を動かし、写せない案と、次に聞くことを見る。写せない案は直すか外して、もう一度動かす`,
          '3. 「次に聞くこと」の 1 つだけを問いにする。直前の答えを具体的に言い換えてから聞く。次に聞くことが無ければ、聞き終えたと伝え、ask に「聞き終えて、決める段へ」を押すよう書く',
        ].join('\n'),
      }
    case 'decide':
      return { dir: 'writing-note', file: 'decide', todo: '集めた材料から、この記事で守ることの候補 12 個を proposals.yaml の criteria に、何の記事かの候補 3 つを cores に書く' }
    case 'plot':
      return {
        dir: 'shaping-ideas',
        file: 'plot',
        todo: [
          `${work.decided.genan ? '下の原案と話した記録' : '話した記録'}から、この発表のプロットを proposals.yaml の plots に書く。1 つも立たなければ plots を空にして、足りない話を asks に書く。場・日付・持ち時間を event に、公開か社内かを scope に (話者が画面で選んでいれば、その値のまま)、フォルダの名前 (YYYY_MM_DD_タグ_演題) を talkDir に書く`,
          work.decided.genan ? '' : '外に出さない範囲を、最初の返事で 1 回だけ聞く (steps/plot.md)。答えを proposals.yaml の ng に書く。無いと答えたら ng: []。答えるまで「このプロットで絵コンテへ」は押せない',
        ].filter(Boolean).join('\n'),
      }
    case 'draft':
      if (work.revising) return { dir: 'writing-note', file: 'add', todo: `公開済みの記事 (${note}/index.md) に追記する。公開した本文は書き換えない` }
      {
        const draft = work.note?.slug ? join(noteDir(work.note.slug), 'index.md') : ''
        const text = draft && existsSync(draft) ? readFileSync(draft, 'utf8') : ''
        if (!text.trim()) return { dir: 'writing-note', file: 'draft', then: 'check', todo: `集めた材料と話した記録から ${note}/index.md に記事を書き、段落ごとの材料を ${note}/from.yaml に書く` }
        return { dir: 'writing-note', file: 'draft', then: 'check', todo: `${note}/index.md の原稿の、頼まれた所だけを直し、${note}/from.yaml を合わせる` }
      }
    case 'publish':
      return {
        dir: 'writing-note',
        file: 'publish',
        todo: `proposals.yaml にタイトル 3 案 (title)、タグ 2〜5 個 (tags)、置き場の名前の案 3 つ (slug。英小文字とハイフン。notes/ にある名前は避ける)、見出し画像のモチーフ 3 案 (motif) を書く。モチーフが決まったと伝えられたら、references/eyecatch.md に沿って ${shownDir(join(PRIVATE, 'eyecatch'))}/<公開日>-<名前>/ に下地を作る`,
      }
    case 'storyboard':
      return {
        dir: 'crafting-presentation',
        file: 'storyboard',
        todo: `${talk ?? '(トークのフォルダ)'}/storyboard.md に絵コンテを書く。縮小画像のために talk.tsx と scenes/ を置くときは、状態の行の言葉を無地に並べるだけの下書きにし、見た目を作らない`,
      }
    case 'slides':
      if (talk && hasLook(talk)) return lookedPhase(talk)
      return {
        dir: 'crafting-presentation',
        file: 'slides',
        todo: `承認した絵コンテから画面を作り、bun run check ${talk ?? '<発表のフォルダ>'} --motion で撮って自分の目で見て直す。返事に進み具合と、確かめていないことを書く`,
      }
    case 'present': {
      // 出す前の段。入って最初の 1 回 (「このスライドで出す」) だけノートを読み直す。そのあとの発言と、出したあとの手直しは直しの段として扱う
      const reread = !work.reworking && !readRuns(work.id).some((r) => r.type === 'end' && r.step === 'present' && r.what === 'claude' && r.result === 'done')
      if (!reread) return talk && hasLook(talk) ? lookedPhase(talk) : { dir: 'crafting-presentation', file: 'fix', todo: '指されたコマを直し、check を回す' }
      // 原案に戻す話 (back) は、前に作った原案から始めた発表だけ。防ぎたいことは、原案の有無に関わらず拾う
      const back = `${work.from ? '発表にあって原案に無い話を proposals.yaml の back に、' : ''}話者の直しから見つけた新しい「防ぎたいこと」を proposals.yaml の prevent に 1 つまで書く。無ければ書かない。`
      return { dir: 'crafting-presentation', file: 'after', todo: `ノートを${work.decided.scope === 'public' ? '公開物' : '配布物'}として読み直して直す。${back}読み直したら、話者に「${work.decided.scope === 'public' ? 'サイトに出す' : 'HTML と PDF に書き出す'}」を押すよう頼む` }
    }
    case 'trailer':
    case 'deliver':
      return { dir: 'shaping-ideas', file: 'trailer', todo: '下の本編から、予告編の案を 3 つまで proposals.yaml の trailers に書く' }
    default: {
      const back = `${work.from ? '公開した本編にあって原案に無い話を proposals.yaml の back に、' : ''}話者の直しから見つけた新しい「防ぎたいこと」を proposals.yaml の prevent に 1 つまで書く。無ければ書かない${work.from ? '' : '。原案の無い作品なので、back は書かない'}`
      if (work.kind === 'note') return { dir: 'writing-note', file: 'retro', todo: `公開版 (articles/note/ のこの記事) と原稿 (${shownDir(join(workDir(work.id), 'made'))}) の差を読む。${back}` }
      // ノートの読み直しは出す前に済んでいる。出したあとに話されたことは、原案に戻す話として拾う
      return { dir: 'crafting-presentation', file: 'after', todo: `steps/after.md の 2 だけを行う。ノートと画面は直さない (直すときは話者が「スライドを手直しする」を押す)。${back}` }
    }
  }
}

/** 段のファイルを読ませる文。then があれば、前の段を終えてから次のファイルを開かせる (書く前に検査の規則を読ませない) */
function stepText(p: Phase): string {
  const at = (f: string) => `.claude/skills/${p.dir}/steps/${f}.md`
  const then = p.then ? `書き終えてから、${at(p.then)} を開いて従う。` : ''
  return `手順は ${at(p.file)} にある。最初にこのファイルを Read で開いて従う。${then}Skill ツールで ${p.dir} を呼ばず、SKILL.md と、ほかの段のファイル (steps/) は開かない (いまの段の手順だけで足りる)。\n`
}

/**
 * 話者が見た目を認めたトークか。絵コンテの頭の「見た目: 話者が認めた」を正にする。
 * out/look/ (bun run look で作る静止画) は作業出力で消えうるので、印だけには使わない。
 * 消えたときに黙って「シーンを実装し」の指示に戻ると、認めた画面が作り直されるため
 */
function hasLook(talk: string): boolean {
  if (existsSync(join(talk, 'out', 'look'))) return true
  const board = join(talk, 'storyboard.md')
  return existsSync(board) && /^見た目[:：]\s*話者が認めた/m.test(readFileSync(board, 'utf8'))
}

/**
 * 見た目を認めたトークを直す段。見た目は話者が気に入ったもので、型を当てて直すと品質が落ちる (2026-11 の将棋の発表)。
 * 続きのセッションでも毎回この文が渡るので、前の会話やスキルの古い手順より、ここを優先させる
 */
function lookedPhase(talk: string): Phase {
  return {
    dir: 'crafting-presentation',
    file: 'fix',
    todo: [
      `話者はこのトークの見た目を認めている (${talk}/out/look/ が認めた静止画。steps/fix.md の「認めた見た目を守る」)。話者が指した所と、頼んだことだけを直す。`,
      '- シーンの作り (CSS・配置・文字の大きさ・色・動き・背景) は、話者が頼まない限り変えない。スキルの座標・文字の大きさ・強調色の型と、check の「小さい文字」の指摘は当てない',
      '- 絵コンテからシーンを作り直さない。この会話の前のほうに前の版のシーンの記憶があっても、いまのファイルが正。直す前に、直すシーンのファイルを読み直す',
      '- 言葉や事実を直したら、画面の文字と、絵コンテ (storyboard.md) の話すことの両方を揃える。事実が素材で確かめられないときは、推測で埋めずに聞く',
      `- 直したら bun run check ${talk} --motion を回し、out/check.md の「認めた見た目からの変化」に出た状態を返事に書く。頼まれていない状態が変わっていたら、戻してから返事をする`,
      '- 話者がこれまでに頼んで変えた状態は、話者が認め直すまで「変化」に出続ける。この会話や前の返事 (材料と会話の記録) で頼まれた変更は戻さない。頼まれたかどうか分からない変化は、戻さずに返事で聞く',
      '- 認めた見た目を更新するのは話者 (studio の「この見た目を認める」)。あなたは bun run look を動かさない。絵コンテの頭の「見た目: 話者が認めた」の行も消さない',
    ].join('\n'),
  }
}

/**
 * 読ませない場所。
 * 記事の書き手には、プロットだけを渡す。話した記録を読むと、話した内容をほぼ全部拾い、話し言葉のまま長い記事になる (2026-12 の比べ)。文で頼んでも直らなかったので、権限で読ませない。
 * スライドを作る段と直す段では、他のトークと実験の置き場を読ませない。読むとその見た目に寄る (2026-11 の比べ: 前の版を読んだ回は前の版とほぼ同じに、将棋の発表を読んだ回は将棋の世界になった)
 */
export function readDenyOf(work: Work, step: Step | 'shipped'): string[] {
  return [...places.hidden, ...stepDeny(work, step)]
}

function stepDeny(work: Work, step: Step | 'shipped'): string[] {
  if (work.kind === 'note' && step === 'draft') {
    // インタビューから書く記事は、話した記録 (material.md・genan.md) を読ませる。場面カードだけを渡すと、プロットのカードと同じく縮めて中身を落とすおそれがある (2026-12: 上位だった工程は、どれも話した記録の原文から書いていた)
    const spoken = work.decided.interview ? [] : [materialFile(work.id), genanMaterialFile(work.id)]
    const deny = [workFile(work.id), ...spoken, chatFile(work.id), runsFile(work.id), reviewFile(work.id), join(workDir(work.id), 'reviews.jsonl'), join(workDir(work.id), 'plots.yaml'), join(workDir(work.id), 'history') + '/', join(workDir(work.id), 'queue.json'), places.neta + '/']
    if (existsSync(places.works)) for (const e of readdirSync(places.works, { withFileTypes: true })) if (e.isDirectory() && e.name !== work.id) deny.push(join(places.works, e.name) + '/')
    // 同じ原案から作った発表の絵コンテにも、話したことの全文がある
    for (const id of listWorkIds()) {
      const w = readWork(id).work
      const dir = w.kind === 'talk' && w.from && w.from === work.from ? talkDirOf(w) : null
      if (dir) deny.push(dir + '/')
    }
    return deny
  }
  if (work.kind !== 'talk' || (step !== 'slides' && step !== 'present')) return []
  const own = talkDirOf(work)
  const deny: string[] = [join(PRIVATE, 'experiments') + '/']
  for (const base of [places.talks, places.privateTalks, join(repoRoot, 'archive', 'talks')]) {
    if (!existsSync(base)) continue
    for (const e of readdirSync(base, { withFileTypes: true })) {
      const dir = join(base, e.name)
      if (e.isDirectory() && dir !== own) deny.push(dir + '/')
    }
  }
  return deny
}

function recentReplies(id: string, n = 3): string {
  return readChat(id)
    .filter((c) => c.role === 'claude')
    .slice(-n)
    // 結論と問いは返事の最後の段にあるので、末尾を渡す (返事は道具を使う前の段も含む)
    .map((c) => `- ${c.text.replace(/\s+/g, ' ').slice(-500)}`)
    .join('\n')
}

/** 書いてよい場所。ディレクトリは末尾を / にする */
export function writableOf(work: Work, step: Step | 'shipped', extra: string[] = []): { allow: string[]; deny: string[] } {
  const allow = [proposalsFile(work.id), ...extra]
  const deny: string[] = []
  if (work.kind === 'note' && work.note?.slug) {
    allow.push(noteDir(work.note.slug) + '/')
    if (step === 'publish') allow.push(join(PRIVATE, 'eyecatch') + '/')
  }
  const talk = talkDirOf(work)
  // 出したあとは発表のフォルダを書かない。直すときは話者が「スライドを手直しする」で戻す
  if (work.kind === 'talk' && talk && step !== 'shipped') allow.push(talk + '/')
  return { allow, deny }
}

/** 長いときは真ん中 (途中の往復) を省き、最初の話と最近の話を残す */
function short(m: string, file: string): string {
  if (m.length <= MATERIAL_LIMIT) return m
  const head = m.slice(0, MATERIAL_LIMIT / 3)
  const tail = m.slice(-(MATERIAL_LIMIT * 2) / 3)
  return `${head}\n\n…（途中の往復は長いので省いた。全文は ${shownDir(file)}）…\n\n${tail}`
}

const yaml = (v: unknown) => YAML.stringify(v, { lineWidth: 0 }).trim()

/** 段に渡す材料。変換ごとに、渡すものを変える (設計図の 2 章) */
function inputs(work: Work, step: Step | 'shipped', fresh: boolean): string {
  const own = (t: string) => `## 話者がこの作品で話したこと (原文。誤変換は文脈から読み直す)\n${fresh ? t || '(まだ無い)' : '(この会話の中にある)'}`
  const d = work.decided
  const plot = d.plot ? `## 決まったプロット (話者が選んだ。変えない)\n${yaml(d.plot)}` : ''
  // 原案の外に出さない範囲は、原案を読ませない記事の書き手にも渡す
  const ng = ngOfWork(work).length ? `## 外に出さない範囲 (本文・画面・ノートに書かない)\n${ngOfWork(work).map((x) => `- ${x}`).join('\n')}` : ''
  const wantsLine = wantsOf(d.genan).length ? `## 話者が入れたいと言った話 (原案の wants)\n${wantsOf(d.genan).map((x) => `- ${x}`).join('\n')}` : ''
  if (work.kind === 'note' && (step === 'interview' || step === 'decide' || (step === 'draft' && !work.revising))) {
    const iv = step === 'draft' ? (d.interview ?? null) : readInterview(workDir(work.id)).state
    const chosen = step === 'draft' ? [d.core ? `## 何の記事か (話者が選んだ核。変えない)\n${d.core}` : '', d.criteria?.length ? `## この記事で守ること (話者が選んだ。書いたあと、書き手と別の AI が check の問いで はい / いいえ を判定する)\n${yaml(d.criteria)}` : ''] : []
    const told = readGenanMaterial(work.id)
    return [ng, wantsLine, ...chosen, `## 集めた材料 (インタビューの状態。${step === 'interview' ? 'サーバが引用を照らして写したもの。あなたは proposals.yaml の interview に案を書く' : '話者の言葉から引用を照らして写したもの'})\n${iv ? yaml(iv) : '(まだ無い)'}`, told ? `## 原案のもとになった、話した記録 (原文)\n${fresh ? short(told, genanMaterialFile(work.id)) : '(この会話の中にある)'}` : '', own(short(readMaterial(work.id), materialFile(work.id)))].filter(Boolean).join('\n\n')
  }
  // 入れたいと言った話は、文で頼むだけだとプロットで落ちる回があった。欄にして、プロットを立てる段に見出しで渡す
  const wants = step === 'plot' && wantsOf(d.genan).length ? `## 話者が入れたいと言った話 (原案の wants。1 つ目の案の path か move に全部入れる。out に回すなら、返事で理由を添えて聞く)\n${wantsOf(d.genan).map((x) => `- ${x}`).join('\n')}` : ''
  const parts = [ng, wants, d.genan ? `## 原案${work.kind === 'genan' ? ' (前に決めたもの)' : ' (始めたときの写し。変えない)'}\n${yaml(d.genan)}` : '', plot, d.trailer ? `## 決まった予告編\n${yaml(d.trailer)}` : '', d.core ? `## ${work.kind === 'trailer' ? '本編が何の記事か (話者が選んだ核)' : '伝えたいこと'}\n${d.core}` : '']
  const told = readGenanMaterial(work.id)
  if (told) parts.push(`## ${work.kind === 'trailer' ? '本編' : '原案のもとになった、話した記録'} (原文)\n${fresh ? short(told, genanMaterialFile(work.id)) : '(この会話の中にある)'}`)
  parts.push(own(short(readMaterial(work.id), materialFile(work.id))))
  return parts.filter(Boolean).join('\n\n')
}

/** 段に関わる定義と、防ぎたいこと */
function rules(step: Step | 'shipped'): string {
  if (step === 'genan') return designText(['原案'], ['原案'])
  if (step === 'plot') return designText(['プロット'], ['プロット'])
  if (step === 'trailer' || step === 'deliver') return designText(['予告編'], ['予告編'])
  if (step === 'shipped') return designText([], ['原案', 'プロット', '本文', '予告編'])
  // 本文の「防ぎたいこと」は、書く前には渡さない。規則を読んでから書くと、規則の挿絵になる (2026-11 の比べ)。書いたあとにレビュー役が見る
  return ''
}

/** 頼みの頭に添える、前の返事のあとに変わったもの */
export function changesText(changes: Change[]): string {
  if (!changes.length) return ''
  return `前の返事のあとに変わったもの:\n${changes.map((c) => `- ${c.kind === 'you' ? '話者が直した' : '外で変わった'}: ${c.where}`).join('\n')}\n\n`
}

/**
 * 作品の文脈。fresh (新しいセッション) のときだけ、材料の全文と前の返事を入れる。
 * 続きのセッションでは、材料も返事もセッションの中にあるので入れない (毎回同じ文にして、キャッシュを効かせる)
 */
export function systemPrompt(work: Work, step: Step | 'shipped', fresh: boolean): string {
  const phase = phaseOf(work, step)
  // 記事の書き手には、前の段の返事 (原案やプロットの相談) も渡さない
  const replies = work.kind === 'note' && step === 'draft' ? '' : recentReplies(work.id)
  const rest = { event: work.decided.event, scope: work.kind === 'talk' ? work.decided.scope : undefined }
  const where = [
    `- 作品のフォルダ: ${workDir(work.id)}`,
    `- 候補を書くファイル: ${proposalsFile(work.id)}`,
    work.note?.slug ? `- 記事の原稿のフォルダ: ${noteDir(work.note.slug)}` : '',
    talkDirOf(work) ? `- 発表のフォルダ: ${talkDirOf(work)}` : '',
  ].filter(Boolean)
  return `# hokuchi studio の中での作業

あなたは hokuchi studio (話者の制作アプリ) の中で、話者と作品を作っている。返事は studio の画面に出る。ターミナルではない。
話者は音声入力で話すことが多い。固有名詞や用語は文脈から読み直し、読み直した語は返事で示す。

## 作品
- id: ${work.id}
- 種類: ${KIND_LABEL[work.kind]}${work.kind === 'talk' ? ` (${work.decided.scope === 'public' ? '公開' : '社内'})` : ''}
- 題: ${work.title || '(未定)'}
- いまのステップ: ${step === 'shipped' ? '出した後の片付け' : STEP_LABEL[step]}
${where.join('\n')}${rest.event || rest.scope ? `\n- 場と公開範囲: ${JSON.stringify(rest)}` : ''}

## このステップでしてほしいこと
${stepText(phase)}${phase.todo}

${rules(step)}

## 約束
- 決まった原案・プロット・予告編と、場・公開範囲は話者が決めた値で、あなたは書けない。変えたいときは返事で理由を伝える
- YAML を書くときは、値に「: 」「#」や記号で始まる文を含むなら引用符で囲む。書いたら node apps/studio/scripts/check-yaml.mjs <ファイルの絶対パス> で読めるか確かめ、NG なら直す
- 候補は会話の文に埋めず、proposals.yaml に書く (YAML。知らないキーは残す)。画面がカードにし、話者が選んで決める。話者の発言が明らかに 1 つを選んでいるときは picked にその番号 (0 始まり) を書く (例: picked: {plot: 1})
- 返事の最後に、話者に求めることを 1 つ proposals.yaml の ask に書く。形は ask: {kind: choose|answer|read|press, text: 1 行}。text は話者が次にすることを、動詞で終わる 1 文で書く (例:「3 つの問いから選ぶか、話して直す」)
- 返事は短く、結論から書く。話者に聞きたいことは番号付きで、1 つずつ答えられる形にする
- 書いた文はすべて、そのまま話者の画面に残る。道具を使う合間に途中経過 (「〜を読みます」「Next I'll …」) を書かず、話者への返事は作業を終えてから最後にまとめて日本語で書く
- 書けるのは作品の置き場だけ。デプロイ・コミット・push・削除はできない (話者が画面で押したときに studio が行う)
- 動かせるコマンドは次の形だけ。作業場所 (リポジトリのルート) から、cd や && でつながずに、この形のまま動かす: \`node tools/notes/cli.mjs lint <名前>\`・\`bun run check <発表のフォルダの絶対パス> --motion\`・\`node .claude/skills/crafting-presentation/scripts/wave.mjs <絵コンテ>\`・\`node .claude/skills/crafting-presentation/scripts/rehearse.mjs <発表のフォルダの絶対パス>\`・\`bun run typecheck\`・\`bun run eyecatch ...\`。読むだけなら Read・Glob・Grep を使う
- Fable や Gemini に見てもらうのは、話者が画面の「見てもらう」から頼むとき。studio が確かめ済みの事実と決まった値を揃えて渡す。会話で頼まれても、自分でサブエージェントにレビューさせず、「見てもらう」を案内する
- 話者が貼った URL は、studio がブラウザで開いて作品のフォルダ (files/…-web1.md) に本文を残し、頼みにそのパスを書く。WebFetch で取り直さず、そのファイルを読む
- studio 自身のコード (apps/studio) は読まなくてよい。この節に書いたことが、studio との約束のすべて
- 発表で packages/stage/src/kit/ や parts/ の部品を足す・直す必要があるときは、書かずに返事でその旨を伝え、ask に「部品を直すのを許すか決める」と書く

## proposals.yaml の形 (このステップで使うキーだけ書く)
\`\`\`yaml
ask: {kind: choose, text: 3 つの問いから選ぶか、話して直す}
${SHAPES[step]}trash: [{path: scenes/rule.tsx, note: 並びから外した}]   # 要らなくなったファイル。中身のフォルダ (原稿かトークのフォルダ) からの相対パス。あなたは消せないので、話者が画面でごみ箱へ移す
\`\`\`

${inputs(work, step, fresh)}

## あなたの前の返事 (要約。正はファイル)
${fresh ? replies || '(まだ無い)' : '(この会話の中にある)'}
`
}

const PLOT_FIX = `plotFix:                     # 問い・終わり・流れが変わるときだけ。変える欄だけ書く (省いた欄は元のまま)。話者が押すと差し替わる
  question: …
`

const BACK = `back: [本編にあって、原案に無い話]
prevent: {at: 本文, prevent: 防ぎたいこと, check: 見つけ方, fail: 落ちた例}   # at は 原案 / プロット / 本文 / 予告編
`

const SHAPES: Record<Step | 'shipped', string> = {
  genan: `genan:
  view: 見方を 1 文
  stories:                   # 支える話。1 つに 1 つの出来事
    - text: いつ、何をして、どうなったか
      from: 話した記録の日時か、そこにある言葉
  conflicts: [時期によって食い違う話。無ければ書かない]
  ng: [外に出してはいけない範囲。会社・他人が関わる題材で、話者に聞いて書く。無ければ書かない]
  wants: [話者が「入れたい」「盛り込みたい」と言った話。話者の言い方で 1 行に 1 つ。無ければ書かない]
asks: [話者に聞く問い。3 つまで。軽い題材・短く済ませたいときは書かない]
`,
  plot: `plots:                       # 3 つまで。1 つずつ届けたい人か問いが違う
  - reader: {who: 届けたい人の、いまの状況, knows: すでに知っていること, stuck: いま引っかかっていること}
    question: 問い。疑問文 1 つ
    opening: はじまり
    move: {before: 前はこうだった。そのとき話者が望んでいたこと・懸かっていたこと, event: これがあった, after: それからこうした}
    ending: 終わり (問いへの答えを 1 文。path を要約しない)
    path: [通り道。3 つまで]
    voice: ["出来事: 話者の言葉。動くところと終わりに使う発言を、言い換えずに 5〜10 文 (口癖だけ除く)"]
    put: [置く背景・題 (決まっていれば)・リンク・画像 (assets/ の名前と、写っている物の名前だけ)。要る画像は「要る: 〜の画面」]
    flow: [持ち時間での流れを 5 行まで (1 行に出来事 1 つと秒数)]
    need: [画面に要る実物と、手元にあるか・公開してよいか]
    out: [入れない話]
    from: 問いの元になった支える話
picked: {plot: 0}
asks: [1 つも条件を満たさないときに、話者に聞く問い]
event: {name: …, url: …, date: 2027-01-08, minutes: 20, venue: …}
scope: public                # public / internal
talkDir: 2027_01_08_タグ_演題
ng: ['『社内の呼び名』']      # 原案の無い発表だけ。話者が答えた外に出さない範囲を、話者の言い方で『』に。無いと答えたら []。聞く前は書かない
`,
  trailer: `trailers:                    # 3 つまで
  - {to: 連れていく先, action: 次にしてほしいこと, fact: 見せる事実, leave: 残す問い, form: x, text: そのまま流す文}   # form は x / note / video
picked: {trailer: 0}
`,
  deliver: '',
  interview: `interview:                   # 最新の答えと話した記録から分かったことだけ。前に写ったものは書き直さなくてよい。quote は話者の言葉 (話した記録) をそのまま写す。あなたの問いの文は引用しない
  span: {from: 2020 年, to: 今, quote: …}          # 話の範囲。いつ・何から始まり、いつまでか
  ng: {items: ['『社内の呼び名』'], quote: …}   # 外に出さない話。話者の言い方を『』で 1 つずつ。無いと答えたら items: []
  type: 感謝                 # 体験記 / 感謝 / やり方 / 考え / 振り返り / 紹介。話者が選んだら書く
  weight: ふつう             # 軽い / ふつう / 重い。話者が選んだら書く
  timeline: [{id: e1, when: 2020-12, what: 出来事を 1 文, quote: …}]
  gaps: [{period: 2021〜2024 年, quote: 話者が「無い」と答えた言葉}]   # 穴に出来事が無いと答えたときだけ
  scenes: [e1, e3]           # 話者が山場に選んだ出来事の id
  slots: [{scene: c1, slot: after, text: 要約, quote: …}, {scene: c1, slot: who, unknown: true, quote: 覚えていない}]   # 場面は c1, c2 … (選んだ順)。slot は happened / proof / made / routine / before / after / stake / thought / said / seen / occasion / who
  article: [{slot: arc, text: …, quote: …}]   # arc / link / common / thanks
  closed: {text: …, quote: …}  # 最後の「聞き漏らしたことは」への答え
`,
  decide: `criteria:                     # 12 個。集めた材料のどれかに当たる、この記事に固有のもの
  - {text: 守ること (1 文), check: 書き手と別の AI が原稿を読んで はい / いいえ で答えられる問い}
cores:                        # 3 つ。何の記事かを 1 文で
  - {text: …, from: c1}
`,
  draft: PLOT_FIX,
  publish: `title: [{text: …, note: …}]
tags: [エンジニア, …]
slug: [{text: voice-input-again, note: …}]
motif: [{text: …, note: …}]  # 見出し画像のモチーフ
picked: {title: 0, slug: 0}
`,
  storyboard: PLOT_FIX,
  slides: PLOT_FIX,
  present: BACK + PLOT_FIX,
  shipped: BACK,
}
