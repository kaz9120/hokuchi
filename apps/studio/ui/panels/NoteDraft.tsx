// 記事の「原稿」の面。段落ごとに読み、その場で直すか、段落を指して話す。
// lint の指摘と、話した記録に無い数字は、段落の横に出す
import { TriangleAlert } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Badge, Button, Textarea, toast } from 'takibi-design-system'
import type { Block, Finding, NoteView } from '../../shared/types'
import { api, fileUrl } from '../lib/api'
import type { WorkCtx } from '../pages/Work'
import { Advance, Frame, PointButton, Section } from './common'
import { PlotCard } from './PlotCard'
import { PlotFix } from './PlotFix'

export function NoteDraft({ ctx }: { ctx: WorkCtx }) {
  const note = ctx.view.note
  if (!note) return null
  const ng = note.findings.filter((f) => f.rule === 'ng').length
  const errors = note.findings.filter((f) => f.level !== 'info' && f.rule !== 'ng').length
  return (
    <Frame
      ctx={ctx}
      title="原稿"
      lead={ctx.view.revising ? '公開した本文は書き換えず、最後に追記します' : ctx.view.work.decided.interview ? 'インタビューで集めた材料と話した記録から書いています。直したい段落を指して話してください' : '初稿は、プロットだけから書いています。足したい話があれば、会話で話してください'}
      footer={<Advance ctx={ctx} action="to-publish" label={ctx.view.revising ? '追記を公開する' : '公開の準備へ'} disabled={!note.blocks.length || ng > 0} hint={note.blocks.length ? `${note.total}字${ng ? `・外に出さない言い方が ${ng}か所に残っています` : ''}${errors ? `・lint の指摘 ${errors}件` : ''}` : undefined} />}
    >
      {ctx.view.work.decided.interview && !ctx.view.revising && <Judged ctx={ctx} />}
      {ctx.view.work.decided.plot && <PlotCard plot={ctx.view.work.decided.plot} />}
      <PlotFix ctx={ctx} />
      <Section title="本文" hint={note.blocks.length ? '段落を押すと直せます' : ctx.locked ? 'Claude が書いています。書けた段落から出ます' : 'まだ原稿はありません'}>
        <ol className="flex flex-col">
          {note.blocks.map((b) => (
            <Paragraph key={`${b.n}-${b.head}`} ctx={ctx} block={b} note={note} findings={note.findings.filter((f) => f.n === b.n)} />
          ))}
        </ol>
        {note.findings.some((f) => f.n === null) && (
          <ul className="flex flex-col gap-1 text-sm text-fg-muted">
            {note.findings
              .filter((f) => f.n === null)
              .map((f, i) => (
                <li key={i}>
                  <FindingBadge f={f} /> {f.message}
                </li>
              ))}
          </ul>
        )}
      </Section>
      <Wave note={note} />
    </Frame>
  )
}

/** 見出しごとの字数。どこがいちばん厚いかを見る */
function Wave({ note }: { note: NoteView }) {
  if (note.chars.length < 2 || !note.blocks.length) return null
  const max = Math.max(...note.chars.map((c) => c.chars), 1)
  return (
    <Section title="見出しごとの字数" hint="「動くところ」がいちばん厚いかを見る">
      <ul className="flex flex-col gap-1.5">
        {note.chars.map((c, i) => (
          <li key={i} className="grid grid-cols-[minmax(0,12rem)_1fr_4rem] items-center gap-3 text-sm">
            <span className="truncate text-fg-muted">{c.title}</span>
            <span className="relative h-3 rounded-sm bg-surface-sunken">
              <span className="absolute inset-y-0.5 left-0 rounded-sm bg-fg-subtle" style={{ width: `${(c.chars / max) * 100}%` }} />
            </span>
            <span className="text-right text-fg-muted tabular-nums">{c.chars}字</span>
          </li>
        ))}
      </ul>
    </Section>
  )
}

function FindingBadge({ f }: { f: Finding }) {
  return <Badge variant={f.level === 'error' ? 'danger' : f.level === 'warn' ? 'warning' : 'neutral'}>{f.level === 'error' ? '直す' : f.level === 'warn' ? '注意' : '参考'}</Badge>
}

function Paragraph({ ctx, block: b, note, findings }: { ctx: WorkCtx; block: Block; note: NoteView; findings: Finding[] }) {
  const [editing, setEditing] = useState(false)
  const [text, setText] = useState(b.text)
  useEffect(() => setText(b.text), [b.text])
  const label = b.kind === 'heading' ? `見出し「${b.text.replace(/^#+\s*/, '').slice(0, 20)}」` : `段落 ${b.n}`
  const save = async () => {
    if (text === b.text) return setEditing(false)
    try {
      ctx.set(await api.paragraph(ctx.id, b.n, text, note.version))
      setEditing(false)
    } catch (e) {
      // ほかで変わっていたら、打った文は残したまま知らせる。読み直してから貼り直せる
      toast.add({ title: String((e as Error).message), description: '打った文は欄に残しています。コピーしてから読み直してください', type: 'error' })
    }
  }
  return (
    <li className="group relative grid grid-cols-1 gap-2 border-b border-line-subtle py-3 last:border-0 md:grid-cols-[1fr_14rem]">
      <div className="min-w-0">
        {editing ? (
          <Textarea autoFocus rows={Math.max(2, Math.ceil(text.length / 40))} value={text} onChange={(e) => setText(e.target.value)} onBlur={save} onKeyDown={(e) => e.key === 'Escape' && (setText(b.text), setEditing(false))} aria-label={`${label}を直す`} />
        ) : (
          <button type="button" disabled={ctx.locked} onClick={() => setEditing(true)} className="block w-full cursor-text rounded-md px-2 py-1 text-left hover:bg-surface-hover disabled:cursor-default disabled:hover:bg-transparent">
            <Rendered ctx={ctx} block={b} />
          </button>
        )}
      </div>
      <div className="flex flex-col items-start gap-1.5 text-sm">
        {findings.map((f, i) => (
          <p key={i} className="flex items-start gap-1.5 text-fg-muted">
            <FindingBadge f={f} />
            <span>{f.message}</span>
          </p>
        ))}
        <PointButton ctx={ctx} anchor={{ ref: `p${b.n}`, label, quote: b.text.replace(/\s+/g, ' ').slice(0, 30) }} className="opacity-60 group-hover:opacity-100 focus-visible:opacity-100" />
      </div>
    </li>
  )
}

function Rendered({ ctx, block: b }: { ctx: WorkCtx; block: Block }) {
  if (b.kind === 'heading') return <span className="text-xl font-semibold text-fg-strong">{b.text.replace(/^#+\s*/, '')}</span>
  if (b.kind === 'image') {
    const src = b.text.match(/\]\(([^)\s]+)/)?.[1]
    const cap = b.text.split('\n')[1]?.replace(/^\*|\*$/g, '')
    return (
      <span className="flex flex-col gap-1">
        {src && <img src={src.startsWith('http') ? src : fileUrl(ctx.id, src)} alt="" className="max-h-72 w-auto self-start rounded-md border border-line-subtle" />}
        {cap && <span className="text-sm text-fg-muted">{cap}</span>}
      </span>
    )
  }
  if (b.kind === 'embed') return <span className="text-sm text-info underline">{b.text}</span>
  if (b.kind === 'comment') return <span className="text-sm text-fg-subtle">{b.text}</span>
  return (
    <span className="whitespace-pre-wrap text-base leading-8 text-fg">
      {b.text}
      {b.chars > 120 && (
        <span className="ml-2 inline-flex items-center gap-0.5 text-xs text-warning">
          <TriangleAlert className="size-3" aria-hidden />
          {b.chars}字
        </span>
      )}
    </span>
  )
}

/** インタビューから書いた原稿の判定。段落の材料の照合と、守ること 5 つ。直しの種類で、戻る段を選べる */
function Judged({ ctx }: { ctx: WorkCtx }) {
  const { work } = ctx.view
  const j = work.judge
  const status = !j ? 'まだ判定していません' : !j.fromOk ? '材料を指せない段落があります' : j.criteriaOk ? `守ること ${work.decided.criteria?.length ?? 0} つは、すべて はい` : j.failed?.length ? '守ることに「いいえ」が残っています' : '守ることを判定しています'
  return (
    <Section title="判定" hint={work.decided.core ? `何の記事か: ${work.decided.core}` : undefined}>
      <p className="text-fg">{status}{j?.rounds ? ` (自動で直した回数 ${j.rounds})` : ''}</p>
      {!!j?.failed?.length && (
        <ul className="list-disc pl-5 text-sm text-fg-muted">
          {j.failed.slice(0, 8).map((f, i) => (
            <li key={i}>{f}</li>
          ))}
        </ul>
      )}
      <ul className="flex flex-col gap-1 text-sm text-fg-muted">
        {(work.decided.criteria ?? []).map((c, i) => (
          <li key={i}>・{c.text}</li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" size="sm" disabled={ctx.locked} onClick={() => void ctx.press('judge')}>
          判定する
        </Button>
        <Button variant="ghost" size="sm" disabled={ctx.locked} onClick={() => void ctx.press('back-to-interview')}>
          材料が足りない: インタビューに戻る
        </Button>
        <Button variant="ghost" size="sm" disabled={ctx.locked} onClick={() => void ctx.press('step-back')}>
          守ること・何の記事かが違う: 決める段に戻る
        </Button>
      </div>
      <p className="text-sm text-fg-subtle">言い方や温度が違うときは、段落を指して話してください。直した段落を見本に、ほかも合わせます</p>
    </Section>
  )
}
