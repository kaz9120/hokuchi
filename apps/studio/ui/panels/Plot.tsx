// プロットの面。誰に、どの問いで届けるかを選ぶ。案は条件を満たすものだけで、順位は付けない。選んだ案は、その場で直せる
import { Check } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Field, FieldLabel, Input, Textarea, ToggleGroup, ToggleGroupItem, cn } from 'takibi-design-system'
import type { EventInfo, Plot, Scope } from '../../shared/types'
import type { WorkCtx } from '../pages/Work'
import { Asks } from './Asks'
import { SeriesPick } from './Genan'
import { Advance, Frame, Section, waitingNote } from './common'
import { useDraft } from './useDraft'
import { useDesign, WordField } from './words'

export function PlotPanel({ ctx }: { ctx: WorkCtx }) {
  const { work, proposals: p } = ctx.view
  const talk = work.kind === 'talk'
  const plots = p.plots ?? []
  const key = JSON.stringify(plots)
  const [at, setAt] = useState<number | null>(null)
  const [plot, setPlot] = useState<Plot | null>(work.decided.plot ?? null)
  const [event, setEvent] = useDraft<EventInfo>(p.event, work.decided.event, {})
  const [scope, setScope] = useDraft<Scope>(p.scope, work.decided.scope, 'internal')
  const [dir, setDir] = useDraft<string>(p.talkDir, work.talk?.dir, '')
  // 原案の無い発表は、外に出さない範囲をこの段で聞く。Claude が聞いて書いた答えを、話者がここで直せる
  const askNg = talk && !work.decided.genan
  const [ng, setNg] = useDraft<string[] | null>(p.ng, work.decided.ng, null)
  const pick = (i: number) => {
    setAt(i)
    setPlot(plots[i])
  }
  // Claude が案を書き直したら、選んでいた番号の新しい案に合わせる。話した内容から選ばれたと分かるときは、それを選ぶ
  useEffect(() => {
    const i = p.picked?.plot ?? at
    if (i !== null && i !== undefined && plots[i]) pick(i)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, p.picked?.plot])
  return (
    <Frame
      ctx={ctx}
      title="プロット"
      lead={`誰に、どの問いで届けるかを選びます。いちばん${talk ? '話したい' : '書きたい'}ものを選んでください`}
      footer={<Advance ctx={ctx} action="decide-plot" label={talk ? 'このプロットで絵コンテへ' : 'このプロットで書く'} disabled={!plot} hint={plot ? undefined : '問いを選ぶと進めます'} payload={() => ({ decided: { plot, event, scope, ...(askNg && ng ? { ng: ng.filter((x) => x.trim()) } : {}) }, talkDir: dir })} />}
    >
      <Section title="問い" hint={plots.length ? `${plots.length}つとも条件を満たすと Claude が見たものです。並び順に意味はありません` : (waitingNote(ctx) ?? '条件を満たす問いが、まだありません')}>
        <div className="flex flex-col gap-2" role="radiogroup" aria-label="問い">
          {plots.map((x, i) => {
            const on = i === at
            return (
              <button
                type="button"
                key={i}
                role="radio"
                aria-checked={on}
                onClick={() => pick(i)}
                className={cn('motion-press-surface flex items-start gap-3 rounded-lg border px-4 py-3 text-left', on ? 'border-brand bg-brand-soft' : 'border-line-subtle bg-surface-raised hover:border-line-strong')}
              >
                <span className={cn('mt-1.5 flex size-4 shrink-0 items-center justify-center rounded-full border', on ? 'border-brand bg-brand text-fg-on-brand' : 'border-line-strong')}>{on && <Check className="size-3" aria-hidden />}</span>
                <span className="flex min-w-0 flex-col gap-1.5">
                  <span className="text-lg font-semibold text-fg-strong">{x.question}</span>
                  <span className="text-sm text-fg-muted">届けたい人: {x.reader?.who}</span>
                  <span className="text-sm text-fg-muted">終わり: {x.ending}</span>
                </span>
              </button>
            )
          })}
        </div>
        <Conditions />
      </Section>
      <Asks ctx={ctx} title={plots.length ? 'まだ無い話' : '問いを立てるのに足りない話'} />
      {plot && <PlotForm plot={plot} set={setPlot} talk={work.kind === 'talk'} />}
      {askNg && (
        <Section title="外に出さない話" hint={ng ? '話者の言い方を『』で 1 行に 1 つ。プロット・絵コンテ・スライドにこの言い方が残っていると、先に進めません。無ければ空のまま進めます' : 'まだ聞いていません。Claude の問いに答えると入ります'}>
          <Textarea rows={2} value={(ng ?? []).join('\n')} onChange={(e) => setNg(e.target.value.split('\n'))} placeholder="『社内の呼び名』" aria-label="外に出さない話" />
        </Section>
      )}
      {talk && (
        <Section title="場">
          <div className="grid gap-3 md:grid-cols-2">
            <Field>
              <FieldLabel>イベント</FieldLabel>
              <Input value={event.name ?? ''} onChange={(e) => setEvent({ ...event, name: e.target.value })} />
            </Field>
            <Field>
              <FieldLabel>イベントのページ</FieldLabel>
              <Input value={event.url ?? ''} onChange={(e) => setEvent({ ...event, url: e.target.value })} placeholder="https://" />
            </Field>
            <Field>
              <FieldLabel>発表する日</FieldLabel>
              <Input type="date" value={event.date ?? ''} onChange={(e) => setEvent({ ...event, date: e.target.value })} />
            </Field>
            <Field>
              <FieldLabel>持ち時間（分）</FieldLabel>
              <Input type="number" value={event.minutes ?? ''} onChange={(e) => setEvent({ ...event, minutes: Number(e.target.value) || undefined })} />
            </Field>
          </div>
          <ToggleGroup variant="segmented" size="sm" value={[scope]} onValueChange={(v) => v[0] && setScope(v[0] as Scope)} aria-label="公開範囲">
            <ToggleGroupItem value="internal">社内</ToggleGroupItem>
            <ToggleGroupItem value="public">公開（slides.y-kaz.com）</ToggleGroupItem>
          </ToggleGroup>
          <Field>
            <FieldLabel>フォルダの名前（日付_タグ_演題。発表の URL は日付とタグから作られます）</FieldLabel>
            <Input value={dir} disabled={!!work.talk?.dir} onChange={(e) => setDir(e.target.value)} placeholder="2027_01_08_burikaigi_演題" className="font-mono" />
          </Field>
        </Section>
      )}
      {talk && <SeriesPick ctx={ctx} />}
    </Frame>
  )
}

/** よい問いの 5 つの条件。design/words.yaml から出す */
function Conditions() {
  const d = useDesign()
  if (!d) return null
  return (
    <details className="text-sm text-fg-muted">
      <summary className="cursor-pointer hover:text-fg">よい問いの {d.conditions.length}つの条件</summary>
      <ol className="mt-2 flex list-decimal flex-col gap-1.5 pl-5">
        {d.conditions.map((c) => (
          <li key={c.name}>
            <span className="text-fg">{c.name}</span>: {c.check}（防ぎたいこと: {c.prevent}）
          </li>
        ))}
      </ol>
    </details>
  )
}

function PlotForm({ plot: p, set, talk }: { plot: Plot; set: (p: Plot) => void; talk: boolean }) {
  const lines = (k: 'flow' | 'need' | 'out' | 'voice', label: string, rows = 3) => (
    <Field>
      <FieldLabel>{label}</FieldLabel>
      <Textarea rows={rows} value={(p[k] ?? []).join('\n')} onChange={(e) => set({ ...p, [k]: e.target.value.split('\n') })} />
    </Field>
  )
  const move = (k: keyof Plot['move'], label: string) => (
    <label className="grid items-start gap-2 text-sm text-fg-muted md:grid-cols-[6rem_1fr]">
      <span className="md:pt-2">{label}</span>
      <Textarea rows={1} value={p.move?.[k] ?? ''} onChange={(e) => set({ ...p, move: { ...p.move, [k]: e.target.value } })} />
    </label>
  )
  return (
    <Section title="選んだプロット" hint={talk ? '絵コンテは、このプロットと話した記録から書かれます。その場で直せます' : 'その場で直せます'}>
      <WordField id="question">
        <Textarea rows={2} value={p.question} onChange={(e) => set({ ...p, question: e.target.value })} />
      </WordField>
      <WordField id="reader">
        <Textarea rows={2} value={p.reader?.who ?? ''} onChange={(e) => set({ ...p, reader: { ...p.reader, who: e.target.value } })} />
      </WordField>
      <div className="grid gap-3 md:grid-cols-2">
        <Field>
          <FieldLabel>すでに知っていること</FieldLabel>
          <Textarea rows={2} value={p.reader?.knows ?? ''} onChange={(e) => set({ ...p, reader: { ...p.reader, knows: e.target.value } })} />
        </Field>
        <Field>
          <FieldLabel>いま引っかかっていること</FieldLabel>
          <Textarea rows={2} value={p.reader?.stuck ?? ''} onChange={(e) => set({ ...p, reader: { ...p.reader, stuck: e.target.value } })} />
        </Field>
      </div>
      <WordField id="opening">
        <Textarea rows={2} value={p.opening} onChange={(e) => set({ ...p, opening: e.target.value })} />
      </WordField>
      <WordField id="move">
        <div className="flex flex-col gap-2">
          {move('before', '前')}
          {move('event', 'あったこと')}
          {move('after', '後')}
        </div>
      </WordField>
      <WordField id="ending">
        <Textarea rows={2} value={p.ending} onChange={(e) => set({ ...p, ending: e.target.value })} />
      </WordField>
      <WordField id="path" label="通り道（1行に1つ、3つまで）">
        <Textarea rows={3} value={(p.path ?? []).join('\n')} onChange={(e) => set({ ...p, path: e.target.value.split('\n') })} />
      </WordField>
      {lines('voice', '話者の言葉（記録から言い換えずに。1行に1つ、10行まで）', 5)}
      <Field>
        <FieldLabel>置くもの（背景・リンク・画像。1行に1つ）</FieldLabel>
        <Textarea rows={3} value={(p.put ?? []).join('\n')} onChange={(e) => set({ ...p, put: e.target.value.split('\n') })} />
      </Field>
      {!talk && (
        <Field>
          <FieldLabel>重さ</FieldLabel>
          <Input value={p.weight ?? ''} onChange={(e) => set({ ...p, weight: e.target.value })} />
        </Field>
      )}
      {lines('flow', talk ? '持ち時間での流れ（1行に出来事1つと秒数。5行まで）' : '流れ（長い記事だけ。1行にいちばん厚く書く所と配分。3行まで）', talk ? 5 : 3)}
      {talk && lines('need', '画面に要る実物（写真・画面・QR。手元にあるか、公開してよいか）')}
      {lines('out', '入れない話（1行に1つ）', 2)}
    </Section>
  )
}
