// 話者の操作と、画面に渡す形。1 つのステップの中は shared/flow.ts の表、ステップの並びは steps.ts のとおりに作品を動かす。
// 外に出す操作 (取り込み・記録・push・デプロイ) は、話者が押したときだけここで行う
import { execFile, execFileSync } from 'node:child_process'
import { copyFileSync, existsSync, mkdirSync, readdirSync, readFileSync, renameSync, statSync, writeFileSync } from 'node:fs'
import { basename, join } from 'node:path'
import { promisify } from 'node:util'
import YAML from 'yaml'
import { refusal, REVIEWERS, stateOf, type Event, type Reviewer, type State } from '../../shared/flow.ts'
import type { Anchor, Card, Criterion, FileChange, Genan, HomeView, Kind, Neta, Plot, Prevent, Proposals, Review, SeriesView, ShelfItem, Step, Trailer, Undelivered, Work, WorkView } from '../../shared/types.ts'
import { CRITERIA_COUNT, KIND_LABEL, STEPS, STEP_LABEL, mergePlot, ngOfWork, wantsOf } from '../../shared/types.ts'
import { finished, mergeInterview } from '../../shared/interview.ts'
import { askedIn, readInterview, spokenIn, viewOf, writeInterview } from '../store/interview.ts'
import { createHash } from 'node:crypto'
import { NOTES_CLI, PRIVATE, SITE_BUILD, SLIDES_URL, WRANGLER, gitRoot, places, repoRoot } from '../infra/config.ts'
import { conflict, invalid } from '../infra/errors.ts'
import { readText, writeText, yamlText } from '../infra/files.ts'
import { draftFile, editBlock, ensureDraft, noteView, parseDraft, renameDraft, reviseFromArchive, setMeta } from '../media/notes.ts'
import { boardFile, editNote, siteTalkOf, talkView } from '../media/talks.ts'
import { listArchives } from '../store/archive.ts'
import { addPrevent } from '../store/design.ts'
import { listSeries } from '../store/series.ts'
import { reveal } from '../infra/reveal.ts'
import { assetsDirOf, noteDir, talkDirOf } from '../store/places.ts'
import { isSkeleton, appendChat, appendMaterial, appendRun, closeReview, readRuns, costOf, createWork, filesDir, genanMaterialFile, isWork, listWorkIds, madeDir, readMaterial, readChat, readProposals, readQueue, readReview, readWork, updateWork, workDir, workFile, writeProposals, writeReview } from '../store/works.ts'
import { Conductor, type Job, type Kept } from './conductor.ts'
import { advanceOf, askOf, choresOf, isOut, today, turnOf } from './steps.ts'
import { REVIEWERS_OF, fromIssues, ngWords, startReview, takenText, unknownNumbers, unsaidVoice } from './review.ts'
import { hasBrowser, theSite } from '../infra/site.ts'
import { MAX_PAGES, fetchPage, urlsIn, type Fetched } from '../infra/web.ts'

/** studio が取ったページの本文のファイル */
const WEB_TEXT = /-web\d+\.md$/
import { saveStamps, settle } from '../store/stamps.ts'

const run = promisify(execFile)

export type Attachment = { name: string; data: string }

/** 作品ごとの変化を画面に知らせる。home は一覧の更新 */
export type Notify = (id: string | 'home') => void

/**
 * 絵コンテの頭に「見た目: 話者が認めた (日付)」を書く。Claude への指示を「見た目を守って直す」に切り替える印で、
 * out/look/ (作業出力で消えうる) が無くても切り替わるよう、絵コンテに残す
 */
function markLook(talkDir: string) {
  const file = join(talkDir, 'storyboard.md')
  if (!existsSync(file)) return
  const md = readFileSync(file, 'utf8')
  const line = `見た目: 話者が認めた (${new Date().toLocaleDateString('sv-SE')})。直すのは話者が指した所と頼んだことだけ。認めた静止画は out/look/`
  if (/^見た目[:：].*$/m.test(md)) return writeFileSync(file, md.replace(/^見た目[:：].*$/m, line))
  // 最初の章 (## ) の前、トーク全体の情報の終わりに足す
  const at = md.search(/^## /m)
  writeFileSync(file, at < 0 ? `${md.trimEnd()}\n${line}\n` : `${md.slice(0, at).trimEnd()}\n${line}\n\n${md.slice(at)}`)
}

export class Studio {
  conductor: Conductor
  /** 取り込み・デプロイなど、サーバの中の作業 */
  private chores = new Map<string, string>()
  thumbs = new Map<string, { version: number; errors: string[] }>()
  private notify: Notify
  constructor(notify: Notify) {
    this.notify = notify
    this.conductor = new Conductor(
      (id) => {
        notify(id)
        notify('home')
      },
      (id, step, ok) => this.afterRun(id, step, ok),
    )
  }

  /** 走っているレビュー。止めたら消し、あとから届いた答えは捨てる */
  private reviews = new Map<string, { by: Reviewer; stop: () => void }>()

  /** 表 (shared/flow.ts) のどの状態か */
  state(work: Work): State {
    const { id } = work
    return stateOf({ dropped: !!work.dropped, making: this.conductor.busy(id), checking: this.reviews.has(id), findings: !!readReview(id), decided: work.kind === 'genan' ? !!work.settledAt : isOut(work) })
  }

  /** 表で起きないイベントを断る */
  private guard(work: Work, event: Event) {
    const why = refusal(this.state(work), event)
    if (why) throw conflict(why)
  }

  // ---------------------------------------------------------------- 読む

  private dirtyFiles(work: Work): FileChange[] {
    return gitChanges(recordPaths(work))
  }

  view(id: string): WorkView {
    const { work, version } = readWork(id)
    const { proposals } = readProposals(id)
    const live = this.conductor.live(id)
    const serverJob = this.chores.get(id)
    const state = this.state(work)
    const dirty = isOut(work) && !work.recorded ? this.dirtyFiles(work) : []
    const chores = choresOf(work, dirty.length > 0)
    const turn = turnOf(work, state, !!serverJob, chores)
    const lastRun = readRuns(id).filter((r) => r.type === 'end').at(-1)
    const stalled = turn === 'you' && !!lastRun && lastRun.result !== 'done' && lastRun.result !== 'stopped' && readChat(id).at(-1)?.tone === 'error'
    const ask = serverJob ?? (stalled ? (lastRun.what === 'review' ? '見てもらえませんでした。もう一度頼むか、先に進む' : 'Claude の作業が止まりました。続けてもらうか、話しかける') : askOf(work, proposals, state, turn, chores))
    const note = work.kind === 'note' ? noteView(work) : undefined
    if (note && work.step === 'draft' && !work.revising) {
      // 記録に無い数字は、lint と並べていつも出す。AI に頼まなくても分かることなので。骨組みの「約 200 字」は数えない
      const skeleton = isSkeleton(readText(draftFile(note.slug)))
      if (!skeleton) for (const b of note.blocks) for (const n of unknownNumbers(work, b.text)) note.findings.push({ rule: 'unknown-number', level: 'warn', message: `「${n}」は、話した記録とプロットに見つかりません`, n: b.n })
      for (const b of note.blocks) for (const w of ngWords(work, b.text)) note.findings.push({ rule: 'ng', level: 'error', message: `「${w}」は、外に出さないと決めた話です`, n: b.n })
      for (const v of unsaidVoice(work)) note.findings.push({ rule: 'unsaid-voice', level: 'warn', message: `プロットの話者の言葉「${v.slice(0, 40)}」が、話した記録に見つかりません`, n: null })
    }
    if (!work.title) work.title = (work.kind === 'note' ? note?.title?.replace(/^無題$/, '') : work.kind === 'talk' ? talkTitle(work) : '') || provisionalTitle(work)
    const parent = work.from && isWork(work.from) ? readWork(work.from).work : null
    return {
      work,
      proposals,
      version,
      turn,
      state,
      review: readReview(id) ?? undefined,
      reviewers: isOut(work) || work.revising ? [] : (REVIEWERS_OF[work.step] ?? []),
      family: this.family(work),
      genanNewer: work.kind !== 'trailer' && !work.shipped && parent?.kind === 'genan' && !!parent.settledAt && !!work.genanAt && parent.settledAt > work.genanAt,
      ask: state === 'checking' ? `${REVIEWERS[this.reviews.get(id)!.by].label}ところです` : ask,
      live: serverJob ? { state: 'running', text: '', tools: [serverJob] } : live,
      chat: readChat(id),
      costUsd: costOf(id),
      chores,
      note,
      talk: work.kind === 'talk' ? this.talkOf(work) : undefined,
      interview: work.kind === 'note' && work.step === 'interview' ? viewOf(workDir(id), work.interviewSince) : undefined,
      uncommitted: dirty,
      unpushed: work.shipped && work.recorded ? unpushedCount() : 0,
      revising: !!work.revising,
    }
  }

  /** 元になったものと、ここから作ったもの */
  private family(work: Work): WorkView['family'] {
    const item = (w: Work, rel: 'from' | 'made') => ({ id: w.id, kind: w.kind, title: titleOf(w), status: w.dropped ? 'やめた' : isOut(w) ? `${(w.shipped!.at ?? '').slice(0, 10)} に${w.kind === 'trailer' ? '流した' : w.shipped!.by === 'presented' ? '発表した' : w.shipped!.by === 'exported' ? '書き出した' : '公開した'}` : w.kind === 'genan' && w.settledAt ? '決まった' : `${STEP_LABEL[w.step]}の途中`, rel })
    const out: WorkView['family'] = []
    if (work.from && isWork(work.from)) out.push(item(readWork(work.from).work, 'from'))
    for (const id of listWorkIds()) {
      const w = readWork(id).work
      if (w.from === work.id) out.push(item(w, 'made'))
    }
    return out
  }

  /** 原案の一覧。新しい順 */
  genans(): (Card & { view: string; series?: string; made: WorkView['family'] })[] {
    return listWorkIds()
      .map((id) => readWork(id).work)
      .filter((w) => w.kind === 'genan' && !w.dropped)
      .map((w) => ({ ...this.card(w.id), view: w.decided.genan?.view ?? readProposals(w.id).proposals.genan?.view ?? '', series: w.series, made: this.family(w).filter((f) => f.rel === 'made') }))
      .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
  }

  /** シリーズと、そこに属する本編 */
  series(): SeriesView[] {
    const works = listWorkIds().map((id) => readWork(id).work)
    return listSeries().map((s) => {
      const genans = new Set(works.filter((w) => w.kind === 'genan' && w.series === s.id).map((w) => w.id))
      return {
        ...s,
        works: works
          // 原案を挟まない作品は、作品そのものがシリーズを持つ。前の作品は、元の原案のシリーズに属する
          .filter((w) => (w.kind === 'note' || w.kind === 'talk') && (w.series === s.id || (!!w.from && genans.has(w.from))) && !w.dropped)
          .map((w) => ({ id: w.id, kind: w.kind, title: titleOf(w), date: (w.shipped?.at ?? w.decided.event?.date ?? '').slice(0, 10) || undefined, url: w.note?.url, shipped: isOut(w) })),
      }
    })
  }

  /** 公開したか、公開の登壇が決まったのに、予告編を作っていない本編。studio の中で始めたものだけを見る (過去の記事は追わない) */
  private undelivered(): Undelivered[] {
    const works = listWorkIds().map((id) => readWork(id).work)
    const has = new Set(works.filter((w) => w.kind === 'trailer' && !w.dropped).map((w) => w.from))
    return works.flatMap((w): Undelivered[] => {
      if (!startedHere(w) || w.noTrailer || w.dropped || has.has(w.id)) return []
      if (w.kind === 'note' && w.shipped) return [{ id: w.id, kind: w.kind, title: titleOf(w), why: `${w.shipped.at.slice(0, 10)} に公開した` }]
      if (w.kind !== 'talk' || w.decided.scope !== 'public' || !w.decided.plot) return []
      const date = w.decided.event?.date
      if (w.shipped) return [{ id: w.id, kind: w.kind, title: titleOf(w), why: '資料を公開した' }]
      return date && date >= today() ? [{ id: w.id, kind: w.kind, title: titleOf(w), why: `${date} に登壇する` }] : []
    })
  }

  /** シリーズの、これから来るいちばん近い日付 */
  private nextMilestone(): HomeView['next'] {
    const list = listSeries()
      .flatMap((s) => s.milestones.map((m) => ({ series: s.name, date: m.date, what: m.what })))
      .filter((m) => m.date >= today())
      .sort((a, b) => a.date.localeCompare(b.date))
    return list[0] ? { ...list[0], days: Math.round((Date.parse(list[0].date) - Date.parse(today())) / 86_400_000) } : null
  }

  private refreshing = false
  /** 発表の中身。トークのフォルダができたのにサイトが拾っていなければ、拾い直してから知らせる */
  private talkOf(work: Work) {
    const view = talkView(work, this.thumbs.get(work.id) ?? { version: 0, errors: [] })
    if (view.exists && !siteTalkOf(work) && !this.refreshing) {
      this.refreshing = true
      Promise.resolve()
        .then(() => theSite().refresh())
        .catch(() => {})
        .finally(() => {
          this.refreshing = false
          if (siteTalkOf(work)) this.notify(work.id)
        })
    }
    return view
  }

  card(id: string): Card {
    const v = this.view(id)
    const w = v.work
    return {
      id,
      kind: w.kind,
      title: w.title || v.note?.title || firstLine(readChat(id).find((c) => c.role === 'you')?.text) || '無題',
      step: w.step,
      turn: v.turn,
      ask: v.ask,
      scope: w.kind === 'talk' ? (w.decided.scope ?? 'internal') : 'public',
      date: w.decided.event?.date,
      updatedAt: w.updatedAt,
      doing: v.live.state === 'queued' ? '順番待ち' : v.live.tools.at(-1),
      failed: v.chat.at(-1)?.tone === 'error',
    }
  }

  home(): HomeView {
    const cards = listWorkIds().map((id) => this.card(id))
    const byDate = (a: Card, b: Card) => b.updatedAt.localeCompare(a.updatedAt)
    let siteUrl = ''
    try {
      siteUrl = theSite().url
    } catch {}
    const pendingWorks = listWorkIds()
      .map((id) => readWork(id).work)
      .filter((w) => isOut(w) && !w.recorded)
      .map((w) => ({ id: w.id, n: gitChanges(recordPaths(w)).length }))
      .filter((x) => x.n > 0)
    return {
      uncommitted: { count: pendingWorks.reduce((s, x) => s + x.n, 0), workId: pendingWorks[0]?.id },
      todo: cards.filter((c) => c.turn === 'you').sort(byDate),
      working: cards.filter((c) => c.turn === 'claude').sort(byDate),
      neta: listNeta(),
      undelivered: this.undelivered(),
      next: this.nextMilestone(),
      shelfCount: this.shelf().length,
      siteUrl,
    }
  }

  /** 出したもの。作品のある記事と発表、作品の無いアーカイブと公開の発表 */
  shelf(): ShelfItem[] {
    const works = listWorkIds().map((id) => readWork(id).work)
    const items: ShelfItem[] = []
    const keys = new Set<string>()
    const talkDirs = new Set<string>()
    for (const w of works) {
      if (w.kind === 'note' && w.note?.key) keys.add(w.note.key)
      const td = talkDirOf(w)
      if (td) talkDirs.add(td)
      if (w.kind === 'genan' || w.kind === 'trailer' || !w.shipped) continue
      if (w.dropped) continue
      const archive = w.note?.key ? listArchives().find((a) => a.url?.endsWith(`/n/${w.note!.key}`)) : null
      items.push({
        key: w.id,
        kind: w.kind,
        title: archive?.title ?? w.title,
        date: (w.shipped?.at ?? w.presented?.at ?? w.updatedAt).slice(0, 10),
        scope: w.kind === 'note' ? 'public' : (w.decided.scope ?? 'internal'),
        url: archive?.url ?? undefined,
        cover: archive?.eyecatch ? `/api/archive/${archive.dir}/${archive.eyecatch}` : talkCover(w),
        workId: w.id,
        event: w.decided.event?.name,
      })
    }
    for (const a of listArchives()) {
      const key = a.url?.match(/\/n\/(\w+)/)?.[1]
      if (key && keys.has(key)) continue
      items.push({ key: `note:${a.dir}`, kind: 'note', title: a.title, date: a.publishedAt, scope: 'public', url: a.url ?? undefined, cover: a.eyecatch ? `/api/archive/${a.dir}/${a.eyecatch}` : undefined })
    }
    try {
      for (const t of theSite().talks.values()) {
        if (talkDirs.has(t.dir) || !t.info.public || t.outside) continue
        items.push({ key: `talk:${t.info.slug}`, kind: 'talk', title: t.info.title, date: t.info.date ?? '', scope: 'public', url: `https://slides.y-kaz.com/${t.info.slug}/`, cover: `${theSite().url}/${t.info.slug}/og.png`, event: t.info.event?.name })
      }
    } catch {}
    return items.sort((a, b) => b.date.localeCompare(a.date))
  }

  // ---------------------------------------------------------------- 始める・話す

  /**
   * 話して始める。記事も発表も原案を挟まない。記事はインタビューから、発表はプロットから始める。
   * 原案 (見方を 1 文と支える話) を先に決める段は、記事ではインタビューと役目が重なり、発表ではプロットも話した記録を読むので、2026-12 に外した
   */
  start(text: string, files: Attachment[] = [], seed?: string, kind: 'note' | 'talk' | 'genan' = 'note'): string {
    if (!text.trim() && !files.length) throw invalid('話したことか、画像を入れてください')
    // 原案は画面からは作らない (routes.ts は記事か発表だけを渡す)。前に作った原案と同じ作品を、テストで作るために残す
    const work = kind === 'note' ? createWork('note', { interviewSince: new Date().toISOString() }) : createWork(kind)
    if (kind === 'note') ensureDraft(work.note!.slug, '')
    if (seed) {
      updateWork(work.id, (w) => (w.seed = seed))
      markNeta(seed, work.id)
    }
    this.say(work.id, { text, files, mode: 'after' })
    this.notify('home')
    return work.id
  }

  /**
   * 前に決めた原案から記事か発表を、本編から予告編を作り始める (新しい作品は原案を挟まずに start で始める)。
   * 元の中身は始めたときに写す。あとで原案に話を足しても、作りかけのものは変わらない (新しくなったことだけを画面に出す)
   */
  make(id: string, kind: Kind, text = '', files: Attachment[] = []): string {
    const { work: src } = readWork(id)
    if (src.dropped) throw invalid('やめた作品からは作れません')
    let work: Work
    if (kind === 'note' || kind === 'talk') {
      if (src.kind !== 'genan') throw invalid('記事と発表は、原案から作ります')
      if (!src.decided.genan) throw invalid('先に原案を決めてください')
      work = createWork(kind, { from: id, genanAt: src.settledAt ?? src.updatedAt, ...(kind === 'note' ? { interviewSince: new Date().toISOString() } : {}) })
      updateWork(work.id, (w) => (w.decided.genan = src.decided.genan))
      writeText(genanMaterialFile(work.id), readMaterial(id))
      if (kind === 'note') ensureDraft(work.note!.slug, '')
      // 原案に貼った画像。記事は原稿の assets/ にも写し、発表は絵コンテに進むときに写す
      if (existsSync(filesDir(id)))
        for (const f of readdirSync(filesDir(id))) {
          copyFileSync(join(filesDir(id), f), join(filesDir(work.id), f))
          // 取ったページの本文 (他サイトの文章) は、記事の assets/ に写さない
          if (kind === 'note' && !WEB_TEXT.test(f)) copyFileSync(join(filesDir(id), f), join(noteDir(work.note!.slug), 'assets', f))
        }
    } else if (kind === 'trailer') {
      if (src.kind !== 'note' && src.kind !== 'talk') throw invalid('予告編は、記事か発表から作ります')
      // 記事は、開いてもらう URL ができてから。発表は、登壇が決まっていれば先に知らせられる
      if (src.kind === 'note' && !src.shipped) throw invalid('予告編は、記事を公開してから作ります')
      if (!src.decided.plot && !src.shipped) throw invalid('先に本編のプロットを決めてください')
      work = createWork('trailer', { from: id })
      updateWork(work.id, (w) => {
        // インタビューから書いた記事にはプロットが無いので、何の記事か (核) を渡す
        w.decided = { plot: src.decided.plot, event: src.decided.event, core: src.decided.core, ng: ngOfWork(src) }
        w.title = titleOf(src)
      })
      writeText(genanMaterialFile(work.id), bodyOf(src))
    } else throw invalid('原案は、話して始めます')
    if (text.trim() || files.length) this.say(work.id, { text, files })
    else {
      appendChat(work.id, { role: 'system', text: `${KIND_LABEL[src.kind]}「${titleOf(src)}」から始めました`, tone: 'step' })
      this.conductor.ask(work.id, { prompt: kind === 'trailer' ? '本編から予告編を作りたい。案を書いて' : kind === 'note' ? '原案から記事を作りたい。インタビューを始めて、最初の 1 問を聞いて' : `原案から${KIND_LABEL[kind]}を作りたい。プロットを書いて`, step: work.step })
    }
    this.notify('home')
    return work.id
  }

  /** 話す。文に URL があれば、先に studio のブラウザでページを開いて本文を作品のフォルダに残し、そのファイルを Claude に渡す */
  say(id: string, args: { text: string; files?: Attachment[]; anchors?: Anchor[]; mode?: 'after' | 'interrupt' }): void | Promise<void> {
    const { work } = readWork(id)
    this.guard(work, 'talk')
    if (!args.text.trim() && !args.files?.length && !args.anchors?.length) throw invalid('話したことを入れてください')
    const urls = urlsIn(args.text)
    if (!urls.length || !hasBrowser()) return this.sayNow(id, args, [])
    // 開いている間は画面に出す。開けなくても話したことは送る (開けなかった URL として Claude に渡す)
    appendChat(id, { role: 'system', text: `貼られた URL を開いています: ${urls.join('、')}`, tone: 'info' })
    this.notify(id)
    const over = urls.slice(MAX_PAGES).map((url): Fetched => ({ url, error: `一度に開くのは ${MAX_PAGES} ページまで` }))
    return Promise.all(urls.slice(0, MAX_PAGES).map(fetchPage))
      .then((pages) => [...pages, ...over])
      .then((pages) => this.sayNow(id, args, pages))
      .catch((e) => {
        appendChat(id, { role: 'system', text: `話したことを送れませんでした: ${String((e as Error).message ?? e)}`, tone: 'error' })
        this.notify(id)
      })
  }

  private sayNow(id: string, { text, files = [], anchors = [], mode = 'after' }: { text: string; files?: Attachment[]; anchors?: Anchor[]; mode?: 'after' | 'interrupt' }, fetched: Fetched[]) {
    const { work } = readWork(id)
    // ページを開いている間に状態が変わっていることがあるので、もう一度確かめる
    this.guard(work, 'talk')
    let saved: string[] = []
    let pages: string[] = []
    this.write(id, () => {
      saved = this.saveFiles(work, files)
      pages = this.savePages(work, fetched)
    })
    const unread = fetched.flatMap((f) => ('error' in f ? [`${f.url} (${f.error})`] : []))
    const job = this.sayJob(work, { text, saved, anchors, pages, unread })
    this.stopReview(id)
    // 選んでいない指摘は、話したら見送りにする (話したことで中身が変わり、指摘が古くなる)
    closeReview(id, [])
    if (work.dropped || work.settledAt) updateWork(id, (w) => {
      w.dropped = null
      w.settledAt = null
    })
    // 話者の新しい頼みのあとは、自動で直す回数を数え直す
    if (work.judge?.rounds) updateWork(id, (w) => (w.judge = { ...w.judge!, rounds: 0 }))
    if (mode === 'interrupt') this.conductor.interrupt(id, job)
    else this.conductor.ask(id, job)
  }

  private sayJob(work: Work, keep: Kept): Job {
    const { id } = work
    const { text, saved, anchors, pages = [], unread = [] } = keep
    const step: Step | 'shipped' = isOut(work) ? 'shipped' : work.step
    // 会話と材料には、Claude に渡す時に書く (待っている間に止まったら、送らずに残すため)
    const record = () => {
      appendChat(id, { role: 'you', text, files: saved.length ? saved : undefined, anchors: anchors.length ? anchors : undefined })
      appendMaterial(id, work.step, [anchors.length ? anchors.map((a) => `［${a.label}${a.quote ? `「${a.quote}」` : ''}について］`).join(' ') : '', text].filter(Boolean).join('\n'), [...saved, ...pages])
    }
    const prompt = [
      anchors.length ? `指している場所:\n${anchors.map((a) => `- ${a.label}${a.quote ? `「${a.quote}」` : ''}`).join('\n')}` : '',
      saved.length ? `貼った画像: ${saved.map((f) => join(workDir(id), f)).join('、')}${assetsDirOf(work) ? `（${assetsDirOf(work)} にも写した）` : ''}` : '',
      pages.length ? `貼った URL は studio がブラウザで開き、本文と最初の画面のスクリーンショットをファイルに残した。WebFetch で取り直さず、このファイルを読む: ${pages.map((f) => join(workDir(id), f)).join('、')}` : '',
      unread.length ? `studio のブラウザでも開けなかった URL: ${unread.join('、')}。中身が要るなら、話者に本文かスクリーンショットを貼ってもらう` : '',
      text,
    ]
      .filter(Boolean)
      .join('\n\n')
    return { prompt, step, onStart: record, label: text || anchors.map((a) => a.label).join('・'), keep }
  }

  /** 出したものにあった話を、元の原案に足す。「原案に戻す」を押したことが話者の判断なので、原案を作り直しに戻さず、Claude も動かさない。
   *  前は原案に話しかける形で送っていたため、決まっていた原案が作り直しに戻り、話者がもう一度「決める」を押すことになっていた (2026-12) */
  private addToGenan(genanId: string, text: string, from: string) {
    const { work: g } = readWork(genanId)
    if (g.kind !== 'genan') throw invalid('元が原案ではありません')
    const story = { text, from }
    updateWork(genanId, (w) => {
      if (w.decided.genan) w.decided.genan.stories = [...(w.decided.genan.stories ?? []), story]
      // 決まった時刻を進め、この原案から作りかけの記事や発表に「原案が新しくなった」と知らせる
      if (w.settledAt) w.settledAt = new Date().toISOString()
    })
    // 作り直しの途中なら、候補にも足す (決めるときに候補で上書きされて消えないように)
    if (!g.settledAt && readProposals(genanId).proposals.genan) writeProposals(genanId, (p) => p.genan && (p.genan.stories = [...(p.genan.stories ?? []), story]))
    appendChat(genanId, { role: 'system', text: `${from}: ${text}`, tone: 'step' })
    // 話した記録にも残す。次にこの原案から作るとき、照らし合わせで「記録に無い話」にならないように
    appendMaterial(genanId, 'genan', `${from}:\n${text}`)
    this.notify(genanId)
  }

  /** 文の URL のうち、まだ取っていないもの (files/ に残した本文の URL の行と比べる) */
  private unfetched(work: Work, text: string): string[] {
    const dir = filesDir(work.id)
    const have = existsSync(dir) ? readdirSync(dir).filter((f) => WEB_TEXT.test(f)).map((f) => readText(join(dir, f))?.match(/^- URL: (.+)$/m)?.[1]?.trim()) : []
    return urlsIn(text).filter((u) => !have.includes(u))
  }

  /** 取ったページを files/ に Markdown で残す。話者が貼ったものと同じく、作品の材料になる */
  private savePages(work: Work, fetched: Fetched[]): string[] {
    const ok = fetched.filter((f): f is Extract<Fetched, { text: string }> => 'text' in f)
    if (!ok.length) return []
    mkdirSync(filesDir(work.id), { recursive: true })
    const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)
    const assets = assetsDirOf(work)
    return ok.map((f, i) => {
      const name = `${stamp}-web${i + 1}`
      let shot = ''
      if (f.shot) {
        writeFileSync(join(filesDir(work.id), `${name}.png`), f.shot)
        // 発表や記事にそのまま置けるよう、画像と同じく assets/ にも写す
        if (assets) {
          mkdirSync(assets, { recursive: true })
          copyFileSync(join(filesDir(work.id), `${name}.png`), join(assets, `${name}.png`))
        }
        shot = `- 最初の画面のスクリーンショット: files/${name}.png${assets ? ` (assets/${name}.png にも写した)` : ''}\n`
      }
      writeFileSync(join(filesDir(work.id), `${name}.md`), `# ${f.title}\n\n- URL: ${f.url}\n- 取った日時: ${new Date().toISOString()}\n${shot}\n${f.text}\n`)
      return `files/${name}.md`
    })
  }

  private saveFiles(work: Work, files: Attachment[]): string[] {
    if (!files.length) return []
    mkdirSync(filesDir(work.id), { recursive: true })
    const assets = assetsDirOf(work)
    if (assets) mkdirSync(assets, { recursive: true })
    return files.map((f, i) => {
      const ext = (f.name.match(/\.(png|jpe?g|gif|webp)$/i)?.[0] ?? '.png').toLowerCase()
      const stamp = new Date().toISOString().replace(/[-:T]/g, '').slice(0, 14)
      const name = `${stamp}-${i + 1}${ext}`
      const buf = Buffer.from(f.data.replace(/^data:[^,]+,/, ''), 'base64')
      writeFileSync(join(filesDir(work.id), name), buf)
      if (assets) copyFileSync(join(filesDir(work.id), name), join(assets, name))
      return `files/${name}`
    })
  }

  stop(id: string) {
    this.guard(readWork(id).work, 'stop')
    this.stopReview(id, 'やめてもらいました')
    this.conductor.stop(id)
  }

  // ---------------------------------------------------------------- 記事のインタビューと、原稿の判定

  /** Claude の実行のあと。インタビューの案を写し、原稿を判定する */
  private afterRun(id: string, step: Step | 'shipped', ok: boolean) {
    if (!ok || !isWork(id)) return
    const { work } = readWork(id)
    if (work.kind !== 'note' || work.dropped) return
    if (step === 'interview') this.mergeProposed(work)
    else if (step === 'draft' && work.decided.interview && !work.revising) this.judgeDraft(work)
  }

  /** Claude が書いたインタビューの案を、引用を照らして状態に写す。写せなかった案は理由と一緒に残し、次の実行と画面に見せる */
  private mergeProposed(work: Work) {
    const dir = workDir(work.id)
    const proposal = readProposals(work.id).proposals.interview
    const { state } = readInterview(dir)
    const { next, rejected } = mergeInterview(state, proposal, spokenIn(dir))
    writeInterview(dir, next, rejected)
    if (proposal) writeProposals(work.id, (p) => delete p.interview)
    this.notify(work.id)
  }

  /**
   * 原稿を判定する。段落の材料を照らし (プログラム)、通ったら守ること 5 つを書き手と別の AI に判定させる。
   * 外れていれば、話者に見せる前に自動で直させる。材料の照合は 2 回、守ることは 5 回までで止めて、話者に渡す
   */
  private judgeDraft(work: Work) {
    const { id } = work
    const text = (work.note?.slug && readText(draftFile(work.note.slug))) || ''
    if (!text.trim()) return
    const hash = hashOf(text)
    const rounds = work.judge?.rounds ?? 0
    const issues = fromIssues(work)
    if (issues.length) {
      updateWork(id, (w) => (w.judge = { hash, rounds: rounds + 1, fromOk: false, failed: issues }))
      if (rounds < FROM_ROUNDS) {
        appendChat(id, { role: 'system', text: `材料を指せない段落が ${issues.length} か所あります。直してもらいます`, tone: 'info' })
        return this.conductor.ask(id, { prompt: `段落の材料を照らしたら、次の所が通らなかった。材料に無い文なら消すか聞く印に変え、材料があるなら from.yaml を合わせて。\n${issues.map((x) => `- ${x}`).join('\n')}`, step: 'draft', fresh: true })
      }
      appendChat(id, { role: 'system', text: `材料を指せない段落が残っています (${issues.length} か所)。原稿を読んで、直すか話してください`, tone: 'error' })
      this.notify(id)
      return
    }
    updateWork(id, (w) => (w.judge = { hash, rounds, fromOk: true }))
    this.review(readWork(id).work, 'criteria', true)
  }

  /** 守ることの判定が返ったあと。すべて はい なら話者の番。外れていれば、回数の内なら自動で直させる */
  private afterCriteria(id: string, review: Review) {
    const { work } = readWork(id)
    const judge = work.judge ?? { rounds: 0 }
    if (!review.findings.length) {
      updateWork(id, (w) => (w.judge = { ...judge, criteriaOk: true, failed: [] }))
      appendChat(id, { role: 'system', text: `守ること ${CRITERIA_COUNT} つは、書き手と別の AI の判定ですべて「はい」でした`, tone: 'step' })
      return
    }
    const failed = review.findings.map((f) => `${f.rule}: ${f.problem}`)
    if (judge.rounds < CRITERIA_ROUNDS) {
      updateWork(id, (w) => (w.judge = { ...judge, rounds: judge.rounds + 1, criteriaOk: false, failed }))
      appendChat(id, { role: 'system', text: `守ることのうち ${review.findings.length} つが「いいえ」でした。直してもらいます (${judge.rounds + 1} 回目)`, tone: 'info' })
      return this.conductor.ask(id, { prompt: takenText(review, review.findings.map((f) => f.id)), step: 'draft', fresh: true })
    }
    updateWork(id, (w) => (w.judge = { ...judge, criteriaOk: false, failed }))
    writeReview(id, review)
    appendChat(id, { role: 'system', text: `${CRITERIA_ROUNDS} 回直しても「いいえ」が残りました。指摘を選ぶか、原稿を読んで話してください`, tone: 'error' })
  }

  // ---------------------------------------------------------------- 見てもらう

  private stopReview(id: string, say?: string) {
    const r = this.reviews.get(id)
    if (!r) return
    this.reviews.delete(id)
    r.stop()
    if (say) appendChat(id, { role: 'system', text: say, tone: 'info' })
    this.notify(id)
    this.notify('home')
  }

  private review(work: Work, by: Reviewer, auto = false) {
    const { id } = work
    const r = startReview(work, by)
    const mine = { by, stop: r.stop }
    const runId = Math.random().toString(36).slice(2, 10)
    this.reviews.set(id, mine)
    appendRun(id, { id: runId, type: 'start', step: work.step, what: 'review' })
    const end = (result: 'done' | 'failed' | 'stopped', costUsd?: number, message?: string) => appendRun(id, { id: runId, type: 'end', step: work.step, what: 'review', result, costUsd, message })
    void r.done
      .then(({ costUsd, ...review }) => {
        if (this.reviews.get(id) !== mine) return end('stopped', costUsd)
        this.reviews.delete(id)
        end('done', costUsd)
        if (auto && by === 'criteria') return this.afterCriteria(id, review)
        if (review.findings.length) writeReview(id, review)
        appendChat(id, { role: 'system', text: review.findings.length ? `「${REVIEWERS[by].label}」の指摘が ${review.findings.length} 件あります` : `「${REVIEWERS[by].label}」の指摘はありませんでした`, tone: 'step' })
      })
      .catch((e) => {
        if (this.reviews.get(id) !== mine) return end('stopped')
        this.reviews.delete(id)
        end('failed', undefined, String(e.message))
        appendChat(id, { role: 'system', text: `見てもらえませんでした: ${String(e.message).slice(0, 400)}`, tone: 'error', retry: { action: 'review', label: 'もう一度頼む', payload: { by } } })
      })
      .finally(() => {
        this.notify(id)
        this.notify('home')
      })
    this.notify(id)
    this.notify('home')
  }

  // ---------------------------------------------------------------- 話者がその場で直す

  /** studio が中身を書く。外の変化を先に拾い、書いたあとの版を記録する */
  private write(id: string, fn: () => void) {
    const { work } = readWork(id)
    settle(work, (files) => updateWork(id, (w) => {
      const list = (w.changes ??= [])
      for (const f of files.slice(0, 20)) if (!list.some((c) => c.where === f)) list.push({ kind: 'outside', where: f, at: new Date().toISOString() })
    }), fn)
  }

  private noteChange(id: string, where: string) {
    saveStamps(readWork(id).work)
    updateWork(id, (w) => {
      const list = (w.changes ??= [])
      if (!list.some((c) => c.where === where)) list.push({ kind: 'you', where, at: new Date().toISOString() })
    })
  }

  private guardIdle(id: string) {
    if (this.conductor.busy(id) || this.reviews.has(id)) throw invalid('Claude が作業中なので、終わってから直してください')
  }

  editParagraph(id: string, n: number, text: string, base: string) {
    this.guardIdle(id)
    const { work } = readWork(id)
    if (!work.note?.slug) throw invalid('原稿がありません')
    this.write(id, () => editBlock(work.note!.slug, n, text, base))
    // 話者が書いた段落は話者の言葉なので、材料の照合から外す。外さないと、自動の直しが話者の文を消しかねない
    if (work.decided.interview && !work.revising) updateWork(id, (w) => (w.judge = { ...(w.judge ?? { rounds: 0 }), mine: [...(w.judge?.mine ?? []), text].slice(-40) }))
    this.noteChange(id, `原稿の段落 ${n}`)
    this.notify(id)
  }

  editKoma(id: string, scene: string, n: number, orig: string, text: string) {
    this.guardIdle(id)
    const { work } = readWork(id)
    const dir = talkDirOf(work)
    if (!dir) throw invalid('絵コンテがありません')
    this.write(id, () => editNote(dir, scene, n, orig, text))
    this.noteChange(id, `絵コンテの ${scene} のコマ ${n} の話すこと`)
    this.notify(id)
  }

  /** 候補の欄を話者が直す (確定の前の下書き)。proposals.yaml を書き換える */
  editProposals(id: string, patch: Partial<Proposals>) {
    this.guardIdle(id)
    writeProposals(id, (p) => Object.assign(p, patch))
    this.notify(id)
  }

  /** 外で変わったファイル。次の実行の頭に添える */
  outsideChange(id: string, where: string) {
    if (this.conductor.busy(id)) return
    updateWork(id, (w) => {
      const list = (w.changes ??= [])
      if (!list.some((c) => c.where === where && c.kind === 'outside')) list.push({ kind: 'outside', where, at: new Date().toISOString() })
    })
  }

  // ---------------------------------------------------------------- 押す

  async press(id: string, action: string, payload: any = {}) {
    const { work } = readWork(id)
    const busy = this.conductor.busy(id) || this.chores.has(id)
    const adv = isOut(work) ? null : advanceOf(work.kind, work.step)
    // ステップの中のイベントは、表で断る
    const event: Event | null = action === 'review' ? 'review' : action === 'choose-findings' ? 'chose' : action === 'drop' ? 'drop' : adv?.action === action ? 'decide' : null
    if (event) this.guard(work, event)
    const refused = refuseAction(work, action, busy || this.reviews.has(id), readProposals(id).proposals)
    if (refused) throw conflict(refused)
    if (adv && adv.action === action) {
      // 外に出さないと決めた言い方が残っている原稿は、公開の準備に進めない。画面の error だけだと、ほかの lint の指摘に紛れて進めてしまう
      if (action === 'to-publish' && work.note?.slug) {
        const left = ngWords(work, readText(draftFile(work.note.slug)) ?? '')
        if (isSkeleton(readText(draftFile(work.note.slug)))) throw conflict('原稿がまだ骨組みです。骨組みでよければ「本文を書いて」と頼んでください')
        if (left.length) throw conflict(`外に出さないと決めた言い方が原稿に残っています (${left.map((w) => `「${w}」`).join('・')})。原稿を直してから進めてください`)
        if (work.decided.interview && !work.revising) {
          const why = unjudged(work)
          if (why) throw conflict(why)
        }
      }
      return this.advance(work, adv.to, adv.prompt, payload)
    }
    switch (action) {
      case 'review': {
        const by = String(payload.by ?? '') as Reviewer
        if (!REVIEWERS[by]) throw invalid('見てもらう相手を選んでください')
        return this.review(work, by)
      }
      case 'choose-findings': {
        const review = readReview(id)!
        const take = review.findings.filter((f) => (payload.take ?? []).includes(f.id)).map((f) => f.id)
        // 指摘に合わせて削ると、入れたいと言った話まで消える (2026-12 に、結びを 1 文にまとめて来年の意気込みが消えた)。直したあとに照らすよう、一緒に渡す
        const wants = wantsOf(work.decided.genan)
        const prompt = takenText(review, take) + (wants.length ? `\n\n直したあと、話者が入れたいと言った次の話が、まだ本文にあるかを確かめる。消えていたら戻す。\n${wants.map((w) => `- ${w}`).join('\n')}` : '')
        closeReview(id, take)
        appendChat(id, { role: 'system', text: take.length ? `${review.findings.length} 件の指摘から ${take.length} 件を直します` : `${review.findings.length} 件の指摘をすべて見送りました`, tone: 'step' })
        // 直しは新しいセッションで頼む。前の原稿や取り消した指示を引きずらないように、いまの中身と採った指摘だけを渡す
        if (take.length) return this.conductor.ask(id, { prompt, step: work.step, fresh: true })
        this.notify(id)
        this.notify('home')
        return
      }
      case 'set-series': {
        const series = String(payload.series ?? '')
        if (series && !listSeries().some((s) => s.id === series)) throw invalid('そのシリーズはありません')
        updateWork(id, (w) => (w.series = series || undefined))
        this.notify(id)
        return
      }
      case 'no-trailer': {
        updateWork(id, (w) => (w.noTrailer = true))
        this.notify(id)
        this.notify('home')
        return
      }
      case 'posted': {
        const url = String(payload.url ?? '').trim()
        if (!/^https?:\/\/\S+$/.test(url)) throw invalid('流した投稿の URL を貼ってください')
        updateWork(id, (w) => {
          w.shipped = { at: new Date().toISOString(), by: 'posted', ref: url }
          w.recorded = true
        })
        appendChat(id, { role: 'system', text: `流しました: ${url}`, tone: 'step' })
        this.notify(id)
        this.notify('home')
        return
      }
      case 'revise-plot':
      case 'skip-plot-fix': {
        const fix = readProposals(id).proposals.plotFix
        if (!fix) throw invalid('プロットの直し案がありません')
        writeProposals(id, (p) => delete p.plotFix)
        if (action === 'skip-plot-fix') {
          appendChat(id, { role: 'system', text: 'プロットは直しませんでした', tone: 'info' })
          this.notify(id)
          return
        }
        // 決まったプロットは話者が押したときだけ書く。後の段で問いや流れが変わったまま進むと、最後に「問いのずれ」として戻ってくるため。
        // 直し案が欄を省いていたら (空の値も)、その欄は元のまま残す。届けたい人と動くところは中の欄ごとに重ねる
        const next = mergePlot(work.decided.plot!, fix)
        if (!String(next.question ?? '').trim()) throw invalid('直し案に問いがありません')
        updateWork(id, (w) => (w.decided.plot = next))
        appendChat(id, { role: 'system', text: `プロットを直しました: ${next.question}`, tone: 'step' })
        return this.conductor.ask(id, { prompt: 'プロットを直し案のとおりに直した。直したプロットに合わせて続けて', step: work.step })
      }
      case 'take-back':
      case 'skip-back': {
        const item = readProposals(id).proposals.back?.[Number(payload.index)]
        if (!item || !work.from) throw invalid('その話はもう一覧にありません')
        if (action === 'take-back') this.addToGenan(work.from, item, `公開した${KIND_LABEL[work.kind]}「${titleOf(work)}」で足した話`)
        writeProposals(id, (p) => {
          p.back = (p.back ?? []).filter((x) => x !== item)
          if (!p.back.length) delete p.back
        })
        appendChat(id, { role: 'system', text: action === 'take-back' ? `原案に足しました: ${item.slice(0, 80)}` : '原案に足しませんでした', tone: 'step' })
        this.notify(id)
        return
      }
      case 'add-prevent':
      case 'skip-prevent': {
        if (action === 'add-prevent') this.savePrevent(payload as Prevent)
        writeProposals(id, (p) => delete p.prevent)
        if (action === 'add-prevent') appendChat(id, { role: 'system', text: `防ぎたいことに足しました: ${String(payload.prevent)}`, tone: 'step' })
        this.notify(id)
        return
      }
      case 'choose-title': {
        const title = String(payload.title ?? '').trim()
        if (!title) throw invalid('タイトルを入れてください')
        updateWork(id, (w) => (w.title = title))
        if (work.note?.slug) this.write(id, () => setMeta(work.note!.slug, { title }))
        this.notify(id)
        return
      }
      case 'choose-tags': {
        const tags = (payload.tags ?? []).map((t: string) => String(t).replace(/^#/, '').trim()).filter(Boolean)
        if (work.note?.slug) this.write(id, () => setMeta(work.note!.slug, { hashtags: tags }))
        this.notify(id)
        return
      }
      case 'choose-slug': {
        if (!work.note?.slug) throw invalid('原稿がありません')
        if (busy) throw invalid('Claude が作業中です')
        const name = renameDraft(work.note.slug, String(payload.slug ?? ''))
        updateWork(id, (w) => (w.note!.slug = name))
        saveStamps(readWork(id).work)
        appendChat(id, { role: 'system', text: `原稿の名前を ${name} にしました`, tone: 'step' })
        this.notify(id)
        return
      }
      case 'choose-motif': {
        const motif = String(payload.motif ?? '').trim()
        if (!motif) throw invalid('モチーフを選んでください')
        return this.say(id, { text: `見出し画像のモチーフはこれにする:「${motif}」。下地を作って` })
      }
      case 'ship-note':
        return this.shipNote(id, String(payload.url ?? ''))
      case 'note-updated':
        return this.shipNote(id, work.note?.url ?? '', true)
      case 'record':
        return this.record(id)
      case 'push':
        return this.push(id)
      case 'revise':
        return this.revise(id)
      case 'cancel-revise': {
        if (!work.revising || !work.note?.slug) throw invalid('追記中ではありません')
        moveToMade(work)
        updateWork(id, (w) => (w.revising = false))
        appendChat(id, { role: 'system', text: '追記をやめました', tone: 'step' })
        this.notify(id)
        return
      }
      case 'set-date': {
        updateWork(id, (w) => ((w.decided.event ??= {}).date = String(payload.date ?? '')))
        this.notify(id)
        return
      }
      case 'set-scope':
        return this.setScope(id, payload.scope === 'public' ? 'public' : 'internal')
      case 'deploy':
        return this.deploy(id, !!payload.accept)
      case 'allow-parts': {
        const extra = [join(repoRoot, 'packages/stage/src/kit') + '/', join(repoRoot, 'parts') + '/']
        updateWork(id, (w) => touch(w, 'packages/stage/src/kit', 'parts'))
        appendChat(id, { role: 'system', text: 'この作業だけ、部品 (packages/stage/src/kit/・parts/) を直すのを許しました', tone: 'step' })
        return this.conductor.ask(id, { prompt: '部品を直すのを、この作業に限って許した。必要な部品を足して直して', step: work.step, extraWritable: extra })
      }
      case 'drop': {
        if (work.shipped) throw invalid('出した作品はやめられません')
        if (this.family(work).some((f) => f.rel === 'made' && f.status !== 'やめた')) throw invalid('ここから作ったものがあるので、出どころとして残します')
        this.stopReview(id)
        this.conductor.stop(id)
        // 中身のファイルは残す。話せば再開できるように
        updateWork(id, (w) => (w.dropped = { at: new Date().toISOString() }))
        appendChat(id, { role: 'system', text: 'この作品をやめました。話すと再開します', tone: 'step' })
        this.notify(id)
        this.notify('home')
        return
      }
      case 'send-held':
        return this.conductor.flush(id)
      case 'drop-held':
        return this.conductor.drop(id)
      case 'trash-file':
      case 'keep-file': {
        const { proposals } = readProposals(id)
        const item = proposals.trash?.[Number(payload.index)]
        if (!item) throw invalid('そのファイルはもう一覧にありません')
        if (action === 'trash-file') {
          const base = work.kind === 'note' ? (work.note?.slug ? noteDir(work.note.slug) : null) : talkDirOf(work)
          const file = base ? join(base, item.path) : null
          if (!base || !file || !file.startsWith(base + '/') || item.path.includes('..')) throw invalid('中身のフォルダの外のファイルは移せません')
          if (existsSync(file)) {
            mkdirSync(places.trash, { recursive: true })
            renameSync(file, join(places.trash, `${new Date().toISOString().replace(/[:.]/g, '-')}-${basename(file)}`))
            if (work.kind === 'talk' && work.decided.scope === 'public') updateWork(id, (w) => touch(w, file.slice(repoRoot.length + 1)))
          }
          appendChat(id, { role: 'system', text: `${item.path} をごみ箱へ移しました`, tone: 'info' })
        }
        this.write(id, () => writeProposals(id, (p) => {
          p.trash = (p.trash ?? []).filter((x) => x.path !== item.path)
          if (!p.trash.length) delete p.trash
        }))
        this.notify(id)
        return
      }
      case 'back-to-interview': {
        updateWork(id, (w) => {
          w.step = 'interview'
          w.interviewSince = new Date().toISOString()
        })
        appendChat(id, { role: 'system', text: '材料を足すために「インタビュー」に戻りました。集めた材料はそのまま残っています', tone: 'step' })
        return this.conductor.ask(id, { prompt: `話者が、原稿に材料が足りないと言ってインタビューに戻した。${String(payload.why ?? '').trim() ? `話者の言葉: ${String(payload.why).trim()}\n` : ''}足りない材料を 1 問ずつ聞いて`, step: 'interview', fresh: true })
      }
      case 'judge': {
        updateWork(id, (w) => (w.judge = { ...(w.judge ?? {}), rounds: 0 }))
        return this.judgeDraft(readWork(id).work)
      }
      case 'step-back': {
        const steps = STEPS[work.kind]
        const prev = steps[steps.indexOf(work.step) - 1]
        updateWork(id, (w) => {
          w.step = prev
          // インタビューに戻ったら、問いの数を数え直す。足りない材料を聞くための問いを、前の上限で断らないため
          if (prev === 'interview') w.interviewSince = new Date().toISOString()
        })
        appendChat(id, { role: 'system', text: `「${STEP_LABEL[prev]}」に戻りました`, tone: 'step' })
        return this.conductor.ask(id, { prompt: `話者がステップを「${STEP_LABEL[prev]}」に戻した。いまの中身を読み直し、このステップで直すべき所があれば候補を出して`, step: prev, fresh: true })
      }
      case 'rework': {
        updateWork(id, (w) => {
          w.reworking = true
          w.step = 'present'
        })
        appendChat(id, { role: 'system', text: work.decided.scope === 'public' ? 'スライドの手直しを始めました。直したら、もう一度サイトに出してください' : 'スライドの手直しを始めました。直したら、もう一度書き出してください', tone: 'step' })
        this.notify(id)
        return
      }
      case 'export': {
        const dir = talkDirOf(work)
        if (!dir) throw invalid('発表のフォルダがありません')
        needNoNg(work)
        return this.serverJob(id, '1 つの HTML と PDF に書き出しています', async () => {
          await run('node', ['packages/stage/cli.mjs', 'single', dir, ...(payload.present ? ['--present'] : [])], { cwd: repoRoot, maxBuffer: 20 << 20, timeout: 15 * 60_000 })
          // 社内の発表は、書き出せたことが終わりの印。ボタンを押したことではなく、HTML ができたことで決める
          const out = readdirSync(join(dir, 'out'))
          const done = work.decided.scope !== 'public' && work.step === 'present' && out.some((f) => f.endsWith('.html')) && out.some((f) => f.endsWith('.pdf'))
          if (done)
            updateWork(id, (w) => {
              w.shipped = { at: new Date().toISOString(), by: 'exported' }
              w.reworking = false
              w.recorded = false
            })
          appendChat(id, { role: 'system', text: `書き出しました: ${join(dir, 'out')} の HTML と PDF`, tone: 'step' })
          reveal(join(dir, 'out'))
        })
      }
      case 'accept-look': {
        const dir = talkDirOf(work)
        if (!dir) throw invalid('発表のフォルダがありません')
        // 話者が気に入った見た目を、以後の直しで崩さないための基準にする。Claude には許していない操作
        return this.serverJob(id, 'いまの見た目を撮っています', async () => {
          await run('node', ['packages/stage/cli.mjs', 'look', dir], { cwd: repoRoot, maxBuffer: 20 << 20, timeout: 15 * 60_000 })
          markLook(dir)
          appendChat(id, { role: 'system', text: 'いまの見た目を認めました。以後の直しでは、ここから変わった状態を Claude が返事で知らせます', tone: 'step' })
        })
      }
      case 'retry':
        return this.conductor.ask(id, { prompt: '前の作業が途中で止まった。続きをして', step: isOut(work) ? 'shipped' : work.step })
      default:
        throw invalid(`いまは「${action}」はできません`)
    }
  }

  private advance(work: Work, to: Step | undefined, prompt: string, payload: any) {
    const id = work.id
    const { proposals } = readProposals(id)
    const d = payload.decided ?? {}
    updateWork(id, (w) => {
      if (w.step === 'genan') {
        w.decided.genan = needGenan(d.genan ?? proposals.genan)
        w.settledAt = new Date().toISOString()
      }
      if (w.step === 'plot') {
        w.decided.plot = needPlot(d.plot)
        // 原案の無い発表は、外に出さない範囲をプロットの段で聞く。聞かずに進むと、公開するサイトに社内の呼び名が出ても止められない
        if (!w.decided.genan) {
          const ng = d.ng ?? proposals.ng
          if (!Array.isArray(ng)) throw invalid('外に出さない範囲をまだ聞いていません。Claude に聞いてもらうか、無いと答えてください')
          w.decided.ng = ng.map(String).map((x) => x.trim()).filter(Boolean)
        }
        // 話者の言葉 (voice) は記録をそのまま写すので、外に出さないと決めた言い方がいちばん紛れ込みやすい。カードのどの欄にあっても、決める前に止める
        const left = ngWords(w, yamlText(w.decided.plot))
        if (left.length) throw invalid(`外に出さないと決めた言い方がプロットに残っています (${left.map((x) => `「${x}」`).join('・')})。プロットを直してから決めてください`)
        if (w.kind === 'talk') {
          w.decided.event = { ...w.decided.event, ...(d.event ?? proposals.event) }
          // 話者が画面で選んだ公開範囲を、Claude の案で上書きしない (2026-12 に、公開へ切り替えたのにプロットを決めたら社内に戻った)
          const scope = d.scope ?? (w.decided.scope ? undefined : proposals.scope)
          if (scope) w.decided.scope = scope === 'public' ? 'public' : 'internal'
          const name = sanitizeDir(String(payload.talkDir ?? proposals.talkDir ?? '') || `${(w.decided.event?.date || today()).replace(/-/g, '_')}_${w.id}`)
          w.talk = { ...w.talk, dir: w.talk?.dir ?? name }
        }
      }
      if (w.step === 'interview') {
        const dir = workDir(id)
        const { state } = readInterview(dir)
        const done = finished(state, askedIn(dir, w.interviewSince))
        if (!done.ok) throw invalid(`まだ聞き終えていません。次に聞くこと: ${done.missing}`)
        w.decided.interview = state
      }
      if (w.step === 'decide') {
        const { criteria, core } = needCriteria(d.criteria, d.core)
        w.decided.criteria = criteria
        w.decided.core = core
        w.judge = { rounds: 0 }
      }
      if (w.step === 'trailer') w.decided.trailer = needTrailer(d.trailer)
      if (w.kind === 'talk' && (w.step === 'storyboard' || w.step === 'slides')) needNoNg(w)
      if (w.step === 'draft' && !(w.note?.slug && noteView(w)?.blocks.length)) throw invalid('原稿がまだありません')
      if (to) w.step = to
    })
    // 選ばなかった案は役目を終えたので外す。原稿の書き手に、選ばなかった案を読ませないためでもある
    writeProposals(id, (p) => {
      if (work.step === 'decide') {
        delete p.criteria
        delete p.cores
      }
      if (work.step === 'plot' || work.step === 'trailer') {
        if (p.plots) writeText(join(workDir(id), 'plots.yaml'), yamlText(p.plots))
        delete p.plots
        delete p.trailers
        delete p.asks
        delete p.event
        delete p.scope
        delete p.ng
      }
      delete p.picked
      delete p.ask
      // 押さずに次の段へ進んだプロットの直し案は、その段のものなので持ち越さない
      delete p.plotFix
    })
    const { work: next } = readWork(id)
    if (next.kind === 'talk' && to === 'storyboard') prepareTalkDir(next)
    appendChat(id, { role: 'system', text: to ? `「${STEP_LABEL[to]}」に進みました` : '原案を決めました。記事や発表にできます', tone: 'step' })
    // 絵コンテに入るときは、プロットの置くもの (put) とイベントの URL を先に開いて画面を撮る。話者に同じ URL を貼り直させないため
    const urls = next.kind === 'talk' && to === 'storyboard' && hasBrowser() ? this.unfetched(next, [...(next.decided.plot?.put ?? []), next.decided.event?.url ?? ''].join('\n')) : []
    if (prompt && to && urls.length) {
      appendChat(id, { role: 'system', text: `プロットにある URL を開いています: ${urls.join('、')}`, tone: 'info' })
      this.notify(id)
      return Promise.all(urls.slice(0, MAX_PAGES).map(fetchPage)).then((fetched) => {
        let pages: string[] = []
        this.write(id, () => (pages = this.savePages(readWork(id).work, fetched)))
        const unread = fetched.flatMap((f) => ('error' in f ? [`${f.url} (${f.error})`] : []))
        const extra = [pages.length ? `プロットにある URL は、studio が開いて本文と画面を残した: ${pages.map((f) => join(workDir(id), f)).join('、')}` : '', unread.length ? `開けなかった URL: ${unread.join('、')}` : ''].filter(Boolean).join('\n')
        this.conductor.ask(id, { prompt: `${prompt}\n\n${extra}`, step: to, fresh: true })
      })
    }
    if (prompt && to) this.conductor.ask(id, { prompt, step: to, fresh: true })
    else {
      this.notify(id)
      this.notify('home')
    }
  }

  /** 防ぎたいことを足し、そのファイルだけを git に記録する */
  savePrevent(p: Partial<Prevent>) {
    addPrevent(p)
    commitDesign(`防ぎたいことに「${String(p.prevent).trim()}」を追加`)
  }

  // ---------------------------------------------------------------- 出す

  private async serverJob(id: string, label: string, fn: () => Promise<void>, retry?: { action: string; label: string; payload?: unknown }, failure = label) {
    if (this.chores.has(id)) throw invalid('いま別の作業をしています')
    failure = FAILURE[label] ?? failure
    this.chores.set(id, label)
    this.notify(id)
    const runId = Math.random().toString(36).slice(2, 10)
    appendRun(id, { id: runId, type: 'start', step: 'shipped', what: 'ingest' })
    try {
      await fn()
      appendRun(id, { id: runId, type: 'end', step: 'shipped', what: 'ingest', result: 'done' })
    } catch (e) {
      appendRun(id, { id: runId, type: 'end', step: 'shipped', what: 'ingest', result: 'failed', message: String((e as Error).message) })
      appendChat(id, { role: 'system', text: `${failure}: ${String((e as Error).message).slice(0, 400)}`, tone: 'error', retry })
    } finally {
      this.chores.delete(id)
      this.notify(id)
      this.notify('home')
    }
  }

  /** note の URL を受けて取り込む。改稿のときは同じ key で取り込み直す */
  shipNote(id: string, url: string, again = false) {
    const key = url.match(/note\.com\/[^/]+\/n\/(n[0-9a-z]+)/)?.[1]
    if (!key) throw invalid('note の記事の URL を貼ってください (https://note.com/<名前>/n/<key>)')
    const { work } = readWork(id)
    if (!work.note?.slug) throw invalid('原稿がありません')
    for (const other of listWorkIds()) if (other !== id && readWork(other).work.note?.key === key) throw invalid(`この記事は、ほかの作品（${other}）と結ばれています`)
    return this.serverJob(id, 'note から取り込んでいます', async () => {
      const slugsFile = join(places.archive, 'slugs.json')
      const slugs = JSON.parse(readText(slugsFile) ?? '{}')
      if (!slugs[key]) {
        slugs[key] = work.note!.slug
        writeFileSync(slugsFile, JSON.stringify(slugs, null, 2) + '\n')
      }
      // 取り込みが変えたファイル (ほかの記事の source.json や索引を含む) を、この作品の記録の対象にするため、前後の差を取る
      const before = new Set(gitChanges(['articles/note']).map((f) => f.path))
      let verifyError = ''
      try {
        await run('node', [NOTES_CLI, 'sync', '--only', key], { cwd: repoRoot, maxBuffer: 20 << 20 })
      } catch (e: any) {
        const out = `${e.stdout ?? ''}${e.stderr ?? ''}`
        if (/verify/.test(out) && archiveByKey(key)) verifyError = out.split('\n').filter((l) => /error|warn/.test(l)).slice(0, 5).join('\n')
        else throw new Error(out.split('\n').slice(-6).join('\n') || e.message)
      }
      const archive = archiveByKey(key)
      if (!archive) throw new Error('取り込んだ記事が見つかりませんでした。URL を確かめてください')
      moveToMade(readWork(id).work)
      updateWork(id, (w) => {
        touch(w, `articles/note/${archive.dir}`, 'articles/note/slugs.json', 'articles/note/README.md', ...gitChanges(['articles/note']).map((f) => f.path).filter((p) => !before.has(p)))
        w.note = { ...w.note!, key, url: archive.url ?? url }
        w.title = archive.title
        w.shipped = { at: new Date().toISOString(), by: 'note', ref: archive.dir }
        w.revising = false
        w.recorded = false
        w.step = 'publish'
      })
      appendChat(id, { role: 'system', text: again ? 'note から取り込み直しました' : `公開した記事を取り込みました（${archive.dir}）`, tone: 'step' })
      if (verifyError) appendChat(id, { role: 'system', text: `取り込みの検査で問題が見つかりました。取り込みは済んでいます:\n${verifyError}`, tone: 'error' })
      // 過去の記事への追記では、振り返る原稿が無いので頼まない
      if (startedHere(work)) this.conductor.ask(id, { prompt: `記事を note で公開し、アーカイブに取り込んだ。公開版と原稿の差を読み、${work.from ? '原案に足す話と、' : ''}防ぎたいことがあれば書いて`, step: 'shipped', fresh: true })
    }, { action: again ? 'note-updated' : 'ship-note', label: 'もう一度取り込む', payload: { url } })
  }

  record(id: string) {
    const { work } = readWork(id)
    return this.serverJob(id, '変更を記録しています', async () => {
      const branch = (await run('git', ['rev-parse', '--abbrev-ref', 'HEAD'], { cwd: gitRoot })).stdout.trim()
      if (branch !== 'main') throw new Error(`いまのブランチが ${branch} なので記録しませんでした。main に戻してから押してください`)
      const files = gitChanges(recordPaths(work)).map((f) => f.path)
      if (files.length) {
        await run('git', ['add', '--', ...files], { cwd: gitRoot })
        const msg = work.kind === 'note' ? `「${work.title}」を取り込み` : `「${work.title}」の発表を記録`
        await run('git', ['commit', '-m', msg, '--', ...files], { cwd: gitRoot })
      }
      updateWork(id, (w) => (w.recorded = true))
      appendChat(id, { role: 'system', text: files.length ? `変更を記録しました（${files.length} ファイル）` : '記録する変更はありませんでした', tone: 'step' })
    }, { action: 'record', label: 'もう一度記録する' })
  }

  push(id: string) {
    return this.serverJob(id, 'GitHub に送っています', async () => {
      await run('git', ['push'], { cwd: gitRoot })
      appendChat(id, { role: 'system', text: 'GitHub に送りました', tone: 'step' })
    }, { action: 'push', label: 'もう一度送る' })
  }

  revise(id: string) {
    const { work } = readWork(id)
    if (!work.shipped || work.kind !== 'note' || !work.shipped.ref) throw invalid('公開した記事だけ追記できます')
    if (work.revising) return
    const name = reviseFromArchive(join(places.archive, work.shipped.ref), work.note?.slug ?? work.shipped.ref.slice(11))
    updateWork(id, (w) => {
      w.note = { ...w.note!, slug: name }
      w.revising = true
      w.step = 'draft'
      w.recorded = false
    })
    appendChat(id, { role: 'system', text: '追記を始めました。書いたら note の記事を更新し、「note を更新した」を押してください', tone: 'step' })
    this.notify(id)
  }

  setScope(id: string, scope: 'public' | 'internal') {
    const { work } = readWork(id)
    if (work.kind !== 'talk') throw invalid('公開範囲を選べるのは発表だけです')
    if (work.decided.scope === scope) return
    if (scope === 'internal' && work.shipped?.by === 'site') throw invalid('サイトに出した発表は、社内に戻せません')
    const from = talkDirOf(work)
    updateWork(id, (w) => {
      w.decided.scope = scope
      if (scope === 'public' && (w.shipped?.by === 'presented' || w.shipped?.by === 'exported')) {
        w.shipped = null
        w.recorded = false
      }
    })
    const { work: next } = readWork(id)
    const to = talkDirOf(next)
    if (from && to && existsSync(from) && from !== to) {
      mkdirSync(join(to, '..'), { recursive: true })
      renameSync(from, to)
      const tsx = join(to, 'talk.tsx')
      const src = readText(tsx)
      if (src) writeFileSync(tsx, src.replace(/public:\s*(true|false)/, `public: ${scope === 'public'}`))
      try {
        theSite().refresh()
      } catch {}
    }
    writeProposals(id, (p) => {
      if (p.scope !== undefined) p.scope = scope
    })
    appendChat(id, { role: 'system', text: scope === 'public' ? '公開する発表にしました（フォルダを talks/ に移しました）' : '社内の発表にしました', tone: 'step' })
    this.notify(id)
  }

  deploy(id: string, accept: boolean) {
    const { work } = readWork(id)
    if (work.kind !== 'talk' || work.decided.scope !== 'public') throw invalid('サイトに出せるのは公開の発表だけです')
    needNoNg(work)
    // サイトの組み立ては talk.tsx が public: true のトークだけを載せる。false のままだと、ほかのトークだけを出して「出した」と記録してしまう (2026-12 に起きた)。
    // 「サイトに出す」を押したことを、載せてよいという話者の判断とみなして書き換える
    const dir = talkDirOf(work)
    const tsx = dir && join(dir, 'talk.tsx')
    const src = tsx && readText(tsx)
    if (!tsx || !src) throw invalid('トークの talk.tsx が見つかりません')
    if (/public:\s*false/.test(src)) writeFileSync(tsx, src.replace(/public:\s*false/, 'public: true'))
    return this.serverJob(id, 'サイトを組み立てています', async () => {
      try {
        await run('node', [SITE_BUILD, ...(accept ? ['--accept'] : [])], { cwd: repoRoot, maxBuffer: 50 << 20, timeout: 30 * 60_000 })
      } catch (e: any) {
        const out = `${e.stdout ?? ''}${e.stderr ?? ''}`
        const m = out.match(/見た目が変わった状態が (\d+) 件/)
        if (m) {
          appendChat(id, { role: 'system', text: `前回と画像が違う状態が ${m[1]} 件あります。前・後・差を右に並べました。目に見える変化かを確かめ、意図した変化なら「この変化で出す」を押してください`, tone: 'info' })
          updateWork(id, (w) => (w.deployBlocked = Number(m[1])))
          return
        }
        throw new Error(out.split('\n').slice(-8).join('\n') || e.message)
      }
      try {
        await run(WRANGLER[0], [...WRANGLER.slice(1), 'deploy'], { cwd: join(repoRoot, 'apps/slides'), maxBuffer: 20 << 20, timeout: 10 * 60_000 })
      } catch (e: any) {
        const out = `${e.stdout ?? ''}${e.stderr ?? ''}`
        // ログインは Cloudflare のブラウザの画面で許可する必要があり、studio からは代われない
        if (/login|authenticat|not authorized|CLOUDFLARE_API_TOKEN/i.test(out))
          throw new Error('Cloudflare へのログインが切れています。ターミナルで、リポジトリの apps/slides に移って `bunx wrangler login` を実行し、ブラウザで許可してから「もう一度出す」を押してください。サイトは組み立て済みです')
        throw new Error(out.split('\n').slice(-8).join('\n') || e.message)
      }
      // 出せたかは、公開の URL が開けるかで確かめる。開けなければ「出した」と記録しない
      // URL はフォルダ名の日付とタグから作る (2026_12_10_findy_演題 → 2026-12-10-findy)
      const slug = basename(dir).split('_').slice(0, 4).join('-')
      const url = `${SLIDES_URL}/${slug}/`
      // 反映まで数秒かかることがあるので、3 秒おきに 5 回まで見る
      let ok = false
      for (let i = 0; i < 5 && !ok; i++) {
        if (i) await new Promise((r) => setTimeout(r, 3000))
        ok = await fetch(url, { cache: 'no-store' }).then((r) => r.ok, () => false)
      }
      if (!ok) throw new Error(`デプロイは終わりましたが、${url} が開けません。talk.tsx の public と、サイトの組み立ての記録を確かめてください`)
      updateWork(id, (w) => {
        w.deployBlocked = 0
        w.reworking = false
        w.shipped = { at: new Date().toISOString(), by: 'site' }
        w.recorded = false
      })
      appendChat(id, { role: 'system', text: 'サイトに出しました', tone: 'step' })
    }, { action: 'deploy', label: 'もう一度出す', payload: { accept } })
  }

  // ---------------------------------------------------------------- 起動時

  recover() {
    const ids = listWorkIds()
    this.conductor.recover(ids)
    for (const id of ids) {
      const kept = readQueue(id).filter((k): k is Kept => !!k && typeof (k as Kept).text === 'string' && Array.isArray((k as Kept).saved) && Array.isArray((k as Kept).anchors))
      if (!kept.length) continue
      try {
        const { work } = readWork(id)
        if (!work.dropped) this.conductor.restore(id, kept.map((k) => this.sayJob(work, k)))
      } catch {}
    }
  }
}

/**
 * 表 (shared/flow.ts) の外の操作 (選ぶ・取り込む・記録する・サイトに出す) を、押してよい状態か確かめる。画面で押せなくしているが、サーバでも断る (409)。
 * 断る理由を返す。押してよければ null
 */
/** 原稿の判定で自動で直す回数。材料の照合は 2 回、守ることは 5 回まで。超えたら話者に渡す (回数は見積もりで、確かめていない) */
const FROM_ROUNDS = 2
const CRITERIA_ROUNDS = 5
const hashOf = (text: string) => createHash('sha1').update(text).digest('hex').slice(0, 12)

/** インタビューから書いた記事を、公開の準備に進めない理由。いまの原稿で判定を通っていれば null */
export function unjudged(work: Work): string | null {
  const text = (work.note?.slug && readText(draftFile(work.note.slug))) || ''
  const j = work.judge
  if (!j || j.hash !== hashOf(text)) return 'いまの原稿はまだ判定していません。「判定する」を押してください'
  // 自動で直す回数を使い切ったら、残った指摘を見たうえで話者が出すと決められる
  if (!j.fromOk && j.rounds < FROM_ROUNDS) return `材料を指せない段落があります: ${(j.failed ?? []).slice(0, 3).join(' / ')}`
  if (j.fromOk && !j.criteriaOk && j.rounds < CRITERIA_ROUNDS) return `守ることの判定が終わっていないか、「いいえ」が残っています: ${(j.failed ?? []).slice(0, 3).join(' / ')}`
  return null
}

export function refuseAction(w: Work, action: string, busy: boolean, p: Proposals): string | null {
  const BUSY_OK = new Set(['send-held', 'drop-held', 'drop', 'no-trailer', 'set-series'])
  if (busy && !BUSY_OK.has(action)) return 'Claude かサーバが作業中です。終わってから押してください'
  if (w.dropped) return 'やめた作品です。話すと再開します'
  const shipped = isOut(w)
  const note = w.kind === 'note'
  const talk = w.kind === 'talk'
  const need: Record<string, () => boolean> = {
    review: () => !shipped,
    'choose-title': () => note && w.step === 'publish',
    'choose-tags': () => note && w.step === 'publish',
    'choose-slug': () => note && w.step === 'publish' && !w.revising,
    'choose-motif': () => note && w.step === 'publish',
    'ship-note': () => note && w.step === 'publish' && !w.shipped,
    'note-updated': () => note && !!w.revising,
    record: () => !!w.shipped && !w.recorded,
    push: () => !!w.shipped,
    revise: () => note && shipped,
    'cancel-revise': () => note && !!w.revising,
    'set-date': () => talk && !w.shipped,
    'set-scope': () => talk && !(w.shipped?.by === 'site'),
    deploy: () => talk && w.decided.scope === 'public' && w.step === 'present' && (!w.shipped || !!w.reworking),
    'allow-parts': () => talk && !shipped,
    'accept-look': () => talk && !shipped && (w.step === 'slides' || w.step === 'present'),
    'trash-file': () => !!p.trash?.length,
    'keep-file': () => !!p.trash?.length,
    'step-back': () => !shipped && w.step !== STEPS[w.kind][0],
    'back-to-interview': () => note && !shipped && !w.revising && (w.step === 'decide' || w.step === 'draft'),
    judge: () => note && w.step === 'draft' && !w.revising && !!w.decided.interview,
    rework: () => talk && !!w.shipped && !w.reworking,
    export: () => talk,
    'set-series': () => w.kind !== 'trailer',
    'no-trailer': () => note || talk,
    posted: () => w.kind === 'trailer' && w.step === 'deliver' && !w.shipped,
    'revise-plot': () => !!p.plotFix && !shipped && !!w.decided.plot,
    'skip-plot-fix': () => !!p.plotFix,
    'take-back': () => !!p.back?.length && !!w.from,
    'skip-back': () => !!p.back?.length,
    'add-prevent': () => true,
    'skip-prevent': () => !!p.prevent,
  }
  const ok = need[action]
  if (ok && !ok()) return `いまの状態では「${action}」はできません`
  return null
}

// ---------------------------------------------------------------- 決めるのに要る欄

const filled = (v: unknown) => typeof v === 'string' && !!v.trim()
const lack = (pairs: [string, unknown][]) => {
  const miss = pairs.filter(([, v]) => !filled(v)).map(([k]) => k)
  if (miss.length) throw invalid(`まだ決められません。足りない欄: ${miss.join('・')}`)
}

function needGenan(g?: Genan): Genan {
  lack([['見方', g?.view]])
  const stories = (g!.stories ?? []).filter((s) => filled(s.text))
  if (!stories.length) throw invalid('まだ決められません。見方を支える話が 1 つ要ります')
  return { ...g!, view: g!.view.trim(), stories }
}

function needPlot(p?: Plot): Plot {
  lack([['届けたい人', p?.reader?.who], ['問い', p?.question], ['はじまり', p?.opening], ['動くところ (前)', p?.move?.before], ['動くところ (あったこと)', p?.move?.event], ['動くところ (後)', p?.move?.after], ['終わり', p?.ending]])
  if ((p!.path ?? []).filter(filled).length > 3) throw invalid('通り道は 3 つまでにしてください')
  return { ...p!, path: (p!.path ?? []).filter(filled) }
}

/** 守ること 5 つと、何の記事か (核) 1 つ。画面で話者が選んだ値 */
function needCriteria(list: unknown, core: unknown): { criteria: Criterion[]; core: string } {
  const criteria = (Array.isArray(list) ? list : []).map((c: any) => ({ text: String(c?.text ?? '').trim(), check: String(c?.check ?? '').trim() })).filter((c) => c.text && c.check)
  if (criteria.length !== CRITERIA_COUNT) throw invalid(`守ることを ${CRITERIA_COUNT} つ選んでください (いま ${criteria.length} つ)`)
  const text = String(core ?? '').trim()
  if (!text) throw invalid('何の記事かを 1 つ選んでください')
  return { criteria, core: text }
}

function needTrailer(t?: Trailer): Trailer {
  lack([['連れていく先', t?.to], ['次にしてほしいこと', t?.action], ['見せる事実', t?.fact], ['残す問い', t?.leave], ['流す文', t?.text]])
  return t!
}

/** サーバの中の作業が失敗したときの文 */
const FAILURE: Record<string, string> = {
  'note から取り込んでいます': '取り込めませんでした',
  '変更を記録しています': '記録できませんでした',
  'GitHub に送っています': 'GitHub に送れませんでした',
  'サイトを組み立てています': 'サイトに出せませんでした',
  '1 つの HTML と PDF に書き出しています': '書き出せませんでした',
}

const firstLine = (t?: string) => t?.split('\n').find((l) => l.trim())?.slice(0, 40)

/** 発表の題。トークの題か、フォルダの名前 (YYYY_MM_DD_タグ_演題) の演題 */
function talkTitle(work: Work): string {
  const site = siteTalkOf(work)
  if (site?.info.title) return site.info.title
  return work.talk?.dir?.split('_').slice(4).join(' ') ?? ''
}

/** 題が決まるまでの仮の題。プロットの問い・見方・最初に話した文の順に探す */
function provisionalTitle(w: Work) {
  const said = firstLine(readChat(w.id).find((c) => c.role === 'you')?.text)
  const line = w.decided.plot?.question || w.decided.genan?.view || said || '無題'
  return line.length > 40 ? `${line.slice(0, 40)}…` : line
}

const draftTitle = (w: Work) => String(parseDraft((w.note?.slug && readText(draftFile(w.note.slug))) || '').meta.title ?? '').replace(/^無題$/, '')
const titleOf = (w: Work): string => w.title || (w.kind === 'talk' ? talkTitle(w) : w.kind === 'note' ? draftTitle(w) : '') || provisionalTitle(w)

/** 予告編に渡す本編の中身。公開していればその本文、まだなら原稿か絵コンテ */
function bodyOf(w: Work): string {
  const url = w.kind === 'note' ? w.note?.url : w.shipped?.by === 'site' && siteTalkOf(w) ? `https://slides.y-kaz.com/${siteTalkOf(w)!.info.slug}/` : w.decided.event?.url
  const dir = talkDirOf(w)
  const text = w.kind === 'note' ? ((w.shipped?.ref && readText(join(places.archive, w.shipped.ref, 'index.md'))) || (w.note?.slug && readText(draftFile(w.note.slug))) || '') : (dir && readText(boardFile(dir))) || ''
  return `# ${KIND_LABEL[w.kind]}「${titleOf(w)}」\n\n- URL: ${url || '(まだ無い)'}\n- 状態: ${w.shipped ? '公開した' : w.kind === 'talk' ? 'これから登壇する' : 'まだ公開していない'}\n\n${text}\n`
}

/** 防ぎたいことのファイルだけを記録する。main 以外のブランチや、git が無いときは記録せずに残す */
export function commitDesign(message: string) {
  try {
    const git = (...a: string[]) => execFileSync('git', a, { cwd: gitRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim()
    if (git('rev-parse', '--abbrev-ref', 'HEAD') !== 'main') return
    git('commit', '-m', message, '--', join(places.design, 'prevent.yaml'))
  } catch {}
}

function sanitizeDir(name: string) {
  return name.replace(/[\/\\:*?"<>|]/g, '_').replace(/\s+/g, '_').slice(0, 80)
}

/** 絵コンテのステップに進むとき、トークのフォルダを作り、それまでに貼った画像を写す */
function prepareTalkDir(work: Work) {
  const dir = talkDirOf(work)
  if (!dir) return
  mkdirSync(join(dir, 'assets'), { recursive: true })
  const files = filesDir(work.id)
  // 取ったページの本文 (他サイトの文章) は、公開リポジトリにもなるトークの assets/ に写さない
  if (existsSync(files)) for (const f of readdirSync(files)) if (!WEB_TEXT.test(f) && !existsSync(join(dir, 'assets', f))) copyFileSync(join(files, f), join(dir, 'assets', f))
}

/** 発表の表紙。サイトの開発サーバが撮る og.png */
function talkCover(w: Work): string | undefined {
  const t = w.kind === 'talk' ? siteTalkOf(w) : null
  try {
    return t ? `${theSite().url}/${t.info.slug}/og.png` : undefined
  } catch {
    return undefined
  }
}

function archiveByKey(key: string) {
  return listArchives().find((a) => a.url?.endsWith(`/n/${key}`)) ?? null
}

/** 公開した原稿のフォルダを、作品の made/ に移す (制作の記録。正はアーカイブ) */
function moveToMade(work: Work) {
  const slug = work.note?.slug
  if (!slug || !existsSync(noteDir(slug))) return
  const made = madeDir(work.id)
  if (existsSync(made)) renameSync(made, `${made}-${Date.now()}`)
  renameSync(noteDir(slug), made)
}

/** GitHub にまだ送っていないコミットの数。上流が無いときは 0 */
function unpushedCount(): number {
  try {
    return Number(execFileSync('git', ['rev-list', '--count', '@{u}..HEAD'], { cwd: gitRoot, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim()) || 0
  } catch {
    return 0
  }
}

/** 記録の対象のパス (リポジトリからの相対)。この作品が変えたファイルと、公開のトークのフォルダだけ */
function recordPaths(work: Work): string[] {
  const paths = [...(work.touched ?? [])]
  // 記録の対象を持つ前に出した記事は、取り込みで必ず変わるファイルを補う
  if (!paths.length && work.kind === 'note' && work.shipped?.ref && !work.recorded) paths.push(`articles/note/${work.shipped.ref}`, 'articles/note/slugs.json', 'articles/note/README.md')
  const talk = talkDirOf(work)
  if (talk && talk.startsWith(join(repoRoot, 'talks') + '/')) paths.push(talk.slice(repoRoot.length + 1))
  return paths.length ? paths : ['__nothing__']
}

const touch = (w: Work, ...paths: string[]) => (w.touched = [...new Set([...(w.touched ?? []), ...paths])])

/** git の変わったファイル。paths の下だけ */
export function gitChanges(paths: string[]): FileChange[] {
  try {
    // -z で受ける。-z が無いと、日本語を含むパスが "talks/2026_..\350.." のように引用符と 8 進数で返り、
    // そのまま git add に渡すと pathspec が一致しない。-z では名前の変更 (R/C) の後ろに元の名前が 1 つ続くので読み飛ばす
    const out = execFileSync('git', ['status', '--porcelain', '-z', '--untracked-files=all', '--', ...paths], { cwd: gitRoot, encoding: 'utf8' }) as string
    const fields = out.split('\0').filter(Boolean)
    const changes: FileChange[] = []
    for (let i = 0; i < fields.length; i++) {
      const status = fields[i].slice(0, 2)
      changes.push({ status: status.trim(), path: fields[i].slice(3) })
      if (/[RC]/.test(status)) i++
    }
    return changes
  } catch {
    return []
  }
}

// ---------------------------------------------------------------- ネタ

export function listNeta(): Neta[] {
  if (!existsSync(places.neta)) return []
  return readdirSync(places.neta)
    .filter((f) => f.endsWith('.md'))
    .map((file) => {
      const text = readFileSync(join(places.neta, file), 'utf8')
      const fm = text.match(/^---\n([\s\S]*?)\n---\n?/)
      let meta: any = {}
      try {
        meta = fm ? (YAML.parse(fm[1]) ?? {}) : {}
      } catch {}
      const body = fm ? text.slice(fm[0].length) : text
      const title = body.match(/^#\s+(.+)$/m)?.[1] ?? body.split('\n').find((l) => l.trim())?.slice(0, 40) ?? file
      return { file, title, text: body.trim(), at: file.slice(0, 10).match(/^\d{4}-\d{2}-\d{2}$/) ? file.slice(0, 10) : statSync(join(places.neta, file)).mtime.toISOString().slice(0, 10), workId: meta.work }
    })
    .filter((n) => !n.workId)
    .sort((a, b) => b.at.localeCompare(a.at))
}

export function addNeta(text: string): string {
  if (!text.trim()) throw invalid('ネタを入れてください')
  mkdirSync(places.neta, { recursive: true })
  const head = text.trim().split('\n')[0].slice(0, 40)
  const file = `${today()}-${Math.random().toString(36).slice(2, 6)}.md`
  writeFileSync(join(places.neta, file), `# ${head}\n\n${text.trim()}\n`)
  return file
}

function markNeta(file: string, workId: string) {
  const path = join(places.neta, basename(file))
  const text = readText(path)
  if (text === null) return
  const fm = text.match(/^---\n([\s\S]*?)\n---\n?/)
  let meta: any = {}
  try {
    meta = fm ? (YAML.parse(fm[1]) ?? {}) : {}
  } catch {}
  meta.work = workId
  writeFileSync(path, `---\n${yamlText(meta)}---\n${fm ? text.slice(fm[0].length) : text}`)
}

export function trashNeta(file: string) {
  const path = join(places.neta, basename(file))
  if (!existsSync(path)) throw invalid('そのネタはありません')
  mkdirSync(places.trash, { recursive: true })
  renameSync(path, join(places.trash, `${new Date().toISOString().replace(/[:.]/g, '-')}-neta-${basename(file)}`))
}

export const readNeta = (file: string) => readText(join(places.neta, basename(file))) ?? ''
export { workFile, isWork, PRIVATE }

/** studio の中で始めた本編か。原案から作ったもの・インタビューから始めた記事・原案を挟まずに始めた発表 (プロットの段で外に出さない範囲を聞いている)。過去の記事への追記は入らない */
export const startedHere = (w: Work) => !!w.from || !!w.interviewSince || Array.isArray(w.decided.ng)

/**
 * 発表の絵コンテと画面に、外に出さないと決めた言い方が残っていれば止める。
 * プロットの段でしか見ていなかったので、絵コンテやノートで話した記録から写すと、そのままサイトに出せた
 */
function needNoNg(w: Work) {
  const dir = talkDirOf(w)
  if (!dir || !ngOfWork(w).length) return
  const scenes = join(dir, 'scenes')
  const files = [join(dir, 'storyboard.md'), join(dir, 'talk.tsx'), ...(existsSync(scenes) ? readdirSync(scenes).filter((f) => /\.(tsx|ts|md)$/.test(f)).map((f) => join(scenes, f)) : [])]
  const left = ngWords(w, files.map((f) => readText(f) ?? '').join('\n'))
  if (left.length) throw invalid(`外に出さないと決めた言い方が、絵コンテかスライドに残っています (${left.map((x) => `「${x}」`).join('・')})。直してから進めてください`)
}
