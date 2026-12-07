// まだ無い話。Claude が話者に聞いていることを並べ、押すと会話の欄に札を付ける
import type { WorkCtx } from '../pages/Work'
import { PointButton, Section } from './common'

export function Asks({ ctx, title = 'まだ無い話' }: { ctx: WorkCtx; title?: string }) {
  const asks = ctx.view.proposals.asks ?? []
  if (!asks.length) return null
  return (
    <Section title={title} hint="会話で答えると、ここに足されます。答えなくても決められます">
      <ol className="flex flex-col gap-2">
        {asks.map((q, i) => (
          <li key={q} className="flex flex-wrap items-start gap-2 rounded-lg border border-line-subtle bg-surface-raised px-4 py-3">
            <span className="min-w-0 flex-1 basis-60 text-fg">
              {i + 1}. {q}
            </span>
            <PointButton ctx={ctx} anchor={{ ref: `ask:${i}`, label: `問い ${i + 1}`, quote: q.slice(0, 40) }} />
          </li>
        ))}
      </ol>
    </Section>
  )
}
