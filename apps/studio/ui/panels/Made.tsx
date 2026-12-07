// ここから作る・ここから作ったもの。原案からは記事と発表、本編からは予告編
import { Megaphone, Presentation, StickyNote } from 'lucide-react'
import { useState } from 'react'
import { Badge, Button, toast } from 'takibi-design-system'
import type { Kind } from '../../shared/types'
import { KIND_LABEL } from '../../shared/types'
import { Composer } from '../components/Composer'
import { api } from '../lib/api'
import { link, navigate } from '../lib/router'
import type { WorkCtx } from '../pages/Work'
import { Section } from './common'

const ICON = { note: StickyNote, talk: Presentation, trailer: Megaphone }
const ASK: Record<'note' | 'talk' | 'trailer', string> = {
  note: '誰に届けたいか、どこに載せるか（アドベントカレンダーの何日目か）など。決まっていなければ空のままで',
  talk: 'どこで話すか。イベントの URL、日付、持ち時間など',
  trailer: 'どこに流すか、何をしてほしいか。決まっていなければ空のままで',
}

export function Made({ ctx }: { ctx: WorkCtx }) {
  const w = ctx.view.work
  const made = ctx.view.family.filter((f) => f.rel === 'made')
  const kinds: ('note' | 'talk' | 'trailer')[] = w.kind === 'genan' ? (w.decided.genan ? ['note', 'talk'] : []) : w.kind === 'trailer' || (w.kind === 'talk' && w.decided.scope !== 'public') ? [] : ['trailer']
  const [open, setOpen] = useState<'note' | 'talk' | 'trailer' | null>(null)
  if (!kinds.length && !made.length) return null
  const start = async (kind: Kind, text = '', files: { name: string; data: string }[] = []) => navigate(`/works/${(await api.make(w.id, kind, text, files)).id}`)
  return (
    <Section title={w.kind === 'genan' ? 'この原案から作る' : '知らせる'} hint={w.kind === 'genan' && !w.settledAt && w.decided.genan ? '前に決めた原案から作ります' : undefined}>
      {kinds.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {kinds.map((k) => {
            const Icon = ICON[k]
            return (
              <Button key={k} variant="secondary" aria-expanded={open === k} onClick={() => setOpen(open === k ? null : k)}>
                <Icon aria-hidden />
                {k === 'trailer' ? '予告編を作る' : `${KIND_LABEL[k]}にする`}
              </Button>
            )
          })}
        </div>
      )}
      {open && (
        <div className="flex flex-col gap-2">
          <Composer rows={2} autoFocus placeholder={ASK[open]} sendLabel="この内容で始める" onSend={({ text, files }) => start(open, text, files)} />
          <Button variant="ghost" size="sm" className="self-start" onClick={() => void start(open).catch((e) => toast.add({ title: String(e.message), type: 'error' }))}>
            何も足さずに始める
          </Button>
        </div>
      )}
      {made.length > 0 && (
        <ul className="flex flex-col gap-1">
          {made.map((m) => (
            <li key={m.id}>
              <a {...link(`/works/${m.id}`)} className="motion-press-surface flex flex-wrap items-center gap-x-3 gap-y-1 rounded-md px-3 py-2 hover:bg-surface-hover">
                <Badge>{KIND_LABEL[m.kind]}</Badge>
                <span className="min-w-0 truncate font-medium text-fg">{m.title}</span>
                <span className="text-sm text-fg-muted">{m.status}</span>
              </a>
            </li>
          ))}
        </ul>
      )}
    </Section>
  )
}
