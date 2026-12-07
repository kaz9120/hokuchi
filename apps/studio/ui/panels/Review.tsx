// 見てもらう。レビュー役を 1 人選んで頼み、出た指摘を、直すか見送るか選ぶ。
// 点数は出さない。何に外れているかと、直す案だけを並べる
import { ScanEye } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Badge, Button, Heading, cn } from 'takibi-design-system'
import { REVIEWERS } from '../../shared/flow'
import type { WorkCtx } from '../pages/Work'

export function AskReview({ ctx }: { ctx: WorkCtx }) {
  const { reviewers, state } = ctx.view
  if (!reviewers.length || state === 'choosing' || state === 'dropped') return null
  return (
    <section className="flex flex-col gap-3" aria-labelledby="review">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <Heading level={3} size="lg" id="review">
          見てもらう
        </Heading>
        <span className="text-sm text-fg-muted">頼まなくても先に進めます。指摘は、直すものだけを選べます</span>
      </div>
      <ul className="grid gap-2 md:grid-cols-2">
        {reviewers.map((r) => (
          <li key={r}>
            <button
              type="button"
              disabled={ctx.locked}
              onClick={() => void ctx.press('review', { by: r })}
              className="motion-press-surface flex h-full w-full items-start gap-3 rounded-lg border border-line-subtle bg-surface-raised px-4 py-3 text-left hover:border-line-strong disabled:opacity-50"
            >
              <ScanEye className="mt-0.5 size-4 shrink-0 text-fg-muted" aria-hidden />
              <span className="flex flex-col gap-0.5">
                <span className="font-medium text-fg-strong">{REVIEWERS[r].label}</span>
                <span className="text-sm text-fg-muted">{REVIEWERS[r].hint}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function ChooseFindings({ ctx }: { ctx: WorkCtx }) {
  const review = ctx.view.review
  const [take, setTake] = useState<string[]>([])
  useEffect(() => setTake([]), [review?.at])
  if (!review || ctx.view.state !== 'choosing') return null
  return (
    <section className="flex flex-col gap-4 rounded-lg border border-brand/40 p-4" aria-labelledby="findings">
      <div className="flex flex-col gap-1">
        <Heading level={3} size="lg" id="findings">
          指摘が {review.findings.length}件あります
        </Heading>
        <p className="text-sm text-fg-muted">
          {REVIEWERS[review.by].label}。{review.note ?? '直すものだけを選んでください。選ばなかったものは見送ります'}
        </p>
      </div>
      <ul className="flex flex-col gap-2">
        {review.findings.map((f) => {
          const on = take.includes(f.id)
          return (
            <li key={f.id}>
              <label className={cn('flex cursor-pointer items-start gap-3 rounded-lg border px-4 py-3', on ? 'border-brand bg-brand-soft' : 'border-line-subtle bg-surface-raised hover:border-line-strong')}>
                <input type="checkbox" checked={on} onChange={() => setTake(on ? take.filter((x) => x !== f.id) : [...take, f.id])} className="mt-1.5 size-4 shrink-0 accent-[var(--color-brand)]" />
                <span className="flex min-w-0 flex-col gap-1.5">
                  <span className="flex flex-wrap items-center gap-2">
                    <Badge>{f.rule}</Badge>
                    {f.where && <span className="text-sm text-fg-muted">{f.where}</span>}
                  </span>
                  {f.quote && <span className="border-l-2 border-line-strong pl-3 text-sm text-fg-muted">{f.quote}</span>}
                  <span className="text-fg">{f.problem}</span>
                  {f.fix && <span className="text-sm text-fg-muted">→ {f.fix}</span>}
                </span>
              </label>
            </li>
          )
        })}
      </ul>
      <div className="flex flex-wrap items-center justify-end gap-2">
        <Button variant="ghost" onClick={() => void ctx.press('choose-findings', { take: [] })}>
          すべて見送る
        </Button>
        <Button disabled={!take.length} onClick={() => void ctx.press('choose-findings', { take })}>
          {take.length ? `選んだ ${take.length}件を直してもらう` : '直すものを選ぶ'}
        </Button>
      </div>
    </section>
  )
}
