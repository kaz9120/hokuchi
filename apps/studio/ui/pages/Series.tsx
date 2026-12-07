// シリーズ。大きな問いと、答えに近づく日付、そこで出した本編を 1 本の線に並べる
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Badge, Button, EmptyState, EmptyStateDescription, EmptyStateTitle, Field, FieldLabel, Heading, Input, Skeleton, Textarea, cn, toast } from 'takibi-design-system'
import type { Series, SeriesView } from '../../shared/types'
import { KIND_LABEL } from '../../shared/types'
import { api, useLoad } from '../lib/api'
import { link } from '../lib/router'

export function SeriesPage() {
  const { data, error, reload } = useLoad(api.series, [])
  const [editing, setEditing] = useState<string | null>(null)
  const save = async (s: Partial<Series>) => {
    try {
      await api.saveSeries(s)
      setEditing(null)
      reload()
    } catch (e) {
      toast.add({ title: String((e as Error).message), type: 'error' })
    }
  }
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-[860px] flex-col gap-10 px-4 py-8 md:px-6">
        <div className="flex flex-wrap items-start gap-4">
          <div className="flex min-w-0 flex-1 basis-80 flex-col gap-1">
            <Heading level={1} size="xl">
              シリーズ
            </Heading>
            <p className="text-fg-muted">答えがまだ出ていない問いを、何本かで追います。続きを待ってもらうためのものです</p>
          </div>
          {editing !== 'new' && (
            <Button variant="secondary" onClick={() => setEditing('new')}>
              <Plus aria-hidden />
              シリーズを足す
            </Button>
          )}
        </div>
        {editing === 'new' && <SeriesForm onSave={save} onCancel={() => setEditing(null)} />}
        {error && <p className="text-danger">{error}</p>}
        {!data && !error && <Skeleton className="h-48" />}
        {data?.length === 0 && editing !== 'new' && (
          <EmptyState variant="compact">
            <EmptyStateTitle>シリーズはまだありません</EmptyStateTitle>
            <EmptyStateDescription>大会や公開日のように、答えが出る日のある問いから始めます</EmptyStateDescription>
          </EmptyState>
        )}
        {data?.map((s) => (editing === s.id ? <SeriesForm key={s.id} series={s} onSave={save} onCancel={() => setEditing(null)} /> : <Line key={s.id} series={s} onEdit={() => setEditing(s.id)} />))}
      </div>
    </div>
  )
}

function Line({ series: s, onEdit }: { series: SeriesView; onEdit: () => void }) {
  const today = new Date().toLocaleDateString('sv-SE')
  const points = [
    ...s.milestones.map((m) => ({ date: m.date, node: m.url ? <a href={m.url} target="_blank" rel="noreferrer" className="text-fg hover:underline">{m.what}</a> : <span className="text-fg">{m.what}</span> })),
    ...s.works.map((w) => ({
      date: w.date ?? '',
      node: (
        <a {...link(`/works/${w.id}`)} className="flex flex-wrap items-center gap-2 text-fg hover:underline">
          <Badge>{KIND_LABEL[w.kind]}</Badge>
          {w.title}
          {!w.shipped && <span className="text-sm text-fg-muted">作っている途中</span>}
        </a>
      ),
    })),
  ].sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999'))
  const next = points.findIndex((p) => p.date && p.date >= today)
  return (
    <section className="flex flex-col gap-4">
      <div className="flex items-start gap-3">
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <span className="text-sm text-fg-muted">{s.name}</span>
          <Heading level={2} size="lg">
            {s.question}
          </Heading>
        </div>
        <Button variant="ghost" size="icon-sm" aria-label={`${s.name} を直す`} onClick={onEdit}>
          <Pencil aria-hidden />
        </Button>
      </div>
      <ol className="flex flex-col border-l-2 border-line-subtle">
        {points.map((p, i) => (
          <li key={i} className="relative grid gap-x-4 py-2 pl-5 sm:grid-cols-[7rem_1fr]">
            <span className={cn('absolute top-4 -left-[7px] size-3 rounded-full border-2 border-surface', i === next ? 'bg-brand' : p.date && p.date < today ? 'bg-fg-subtle' : 'bg-line-strong')} aria-hidden />
            <span className={cn('text-sm tabular-nums sm:pt-0.5', i === next ? 'font-semibold text-brand' : 'text-fg-muted')}>{p.date || '日付は未定'}</span>
            {p.node}
          </li>
        ))}
      </ol>
    </section>
  )
}

function SeriesForm({ series, onSave, onCancel }: { series?: Series; onSave: (s: Partial<Series>) => Promise<void>; onCancel: () => void }) {
  const [s, set] = useState<Partial<Series> & { milestones: Series['milestones'] }>({ id: series?.id, name: series?.name ?? '', question: series?.question ?? '', milestones: series?.milestones ?? [{ date: '', what: '' }] })
  const at = (i: number, patch: Partial<Series['milestones'][number]>) => set({ ...s, milestones: s.milestones.map((m, j) => (j === i ? { ...m, ...patch } : m)) })
  return (
    <form
      className="flex flex-col gap-4 rounded-lg border border-line-subtle bg-surface-raised p-4"
      onSubmit={(e) => {
        e.preventDefault()
        void onSave(s)
      }}
    >
      <Field>
        <FieldLabel>名前</FieldLabel>
        <Input value={s.name} onChange={(e) => set({ ...s, name: e.target.value })} />
      </Field>
      <Field>
        <FieldLabel>大きな問い（答えが、これから起きることで決まるもの）</FieldLabel>
        <Textarea rows={2} value={s.question} onChange={(e) => set({ ...s, question: e.target.value })} />
      </Field>
      <div className="flex flex-col gap-2">
        <span className="text-sm text-fg-muted">日付（大会、登壇、公開日。過去の記事は URL を付けて並べます）</span>
        {s.milestones.map((m, i) => (
          <div key={i} className="grid items-center gap-2 sm:grid-cols-[10rem_1fr_1fr_auto]">
            <Input type="date" value={m.date} onChange={(e) => at(i, { date: e.target.value })} aria-label="日付" />
            <Input value={m.what} onChange={(e) => at(i, { what: e.target.value })} aria-label="何があるか" placeholder="何があるか" />
            <Input value={m.url ?? ''} onChange={(e) => at(i, { url: e.target.value || undefined })} aria-label="URL" placeholder="URL（任意）" />
            <Button type="button" variant="ghost" size="icon-sm" aria-label="この日付を消す" onClick={() => set({ ...s, milestones: s.milestones.filter((_, j) => j !== i) })}>
              <Trash2 aria-hidden />
            </Button>
          </div>
        ))}
        <Button type="button" variant="ghost" size="sm" className="self-start" onClick={() => set({ ...s, milestones: [...s.milestones, { date: '', what: '' }] })}>
          <Plus aria-hidden />
          日付を足す
        </Button>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" onClick={onCancel}>
          やめる
        </Button>
        <Button type="submit">保存する</Button>
      </div>
    </form>
  )
}
