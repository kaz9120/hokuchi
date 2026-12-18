// ネタ帳と、前に作った原案。新しい作品は原案を挟まずに始めるので、原案は 2026-12 より前に作ったものだけ。原案ごとに、そこから作ったものを並べる
import { ArrowRight, Sprout, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Badge, Button, EmptyState, EmptyStateTitle, Heading, Skeleton, toast } from 'takibi-design-system'
import { KIND_LABEL } from '../../shared/types'
import { Composer } from '../components/Composer'
import { Markdown } from '../components/Markdown'
import { api, useEvents, useLoad } from '../lib/api'
import { link, navigate } from '../lib/router'

export function Genans({ onChange }: { onChange: () => void }) {
  const { data, error, reload } = useLoad(api.genans, [])
  useEvents('home', { home: () => reload() })
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-[960px] flex-col gap-12 px-4 py-8 md:px-6">
        <NetaList onChange={onChange} />
        <section className="flex flex-col gap-4">
          <div className="flex flex-col gap-1">
            <Heading level={2} size="lg">
              前に作った原案
            </Heading>
            <p className="text-sm text-fg-muted">いまは原案を挟まずに、記事はインタビューから、発表はプロットから始めます。前に決めた原案からも、記事と発表を作れます</p>
          </div>
          {error && <p className="text-danger">{error}</p>}
          {!data && !error && <Skeleton className="h-32" />}
          {data?.length === 0 && (
            <EmptyState variant="compact">
              <EmptyStateTitle>原案はありません</EmptyStateTitle>
            </EmptyState>
          )}
          <ul className="flex flex-col divide-y divide-line-subtle">
            {data?.map((g) => (
              <li key={g.id} className="flex flex-col gap-2 py-4">
                <a {...link(`/works/${g.id}`)} className="group flex items-start gap-3">
                  <span className="flex min-w-0 flex-1 flex-col gap-1">
                    <span className="text-lg font-semibold text-fg-strong group-hover:underline">{g.view || g.title}</span>
                    <span className={g.turn === 'you' ? 'text-sm text-brand' : 'text-sm text-fg-muted'}>{g.turn === 'shipped' ? '決まった' : g.ask}</span>
                  </span>
                  <ArrowRight className="mt-1 size-5 shrink-0 text-fg-subtle" aria-hidden />
                </a>
                {g.made.length > 0 && (
                  <ul className="flex flex-col gap-1 border-l-2 border-line-subtle pl-3 text-sm">
                    {g.made.map((m) => (
                      <li key={m.id}>
                        <a {...link(`/works/${m.id}`)} className="flex flex-wrap items-center gap-2 text-fg hover:underline">
                          <Badge>{KIND_LABEL[m.kind]}</Badge>
                          {m.title}
                          <span className="text-fg-muted">{m.status}</span>
                        </a>
                      </li>
                    ))}
                  </ul>
                )}
              </li>
            ))}
          </ul>
        </section>
      </div>
    </div>
  )
}

function NetaList({ onChange }: { onChange: () => void }) {
  const { data, reload } = useLoad(api.neta, [])
  const run = async (fn: () => Promise<unknown>) => {
    try {
      await fn()
      reload()
      onChange()
    } catch (e) {
      toast.add({ title: String((e as Error).message), type: 'error' })
    }
  }
  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-col gap-1">
        <Heading level={1} size="xl">
          ネタ帳
        </Heading>
        <p className="text-sm text-fg-muted">思いつきの一言です。記事か発表にするまで、Claude は動きません</p>
      </div>
      <Composer
        rows={2}
        quiet
        placeholder="思いついたことを一言で"
        sendLabel="ネタ帳に入れる"
        onSend={async ({ text }) => {
          await api.addNeta(text)
          reload()
          onChange()
        }}
      />
      <ul className="flex flex-col gap-3">
        {data?.map((n) => (
          <li key={n.file} className="flex flex-col gap-3 rounded-lg border border-line-subtle bg-surface-raised p-4">
            <div className="flex items-baseline gap-3">
              <span className="text-sm text-fg-subtle tabular-nums">{n.at}</span>
              <span className="font-semibold text-fg-strong">{n.title}</span>
            </div>
            <NetaBody text={n.text} title={n.title} />
            <div className="flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => void run(async () => navigate(`/works/${(await api.start(n.text, [], n.file, 'note')).id}`))}>
                <Sprout aria-hidden />
                記事にする
              </Button>
              <Button size="sm" variant="secondary" onClick={() => void run(async () => navigate(`/works/${(await api.start(n.text, [], n.file, 'talk')).id}`))}>
                <Sprout aria-hidden />
                発表にする
              </Button>
              <Button size="sm" variant="ghost" className="ml-auto" onClick={() => void run(() => api.trashNeta(n.file))}>
                <Trash2 aria-hidden />
                捨てる
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}

/** ネタの本文。題の行と「〜に話したこと。」の前置きを除き、長ければ畳んで「全部読む」で開く */
function NetaBody({ text, title }: { text: string; title: string }) {
  const [open, setOpen] = useState(false)
  const body = text
    .replace(/^#\s+.+\n+/, '')
    .replace(/^\d{4}-\d{2}-\d{2} に話したこと。\s*\n+/, '')
    .trim()
  if (!body || body === title) return null
  const long = body.length > 160 || body.split('\n').length > 4
  return (
    <div className="flex flex-col items-start gap-1">
      <div className={long && !open ? 'line-clamp-4 text-sm text-fg-muted' : 'text-sm text-fg-muted'}>
        <Markdown text={body} />
      </div>
      {long && (
        <button type="button" className="motion-press text-sm text-brand hover:underline" aria-expanded={open} onClick={() => setOpen(!open)}>
          {open ? '畳む' : '全部読む'}
        </button>
      )}
    </div>
  )
}
