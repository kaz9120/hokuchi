// レビュー役。話者が「見てもらう」を押したときに 1 人だけ呼び、指摘を同じ形で受け取る。採るか見送るかは話者が選ぶ。
// 点数と順位は返させない。「もっと良く」とは頼まず、何を渡し、何に外れていたら挙げるかを決めて頼む (定義は design/)
import type { Reviewer } from '../../shared/flow.ts'
import type { Plot, Proposals, Review, ReviewFinding, Step, Trailer, Work } from '../../shared/types.ts'
import { FORM_LABEL, ngOf, wantsOf } from '../../shared/types.ts'
import { askClaude, askGemini, type Asking } from '../infra/ask.ts'
import { FABLE, GEMINI_THINK, GEMINI_WORDS, MODEL } from '../infra/config.ts'
import { invalid } from '../infra/errors.ts'
import { existsSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { readText, yamlText } from '../infra/files.ts'
import { draftFile, noteView, parseDraft } from '../media/notes.ts'
import YAML from 'yaml'
import { isFilled, quoted, type ArticleSlotId, type SlotId } from '../../shared/interview.ts'
import { boardFile } from '../media/talks.ts'
import { archiveDir, listArchives } from '../store/archive.ts'
import { designText } from '../store/design.ts'
import { noteDir, talkDirOf } from '../store/places.ts'
import { readGenanMaterial, readMaterial, readProposals, workDir } from '../store/works.ts'

/** ステップごとに頼めるレビュー役。スライドの見た目は話者の目で見る。スライドと出す前の段は、画面の言葉と話すこと (絵コンテ) を見てもらう */
export const REVIEWERS_OF: Partial<Record<Step, Reviewer[]>> = {
  genan: ['facts', 'fable', 'gemini'],
  plot: ['blind', 'fable'],
  draft: ['facts', 'blind', 'fable', 'gemini', 'criteria'],
  storyboard: ['facts', 'blind', 'fable', 'gemini'],
  slides: ['facts', 'fable', 'gemini'],
  present: ['facts', 'fable', 'gemini'],
  trailer: ['blind', 'fable', 'gemini'],
}

const NAME: Record<Step, string> = { genan: '原案', interview: 'インタビュー', decide: '守ることの候補', plot: 'プロット', draft: '記事の本文', publish: '記事の本文', storyboard: '発表の絵コンテ', slides: 'スライド', present: 'スライド', trailer: '予告編', deliver: '予告編' }

/** 見てもらう中身。まだ無ければ空 */
export function targetOf(work: Work, p: Proposals = readProposals(work.id).proposals): string {
  switch (work.step) {
    case 'genan':
      return p.genan ? yamlText(p.genan) : work.decided.genan ? yamlText(work.decided.genan) : ''
    case 'plot':
      return (p.plots ?? []).map((x, i) => `# 案 ${i + 1}\n${yamlText(x)}`).join('\n')
    case 'draft': {
      const { meta, body } = parseDraft((work.note?.slug && readText(draftFile(work.note.slug))) || '')
      return body.trim() ? `題: ${meta.title ?? ''}\n\n${body.trim()}` : ''
    }
    case 'storyboard': {
      const dir = talkDirOf(work)
      return (dir && readText(boardFile(dir))) || ''
    }
    case 'slides':
    case 'present': {
      // 画面は絵コンテに写っていない言葉や図を持つことがあるので、シーンのコードも見せる
      const dir = talkDirOf(work)
      if (!dir) return ''
      const board = readText(boardFile(dir)) || ''
      const scenesDir = join(dir, 'scenes')
      const files = [join(dir, 'talk.tsx'), ...(existsSync(scenesDir) ? readdirSync(scenesDir).filter((f) => f.endsWith('.tsx') && f !== '_draft.tsx').sort().map((f) => join(scenesDir, f)) : [])]
      const scenes = files.filter(existsSync).map((f) => `## ${f.slice(dir.length + 1)}\n${readText(f) ?? ''}`).join('\n\n')
      return board ? `${board}${scenes ? `\n\n# 画面のコード\n${SCREEN_ONLY}\n\n${scenes}` : ''}` : ''
    }
    case 'trailer':
      return (p.trailers ?? []).map((x, i) => `# 案 ${i + 1} (${FORM_LABEL[x.form] ?? x.form})\n${yamlText(x)}`).join('\n')
    default:
      return ''
  }
}

/** 画面のコードを見せるときの約束。どのレビュー役も、画面に出るものだけを見る */
const SCREEN_ONLY = '画面に出る文字・数字・ラベル・図だけを見てください。CSS や配置の数値、変数名、コードのコメントは挙げません。parts/ から読み込む自己紹介の部品 (肩書きなど) は、話者が用意したものなので挙げません。'

/** 話した記録。原案から始めたものは、写した原案の記録と、この作品で話したこと */
export const sourcesOf = (work: Work, webLimit = WEB_BUDGET) => [readGenanMaterial(work.id), readMaterial(work.id), webText(work, webLimit)].filter(Boolean).join('\n\n')

/** 照らし合わせに渡す、取ったページの本文の合計の上限 (字)。ページ数で分ける */
const WEB_BUDGET = 40_000

/** 話者が貼った URL から studio が取った本文。記録には添付のパスしか無いので、照らし合わせで「記録に無い」とされないよう本文も渡す */
function webText(work: Work, limit: number): string {
  const dir = join(workDir(work.id), 'files')
  if (!existsSync(dir)) return ''
  const pages = readdirSync(dir).filter((f) => /-web\d+\.md$/.test(f)).sort()
  const each = Math.floor(limit / Math.max(1, pages.length))
  return [...pages.map((f) => `## 貼った URL のページ (${f})\n${(readText(join(dir, f)) ?? '').slice(0, each)}`), ...pickedArticles(work, limit)].join('\n\n')
}

/** プロットが過去の記事から拾った話の出どころ。put と path にある note の URL を、アーカイブの本文にして渡す。
 * 渡さないと、拾った事実を照らす相手が無く、言い換えで時期や由来がずれても見つからなかった (2026-12 に「学生時代から作っていた将棋 AI」が通った) */
function pickedArticles(work: Work, limit: number): string[] {
  const plot = work.decided.plot
  if (!plot) return []
  const urls = new Set(yamlText({ put: plot.put, path: plot.path }).match(/https:\/\/note\.com\/[^\s'"）)]+/g) ?? [])
  const picked = listArchives().filter((a) => a.url && urls.has(a.url))
  const each = Math.floor(limit / Math.max(1, picked.length))
  return picked.map((a) => `## プロットが拾った過去の記事 (${a.publishedAt} ${a.title} ${a.url})\n${(readText(join(archiveDir(a.dir), 'index.md')) ?? '').slice(0, each)}`)
}

const RETURN = `答えは次の JSON だけにしてください。前後に説明やコードブロックを付けないでください。挙げるものが無ければ findings を空にします。無理に挙げないでください。
{"findings":[{"where":"どこか (案 1 の問い、見出し、シーンの名前など。欄の名前は日本語で)","quote":"外れている文の引用 (原文のまま、60 字まで)","rule":"外れている定義・条件・防ぎたいことの名前だけ","problem":"何が外れているかを 1〜2 文","fix":"直す案を 1 つ"}]}`

const clean = (raw: any, target: string): ReviewFinding[] => {
  const flat = (s: string) => s.replace(/\s+/g, '')
  const body = flat(target)
  return (Array.isArray(raw?.findings) ? raw.findings : [])
    .slice(0, 12)
    .map((f: any, i: number) => {
      const quote = String(f.quote ?? '').trim()
      return {
        id: `f${i + 1}`,
        where: String(f.where ?? '').trim() || undefined,
        // 本文に無い引用は出さない (レビュー役が作った文を、話者が本文だと思わないように)
        quote: quote && body.includes(flat(quote)) ? quote : undefined,
        rule: String(f.rule ?? '').trim() || '指摘',
        problem: String(f.problem ?? '').trim(),
        fix: String(f.fix ?? '').trim() || undefined,
      }
    })
    .filter((f: ReviewFinding) => f.problem)
}

/** 段に関わる定義と、防ぎたいこと */
function rulesOf(step: Step): string {
  if (step === 'genan') return designText(['原案'], ['原案'])
  if (step === 'plot') return designText(['プロット'], ['プロット'])
  if (step === 'trailer') return designText(['予告編'], ['予告編'])
  return designText([], ['本文'])
}

const plotText = (p?: Plot) => (p ? `\n# プロット (この本編の設計)\n${yamlText(p)}` : '')

type Plan = { ask: () => Asking; read: (answer: any) => Pick<Review, 'findings' | 'note'> }

/** 発表の段で、話者がこの作品で話したこと。確かめ済みの事実と決めたことなので、レビュー役に蒸し返させない (2026-12 に、渡さずに頼んだ Fable が決めたことを危ないと指摘した) */
const settledText = (work: Work, step: Step) =>
  step === 'plot' || step === 'draft' || step === 'storyboard' || step === 'slides' || step === 'present'
    ? `${wantsText(work)}\n# 話者がこの作品で話したこと (確かめ済みの事実と、決めたこと。ここで決めたことは指摘しない)\n${readMaterial(work.id)}${webText(work, WEB_BUDGET) ? `\n\n# 話者が貼った URL から取ったページ (ここにある事実は出どころとして使ってよい)\n${webText(work, WEB_BUDGET)}` : ''}`
    : ''

/** 話者が入れたいと言った話。防ぎたいこと (結びを抱負にしない、など) と食い違っても消させない。2026-12 に、来年の意気込みで終えたいと言ったのに、指摘を採ると結びが消えた */
const wantsText = (work: Work) => {
  const wants = wantsOf(work.decided.genan)
  return wants.length ? `\n# 話者が入れたいと言った話 (話者が決めたこと。これに当たる文は、防ぎたいことに触れても消す指摘をしない。言い方の直しはしてよい)\n${wants.map((w) => `- ${w}`).join('\n')}\n` : ''
}

function planOf(work: Work, by: Reviewer, target: string): Plan {
  const step = work.step
  const talkStep = step === 'storyboard' || step === 'slides' || step === 'present'
  const what = NAME[step]
  const plot = work.decided.plot
  const normal = (answer: any) => {
    // 形の違う答えを「指摘なし」と取り違えない
    if (!Array.isArray(answer?.findings)) throw new Error(`答えの形が違います: ${JSON.stringify(answer).slice(0, 200)}`)
    return { findings: clean(answer, target) }
  }
  if (by === 'facts') {
    const prompt = `次の「${what}」を、話者が話した記録と照らしてください。挙げるのは次の 2 つだけです。文章の良し悪しは見ません。

1. 記録に出どころの無い事実・描写・数字・気持ち・理由・教訓
2. 話者の推量や留保 (「〜と思う」「〜かもしれない」「〜気がする」) を、言い切りに強めた所

記録は声で話したものなので、誤変換があります。言い回しが違うだけのものと、複数の発言を 1 文にまとめたものは挙げません。

${RETURN}

# 話した記録
${sourcesOf(work)}
${step === 'genan' ? '' : plotText(plot)}

# ${what}
${target}`
    return { ask: () => askClaude(prompt, MODEL, '照らし合わせ'), read: normal }
  }
  if (by === 'blind') return blindPlan(work, target)
  if (by === 'criteria') {
    const list = work.decided.criteria ?? []
    const prompt = `次の記事の原稿が、書き手と話者が決めた「守ること」を満たしているかを、1 つずつ判定してください。判定は check の問いに はい / いいえ で答えます。好みや、もっと良くする案は挙げません。
「いいえ」のものだけを findings に挙げます。rule には守ることの文を、problem には「いいえ」の理由を、quote には根拠の文を、fix には直す案を 1 つ書きます。すべて「はい」なら findings を空にします。

${RETURN}

# 守ること
${list.map((c, i) => `${i + 1}. ${c.text}\n   check: ${c.check}`).join('\n')}
${work.decided.core ? `\n# 何の記事か (話者が選んだ核)\n${work.decided.core}\n` : ''}
# 原稿
${target}`
    return { ask: () => askClaude(prompt, MODEL, '守ることの判定'), read: normal }
  }
  if (by === 'fable') {
    const prompt = `次の「${what}」を、下の${step === 'draft' || talkStep ? '「防ぎたいこと」' : '定義と「防ぎたいこと」'}に照らして、崩しにいってください。${ngOf(work.decided.genan).length ? '原案の ng (外に出さない範囲) に触れている所も挙げます。' : ''}
${step === 'plot' ? '問いは、5 つの条件を 1 つずつ確かめます。条件 4 は、書き手を別の人に替えた文を実際に作ってみて、同じ答えになるかで見ます。条件 5 は、その問いが人数を増やすために前提を下げていないかも見ます。\n' : ''}「見つけ方」のとおりに確かめ、外れている所だけを挙げてください。好みや、もっと良くする案は挙げません。点数と順位は付けません。案が複数あっても、どれが良いかは書きません。

${RETURN}

${rulesOf(step)}
${work.decided.genan ? `\n# 原案\n${yamlText(work.decided.genan)}` : ''}${step === 'draft' || talkStep || step === 'trailer' ? plotText(plot) : ''}${settledText(work, step)}

# ${what}
${target}`
    return { ask: () => askClaude(prompt, FABLE, 'Fable'), read: normal }
  }
  // gemini: 原案は抜けている見方を、ほかは日本語を見てもらう
  if (step === 'genan') {
    const prompt = `あなたは編集者です。次の「原案」は、話者の見方と、それを支える話をまとめたものです。記事や発表のもとになります。

話者の見方を変えたり、足したりしないでください。挙げるのは次の 2 つだけです。
1. 見方と食い違う支える話
2. 話と話の間で、理由が抜けている所

反論への備えや、話を広げる問いは挙げません (原案は記事や発表の中身ではなく、そのもとです)。挙げるものが無ければ、無いと返します。fix には、話者に聞く質問を 1 つ書きます。

${RETURN}

# 原案
${target}`
    return { ask: () => askGemini(prompt, GEMINI_THINK, 'Gemini'), read: normal }
  }
  const prompt = `あなたは日本語の編集者です。次の「${what}」は、話者の名前で${step === 'trailer' ? ' X などに' : talkStep ? '話す発表の台本と画面の言葉として' : ' note に'}出ます。

挙げるのは次の 2 つだけです。
1. 日本人が普段書かない言い回し (AI らしい言い方、直訳、大げさな言葉)
2. 2 回読まないと分からない文${talkStep ? '。話すこと (> の行) は、耳で 1 回聞いて分からない文' : ''}${step === 'slides' || step === 'present' ? '\n\n画面のコードは、画面に出る日本語だけを見ます。変数名・英語のコード・CSS は見ません。' : ''}

事実・数字・固有名詞・言い切りの強さは変えません。fix には、その文を書き直した文をそのまま書きます。

${RETURN}

# ${what}
${target}`
  return { ask: () => askGemini(prompt, GEMINI_WORDS, 'Gemini'), read: normal }
}

/** 問いと答えを隠して読ませ、読み取ったことを話者に見せる。合っているかは話者が決める */
function blindPlan(work: Work, target: string): Plan {
  const s = (v: unknown) => String(v ?? '').trim()
  const p = readProposals(work.id).proposals
  if (work.step === 'plot') {
    const plots = p.plots ?? []
    const prompt = `次の文は、それぞれ別の記事や発表の出だしです。続きは読めません。1 つずつ、読んだ直後に浮かんだ疑問を 3 つ、疑問文で書いてください。浮かばなければ少なくてかまいません。

${plots.map((x, i) => `# ${i + 1}\n読む人: ${x.reader?.who ?? ''}\n出だし: ${x.opening}`).join('\n\n')}

答えは次の JSON だけにしてください。
{"items":[{"n":1,"questions":["…","…","…"]}]}`
    return {
      ask: () => askClaude(prompt, MODEL, '事情を知らない AI'),
      read: (a) => ({
        note: '「はじまり」だけを読ませました。浮かんだ疑問の 1 つが案の問いと同じ意味なら見送り、無ければ直すに回してください',
        findings: plots.map((x, i) => ({
          id: `f${i + 1}`,
          where: `案 ${i + 1}`,
          quote: x.opening,
          rule: 'はじまり',
          problem: `浮かんだ疑問: ${(a?.items?.find((y: any) => Number(y.n) === i + 1)?.questions ?? []).map((q: unknown, j: number) => `${j + 1}. ${s(q)}`).join(' ') || '何も浮かばなかった'}`,
          fix: `この案の問い: ${x.question}`,
        })),
      }),
    }
  }
  if (work.step === 'trailer') {
    const list: Trailer[] = p.trailers ?? []
    const prompt = `X のタイムラインで、次の投稿が流れてきました。書いた人のことは知りません。1 つずつ答えてください。

${list.map((t, i) => `# ${i + 1}\n${t.text}`).join('\n\n')}

答えは次の JSON だけにしてください。
{"items":[{"n":1,"happened":"何が起きた話だと思ったか","wonder":"何が気になったか。気にならなければ空","next":"次に何をすればいいと思ったか"}]}`
    return {
      ask: () => askClaude(prompt, MODEL, '事情を知らない AI'),
      read: (a) => ({
        note: '投稿の文だけを読ませました。決めた 4 つと意味が合っていれば見送り、ずれていれば直すに回してください',
        findings: list.map((t, i) => {
          const y = a?.items?.find((z: any) => Number(z.n) === i + 1) ?? {}
          return { id: `f${i + 1}`, where: `案 ${i + 1}`, rule: '伝わったこと', problem: `起きたこと: ${s(y.happened)} / 気になったこと: ${s(y.wonder) || 'なし'} / 次にすること: ${s(y.next)}`, fix: `決めたこと: ${t.fact} / ${t.leave} / ${t.action}` }
        }),
      }),
    }
  }
  const plot = work.decided.plot
  const talk = work.step === 'storyboard'
  // 絵コンテの頭には中核の問いと答えが書いてあるので、最初の章 (## ) から後ろだけを読ませる
  const body = talk ? target.slice(Math.max(0, target.search(/^## /m))).replace(/^(伝えること|前から受けるもの|粗密|中核)[:：].*$/gm, '') : target
  const prompt = `${talk ? '次は、ある発表の画面の言葉と、話すこと (> の行) です。会場で 1 回だけ聞いたものとして' : '次は、ある記事です。スマートフォンで上から 1 回だけ読んだものとして'}答えてください。書いた人のことは知りません。書いていないことを推測で補わないでください。

1. question: この${talk ? '発表' : '記事'}は、どんな疑問に答えるものだったか。疑問文 1 つ
2. answer: その疑問に、何と答えていたか。1 文。答えていなければ空
3. lost: 話が分からなくなった所と、飛ばして読んだ所。原文のままの引用と理由。5 つまで

答えは次の JSON だけにしてください。
{"question":"…","answer":"…","lost":[{"quote":"…","why":"…"}]}

# ${talk ? '発表' : '記事'}
${body}`
  return {
    ask: () => askClaude(prompt, MODEL, '事情を知らない AI'),
    read: (a) => ({
      note: 'プロットを見せずに読ませました。1 つ目は、読み取られた疑問と答えがプロットと合っていれば見送ってください',
      findings: [
        { id: 'f0', rule: '問いと答え', problem: `読み取られた疑問: ${s(a?.question) || 'なし'} / 答え: ${s(a?.answer) || '答えていない'}`, fix: plot ? `プロットの問い: ${plot.question} / 終わり: ${plot.ending}` : undefined },
        ...clean({ findings: (a?.lost ?? []).map((l: any) => ({ quote: l.quote, rule: '分からなくなった所', problem: l.why })) }, target),
      ],
    }),
  }
}

/** 頼む。止めるための stop を返す */
export function startReview(work: Work, by: Reviewer): { done: Promise<Review & { costUsd: number }>; stop: () => void } {
  if (!REVIEWERS_OF[work.step]?.includes(by)) throw invalid('このステップでは頼めません')
  const target = targetOf(work)
  if (!target.trim()) throw invalid(`見てもらう${NAME[work.step]}がまだありません`)
  const plan = planOf(work, by, target)
  const asking = plan.ask()
  return { stop: asking.stop, done: asking.done.then(({ answer, costUsd }) => ({ by, at: new Date().toISOString(), step: work.step, ...plan.read(answer), costUsd })) }
}

/** 採った指摘を、会話の Claude への頼みにする */
export function takenText(review: Review, ids: string[]): string {
  const list = review.findings.filter((f) => ids.includes(f.id))
  const head = review.by === 'criteria' ? '話者が選んだ「守ること」の判定で、次が「いいえ」だった。直して。from.yaml も合わせる。' : 'レビューの指摘のうち、話者が採ったものを直して。'
  return `${head}採らなかった指摘と、ここに無い所は直さない。「直す案」は例なので、そのまま貼らなくてよい。\n\n${list.map((f, i) => `${i + 1}. ${[f.where, f.rule].filter(Boolean).join(' / ')}${f.quote ? `\n   - 箇所:「${f.quote}」` : ''}\n   - 指摘: ${f.problem}${f.fix ? `\n   - 直す案: ${f.fix}` : ''}`).join('\n')}`
}

/** 原案の ng に『』で写した話者の言い方のうち、本文にあるもの。「」は外向けの言い方や話の名前に使うので見ない。書かないと言った話が言い方を変えずに残るのは、文の決まりだけでは防げなかった */
export function ngWords(work: Work, text: string): string[] {
  const words = ngOf(work.decided.genan).flatMap((x) => [...x.matchAll(/『([^』]{2,})』/g)].map((m) => m[1]))
  return [...new Set(words)].filter((w) => text.includes(w))
}

/**
 * プロットの「話者の言葉」のうち、話した記録に見つからないもの。言い換えずに写すと決めた欄なので、記録と 3 文字の並びで照らす。
 * 口癖を除いた写しは通すため、並びの 6 割が記録にあれば見つかったとする
 */
export function unsaidVoice(work: Work): string[] {
  const flat = (s: string) => s.replace(/\s|[、。，．,.!！?？「」『』（）()]/g, '')
  const said = flat(sourcesOf(work, Infinity))
  const grams = (s: string) => Array.from({ length: Math.max(0, s.length - 2) }, (_, i) => s.slice(i, i + 3))
  return (work.decided.plot?.voice ?? []).filter((v) => {
    // 頭の「出来事: 」は話者の言葉ではないので外す
    const g = grams(flat(String(v).replace(/^[^:：]{1,30}[:：]\s*/, '')))
    return g.length > 0 && g.filter((x) => said.includes(x)).length / g.length < 0.6
  })
}

/** 本文の数字のうち、話した記録とプロットに無いもの。lint と並べて、いつも出す */
export function unknownNumbers(work: Work, text: string): string[] {
  const norm = (s: string) => s.replace(/[０-９]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0xfee0)).replace(/(\d),(?=\d{3})/g, '$1')
  const numbers = (s: string) => norm(s.replace(/https?:\/\/\S+/g, '').replace(/!?\[[^\]]*\]\([^)]*\)/g, '')).match(/\d+(?:\.\d+)?/g) ?? []
  // 話した記録の見出し (「## 2026-12-10 11:30（プロット）」) の日付と時刻は、話者が話した数字ではない。数えると、本文の「30」などを見逃し、テストも時刻で落ちた
  const said = sourcesOf(work, Infinity).replace(/^## \d{4}-\d{2}-\d{2} \d{2}:\d{2}（[^）]*）$/gm, '')
  const known = new Set(numbers([said, yamlText(work.decided.genan ?? {}), yamlText(work.decided.plot ?? {}), yamlText(work.decided.event ?? {})].join('\n')))
  return [...new Set(numbers(text))].filter((n) => !known.has(n))
}


/**
 * インタビューから書いた原稿の、段落ごとの材料を照らす。書き手は notes/<名前>/from.yaml に、段落の頭と材料を書く:
 *   - {p: 段落の頭の 10 字ほど, from: [c1.after, e3, "原文: 話者の言葉"]}
 * 材料は、埋まった場面の欄 (c1.after)、年表の出来事 (e3)、話者の言葉の引用 (原文: …) のどれか。指せない段落を返す
 */
export function fromIssues(work: Work): string[] {
  const slug = work.note?.slug
  const iv = work.decided.interview
  if (!slug || !iv) return []
  const view = noteView(work)
  const prose = (view?.blocks ?? []).filter((b) => b.kind === 'prose')
  let map: { p?: unknown; from?: unknown }[] = []
  try {
    map = (YAML.parse(readText(join(noteDir(slug), 'from.yaml')) ?? '') ?? []) as typeof map
  } catch {
    return ['from.yaml が YAML として読めない']
  }
  if (!Array.isArray(map)) return ['from.yaml が一覧になっていない']
  const flat = (s: unknown) => String(s ?? '').replace(/\s|[、。「」]/g, '')
  const spoken = sourcesOf(work)
  const issues: string[] = []
  const mine = (work.judge?.mine ?? []).map(flat)
  for (const b of prose) {
    const body = flat(b.text)
    if (mine.some((m) => m && (m === body || body.startsWith(m.slice(0, 12))))) continue
    const entry = map.find((m) => {
      const head = flat(m?.p).slice(0, 10)
      return head.length >= 4 && body.startsWith(head)
    })
    const label = `段落 ${b.n}「${b.text.slice(0, 16)}…」`
    if (!entry) {
      issues.push(`${label}: from.yaml に無い`)
      continue
    }
    const refs = (Array.isArray(entry.from) ? entry.from : [entry.from]).map((x) => String(x ?? '').trim()).filter(Boolean)
    if (!refs.length) issues.push(`${label}: 材料が書かれていない`)
    for (const r of refs) {
      const slot = r.match(/^(c\d+)\.(\w+)$/)
      if (slot) {
        const v = iv.scenes.find((s) => s.id === slot[1])?.slots[slot[2] as SlotId]
        if (!isFilled(v)) issues.push(`${label}: ${r} は埋まっていない欄`)
        continue
      }
      if (/^e\d+$/.test(r)) {
        if (!iv.timeline.some((e) => e.id === r)) issues.push(`${label}: ${r} は年表に無い`)
        continue
      }
      if (/^(arc|link|common|thanks)$/.test(r)) {
        if (!isFilled(iv.article[r as ArticleSlotId])) issues.push(`${label}: ${r} は埋まっていない欄`)
        continue
      }
      const quote = r.replace(/^原文[:：]\s*/, '')
      if (!quoted(quote, spoken)) issues.push(`${label}: 「${quote.slice(0, 24)}」が話者の言葉に見つからない`)
    }
  }
  return issues
}
