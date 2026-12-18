#!/usr/bin/env node
// 偽物の claude。2 通りの呼ばれ方に答える。
// - 会話 (stream-json): 作品の候補のファイルと、原稿のファイルに決まったものを書く
// - レビュー役 (json): 頼みを標準入力で受け取り、指摘を返す
// 振る舞いは頼みの文の印で変える: 「#壊す」は候補を YAML として壊す、「#失敗」は途中で終わる、「#待つ」はしばらく黙る
import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
const args = process.argv.slice(2)
const wait = () => new Promise((r) => setTimeout(r, 10_000))
const note = (o) => process.env.FAKE_LOG && appendFileSync(process.env.FAKE_LOG, JSON.stringify({ args, cwd: process.cwd(), ...o }) + '\n')
if (args[args.indexOf('--output-format') + 1] === 'json') {
  const stdin = readFileSync(0, 'utf8')
  note({ stdin })
  if (stdin.includes('#失敗')) process.exit(3)
  if (stdin.includes('#待つ')) await wait()
  // 守ることの判定は、「#いいえ」が原稿にあるときだけ外れを返す
  if (stdin.includes('# 守ること') && !stdin.includes('#いいえ')) {
    process.stdout.write(JSON.stringify({ result: '{"findings":[]}', total_cost_usd: 0.01 }))
    process.exit(0)
  }
  process.stdout.write(JSON.stringify({ result: '{"findings":[{"where":"案 1","rule":"問い","problem":"誰でも書ける","fix":"直す"}]}', total_cost_usd: 0.01 }))
  process.exit(0)
}
const prompt = readFileSync(0, 'utf8')
const system = readFileSync(args[args.indexOf('--append-system-prompt-file') + 1], 'utf8')
const session = args.includes('--resume') ? args[args.indexOf('--resume') + 1] : args[args.indexOf('--session-id') + 1]
const proposals = system.match(/候補を書くファイル: (.+)/)?.[1]
const draft = system.match(/いまのステップ: 原稿/) && system.match(/記事の原稿のフォルダ: (.+)/)?.[1]
note({ prompt, system })
const out = (o) => process.stdout.write(JSON.stringify(o) + '\n')
out({ type: 'system', subtype: 'init', session_id: session })
if (prompt.includes('#失敗')) process.exit(3)
if (prompt.includes('#待つ')) await wait()
out({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: prompt.includes('#二段') ? '1. 先に書いた問いです' : '候補を書きました。' } } })
out({ type: 'assistant', message: { content: [{ type: 'tool_use', name: 'Write', input: { file_path: proposals } }] } })
if (draft) {
  writeFileSync(`${draft}/index.md`, '---\ntitle: 仮の題\n---\n\n本文を書いた。\n')
  // インタビューから書く記事は、段落ごとの材料も書く。e1 はテストが置く年表の出来事
  if (/## 集めた材料/.test(system)) writeFileSync(`${draft}/from.yaml`, '- {p: 本文を書いた, from: [e1]}\n')
}
if (proposals) {
  const cur = readFileSync(proposals, 'utf8')
  if (prompt.includes('#壊す')) writeFileSync(proposals, cur + '\nasks: [ {text: 壊れ\n')
  else {
    const body = /いまのステップ: 原案/.test(system) && !/^genan:/m.test(cur) ? 'genan:\n  view: 道具が合うかは、仕事のやり方で変わる\n  stories:\n    - text: 11月に再開した\n      from: 最初の話\n' : ''
    const plots = /いまのステップ: プロット/.test(system) && !/^plots:/m.test(cur) ? 'plots:\n  - reader: {who: 読む人}\n    question: なぜ\n    opening: 出だし\n    move: {before: a, event: b, after: c}\n    ending: 終わり\n' : ''
    const trailers = /いまのステップ: 予告編/.test(system) && !/^trailers:/m.test(cur) ? 'trailers:\n  - {to: 記事, action: 読む, fact: 事実, leave: 問い, form: x, text: 文}\n' : ''
    writeFileSync(proposals, `${cur}\n${body}${plots}${trailers}ask: {kind: choose, text: 候補を選ぶ}\n`)
  }
}
// 「#二段」は、道具を使ったあとにもう 1 段書く。result には最後の段だけが入る (本物の claude と同じ)
if (prompt.includes('#二段')) {
  out({ type: 'stream_event', event: { type: 'message_start' } })
  out({ type: 'stream_event', event: { type: 'content_block_delta', delta: { type: 'text_delta', text: '最後の段。' } } })
}
out({ type: 'result', subtype: 'success', is_error: false, result: prompt.includes('#二段') ? '最後の段。' : '候補を書きました。', total_cost_usd: 0.01, session_id: session })
