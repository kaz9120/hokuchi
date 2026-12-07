// 予告編の面。4 つ (連れていく先・次にしてほしいこと・見せる事実・残す問い) と流す文を選び、流したら URL を貼る
import { Check, Copy } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Badge, Button, Field, FieldLabel, Input, Textarea, ToggleGroup, ToggleGroupItem, cn, toast } from 'takibi-design-system'
import type { Trailer, TrailerForm } from '../../shared/types'
import { FORM_LABEL } from '../../shared/types'
import type { WorkCtx } from '../pages/Work'
import { Advance, Frame, Section, waitingNote } from './common'
import { WordField } from './words'

export function TrailerPanel({ ctx }: { ctx: WorkCtx }) {
  const { work, proposals: p } = ctx.view
  const list = p.trailers ?? []
  const key = JSON.stringify(list)
  const [at, setAt] = useState<number | null>(null)
  const [t, set] = useState<Trailer | null>(work.decided.trailer ?? null)
  const pick = (i: number) => {
    setAt(i)
    set(list[i])
  }
  useEffect(() => {
    const i = p.picked?.trailer ?? at
    if (i !== null && i !== undefined && list[i]) pick(i)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, p.picked?.trailer])
  return (
    <Frame
      ctx={ctx}
      title="予告編"
      lead="まだ読んでいない人を、本編へ連れていきます。答えは本編に残します"
      footer={<Advance ctx={ctx} action="decide-trailer" label="この予告編を流す" disabled={!t} hint={t ? undefined : '案を選ぶと進めます'} payload={() => ({ decided: { trailer: t } })} />}
    >
      <Section title="案" hint={list.length ? '並び順に意味はありません' : (waitingNote(ctx) ?? 'まだ案はありません')}>
        <div className="flex flex-col gap-2" role="radiogroup" aria-label="案">
          {list.map((x, i) => (
            <button type="button" key={i} role="radio" aria-checked={i === at} onClick={() => pick(i)} className={cn('motion-press-surface flex flex-col gap-2 rounded-lg border px-4 py-3 text-left', i === at ? 'border-brand bg-brand-soft' : 'border-line-subtle bg-surface-raised hover:border-line-strong')}>
              <span className="flex items-center gap-2 text-sm text-fg-muted">
                <Badge>{FORM_LABEL[x.form] ?? x.form}</Badge>
                見せる事実: {x.fact}
              </span>
              <span className="line-clamp-6 whitespace-pre-wrap text-fg">{x.text}</span>
            </button>
          ))}
        </div>
      </Section>
      {t && (
        <Section title="選んだ案" hint="その場で直せます">
          {(['to', 'action', 'fact', 'leave'] as const).map((k) => (
            <WordField key={k} id={k}>
              <Input value={t[k]} onChange={(e) => set({ ...t, [k]: e.target.value })} />
            </WordField>
          ))}
          <ToggleGroup variant="segmented" size="sm" value={[t.form]} onValueChange={(v) => v[0] && set({ ...t, form: v[0] as TrailerForm })} aria-label="形">
            {(Object.keys(FORM_LABEL) as TrailerForm[]).map((f) => (
              <ToggleGroupItem key={f} value={f}>
                {FORM_LABEL[f]}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
          <Field>
            <FieldLabel>{t.form === 'video' ? '場面の並び' : '流す文'}</FieldLabel>
            <Textarea rows={8} value={t.text} onChange={(e) => set({ ...t, text: e.target.value })} />
          </Field>
          {t.form === 'x' && <p className="text-sm text-fg-muted tabular-nums">{t.text.replace(/https?:\/\/\S+/g, '').replace(/\s/g, '').length}字（URL と空白を除く）</p>}
        </Section>
      )}
    </Frame>
  )
}

export function TrailerDeliver({ ctx }: { ctx: WorkCtx }) {
  const t = ctx.view.work.decided.trailer
  const [url, setUrl] = useState('')
  const [done, setDone] = useState(false)
  if (!t) return null
  return (
    <Frame
      ctx={ctx}
      title="流す"
      lead={t.form === 'video' ? 'ターミナルの Claude Code で動画にしてから、流してください。この予告編の id を伝えると、決めた 4 つを読みます' : 'コピーして、あなたの手で流してください。流したら URL を貼ります'}
      footer={
        <form
          className="flex w-full flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault()
            void ctx.press('posted', { url })
          }}
        >
          <Field className="min-w-[280px] flex-1">
            <FieldLabel>流した投稿の URL</FieldLabel>
            <Input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://x.com/…" />
          </Field>
          <Button type="submit" size="lg" disabled={ctx.locked || !/^https?:\/\/\S+$/.test(url.trim())}>
            流した
          </Button>
        </form>
      }
    >
      <p className="rounded-lg border border-line-subtle bg-surface-raised p-4 whitespace-pre-wrap text-fg">{t.text}</p>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="secondary"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(t.form === 'video' ? `予告編 ${ctx.id} を動画にして` : t.text)
              setDone(true)
              setTimeout(() => setDone(false), 2000)
            } catch (e) {
              toast.add({ title: String((e as Error).message), type: 'error' })
            }
          }}
        >
          {done ? <Check aria-hidden /> : <Copy aria-hidden />}
          {done ? 'コピーしました' : t.form === 'video' ? 'Claude Code に渡す文をコピー' : '文をコピー'}
        </Button>
        <span className="text-sm text-fg-muted">
          連れていく先: {t.to}・次にしてほしいこと: {t.action}
        </span>
      </div>
    </Frame>
  )
}
