// 記事の「インタビュー」の面。Claude が 1 問ずつ聞き、答えから年表と場面の欄を埋める。
// どの欄が埋まったかと、次に何を聞くかはサーバが決める。話者は会話で答えるだけ
import { Badge, cn } from 'takibi-design-system'
import { ARTICLE_SLOTS, SLOTS, isFilled, isUnknown, requiredOf, type Interview, type SlotId } from '../../shared/interview'
import type { WorkCtx } from '../pages/Work'
import { Advance, Frame, Section } from './common'
import { SeriesPick } from './Genan'

export function InterviewPanel({ ctx }: { ctx: WorkCtx }) {
  const view = ctx.view.interview
  if (!view) return null
  const { state, coverage: c } = view
  return (
    <Frame
      ctx={ctx}
      title="インタビュー"
      lead="Claude が 1 問ずつ聞きます。会話で答えてください。覚えていないことは「覚えていない」で大丈夫です"
      footer={<Advance ctx={ctx} action="decide-interview" label="聞き終えて、決める段へ" disabled={!view.done} hint={view.done ? `問い ${view.asked} / ${view.limit}` : `次に聞くこと: ${view.next}`} />}
    >
      <div className="flex flex-wrap gap-2 text-sm">
        <Badge variant="neutral">問い {view.asked} / {view.limit}</Badge>
        {c.total > 0 && (
          <Badge variant="neutral">
            欄 {c.filled + c.unknown} / {c.total}
            {c.skipped ? `・飛ばした ${c.skipped}` : ''}
          </Badge>
        )}
        {state.type && <Badge variant="info">{state.type}</Badge>}
        {state.weight && <Badge variant="info">{state.weight}</Badge>}
      </div>
      {!view.done && (
        <Section title="次に聞くこと">
          <p className="text-fg">{view.next}</p>
        </Section>
      )}
      {state.span && (
        <Section title="話の範囲">
          <p className="text-fg">
            {state.span.from} 〜 {state.span.to}
          </p>
        </Section>
      )}
      {state.timeline.length > 0 && <Timeline state={state} />}
      {state.scenes.length > 0 && <Scenes state={state} />}
      {view.rejected.length > 0 && (
        <Section title="写せなかった案" hint="話者の言葉に引用が見つからなかったので、材料に入れていません">
          <ul className="list-disc pl-5 text-sm text-fg-muted">
            {view.rejected.map((r, i) => (
              <li key={i}>{r}</li>
            ))}
          </ul>
        </Section>
      )}
      <SeriesPick ctx={ctx} />
    </Frame>
  )
}

function Timeline({ state }: { state: Interview }) {
  const picked = new Set(state.scenes.map((s) => s.event))
  return (
    <Section title="年表" hint="山場に選んだ出来事に印">
      <ol className="flex flex-col gap-1.5">
        {[...state.timeline].sort((a, b) => a.when.localeCompare(b.when)).map((e) => (
          <li key={e.id} className={cn('grid grid-cols-[6rem_1fr] gap-3 text-base', picked.has(e.id) ? 'font-semibold text-fg-strong' : 'text-fg')}>
            <span className="text-fg-muted">{e.when}</span>
            <span>
              {e.what}
              {picked.has(e.id) && <Badge variant="brand" className="ml-2">山場</Badge>}
            </span>
          </li>
        ))}
      </ol>
    </Section>
  )
}

function Scenes({ state }: { state: Interview }) {
  const req = requiredOf(state)
  return (
    <Section title="場面の欄" hint="埋まった欄は話者の言葉の引用つき。わからないと答えた欄も閉じたと数えます">
      <div className="flex flex-col gap-4">
        {state.scenes.map((sc) => {
          const event = state.timeline.find((e) => e.id === sc.event)
          const slots = (Object.keys(SLOTS) as SlotId[]).filter((s) => req.scene.includes(s) || sc.slots[s])
          return (
            <article key={sc.id} className="flex flex-col gap-2 rounded-lg border border-line-subtle bg-surface-raised p-4">
              <p className="font-semibold text-fg-strong">{event?.what ?? sc.event}</p>
              <ul className="flex flex-col gap-1.5 text-sm">
                {slots.map((s) => {
                  const v = sc.slots[s]
                  return (
                    <li key={s} className="grid grid-cols-[8rem_1fr] gap-3">
                      <span className="text-fg-muted">{SLOTS[s].label}</span>
                      <span className={isFilled(v) ? 'text-fg' : 'text-fg-subtle'}>{isFilled(v) ? v.text : isUnknown(v) ? 'わからない' : 'まだ'}</span>
                    </li>
                  )
                })}
              </ul>
            </article>
          )
        })}
        {req.article.length > 0 && (
          <ul className="flex flex-col gap-1.5 text-sm">
            {req.article.map((s) => {
              const v = state.article[s]
              return (
                <li key={s} className="grid grid-cols-[8rem_1fr] gap-3">
                  <span className="text-fg-muted">{ARTICLE_SLOTS[s].label}</span>
                  <span className={isFilled(v) ? 'text-fg' : 'text-fg-subtle'}>{isFilled(v) ? v.text : isUnknown(v) ? 'わからない' : 'まだ'}</span>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </Section>
  )
}
