// 状態 × イベントの表と、Claude に渡す権限を固定するテスト。偽物の claude で動かす
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { after, before, test } from 'node:test'

const root = mkdtempSync(join(tmpdir(), 'studio-test-'))
const log = join(root, 'claude.log')
process.env.HOKUCHI_PRIVATE = join(root, 'private')
process.env.HOKUCHI_CLAUDE_BIN = join(import.meta.dirname, 'fake-claude.mjs')
process.env.FAKE_LOG = log
process.env.HOKUCHI_ARCHIVE = join(root, 'archive')
process.env.HOKUCHI_TALKS = join(root, 'talks')
process.env.HOKUCHI_GIT_ROOT = join(root, 'repo')
// 時間切れを試すため、出力が 3 秒途切れたら止まったとみなす
process.env.HOKUCHI_STALL_LIMIT_MS = '3000'
process.env.HOKUCHI_SITE_BUILD = join(import.meta.dirname, 'fake-build.mjs')
process.env.HOKUCHI_WRANGLER = join(import.meta.dirname, 'fake-wrangler.mjs')
process.env.FAKE_WRANGLER_LOG = join(root, 'wrangler.log')
// 出したあとに開く公開の URL。どの道でも 200 を返す
const slides = (await import('node:http')).createServer((_, res) => res.end('ok')).listen(0)
await new Promise((r) => slides.once('listening', r))
process.env.HOKUCHI_SLIDES_URL = `http://127.0.0.1:${(slides.address() as { port: number }).port}`
slides.unref()
process.env.HOKUCHI_NOTES_CLI = join(import.meta.dirname, 'fake-sync.mjs')
process.env.HOKUCHI_AGY_BIN = join(import.meta.dirname, 'fake-agy.mjs')
process.env.HOKUCHI_DESIGN = join(root, 'design')
cpSync(join(import.meta.dirname, '../../../design'), join(root, 'design'), { recursive: true })
mkdirSync(join(root, 'archive'), { recursive: true })
writeFileSync(join(root, 'archive', 'slugs.json'), '{}')
mkdirSync(join(root, 'private', 'works'), { recursive: true })

const { Studio, addNeta, listNeta, trashNeta, refuseAction, unjudged } = await import('../server/flow/service.ts')
const { changedSince, saveStamps } = await import('../server/store/stamps.ts')
const { claudeArgs } = await import('../server/claude/runner.ts')
const { systemPrompt, writableOf, readDenyOf } = await import('../server/claude/context.ts')
const { turnOf, choresOf, askOf, ADVANCES } = await import('../server/flow/steps.ts')
const { readWork, readChat, readProposals, appendRun, workFile, updateWork, writeProposals, keepFirstDraft } = await import('../server/store/works.ts')
const { writeInterview, readInterview } = await import('../server/store/interview.ts')
const { TABLE, STATES, EVENTS, refusal, stateOf } = await import('../shared/flow.ts')
const { readDesign, addPrevent, editPrevent } = await import('../server/store/design.ts')
const { saveSeries } = await import('../server/store/series.ts')
const { ngWords, unknownNumbers, unsaidVoice, sourcesOf } = await import('../server/flow/review.ts')
const { createWork, appendMaterial, materialFile, readReview, writeReview } = await import('../server/store/works.ts')
const { PRIVATE } = await import('../server/infra/config.ts')

let studio: InstanceType<typeof Studio>
before(() => {
  studio = new Studio(() => {})
})
after(async () => {
  await studio.conductor.stopAll()
})

/** Claude の番でなくなるまで待つ (レビューも含む) */
async function idle(id: string, ms = 8000) {
  const end = Date.now() + ms
  while (['making', 'checking'].includes(studio.state(readWork(id).work))) {
    if (Date.now() > end) throw new Error('Claude の番のまま終わりませんでした')
    await new Promise((r) => setTimeout(r, 50))
  }
}

const PLOT = { reader: { who: 'AI でスライドを作ってみた人', knows: '画像生成', stuck: '細かな直し' }, question: 'なぜ作り直し始めたのか', opening: '良いツールだった。でも新しさが無かった', move: { before: '既存のツールを作った', event: '劣化版に見えた', after: '準備から考え直した' }, ending: '出発点が AI の前のままだったから', path: ['ロゴがずれた'] }

/** 前に作った原案と同じ作品。画面からは原案を作らないので、原案から作る流れを試すときだけ使う */
const startGenan = (text: string, files: { name: string; data: string }[] = [], seed?: string) => studio.start(text, files, seed, 'genan')

/** 決まった原案 */
async function genan(text = '7月にツールを作って、10月に作り直した') {
  const id = startGenan(text)
  await idle(id)
  await studio.press(id, 'decide-genan')
  return id
}

/** 原案から作った記事か発表 (プロットの案が出たところ) */
async function made(kind: 'note' | 'talk', text = '') {
  const id = studio.make(await genan(), kind, text)
  await idle(id)
  return id
}

/** 聞き終えたインタビュー。軽い体験記で、山場 1 つの必須の欄が閉じている */
const IV = {
  type: '体験記' as const,
  weight: '軽い' as const,
  span: { from: '2026 年', to: '2026 年', quote: 'ツールを作って' },
  ng: { items: [], quote: '作り直した' },
  timeline: [{ id: 'e1', when: '2026-07', what: 'ツールを作った', quote: 'ツールを作って' }],
  gaps: [],
  scenes: [{ id: 'c1', event: 'e1', slots: { happened: { text: '作った', quote: 'ツールを作って' }, proof: { unknown: true as const, quote: 'ツールを作って' }, after: { text: '作り直した', quote: '作り直した' }, thought: { text: '作り直した', quote: '作り直した' } } }],
  article: {},
  closed: { unknown: true as const, quote: '作り直した' },
}
const CRIT = Array.from({ length: 5 }, (_, i) => ({ text: `守ること ${i + 1}`, check: `判定の問い ${i + 1}` }))

/** 記事を、インタビューを聞き終えた状態から「決める」を経て、原稿の段まで進める */
async function drafted(id: string) {
  writeInterview(join(PRIVATE, 'works', id), IV)
  await studio.press(id, 'decide-interview')
  await idle(id)
  await studio.press(id, 'decide-criteria', { decided: { criteria: CRIT, core: '何の記事か' } })
  await idle(id)
  return id
}

test('Claude には、作品の置き場だけを書ける権限と、話者の設定を読まない引数を渡す', () => {
  const args = claudeArgs({ prompt: 'x', sessionId: null, system: 's', writable: ['/p/works/a/proposals.yaml', '/p/notes/a/'], denyWrite: ['/p/notes/a/outline.yaml'] }, 'sess', '/tmp/system.md')
  const at = (k: string) => args[args.indexOf(k) + 1]
  assert.ok(!args.includes('x'), '頼みは引数に入れない (長い材料で引数の上限を超えるため、標準入力で渡す)')
  assert.equal(at('--append-system-prompt-file'), '/tmp/system.md')
  assert.equal(at('--setting-sources'), 'project')
  assert.equal(at('--permission-mode'), 'dontAsk')
  const allowed = args.slice(args.indexOf('--allowedTools') + 1, args.indexOf('--disallowedTools'))
  assert.ok(allowed.includes('Edit(//p/works/a/proposals.yaml)'))
  assert.ok(allowed.includes('Edit(//p/notes/a/**)'))
  assert.ok(!allowed.some((a) => a.startsWith('Write(')), 'Write(...) の規則は照合されないので使わない')
  assert.ok(!allowed.some((a) => a === 'Edit' || a === 'Write' || a === 'Bash'), '書き込みと Bash を丸ごと許していない')
  assert.ok(!allowed.some((a) => /git|deploy|wrangler/.test(a)))
  const denied = args.slice(args.indexOf('--disallowedTools') + 1, args.indexOf('--append-system-prompt-file'))
  assert.ok(denied.includes('Edit(//p/notes/a/outline.yaml)'))
  assert.ok(denied.some((d) => d.includes('git commit')) && denied.some((d) => d.includes('deploy')))
  assert.equal(at('--session-id'), 'sess')
})

test('確定した値 (work.yaml) と材料は、Claude が書ける場所に入らない', () => {
  const work: any = { id: '2026-01-01-aaaa', kind: 'note', note: { slug: 'x' }, decided: {}, step: 'draft' }
  const { allow, deny } = writableOf(work, 'draft')
  assert.ok(allow.every((p) => !p.endsWith('work.yaml') && !p.endsWith('material.md')))
  assert.equal(deny.length, 0)
})

test('話して始めると原案になり、話した文と画像が材料と会話に入り、Claude の返事のあとは話者の番になる', async () => {
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='
  const id = startGenan('音声入力を再開した話を書きたい', [{ name: 'a.png', data: png }])
  assert.equal(studio.view(id).turn, 'claude')
  await idle(id)
  const v = studio.view(id)
  assert.equal(v.work.kind, 'genan')
  assert.equal(v.state, 'reading')
  assert.equal(v.ask, '候補を選ぶ')
  assert.ok(v.proposals.genan?.view)
  assert.deepEqual(v.chat.map((c) => c.role), ['you', 'claude'])
  assert.ok(readFileSync(join(PRIVATE, 'works', id, 'material.md'), 'utf8').includes('音声入力を再開した話'))
  const call = JSON.parse(readFileSync(log, 'utf8').trim().split('\n').at(-1)!)
  assert.equal(call.cwd, join(import.meta.dirname, '../../..'), 'リポジトリで起こす (スキルを読ませる)')
  assert.ok(call.system.includes('音声入力を再開した話'), '材料を全文で渡す')
})

test('表: すべてのマスに、行き先か、起きない理由がある。話者の番からは、話者が出られる', () => {
  const states = Object.keys(STATES) as (keyof typeof STATES)[]
  for (const ev of Object.keys(EVENTS) as (keyof typeof EVENTS)[])
    for (const st of states) {
      const cell = TABLE[ev]?.[st]
      assert.ok(cell, `${ev} × ${st} のマスが無い`)
      if ('never' in cell) assert.ok(cell.never.length > 3)
      else assert.ok(cell.to.length && (cell.to.length === 1 || cell.when), `${ev} × ${st}: 行き先が分かれるなら条件を書く`)
    }
  for (const st of states.filter((s) => STATES[s].turn === 'you')) assert.ok((Object.keys(EVENTS) as (keyof typeof EVENTS)[]).some((e) => EVENTS[e].by === 'you' && !refusal(st, e)))
  for (const st of states.filter((s) => STATES[s].turn === 'ai')) assert.ok(!refusal(st, 'failed') && !refusal(st, 'stop'), `${st} は失敗と中止を受ける`)
})

test('表: 話者が起こすイベントを、原案・発表のプロット・記事の原稿・予告編の全部のマスで起こし、表の行き先になるか、表の理由で断るかを確かめる', async () => {
  const T = { to: '記事', action: '読む', fact: '事実', leave: '問い', form: 'x' as const, text: '文' }
  const src = await genan()
  const shippedNote = studio.make(src, 'note')
  await idle(shippedNote)
  const out = (id: string) => updateWork(id, (w) => {
    w.shipped = { at: '2026-12-10T00:00:00Z', by: w.kind === 'trailer' ? 'posted' : 'note' }
    w.recorded = true
  })
  out(shippedNote)
  const flows: Record<string, { open: () => Promise<string>; decide: [string, unknown]; wait: (id: string) => void }> = {
    原案: { open: async () => startGenan('まとめて'), decide: ['decide-genan', {}], wait: (id) => writeProposals(id, (p) => (p.genan = { view: '#待つ', stories: [{ text: 'x' }] })) },
    プロット: { open: async () => studio.make(src, 'talk'), decide: ['decide-plot', { decided: { plot: PLOT, scope: 'internal' } }], wait: (id) => writeProposals(id, (p) => (p.plots = [{ ...PLOT, question: '#待つ' }])) },
    原稿: {
      open: async () => {
        const id = studio.make(src, 'note')
        await idle(id)
        return drafted(id)
      },
      decide: ['to-publish', {}],
      wait: (id) => writeFileSync(join(PRIVATE, 'notes', readWork(id).work.note!.slug, 'index.md'), '---\ntitle: x\n---\n\n#待つ\n'),
    },
    予告編: { open: async () => studio.make(shippedNote, 'trailer'), decide: ['decide-trailer', { decided: { trailer: T } }], wait: (id) => writeProposals(id, (p) => (p.trailers = [{ ...T, text: '#待つ' }])) },
  }
  for (const [name, flow] of Object.entries(flows)) {
    const read = async () => {
      const id = await flow.open()
      await idle(id)
      return id
    }
    const into: Record<string, () => Promise<string>> = {
      reading: read,
      making: async () => {
        const id = await read()
        studio.say(id, { text: '#待つ' })
        return id
      },
      checking: async () => {
        const id = await read()
        flow.wait(id)
        await studio.press(id, 'review', { by: 'fable' })
        return id
      },
      choosing: async () => {
        const id = await read()
        writeReview(id, { by: 'fable', at: 'x', step: readWork(id).work.step, findings: [{ id: 'f1', rule: '見方', problem: '一般論' }] })
        return id
      },
      decided: async () => {
        const id = await read()
        if (name === '原案') await studio.press(id, 'decide-genan')
        else out(id)
        return id
      },
      dropped: async () => {
        const id = await read()
        await studio.press(id, 'drop')
        return id
      },
    }
    const fire: Record<string, (id: string) => unknown> = {
      talk: (id) => studio.say(id, { text: '話を足す' }),
      review: (id) => studio.press(id, 'review', { by: 'fable' }),
      chose: (id) => studio.press(id, 'choose-findings', { take: ['f1'] }),
      decide: (id) => studio.press(id, ...flow.decide),
      stop: (id) => studio.stop(id),
      drop: (id) => studio.press(id, 'drop'),
    }
    for (const [st, make] of Object.entries(into))
      for (const [ev, go] of Object.entries(fire)) {
        const id = await make()
        const at = `${name}: ${ev} × ${st}`
        const now = () => studio.state(readWork(id).work)
        assert.equal(now(), st, at)
        const cell = TABLE[ev as 'talk'][st as 'reading']
        // 出したものは、表の when のとおり「見てもらう」と「やめる」を断る。決める操作は、もう画面にもサーバにも無い
        const gone = st === 'decided' && name !== '原案' && ['review', 'drop', 'decide'].includes(ev)
        if (gone) await assert.rejects(async () => go(id), at)
        else if ('never' in cell) await assert.rejects(async () => go(id), (e: Error) => e.message === cell.never, at)
        else {
          await go(id)
          // 止めるときだけ、プロセスが終わるのを待つ。ほかは押した直後の状態を見る (待つと、次の状態に進んでから見てしまう)
          const end = Date.now() + (ev === 'stop' ? 8000 : 0)
          while (!cell.to.includes(now()) && Date.now() < end) await new Promise((r) => setTimeout(r, 20))
          assert.ok(cell.to.includes(now()), `${at} → ${now()}`)
        }
        if (['making', 'checking'].includes(now())) studio.stop(id)
        await idle(id, 15000)
      }
  }
})

test('原案は、見方と支える話がそろわないと決められない。話を足すと開き直り、前に決めた中身は残る', async () => {
  const id = startGenan('まとめて')
  await idle(id)
  await assert.rejects(studio.press(id, 'decide-genan', { decided: { genan: { view: '', stories: [] } } }), /見方/)
  await assert.rejects(studio.press(id, 'decide-genan', { decided: { genan: { view: '見方', stories: [] } } }), /支える話/)
  await studio.press(id, 'decide-genan')
  assert.equal(studio.view(id).state, 'decided')
  assert.equal(studio.view(id).turn, 'shipped', 'やることには並ばない')
  const before = readWork(id).work.decided.genan
  studio.say(id, { text: 'そのあと起きたこと' })
  await idle(id)
  assert.equal(studio.view(id).state, 'reading')
  assert.deepEqual(readWork(id).work.decided.genan, before)
})

test('原案から記事と発表を作れる。始めたときの写しを持ち、あとで原案が変わっても変わらず、新しくなったことだけを知らせる', async () => {
  const src = await genan()
  const note = studio.make(src, 'note')
  await idle(note)
  const talk = studio.make(src, 'talk', 'BuriKaigi で 20 分話す')
  await idle(talk)
  assert.equal(readWork(note).work.from, src)
  assert.ok(readFileSync(join(PRIVATE, 'works', note, 'genan.md'), 'utf8').includes('7月にツールを作って'))
  assert.deepEqual(studio.view(src).family.map((f) => [f.kind, f.rel]).sort(), [['note', 'made'], ['talk', 'made']])
  assert.equal(studio.view(note).genanNewer, false)
  const copy = readWork(note).work.decided.genan
  studio.say(src, { text: '新しい話' })
  await idle(src)
  await studio.press(src, 'decide-genan', { decided: { genan: { view: '変わった見方', stories: [{ text: '新しい話' }] } } })
  assert.deepEqual(readWork(note).work.decided.genan, copy)
  assert.equal(studio.view(note).genanNewer, true)
  await assert.rejects(studio.press(src, 'drop'), /出どころ/, '作ったものがある原案はやめられない')
})

test('記事の書き手には、集めた材料・守ること・核と、話した記録を渡す。会話の記録・ほかの作品・同じ原案の絵コンテは読ませない', async () => {
  const id = await drafted(await made('note', 'インタビューで答えたこと'))
  const w = readWork(id).work
  const sys = systemPrompt(w, 'draft', true)
  assert.ok(sys.includes('## 集めた材料') && sys.includes('ツールを作った'), '集めた材料を渡す')
  assert.ok(sys.includes('守ること 1') && sys.includes('何の記事か'), '守ることと核を渡す')
  assert.ok(sys.includes('7月にツールを作って、10月に作り直した'), '話した記録を渡す (カードに縮めて中身を落とさないため)')
  assert.ok(sys.includes('インタビューで答えたこと'))
  assert.ok(sys.includes('from.yaml'), '段落ごとの材料を書かせる')
  const deny = readDenyOf(w, 'draft')
  for (const f of ['chat.jsonl', 'work.yaml', 'runs.jsonl']) assert.ok(deny.includes(join(PRIVATE, 'works', id, f)), f)
  for (const f of ['material.md', 'genan.md']) assert.ok(!deny.includes(join(PRIVATE, 'works', id, f)), `${f} は読める`)
  assert.ok(deny.includes(join(PRIVATE, 'works', w.from!) + '/'), '元の原案の作品')
  const sib = studio.make(w.from!, 'talk')
  await idle(sib)
  await studio.press(sib, 'decide-plot', { decided: { plot: PLOT, scope: 'internal' }, talkDir: '2026_12_29_y_同じ原案' })
  await idle(sib)
  assert.ok(readDenyOf(w, 'draft').includes(join(PRIVATE, 'talks', '2026_12_29_y_同じ原案') + '/'))
  // 絵コンテには全部渡す
  const talk = await made('talk')
  await studio.press(talk, 'decide-plot', { decided: { plot: PLOT, scope: 'internal' }, talkDir: '2026_12_30_x_試す' })
  await idle(talk)
  const t = systemPrompt(readWork(talk).work, 'storyboard', true)
  assert.ok(t.includes('7月にツールを作って') && t.includes(PLOT.question))
  assert.ok(existsSync(join(PRIVATE, 'talks', '2026_12_30_x_試す', 'assets')))
})

test('定義と 5 つの条件は、プロットの頼みとレビュー役が同じファイルから読む', async () => {
  const id = await made('talk')
  const c = readDesign().conditions
  assert.equal(c.length, 5)
  const sys = systemPrompt(readWork(id).work, 'plot', true)
  for (const x of c) assert.ok(sys.includes(x.check))
  await studio.press(id, 'review', { by: 'fable' })
  await idle(id)
  const call = readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((l) => l.stdin).at(-1)
  for (const x of c) assert.ok(call.stdin.includes(x.check))
  assert.equal(call.args[call.args.indexOf('--model') + 1], 'claude-fable-5-2')
})

test('指摘は採るか見送るかを話者が選ぶ。採ったものだけを新しいセッションで直し、本文に無い引用は出さない', async () => {
  const id = await drafted(await made('note'))
  const session = readWork(id).work.sessions?.draft
  await studio.press(id, 'review', { by: 'gemini' })
  assert.equal(studio.view(id).state, 'checking')
  assert.equal(studio.view(id).turn, 'claude')
  await idle(id)
  const v = studio.view(id)
  assert.equal(v.state, 'choosing')
  assert.equal(v.review?.findings.length, 2)
  assert.equal(v.review?.findings[0].quote, '本文を書いた')
  assert.equal(v.review?.findings[1].quote, undefined, '本文に無い引用は出さない')
  await assert.rejects(studio.press(id, 'to-publish'), /先に出た指摘/)
  await studio.press(id, 'choose-findings', { take: ['f1'] })
  await idle(id)
  assert.equal(readReview(id), null)
  // 直したあと、守ることの判定も走るので、会話の頼みのうち最後のものを見る
  const call = readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((l) => l.prompt).at(-1)
  assert.ok(call.prompt.includes('言い回しが硬い') && !call.prompt.includes('無い文への指摘'))
  assert.notEqual(readWork(id).work.sessions?.draft, session)
  assert.match(readFileSync(join(PRIVATE, 'works', id, 'reviews.jsonl'), 'utf8'), /"taken":\["f1"\]/)
})

test('確かめている間に止めると、あとから届いた答えは捨てる。失敗したら理由を出して話者の番に戻す', async () => {
  const id = startGenan('x')
  await idle(id)
  writeProposals(id, (p) => (p.genan = { view: '#待つ', stories: [{ text: 'x' }] }))
  await studio.press(id, 'review', { by: 'fable' })
  studio.stop(id)
  assert.equal(studio.view(id).state, 'reading')
  await new Promise((r) => setTimeout(r, 300))
  assert.equal(readReview(id), null)
  writeProposals(id, (p) => (p.genan = { view: '#失敗', stories: [{ text: 'x' }] }))
  await studio.press(id, 'review', { by: 'fable' })
  await idle(id)
  const last = readChat(id).at(-1)!
  assert.equal(last.tone, 'error')
  assert.equal(last.retry?.action, 'review')
  assert.equal(studio.view(id).state, 'reading')
})

test('話した記録とプロットに無い数字を、原稿の段落に出す', () => {
  const w = createWork('note')
  appendMaterial(w.id, 'plot', '重さは２４０gで、1,000円だった。https://example.com/999')
  assert.deepEqual(unknownNumbers(w, '240gの台を 1000円で買い、30分使った。![図](assets/20260101.png)'), ['30'])
  // 記録の見出しの時刻は数えない (テストを動かした時刻の分が 30 でも落ちない)
  writeFileSync(materialFile(w.id), readFileSync(materialFile(w.id), 'utf8') + '\n## 2026-12-10 09:30（プロット）\n')
  assert.deepEqual(unknownNumbers(w, '30分使った'), ['30'])
})

test('プロットの話者の言葉のうち、話した記録に無いものを出す', () => {
  const w = createWork('note')
  appendMaterial(w.id, 'plot', 'えーと、はじめて招待して頂いて、結構緊張して行ったんですよね。早めの忘年会の気分でした')
  w.decided.plot = { reader: { who: 'x' }, question: 'x', opening: 'x', move: { before: 'x', event: 'x', after: 'x' }, ending: 'x', voice: ['めんたーかいぎ: はじめて招待して頂いて緊張して行った', '狙い通り採択に繋がり嬉しく思っています'] }
  assert.deepEqual(unsaidVoice(w), ['狙い通り採択に繋がり嬉しく思っています'])
})

test('原案の ng に「〜: 〜」と書かれて YAML で対応表になっても、1 行の文字列として読む', async () => {
  const { ngOf } = await import('../shared/types.ts')
  const ng = ngOf({ ng: [{ 答えが出るまで伏せる: '同僚の名前' } as any, '『MOSH 2.0』'] })
  assert.deepEqual(ng, ['答えが出るまで伏せる: 同僚の名前', '『MOSH 2.0』'])
})

test('話者が画面で公開に切り替えた発表は、Claude の案が社内でも、プロットを決めたあと公開のまま', async () => {
  const id = await made('talk')
  writeProposals(id, (p) => {
    p.plots = [{ reader: { who: 'x' }, question: 'q', opening: 'o', move: { before: 'b', event: 'e', after: 'a' }, ending: 'e' }]
    p.scope = 'internal'
  })
  await studio.press(id, 'set-scope', { scope: 'public' })
  assert.equal(readProposals(id).proposals.scope, 'public')
  writeProposals(id, (p) => (p.scope = 'internal'))
  await studio.press(id, 'decide-plot', { decided: { plot: readProposals(id).proposals.plots![0] } })
  assert.equal(readWork(id).work.decided.scope, 'public')
})

test('外に出さないと決めた言い方が話者の言葉に残っているプロットは、決められない', async () => {
  const id = await made('talk')
  updateWork(id, (w) => (w.decided.genan = { view: 'x', stories: [], ng: ['『yatai』'] }))
  const plot = { reader: { who: 'x' }, question: 'q', opening: 'o', move: { before: 'b', event: 'e', after: 'a' }, ending: 'e', voice: ['yatai で働き方を変えた'] }
  await assert.rejects(studio.press(id, 'decide-plot', { decided: { plot } }), /yatai/)
  assert.equal(readWork(id).work.step, 'plot')
})

test('発表は原案を挟まずにプロットから始まり、外に出さない範囲を聞くまで絵コンテに進めない', async () => {
  const id = studio.start('BuriKaigi で 20 分、AI と作る発表の話をしたい', [], undefined, 'talk')
  await idle(id)
  const w = readWork(id).work
  assert.equal(w.kind, 'talk')
  assert.equal(w.step, 'plot')
  assert.equal(w.from, undefined)
  const sys = systemPrompt(w, 'plot', true)
  assert.ok(sys.includes('外に出さない範囲を、最初の返事で 1 回だけ聞く'))
  assert.ok(!sys.includes('下の原案'))
  await assert.rejects(studio.press(id, 'decide-plot', { decided: { plot: PLOT, scope: 'internal' }, talkDir: '2026_12_31_z_直接' }), /外に出さない範囲をまだ聞いていません/)
  writeProposals(id, (p) => (p.ng = ['『yatai』']))
  await assert.rejects(studio.press(id, 'decide-plot', { decided: { plot: { ...PLOT, voice: ['yatai で働き方を変えた'] }, scope: 'internal' }, talkDir: '2026_12_31_z_直接' }), /yatai/)
  await studio.press(id, 'decide-plot', { decided: { plot: PLOT, scope: 'internal' }, talkDir: '2026_12_31_z_直接' })
  const done = readWork(id).work
  assert.equal(done.step, 'storyboard')
  assert.deepEqual(done.decided.ng, ['『yatai』'])
  assert.equal(readProposals(id).proposals.ng, undefined)
  assert.ok(systemPrompt(done, 'storyboard', true).includes('『yatai』'))
  // 絵コンテとスライドに残っていても止める
  await idle(id)
  const board = join(PRIVATE, 'talks', '2026_12_31_z_直接', 'storyboard.md')
  writeFileSync(board, '# 演題\n\n## 章\n\n> yatai で働き方を変えました\n')
  await assert.rejects(studio.press(id, 'decide-storyboard'), /絵コンテかスライドに残っています/)
  writeFileSync(board, '# 演題\n\n## 章\n\n> チームで働き方を変えました\n')
  await studio.press(id, 'decide-storyboard')
  assert.equal(readWork(id).work.step, 'slides')
  await idle(id)
  // 公開の登壇が決まれば、予告編を作っていない本編としてホームに出る
  updateWork(id, (w) => {
    w.decided.scope = 'public'
    w.decided.event = { ...w.decided.event, date: '2999-01-01' }
  })
  assert.ok(studio.home().undelivered.some((u) => u.id === id))
})

test('外に出さない範囲は無いと答えれば、原案の無い発表も絵コンテに進める。原案から作った発表は聞かない', async () => {
  const id = studio.start('社内勉強会で 10 分', [], undefined, 'talk')
  await idle(id)
  await studio.press(id, 'decide-plot', { decided: { plot: PLOT, scope: 'internal', ng: [] }, talkDir: '2026_12_31_z_無い' })
  assert.deepEqual(readWork(id).work.decided.ng, [])
  const legacy = await made('talk')
  assert.ok(!systemPrompt(readWork(legacy).work, 'plot', true).includes('外に出さない範囲を、最初の返事で'))
  await studio.press(legacy, 'decide-plot', { decided: { plot: PLOT, scope: 'internal' }, talkDir: '2026_12_31_z_原案' })
  assert.equal(readWork(legacy).work.step, 'storyboard')
})

test('原案で外に出さないと決めた言い方が原稿に残っていると、公開の準備に進めない', async () => {
  const id = await made('note')
  updateWork(id, (w) => {
    w.step = 'draft'
    w.note = { slug: 'ng-gate' }
    w.decided.genan = { view: 'x', stories: [], ng: ['答えが出るまで伏せる: 『yatai』'] }
  })
  mkdirSync(join(root, 'private', 'notes', 'ng-gate'), { recursive: true })
  writeFileSync(join(root, 'private', 'notes', 'ng-gate', 'index.md'), '---\ntitle: t\n---\n\nyatai で仕事を進めています。\n')
  await assert.rejects(() => studio.press(id, 'to-publish'), /外に出さないと決めた言い方/)
})

test('インタビューから書く記事は、骨組みを書かずに本文を書かせ、原稿があれば頼んだ所だけを直させる', async () => {
  const id = await made('note')
  updateWork(id, (w) => {
    w.step = 'draft'
    w.note = { slug: 'from-interview' }
    w.decided.interview = IV
  })
  const dir = join(root, 'private', 'notes', 'from-interview')
  mkdirSync(dir, { recursive: true })
  const sys = systemPrompt(readWork(id).work, 'draft', true)
  assert.match(sys, /記事を書き、段落ごとの材料を .*from\.yaml に書く/)
  assert.doesNotMatch(sys, /骨組み/)
  writeFileSync(join(dir, 'index.md'), '---\ntitle: t\n---\n\n本文です。\n')
  assert.match(systemPrompt(readWork(id).work, 'draft', true), /頼まれた所だけを直し/)
})

test('初めて書けた本文を first.md に残し、あとの直しでは書き換えない', async () => {
  const id = await drafted(await made('note'))
  const first = join(PRIVATE, 'works', id, 'first.md')
  assert.match(readFileSync(first, 'utf8'), /本文を書いた/)
  writeFileSync(first, '初稿のまま')
  studio.say(id, { text: '短くして' })
  await idle(id)
  assert.equal(readFileSync(first, 'utf8'), '初稿のまま')
})

test('原案の入れたい話は、発表のプロットを立てる段と、記事の書く段に見出しで渡る (記事にはプロットが無いので、書き手に直接渡す)', () => {
  const w = createWork('note')
  w.decided.genan = { view: 'x', stories: [], wants: ['IT 業界への当たりが変わったヘビーな 1 年'] }
  assert.ok(systemPrompt({ ...w, kind: 'talk' }, 'plot', true).includes('## 話者が入れたいと言った話'))
  assert.ok(systemPrompt(w, 'draft', true).includes('IT 業界への当たり'))
})

test('プロットが拾った過去の記事の本文は、照らし合わせの出どころに入る', () => {
  const dir = join(root, 'archive', '2026-07-19-picked-test')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'index.md'), '---\ntitle: 拾われる記事\nnote_url: https://note.com/someone/n/npick1\n---\n\n大学卒業後に一から作った\n')
  const w = createWork('note')
  w.decided.plot = { reader: { who: 'x' }, question: 'q', opening: 'o', move: { before: 'b', event: 'e', after: 'a' }, ending: 'e', put: ['リンク: https://note.com/someone/n/npick1'] }
  assert.ok(sourcesOf(w).includes('大学卒業後に一から作った'))
})

test('原案の ng に『』で写した言い方が本文にあれば出し、「」の外向けの言い方は出さない', () => {
  const w = createWork('note')
  w.decided.genan = { view: 'x', stories: [], ng: ['前半のリニューアルの結果 (『使われなかった機能』『寿命が半年』)', '『MOSH 2.0』は社内の呼び名。外向けには「リニューアル」', '同僚の実名'] }
  assert.deepEqual(ngWords(w, 'リニューアルで使われなかった機能を作った。同僚の実名は出さない'), ['使われなかった機能'])
})

test('予告編は本編から作り、4 つと文がそろわないと流せない。公開した本編に予告編が無ければ、やることに出す', async () => {
  // プロットの無い記事 (インタビューから書いた記事) からも作れる
  const note = await drafted(await made('note'))
  assert.throws(() => studio.make(note, 'trailer'), /公開してから/, '開いてもらう URL がまだ無い')
  updateWork(note, (w) => {
    w.shipped = { at: '2026-12-10T00:00:00Z', by: 'note' }
    w.recorded = true
  })
  assert.ok(studio.home().undelivered.some((u) => u.id === note))
  const id = studio.make(note, 'trailer')
  await idle(id)
  assert.ok(!studio.home().undelivered.some((u) => u.id === note))
  const sys = systemPrompt(readWork(id).work, 'trailer', true)
  assert.ok(sys.includes('本文を書いた'), '本編を渡す')
  await assert.rejects(studio.press(id, 'decide-trailer', { decided: { trailer: { to: '記事' } } }), /次にしてほしいこと/)
  await studio.press(id, 'decide-trailer', { decided: { trailer: { to: '記事', action: '読む', fact: '3か月で作り直した', leave: PLOT.question, form: 'x', text: '文' } } })
  assert.equal(readWork(id).work.step, 'deliver')
  await assert.rejects(studio.press(id, 'posted', { url: 'まだ' }), /URL/)
  await studio.press(id, 'posted', { url: 'https://x.com/a/status/1' })
  assert.equal(studio.view(id).turn, 'shipped')
})

test('防ぎたいことは、見つけ方と落ちた例が無いと足せない。頭のコメントは残る', () => {
  const n = readDesign().prevent.length
  assert.throws(() => addPrevent({ at: '本文', prevent: 'x', check: '', fail: 'y' }), /見つけ方/)
  assert.throws(() => addPrevent({ at: '本文', prevent: 'x', check: 'y', fail: '' }), /落ちた例/)
  addPrevent({ at: '本文', prevent: '新しく防ぐ', check: '見つける', fail: '落ちた' })
  assert.equal(readDesign().prevent.length, n + 1)
  assert.match(readFileSync(join(root, 'design', 'prevent.yaml'), 'utf8'), /^# 防ぎたいこと/)
  editPrevent('新しく防ぐ', null)
  assert.equal(readDesign().prevent.length, n)
})

test('シリーズに付けた原案から作った本編が、シリーズに並ぶ。いちばん近い日付をホームに出す', async () => {
  const s = saveSeries({ name: 'ひまわり', question: 'どこまで戦えるか', milestones: [{ date: '2999-05-03', what: '選手権' }, { date: '2000-01-01', what: '過ぎた' }] })
  const src = await genan()
  await studio.press(src, 'set-series', { series: s.id })
  const note = studio.make(src, 'note')
  await idle(note)
  assert.ok(studio.series()[0].works.some((w) => w.id === note))
  assert.equal(studio.home().next?.what, '選手権')
  // 原案を挟まずに始めた記事と発表は、作品そのものをシリーズに入れる
  const talk = studio.start('続きの発表', [], undefined, 'talk')
  await idle(talk)
  await studio.press(talk, 'set-series', { series: s.id })
  assert.ok(studio.series()[0].works.some((w) => w.id === talk))
})

test('スライドを作る段と直す段では、他のトークを読ませない。自分のトークと、ほかの段は拒まない', () => {
  const talks = join(PRIVATE, 'talks')
  mkdirSync(join(talks, '2026_01_01_a_自分'), { recursive: true })
  mkdirSync(join(talks, '2026_01_02_b_他'), { recursive: true })
  const w = { id: 'x', kind: 'talk', title: '', createdAt: '', updatedAt: '', step: 'slides', decided: { scope: 'internal' }, talk: { dir: '2026_01_01_a_自分' } } as any
  const deny = readDenyOf(w, 'slides')
  assert.ok(deny.some((d: string) => d.includes('2026_01_02_b_他')))
  assert.ok(!deny.some((d: string) => d.includes('2026_01_01_a_自分')))
  assert.deepEqual(readDenyOf(w, 'storyboard'), [])
})

test('プロットの欄がそろわないと絵コンテへ進めない。進むと値を確定し、新しいセッションで次を頼む', async () => {
  const id = await made('talk')
  await assert.rejects(studio.press(id, 'decide-plot', { decided: { plot: { ...PLOT, ending: '' }, scope: 'internal' } }), /終わり/)
  const before = readWork(id).work.sessions?.plot
  await studio.press(id, 'decide-plot', { decided: { plot: PLOT, scope: 'internal' } })
  const w = readWork(id).work
  assert.equal(w.step, 'storyboard')
  assert.equal(w.decided.plot?.question, PLOT.question)
  await idle(id)
  const after = readWork(id).work.sessions?.storyboard
  assert.ok(after && after !== before, 'ステップごとにセッションを分ける')
})

test('Claude の作業中は進む操作も原稿の直しも受け付けない', async () => {
  const id = startGenan('テスト #待つ')
  await assert.rejects(studio.press(id, 'decide-genan'), /作業中/)
  assert.throws(() => studio.editProposals(id, { asks: ['x'] }), /作業中/)
  studio.stop(id)
  await idle(id, 15000)
  const last = readChat(id).at(-1)!
  assert.match(last.text, /止めました/)
  assert.equal(studio.view(id).turn, 'you')
})

test('候補のファイルが YAML として読めなくなったら、実行の前の形に戻して知らせる', async () => {
  const id = startGenan('最初')
  await idle(id)
  studio.say(id, { text: '直して #壊す' })
  await idle(id)
  assert.equal(readProposals(id).broken, false)
  assert.ok(readChat(id).some((c) => c.tone === 'error' && /戻しました/.test(c.text)))
})

test('途中で終わったら 1 回だけやり直し、それでもだめなら理由を出して話者の番にする', async () => {
  const id = startGenan('だめ #失敗')
  await idle(id)
  const chat = readChat(id)
  assert.ok(chat.some((c) => /もう一度だけ試します/.test(c.text)))
  assert.equal(chat.at(-1)!.tone, 'error')
  assert.equal(studio.view(id).turn, 'you')
})

test('話者が直した所は次の実行に添え、返事が終わったら消す', async () => {
  const id = startGenan('最初')
  await idle(id)
  studio.outsideChange(id, 'notes/x/index.md')
  assert.equal(readWork(id).work.changes?.length, 1)
  studio.say(id, { text: '続けて' })
  await idle(id)
  const call = JSON.parse(readFileSync(log, 'utf8').trim().split('\n').at(-1)!)
  assert.ok((call.system + call.prompt).includes('外で変わった: notes/x/index.md'))
  assert.equal(readWork(id).work.changes?.length, 0)
})

test('studio が止まって終わりの記録が無い実行は、起動時に中断したことにする', () => {
  const id = startGenan('x')
  appendRun(id, { id: 'zz', type: 'start', step: 'genan', what: 'claude' })
  studio.recover()
  assert.ok(readChat(id).some((c) => /中断しました/.test(c.text)))
})

test('番: 出した記録があっても、記録が残る間は話者の番。済めば出した', () => {
  const base: any = { kind: 'note', step: 'publish', decided: {}, shipped: { at: 'x', by: 'note' } }
  const at = (w: any, making = false) => stateOf({ dropped: !!w.dropped, making, checking: false, findings: false, decided: !!w.shipped && !w.revising })
  assert.deepEqual(choresOf(base, true), ['変更を記録する'])
  assert.equal(turnOf(base, at(base), false, ['変更を記録する']), 'you')
  assert.equal(turnOf(base, at(base), false, []), 'shipped')
  assert.equal(turnOf({ ...base, revising: true }, at({ ...base, revising: true }), false, []), 'you')
  assert.equal(turnOf(base, at(base, true), false, []), 'claude')
  assert.equal(turnOf({ ...base, dropped: { at: 'x' } }, at({ ...base, dropped: {} }), false, []), 'dropped')
})

test('発表の最後の段は、発表する日を過ぎても「発表したか」を聞かない。発表は資料を作る流れの外の出来事なので', () => {
  const w: any = { kind: 'talk', step: 'present', decided: { scope: 'internal', event: { date: '2020-01-01' } } }
  assert.equal(askOf(w, {}, 'reading', 'you', []), 'ノートの直しを読み、出す')
})

test('進む操作の表は、記事と発表で全ステップをつなぐ', () => {
  for (const kind of ['note', 'talk'] as const) {
    const steps = ADVANCES[kind]
    for (let i = 1; i < steps.length; i++) assert.equal(steps[i].from, steps[i - 1].to)
  }
})

test('ネタは neta/ に Markdown で入り、作品にしたら一覧から消える', () => {
  const file = addNeta('発表資料を AI にも届ける')
  assert.ok(listNeta().some((n) => n.file === file))
  const id = startGenan('発表資料を AI にも届ける', [], file)
  assert.ok(!listNeta().some((n) => n.file === file))
  assert.equal(readWork(id).work.seed, file)
  const other = addNeta('別のネタ')
  trashNeta(other)
  assert.ok(!listNeta().some((n) => n.file === other))
})

test('表の外の操作 (公開・記録) も、押せない状態ならサーバが断る', () => {
  const note: any = { kind: 'note', step: 'draft', decided: {} }
  assert.match(refuseAction(note, 'ship-note', false, {})!, /できません/)
  assert.match(refuseAction(note, 'to-publish', true, {})!, /作業中/)
  assert.equal(refuseAction({ ...note, step: 'publish' }, 'ship-note', false, {}), null)
  assert.match(refuseAction(note, 'record', false, {})!, /できません/)
  assert.equal(refuseAction({ ...note, shipped: { at: 'x', by: 'note' } }, 'record', false, {}), null)
  const talk: any = { kind: 'talk', step: 'present', decided: { scope: 'public' }, shipped: { at: 'x', by: 'site' } }
  assert.match(refuseAction(talk, 'set-scope', false, {})!, /できません/, 'サイトに出した発表は社内に戻せない')
  assert.match(refuseAction({ ...talk, step: 'slides', shipped: null }, 'deploy', false, {})!, /できません/, 'スライドを決める前はサイトに出せない')
  assert.equal(refuseAction({ ...talk, shipped: null }, 'deploy', false, {}), null, '発表したかを問わず、最後の段ならサイトに出せる')
})

test('前の実行が止まったら、終わったら送る文は送らずに残す', async () => {
  const id = startGenan('だめ #失敗')
  studio.say(id, { text: 'あとで送る文' })
  await idle(id)
  const v = studio.view(id)
  assert.equal(v.live.held, true)
  assert.match(v.live.queuedText ?? '', /あとで送る文/)
  assert.ok(!readChat(id).some((c) => c.role === 'you' && c.text === 'あとで送る文'), 'まだ会話に書いていない')
  await studio.press(id, 'drop-held')
  assert.equal(studio.view(id).live.queuedText, null)
})

test('画面を閉じていた間に外で直したファイルも、次の実行に添える', async () => {
  const id = await made('note')
  const w = readWork(id).work
  saveStamps(w)
  writeFileSync(join(PRIVATE, 'notes', w.note!.slug, 'index.md'), '---\ntitle: x\n---\n\n外で書いた\n')
  assert.deepEqual(changedSince(w), [`${w.note!.slug}/index.md`])
  studio.say(id, { text: '続けて' })
  await idle(id)
  const call = JSON.parse(readFileSync(log, 'utf8').trim().split('\n').at(-1)!)
  assert.match(call.prompt, /外で変わった: .*index\.md/)
})

test('続きのセッションでは材料を作品の文脈に入れない (キャッシュを効かせる)', async () => {
  const id = startGenan('最初の話はとても大事な材料')
  await idle(id)
  studio.say(id, { text: '次の話' })
  await idle(id)
  const calls = readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l))
  const last = calls.at(-1)
  const sys = last.system
  assert.ok(last.args.includes('--resume'))
  assert.ok(!sys.includes('最初の話はとても大事な材料'))
})

test('公開した記事の URL を貼ると、名前を足して取り込み、原稿を作品に移して振り返りを頼む。待たせた文は作品のフォルダに残る', async () => {
  const id = await made('note')
  updateWork(id, (w) => {
    w.step = 'publish'
    w.note = { slug: 'ship-test' }
  })
  mkdirSync(join(PRIVATE, 'notes', 'ship-test'), { recursive: true })
  writeFileSync(join(PRIVATE, 'notes', 'ship-test', 'index.md'), '---\ntitle: 原稿の題\n---\n\n本文\n')
  await assert.rejects(() => Promise.resolve(studio.press(id, 'ship-note', { url: 'https://example.com/x' })), /note の記事の URL/)
  await studio.press(id, 'ship-note', { url: 'https://note.com/someone/n/nabc123' })
  const end = Date.now() + 8000
  while (!readWork(id).work.shipped && Date.now() < end) await new Promise((r) => setTimeout(r, 50))
  const { work } = readWork(id)
  assert.equal(work.shipped?.ref, '2026-11-15-ship-test')
  assert.equal(work.note?.key, 'nabc123')
  assert.equal(work.title, '公開した題')
  assert.equal(JSON.parse(readFileSync(join(root, 'archive', 'slugs.json'), 'utf8')).nabc123, 'ship-test')
  assert.ok(existsSync(join(PRIVATE, 'works', id, 'made', 'index.md')), '原稿は作品の made/ に移る')
  assert.ok(!existsSync(join(PRIVATE, 'notes', 'ship-test')))
  assert.ok(work.touched?.includes('articles/note/2026-11-15-ship-test'))
  // 振り返りを頼んでいる間に話した文は、作品のフォルダに残り、起動し直すと送らずに残した文として戻る
  studio.say(id, { text: '取り込み中に話す' })
  assert.match(readFileSync(join(PRIVATE, 'works', id, 'queue.json'), 'utf8'), /取り込み中に話す/)
  const again = new Studio(() => {})
  again.recover()
  assert.equal(again.view(id).live.held, true)
  assert.match(again.view(id).live.queuedText ?? '', /取り込み中に話す/)
  await idle(id)
})

/** 発表の作品を、トークのフォルダつきで指定のステップに置く */
function talkAt(step: 'storyboard' | 'slides' | 'present', scope: 'public' | 'internal', text = '発表を試す') {
  return made('talk', text).then((id) => {
    const dir = `2026_12_01_t${id.slice(-4)}_試す`
    const base = scope === 'public' ? join(root, 'talks') : join(PRIVATE, 'talks')
    mkdirSync(join(base, dir), { recursive: true })
    writeFileSync(join(base, dir, 'talk.tsx'), `export default { public: ${scope === 'public'} }\n`)
    writeFileSync(join(base, dir, 'storyboard.md'), '# 試す\n')
    updateWork(id, (w) => {
      w.step = step
      w.talk = { dir }
      w.decided.scope = scope
    })
    return { id, dir }
  })
}

test('社内の発表を公開にすると、トークのフォルダを公開の置き場に移し talk.tsx を公開にする。サイトに出した発表は社内に戻せない', async () => {
  const { id, dir } = await talkAt('storyboard', 'internal')
  await studio.press(id, 'set-scope', { scope: 'public' })
  assert.equal(readWork(id).work.decided.scope, 'public')
  assert.ok(!existsSync(join(PRIVATE, 'talks', dir)))
  assert.match(readFileSync(join(root, 'talks', dir, 'talk.tsx'), 'utf8'), /public: true/)
  updateWork(id, (w) => (w.shipped = { at: '2026-12-01', by: 'site' }))
  await assert.rejects(() => Promise.resolve(studio.press(id, 'set-scope', { scope: 'internal' })), /社内に戻せません|できません/)
})

test('社内の発表は書き出したら出したになり、作品が変えたファイルだけを記録する', async () => {
  const repo = join(root, 'repo')
  mkdirSync(join(repo, 'articles/note'), { recursive: true })
  execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: repo })
  execFileSync('git', ['-c', 'user.email=t@example.com', '-c', 'user.name=t', 'commit', '-q', '--allow-empty', '-m', 'init'], { cwd: repo })
  writeFileSync(join(repo, 'articles/note/mine.md'), 'この作品の変更\n')
  writeFileSync(join(repo, 'articles/note/other.md'), 'ほかの作品の変更\n')
  const { id } = await talkAt('present', 'internal')
  // 書き出し (packages/stage の single) はテストでは動かさず、書き出せたあとの記録だけを置く
  updateWork(id, (w) => (w.shipped = { at: '2026-12-01', by: 'exported' }))
  updateWork(id, (w) => (w.touched = ['articles/note/mine.md']))
  process.env.GIT_AUTHOR_NAME = process.env.GIT_COMMITTER_NAME = 't'
  process.env.GIT_AUTHOR_EMAIL = process.env.GIT_COMMITTER_EMAIL = 't@example.com'
  await studio.press(id, 'record')
  const end = Date.now() + 8000
  while (!readWork(id).work.recorded && Date.now() < end) await new Promise((r) => setTimeout(r, 50))
  assert.equal(readWork(id).work.recorded, true)
  const status = execFileSync('git', ['status', '--porcelain'], { cwd: repo, encoding: 'utf8' })
  assert.ok(!status.includes('mine.md') && status.includes('other.md'), 'ほかの作品の変更は記録しない')
  assert.equal(studio.view(id).turn, 'shipped')
})

test('サイトに出した発表を手直しすると、出したあとでも話者の番になる', async () => {
  for (const scope of ['public', 'internal'] as const) {
    const { id } = await talkAt('present', scope)
    updateWork(id, (w) => {
      w.shipped = { at: '2026-12-01', by: scope === 'public' ? 'site' : 'exported' }
      w.recorded = true
    })
    assert.equal(studio.view(id).turn, 'shipped')
    await studio.press(id, 'rework')
    assert.equal(studio.view(id).turn, 'you', `${scope} の発表も手直しできる`)
    assert.equal(readWork(id).work.step, 'present')
  }
})

test('サイトに出すと、見た目が変わったら止まって件数を残し、「この変化で出す」で受け入れて公開する', async () => {
  const { id, dir } = await talkAt('present', 'public')
  // public: false のままだと、サイトの組み立てに載らずに「出した」になっていた
  writeFileSync(join(root, 'talks', dir, 'talk.tsx'), 'export default { public: false }\n')
  const wait = async (ok: () => boolean) => {
    const end = Date.now() + 8000
    while (!ok() && Date.now() < end) await new Promise((r) => setTimeout(r, 50))
  }
  await studio.press(id, 'deploy', { accept: false })
  await wait(() => !!readWork(id).work.deployBlocked)
  assert.equal(readWork(id).work.deployBlocked, 2)
  assert.ok(!existsSync(join(root, 'wrangler.log')), '止まったら公開しない')
  assert.notEqual(readChat(id).at(-1)?.tone, 'error', '止まったのは失敗ではない')
  await studio.press(id, 'deploy', { accept: true })
  await wait(() => readWork(id).work.shipped?.by === 'site')
  assert.equal(readWork(id).work.shipped?.by, 'site')
  assert.equal(readWork(id).work.deployBlocked, 0)
  assert.equal(readFileSync(join(root, 'wrangler.log'), 'utf8').trim(), 'deploy')
  assert.match(readFileSync(join(root, 'talks', dir, 'talk.tsx'), 'utf8'), /public: true/)
})

test('公開した記事に追記すると、アーカイブを原稿の置き場に写して原稿のステップに戻る', async () => {
  const id = await made('note')
  const dir = join(root, 'archive', '2026-11-15-revise-test')
  mkdirSync(dir, { recursive: true })
  writeFileSync(join(dir, 'index.md'), '---\ntitle: 改稿する題\nnote_url: https://note.com/someone/n/nrev1\n---\n\n公開した本文\n')
  updateWork(id, (w) => {
    w.step = 'publish'
    w.note = { slug: 'revise-test', key: 'nrev1' }
    w.shipped = { at: '2026-11-15', by: 'note', ref: '2026-11-15-revise-test' }
    w.recorded = true
  })
  await studio.press(id, 'revise')
  const { work } = readWork(id)
  assert.equal(work.revising, true)
  assert.equal(work.step, 'draft')
  assert.equal(work.recorded, false)
  assert.match(readFileSync(join(PRIVATE, 'notes', work.note!.slug, 'index.md'), 'utf8'), /公開した本文/)
  assert.equal(studio.view(id).turn, 'you')
})

test('「止めて送る」は走っている実行を止め、待たせずに新しい文を送る', async () => {
  const id = startGenan('長い作業 #待つ')
  await new Promise((r) => setTimeout(r, 300))
  studio.say(id, { text: '割り込む文', mode: 'interrupt' })
  await idle(id, 15000)
  const chat = readChat(id)
  assert.ok(chat.some((c) => c.role === 'you' && c.text === '割り込む文'))
  assert.equal(studio.view(id).live.queuedText ?? null, null)
})

test('同時に走らせるのは 2 本まで。3 本目は順番待ちになり、前が終わると走る', async () => {
  const ids = [startGenan('ひとつめ #待つ'), startGenan('ふたつめ #待つ'), startGenan('みっつめ')]
  assert.equal(studio.view(ids[2]).live.state, 'queued')
  studio.stop(ids[0])
  const end = Date.now() + 8000
  while (studio.view(ids[2]).live.state === 'queued' && Date.now() < end) await new Promise((r) => setTimeout(r, 50))
  assert.notEqual(studio.view(ids[2]).live.state, 'queued')
  studio.stop(ids[1])
  for (const id of ids) await idle(id, 15000)
})

test('絵コンテとスライドは、時間切れなら同じセッションで続きを頼む', async () => {
  const { id } = await talkAt('storyboard', 'internal')
  studio.say(id, { text: '長く考える #待つ' })
  await idle(id, 20000)
  const chat = readChat(id)
  assert.ok(chat.some((c) => c.role === 'system' && /続きを頼みます（1\/3 回目）/.test(c.text)))
  assert.equal(studio.view(id).turn, 'you')
})

test('「このスライドで出す」は最後の段に進め、出す前にノートを読み直してもらう', async () => {
  const { id } = await talkAt('slides', 'internal')
  await studio.press(id, 'ready')
  assert.equal(readWork(id).work.step, 'present')
  await idle(id)
  assert.ok(readChat(id).some((c) => c.role === 'claude'), 'Claude がノートを読み直した')
  assert.equal(studio.view(id).turn, 'you')
  assert.equal(readWork(id).work.shipped ?? null, null, '読み直しただけでは出したにならない')
})

test('Claude が要らないと書いたファイルは、話者が押すとごみ箱へ移る。中身のフォルダの外は移せない', async () => {
  const { id, dir } = await talkAt('slides', 'internal')
  const scene = join(PRIVATE, 'talks', dir, 'scenes', 'rule.tsx')
  mkdirSync(join(PRIVATE, 'talks', dir, 'scenes'), { recursive: true })
  writeFileSync(scene, 'export {}\n')
  writeProposals(id, (p) => (p.trash = [{ path: '../../works/x', note: '外' }, { path: 'scenes/rule.tsx', note: '並びから外した' }]))
  await assert.rejects(() => Promise.resolve(studio.press(id, 'trash-file', { index: 0 })), /外のファイル/)
  await studio.press(id, 'trash-file', { index: 1 })
  assert.ok(!existsSync(scene))
  assert.deepEqual(readProposals(id).proposals.trash?.map((f) => f.path), ['../../works/x'])
  await studio.press(id, 'keep-file', { index: 0 })
  assert.equal(readProposals(id).proposals.trash, undefined)
})

test('見た目の差: 数字 1 文字ほどの小さな変化でも「変わった」にし、弱い揺れだけなら揺れ、大きさが違えば変わったにする', async () => {
  const { classifyDiff } = await import('../shared/diff.ts')
  const w = 1280
  const h = 720
  const blank = () => new Uint8ClampedArray(w * h * 4).fill(255)
  const a = blank()
  const digit = blank()
  // 8×12 画素の黒い字 1 つ (全体の 0.01%)
  for (let y = 0; y < 12; y++) for (let x = 0; x < 8; x++) digit.fill(0, ((100 + y) * w + 100 + x) * 4, ((100 + y) * w + 100 + x) * 4 + 3)
  const r = classifyDiff(a, digit, [w, h], [w, h])
  assert.equal(r.kind, 'changed')
  assert.equal(r.strong, 96)
  const jitter = blank()
  for (let i = 0; i < 40; i++) jitter[i * 4000] = 240
  assert.equal(classifyDiff(a, jitter, [w, h], [w, h]).kind, 'jitter')
  assert.equal(classifyDiff(a, blank(), [w, h], [w, h]).kind, 'same')
  assert.equal(classifyDiff(a, a, [w, h], [w, h - 1]).kind, 'size')
  // テーマの背景色を各色 8 ずつ (和 24) 変えたら、強く変わった画素が 0 でも揺れにしない
  const tinted = blank()
  for (let i = 0; i < tinted.length; i += 4) tinted.fill(247, i, i + 3)
  const t = classifyDiff(a, tinted, [w, h], [w, h])
  assert.equal(t.kind, 'tint')
  assert.equal(t.strong, 0)
})

test('話した文から URL を拾う。句読点と閉じかっこは含めず、同じ URL は 1 つにする', async () => {
  const { urlsIn } = await import('../server/infra/web.ts')
  assert.deepEqual(urlsIn('これ見て https://example.com/a。あと（https://example.com/b）と https://example.com/a'), ['https://example.com/a', 'https://example.com/b'])
  assert.deepEqual(urlsIn('URL は無い'), [])
})

test('「原案に戻す」は決まった原案にそのまま足し、原案を作り直しに戻さず Claude も動かさない', async () => {
  const id = await made('talk')
  const src = readWork(id).work.from!
  const before = readWork(src).work
  assert.ok(before.settledAt, '元の原案は決まっている')
  updateWork(id, (w) => (w.shipped = { at: '2026-12-01', by: 'site' }))
  writeProposals(id, (p) => (p.back = ['発表で足した話']))
  await studio.press(id, 'take-back', { index: 0 })
  const after = readWork(src).work
  assert.ok(after.settledAt && after.settledAt >= before.settledAt!, '決まったまま')
  assert.equal(after.decided.genan?.stories.at(-1)?.text, '発表で足した話')
  assert.equal(studio.view(src).live.state, 'idle', 'Claude は動かない')
  assert.notEqual(studio.view(src).turn, 'you')
})

test('後の段で出たプロットの直し案は、話者が押したときだけ決まったプロットを差し替え、続きを頼む', async () => {
  const { id } = await talkAt('storyboard', 'public')
  updateWork(id, (w) => (w.decided.plot = { reader: { who: '人' }, question: '前の問い', opening: 'a', move: { before: 'b', event: 'c', after: 'd' }, ending: 'e' }))
  const fix = { reader: { who: '人' }, question: '新しい問い', opening: 'a', move: { before: 'b', event: 'c', after: 'd' }, ending: 'e', flow: ['始まり (30 秒)'] }
  writeProposals(id, (p) => (p.plotFix = fix))
  assert.equal(readWork(id).work.decided.plot?.question, '前の問い', '直し案を書いただけでは変わらない')
  await studio.press(id, 'revise-plot')
  assert.equal(readWork(id).work.decided.plot?.question, '新しい問い')
  assert.equal(readProposals(id).proposals.plotFix ?? null, null)
  await idle(id)
  writeProposals(id, (p) => (p.plotFix = { ...fix, question: '見送る問い' }))
  await studio.press(id, 'skip-plot-fix')
  assert.equal(readWork(id).work.decided.plot?.question, '新しい問い')
})

test('スライドの段でも見てもらえる。Fable には、話者がこの作品で話したことを渡して蒸し返させない', async () => {
  const { id, dir } = await talkAt('slides', 'public')
  writeFileSync(join(root, 'talks', dir, 'storyboard.md'), '# 試す\n\n## 章\n\n### シーン\n\n> 話すこと\n')
  studio.say(id, { text: '発表より前に知っていたことは、言ってよい' })
  await idle(id)
  const before = readFileSync(log, 'utf8').trim().split('\n').length
  await studio.press(id, 'review', { by: 'fable' })
  await idle(id)
  const call = readFileSync(log, 'utf8').trim().split('\n').slice(before).map((l) => JSON.parse(l)).find((c) => c.stdin)
  assert.ok(call, 'Fable を呼んだ')
  assert.ok(call.stdin.includes('発表より前に知っていたことは、言ってよい'))
  assert.ok(call.stdin.includes('話すこと'))
})

test('返事は、道具を使う前に書いた段も含めて会話に残す (最後の段だけだと、前に書いた問いが消える)', async () => {
  const id = startGenan('話す #二段')
  await idle(id)
  const reply = readChat(id).filter((c) => c.role === 'claude').at(-1)!.text
  assert.ok(reply.includes('1. 先に書いた問いです') && reply.includes('最後の段。'), reply)
})

test('プロットの直し案が欄を省いたら、その欄は元のまま残す。空の問いは省いたものとして扱う', async () => {
  const { id } = await talkAt('storyboard', 'public')
  updateWork(id, (w) => (w.decided.plot = { reader: { who: '人' }, question: '前の問い', opening: 'a', move: { before: 'b', event: 'c', after: 'd' }, ending: 'e', need: ['写真'] }))
  writeProposals(id, (p) => (p.plotFix = { question: '新しい問い' } as any))
  await studio.press(id, 'revise-plot')
  const plot = readWork(id).work.decided.plot!
  assert.equal(plot.question, '新しい問い')
  assert.deepEqual(plot.need, ['写真'])
  await idle(id)
  writeProposals(id, (p) => (p.plotFix = { question: '' } as any))
  await studio.press(id, 'revise-plot')
  assert.equal(readWork(id).work.decided.plot!.question, '新しい問い')
})

test('出す前の段は、入って最初の 1 回だけノートを読み直し、そのあとの発言は直しの段として扱う', async () => {
  const { id } = await talkAt('slides', 'public')
  await studio.press(id, 'ready')
  await idle(id)
  const sys = () => readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).at(-1).system as string
  assert.match(sys(), /steps\/after\.md/)
  studio.say(id, { text: 'コマ 2 を直して' })
  await idle(id)
  assert.match(sys(), /steps\/fix\.md/)
})

test('手元のサーバと画像の URL は開かない', async () => {
  const { urlsIn } = await import('../server/infra/web.ts')
  assert.deepEqual(urlsIn('http://localhost:5280/x と https://example.com/a.png と https://example.com/a・b'), ['https://example.com/a'])
})

test('プロットの直し案は、届けたい人と動くところを中の欄ごとに重ね、空の値では消さない', async () => {
  const { id } = await talkAt('slides', 'public')
  updateWork(id, (w) => (w.decided.plot = { reader: { who: '人', knows: '知っている' }, question: '問い', opening: 'a', move: { before: 'b', event: 'c', after: 'd' }, ending: 'e' }))
  writeProposals(id, (p) => (p.plotFix = { reader: { who: '別の人' }, move: { after: 'z' }, ending: null } as any))
  await studio.press(id, 'revise-plot')
  const plot = readWork(id).work.decided.plot!
  assert.deepEqual(plot.reader, { who: '別の人', knows: '知っている' })
  assert.deepEqual(plot.move, { before: 'b', event: 'c', after: 'z' })
  assert.equal(plot.ending, 'e')
})

test('外に出さない範囲は、画面の入力欄が残す空の行を落として渡す', async () => {
  const { ngOf } = await import('../shared/types.ts')
  assert.deepEqual(ngOf({ ng: ['', ' 社名 ', ''] }), ['社名'])
  assert.deepEqual(ngOf(null), [])
})

test('プロットの直し案は、届けたい人と動くところの中の空の値でも元を消さない', async () => {
  const { mergePlot } = await import('../shared/types.ts')
  const now = { reader: { who: '人', knows: '知る' }, question: '問い', opening: 'a', move: { before: 'b', event: 'c', after: 'd' }, ending: 'e' }
  const next = mergePlot(now, { reader: { who: '別', knows: null } as any, move: { before: '', event: '', after: 'z' } as any, ending: '' })
  assert.deepEqual(next.reader, { who: '別', knows: '知る' })
  assert.deepEqual(next.move, { before: 'b', event: 'c', after: 'z' })
  assert.equal(next.ending, 'e')
})

test('プロットの直し案で、届けたい人や動くところが文で書かれていたら、その欄は元のまま残す', async () => {
  const { mergePlot } = await import('../shared/types.ts')
  const now = { reader: { who: '人' }, question: '問い', opening: 'a', move: { before: 'b', event: 'c', after: 'd' }, ending: 'e' }
  const next = mergePlot(now, { reader: '別の人' as any, move: '前 → 後' as any })
  assert.deepEqual(next.reader, { who: '人' })
  assert.deepEqual(next.move, { before: 'b', event: 'c', after: 'd' })
})

test('返事に残すのは、問いを含む前の返しと最後の返し。途中経過は落とす', async () => {
  const { replyOf } = await import('../server/claude/runner.ts')
  assert.equal(replyOf(['Answers are in. Moving on.', '表紙を先に作ります。', '1. 問いです', 'どちらにしますか？', '絵コンテを直しました。\n\nhttps://example.com/a\n\n`bun run check`']), '1. 問いです\n\nどちらにしますか？\n\n絵コンテを直しました。\n\nhttps://example.com/a\n\n`bun run check`')
  assert.equal(replyOf(['Done.']), 'Done.')
})


test('記事はインタビューから始まり、聞き終えるまで決める段に進めない。Claude の案は引用を照らして写し、照らせない案は理由を残す', async () => {
  const id = await made('note')
  const w = readWork(id).work
  assert.equal(w.step, 'interview')
  assert.ok(w.interviewSince, '問いの数を数え始めた時')
  const first = readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((l) => l.prompt).at(-1)
  assert.match(first.prompt, /インタビューを始めて/)
  assert.match(first.system, /scripts\/interview\.ts/, '次に聞くことをプログラムに決めさせる')
  assert.match(studio.view(id).interview!.next, /いつ・何から始まり/)
  await assert.rejects(studio.press(id, 'decide-interview'), /まだ聞き終えていません/)
  // 次の実行で Claude が書いた案を、実行のあとにサーバが写す
  writeProposals(id, (p) => (p.interview = { span: { from: '2026 年 7 月', to: '今', quote: '7月にツールを作って' }, timeline: [{ id: 'e1', when: '2026-07', what: 'ツールを作った', quote: '7月にツールを作って' }, { id: 'e2', when: '2026-08', what: '賞をもらった', quote: '賞をもらって嬉しかった' }] }))
  studio.say(id, { text: '7月から今までの話です' })
  await idle(id)
  const { state, rejected } = readInterview(join(PRIVATE, 'works', id))
  assert.equal(state.span?.from, '2026 年 7 月')
  assert.deepEqual(state.timeline.map((e) => e.id), ['e1'])
  assert.match(rejected.join('\n'), /賞をもらった/)
  assert.equal(readProposals(id).proposals.interview, undefined, '写したら案を消す')
  assert.equal(studio.view(id).interview!.asked, 2)
})

test('決める段は、守ること 5 つと核がそろわないと書けない。選ばなかった候補は書き手に残さない', async () => {
  const id = await made('note')
  writeInterview(join(PRIVATE, 'works', id), IV)
  await studio.press(id, 'decide-interview')
  await idle(id)
  assert.equal(readWork(id).work.step, 'decide')
  assert.deepEqual(readWork(id).work.decided.interview?.timeline, IV.timeline)
  writeProposals(id, (p) => {
    p.criteria = [...CRIT, { text: '選ばない', check: 'x' }]
    p.cores = [{ text: '何の記事か' }]
  })
  await assert.rejects(studio.press(id, 'decide-criteria', { decided: { criteria: CRIT.slice(0, 4), core: '何の記事か' } }), /5 つ選んで/)
  await assert.rejects(studio.press(id, 'decide-criteria', { decided: { criteria: CRIT, core: '' } }), /何の記事か/)
  await studio.press(id, 'decide-criteria', { decided: { criteria: CRIT, core: '何の記事か' } })
  assert.equal(readProposals(id).proposals.criteria, undefined)
  await idle(id)
  const w = readWork(id).work
  assert.equal(w.step, 'draft')
  assert.deepEqual(w.decided.criteria, CRIT)
})

test('原稿は、段落の材料を照らし、守ることを別の AI が判定してから話者に渡す。判定が通らない原稿は公開の準備に進めない', async () => {
  const id = await drafted(await made('note'))
  const w = readWork(id).work
  assert.equal(w.judge?.fromOk, true)
  assert.equal(w.judge?.criteriaOk, true)
  const judged = readFileSync(log, 'utf8').trim().split('\n').map((l) => JSON.parse(l)).filter((l) => l.stdin?.includes('# 守ること')).at(-1)
  assert.ok(judged.stdin.includes('判定の問い 1') && judged.stdin.includes('本文を書いた'), '守ることの問いと原稿を渡す')
  // 話者が段落を直すと、判定はいまの原稿のものではなくなる
  const file = join(PRIVATE, 'notes', w.note!.slug, 'index.md')
  writeFileSync(file, '---\ntitle: 仮の題\n---\n\n本文を書いた。直した。\n')
  await assert.rejects(studio.press(id, 'to-publish'), /まだ判定していません/)
  // 材料を指せない段落があると、自動で直させ、2 回で止める
  writeFileSync(file, '---\ntitle: 仮の題\n---\n\n本文を書いた。\n\n材料の無い段落です。\n')
  await studio.press(id, 'judge')
  await idle(id)
  assert.equal(readWork(id).work.judge?.fromOk, true, '偽物の Claude が書き直したので通る')
  // 守ることが「いいえ」のままなら、5 回直して止め、指摘を話者に選ばせる
  updateWork(id, (x) => (x.judge = { rounds: 5 }))
  writeFileSync(file, '---\ntitle: 仮の題\n---\n\n本文を書いた。#いいえ\n')
  writeFileSync(join(PRIVATE, 'notes', w.note!.slug, 'from.yaml'), '- {p: 本文を書いた, from: [e1]}\n')
  updateWork(id, (x) => (x.judge = { rounds: 5 }))
  ;(studio as any).judgeDraft(readWork(id).work)
  await idle(id)
  assert.equal(readWork(id).work.judge?.criteriaOk, false)
  assert.equal(studio.view(id).state, 'choosing')
})

test('原稿から、材料が足りないときはインタビューに戻れる。集めた材料は残り、問いの数は数え直す', async () => {
  const id = await drafted(await made('note'))
  const since = readWork(id).work.interviewSince
  await new Promise((r) => setTimeout(r, 5))
  await studio.press(id, 'back-to-interview')
  const w = readWork(id).work
  assert.equal(w.step, 'interview')
  assert.ok(w.interviewSince! > since!)
  await idle(id)
  assert.deepEqual(readInterview(join(PRIVATE, 'works', id)).state.timeline, IV.timeline)
  assert.equal(studio.view(id).interview!.asked, 1)
})

test('話者が自分で書いた段落は、材料の照合から外す。自動で直す回数を使い切ったら、話者が公開の準備に進める', async () => {
  const id = await drafted(await made('note'))
  const w = readWork(id).work
  const file = join(PRIVATE, 'notes', w.note!.slug, 'index.md')
  // 話者が段落を足す (材料の無い自分の言葉)
  const note = studio.view(id).note!
  const last = note.blocks.at(-1)!
  studio.editParagraph(id, last.n, `${last.text}\n\n私が自分で足した段落です。`, note.version)
  await studio.press(id, 'judge')
  await idle(id)
  assert.equal(readWork(id).work.judge?.fromOk, true, '話者の段落は照らさない')
  // 照合が通らないまま回数を使い切ったら、進める
  writeFileSync(file, '---\ntitle: 仮の題\n---\n\n本文を書いた。\n\n材料の無い段落です。\n')
  updateWork(id, (x) => (x.judge = { rounds: 2, hash: undefined }))
  ;(studio as any).judgeDraft(readWork(id).work)
  await idle(id)
  assert.equal(readWork(id).work.judge?.fromOk, false)
  assert.equal(unjudged(readWork(id).work), null)
})

test('記事はホームから原案を挟まずに始められ、インタビューで聞いた外に出さない話は、原稿の検査に効く', async () => {
  const id = studio.start('今年のキャンプで、焚き火のつまみを変えた話を書きたい', [], undefined, 'note')
  await idle(id)
  const w = readWork(id).work
  assert.equal(w.kind, 'note')
  assert.equal(w.step, 'interview')
  assert.equal(w.from, undefined, '原案を作らない')
  assert.ok(existsSync(join(PRIVATE, 'notes', w.note!.slug, 'index.md')))
  assert.match(readFileSync(join(PRIVATE, 'works', id, 'material.md'), 'utf8'), /焚き火のつまみ/)
  updateWork(id, (x) => (x.decided.interview = { ...IV, ng: { items: ['『社内の呼び名』'], quote: '作り直した' } }))
  assert.deepEqual(ngWords(readWork(id).work, '社内の呼び名で呼んでいる'), ['社内の呼び名'])
  // 原稿の面に、外に出さない言い方を指摘として出す (原案から作った記事だけでなく)
  updateWork(id, (x) => (x.step = 'draft'))
  writeFileSync(join(PRIVATE, 'notes', w.note!.slug, 'index.md'), '---\ntitle: t\n---\n\n社内の呼び名で呼んでいる道具です。\n')
  assert.ok(studio.view(id).note!.findings.some((f) => f.rule === 'ng'))
  // 公開した記事の予告編にも、外に出さない範囲と核を渡す
  updateWork(id, (x) => {
    x.decided.core = '焚き火のつまみを変えた記事'
    x.shipped = { at: '2026-12-18T00:00:00.000Z', by: 'note' }
  })
  const trailer = studio.make(id, 'trailer')
  await idle(trailer)
  const t = systemPrompt(readWork(trailer).work, 'trailer', true)
  assert.ok(t.includes('『社内の呼び名』'))
  assert.ok(t.includes('焚き火のつまみを変えた記事'))
})
