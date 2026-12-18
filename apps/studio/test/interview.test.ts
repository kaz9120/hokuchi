// インタビューの段の判定 (次に聞く欄・聞き終えたか・引用の照合・年表の穴) を固定するテスト。材料は作例で、話者の記録は使わない
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { coverage, describe, emptyInterview, finished, gapsOf, givenUp, mergeInterview, nextAsk, quoted, type Interview } from '../shared/interview.ts'

const said = `2019 年に勉強会に初めて行った。そのときは聞くだけだった。
2022 年に初めて登壇した。手が震えて、スライドを 2 枚飛ばした。
今年は運営をしている。来月で会が終わる。写真はある。会場の前で撮った集合写真。
覚えていない。はい。`

const base = (): Interview => ({
  ...emptyInterview(),
  span: { from: '2019 年', to: '2026 年', quote: '2019 年に勉強会に初めて行った' },
  ng: { items: [], quote: 'はい' },
  type: '体験記',
  weight: 'ふつう',
  timeline: [
    { id: 'e1', when: '2019', what: '勉強会に初めて行った', quote: '勉強会に初めて行った' },
    { id: 'e2', when: '2022', what: '初めて登壇した', quote: '初めて登壇した' },
    { id: 'e3', when: '2026', what: '運営をしている', quote: '今年は運営をしている' },
  ],
})

test('引用: 3 文字の並びの 6 割で照らし、短い引用はそのまま含まれるかで見る', () => {
  assert.equal(quoted('手が震えて、スライドを 2 枚飛ばした', said), true)
  // 口癖を足した写しも通す
  assert.equal(quoted('えーと手が震えてスライドを2枚飛ばした', said), true)
  assert.equal(quoted('会場は満員で、拍手が鳴りやまなかった', said), false)
  // 短い引用は部分一致。3 文字の並びの割合では、短い作り話が素通りする
  assert.equal(quoted('はい', said), true)
  assert.equal(quoted('いいえ', said), false)
  assert.equal(quoted('', said), false)
})

test('年表の穴: 範囲の中で出来事の無い年を、続く年ごとにまとめる。聞き終えた穴は出さない', () => {
  const iv = base()
  assert.deepEqual(gapsOf(iv), ['2020〜2021 年', '2023〜2025 年'])
  iv.gaps = ['2020〜2021 年']
  assert.deepEqual(gapsOf(iv), ['2023〜2025 年'])
  // 範囲の年が読めなければ穴は無い
  assert.deepEqual(gapsOf({ ...iv, span: { from: 'ずっと前', to: '今', quote: '' } }), [])
})

test('次に聞くこと: 範囲 → 外に出さない話 → 型と重さ → 年表の穴 → 山場 → 中身の欄 → 確かめる欄 → 記事の欄 → 聞き漏らし', () => {
  assert.equal(nextAsk(emptyInterview(), 0).kind, 'span')
  assert.equal(nextAsk({ ...base(), ng: undefined }, 0).kind, 'ng')
  const iv = base()
  assert.deepEqual(nextAsk({ ...iv, type: undefined }, 0), { kind: 'shape' })
  assert.deepEqual(nextAsk(iv, 0), { kind: 'gap', period: '2020〜2021 年' })
  iv.gaps = ['2020〜2021 年', '2023〜2025 年']
  assert.deepEqual(nextAsk(iv, 0), { kind: 'pick', min: 2, max: 3 })
  iv.scenes = [
    { id: 'c1', event: 'e2', slots: {} },
    { id: 'c2', event: 'e3', slots: {} },
  ]
  assert.deepEqual(nextAsk(iv, 0), { kind: 'slot', scene: 'c1', slot: 'happened' })
  // 中身の欄は場面ごとに先に聞き、日付と人は全場面の中身のあとに回す
  const content = ['happened', 'proof', 'made', 'before', 'after', 'stake', 'thought', 'seen'] as const
  for (const sc of iv.scenes) for (const s of content) sc.slots[s] = { text: 'x', quote: 'x' }
  assert.deepEqual(nextAsk(iv, 0), { kind: 'slot', scene: 'c1', slot: 'occasion' })
  for (const sc of iv.scenes) for (const s of ['occasion', 'who'] as const) sc.slots[s] = { unknown: true, quote: '覚えていない' }
  assert.deepEqual(nextAsk(iv, 0), { kind: 'article', slot: 'arc' })
  iv.article.arc = { text: '聞く側から運営へ', quote: '運営をしている' }
  assert.deepEqual(nextAsk(iv, 0), { kind: 'close' })
  iv.closed = { unknown: true, quote: 'はい' }
  assert.deepEqual(nextAsk(iv, 0), { kind: 'done', why: 'filled' })
})

test('わからないが 2 回続いた場面は、残りを聞かずに次の場面へ移る', () => {
  const iv = base()
  iv.gaps = ['2020〜2021 年', '2023〜2025 年']
  iv.scenes = [
    { id: 'c1', event: 'e1', slots: { happened: { unknown: true, quote: '覚えていない' }, proof: { unknown: true, quote: '覚えていない' } }, trail: ['happened', 'proof'] },
    { id: 'c2', event: 'e2', slots: {} },
  ]
  assert.equal(givenUp(iv.scenes[0]), true)
  assert.deepEqual(nextAsk(iv, 0), { kind: 'slot', scene: 'c2', slot: 'happened' })
  // 飛ばした欄は「空」ではなく「飛ばした」と数える
  const c = coverage(iv)
  assert.equal(c.unknown, 2)
  assert.ok(c.skipped > 0)
})

test('問いの上限: 重さで決まり、型と重さが決まる前は 6 問まで', () => {
  const iv = base()
  assert.deepEqual(nextAsk(iv, 15), { kind: 'done', why: 'limit' })
  assert.deepEqual(nextAsk({ ...iv, weight: '軽い' }, 6), { kind: 'done', why: 'limit' })
  assert.deepEqual(nextAsk({ ...emptyInterview() }, 6), { kind: 'done', why: 'limit' })
})

test('軽い記事は、山場が少なく、必須の欄も少ない', () => {
  const iv = { ...base(), weight: '軽い' as const, gaps: ['2020〜2021 年', '2023〜2025 年'] }
  assert.deepEqual(nextAsk(iv, 0), { kind: 'pick', min: 1, max: 2 })
  iv.scenes = [{ id: 'c1', event: 'e2', slots: {} }]
  assert.equal(coverage(iv).total, 4)
})

test('聞き終えたか: 範囲・型・重さ・山場がそろってから。上限に達したら、空の欄が残っていても終える', () => {
  assert.deepEqual(finished(emptyInterview(), 0), { ok: false, missing: '話の範囲 (いつ・何から始まるか)' })
  const iv = base()
  iv.gaps = ['2020〜2021 年', '2023〜2025 年']
  assert.equal(finished(iv, 30).ok, false)
  iv.scenes = [
    { id: 'c1', event: 'e2', slots: {} },
    { id: 'c2', event: 'e3', slots: {} },
  ]
  const r = finished(iv, 3)
  assert.equal(r.ok, false)
  assert.match((r as { missing: string }).missing, /初めて登壇した/)
  assert.deepEqual(finished(iv, 15), { ok: true, why: 'limit' })
})

test('案を写す: 引用が話者の言葉に無い欄は写さず、理由を返す', () => {
  const iv = base()
  iv.scenes = [{ id: 'c1', event: 'e2', slots: {} }]
  const { next, rejected } = mergeInterview(
    iv,
    {
      timeline: [{ id: 'e9', when: '2024', what: '本を書いた', quote: '本を書いて賞をもらった' }],
      slots: [
        { scene: 'c1', slot: 'happened', text: 'スライドを 2 枚飛ばした', quote: 'スライドを 2 枚飛ばした' },
        { scene: 'c1', slot: 'thought', text: '頭が真っ白だった', quote: '頭が真っ白だった' },
        { scene: 'c1', slot: 'seen', unknown: true, quote: '覚えていない' },
      ],
      scenes: ['e3', 'e404'],
      type: '小説',
    },
    said,
  )
  assert.equal(next.timeline.some((e) => e.id === 'e9'), false)
  assert.deepEqual(next.scenes[0].slots.happened, { text: 'スライドを 2 枚飛ばした', quote: 'スライドを 2 枚飛ばした' })
  assert.equal(next.scenes[0].slots.thought, undefined)
  assert.deepEqual(next.scenes[0].slots.seen, { unknown: true, quote: '覚えていない' })
  assert.deepEqual(next.scenes[0].trail, ['happened', 'seen'])
  assert.deepEqual(next.scenes.map((s) => s.event), ['e2', 'e3'])
  // 選択肢に無い型は写さない
  assert.equal(next.type, '体験記')
  assert.equal(rejected.length, 3)
  assert.match(rejected.join('\n'), /本を書いた/)
  assert.match(rejected.join('\n'), /e404/)
  // 元の状態は変えない
  assert.equal(iv.scenes[0].slots.happened, undefined)
})

test('次に聞くことの 1 行は、場面の出来事の名前と欄の聞き方を含む', () => {
  const iv = base()
  iv.scenes = [{ id: 'c1', event: 'e2', slots: {} }]
  assert.match(describe(iv, { kind: 'slot', scene: 'c1', slot: 'after' }), /「初めて登壇した」の後の変化 \(結果として何を、どの手順で/)
})
