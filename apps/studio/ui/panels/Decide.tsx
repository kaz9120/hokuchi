// 記事の「決める」の面。守ることの候補から 5 つと、何の記事か (核) を 1 つ選ぶ。
// 選んだ 5 つは、書いたあとに書き手と別の AI が はい / いいえ で判定する
import { Check } from 'lucide-react'
import { useState } from 'react'
import { cn } from 'takibi-design-system'
import type { Criterion } from '../../shared/types'
import { CRITERIA_COUNT } from '../../shared/types'
import type { WorkCtx } from '../pages/Work'
import { Advance, Choice, Frame, Section, waitingNote } from './common'

export function DecidePanel({ ctx }: { ctx: WorkCtx }) {
  const { proposals } = ctx.view
  const candidates = proposals.criteria ?? []
  const cores = proposals.cores ?? []
  const [picked, setPicked] = useState<number[]>([])
  const [core, setCore] = useState('')
  const chosen: Criterion[] = picked.map((i) => candidates[i]).filter(Boolean)
  const ready = chosen.length === CRITERIA_COUNT && !!core.trim()
  const toggle = (i: number) => setPicked((p) => (p.includes(i) ? p.filter((x) => x !== i) : p.length < CRITERIA_COUNT ? [...p, i] : p))
  return (
    <Frame
      ctx={ctx}
      title="決める"
      lead={`この記事で守ることを ${CRITERIA_COUNT} つと、何の記事かを 1 つ選びます。書いたあと、別の AI が ${CRITERIA_COUNT} つを はい / いいえ で判定し、すべて はい になるまで直してから見せます`}
      footer={<Advance ctx={ctx} action="decide-criteria" label={`この ${CRITERIA_COUNT} つと核で書く`} disabled={!ready} hint={`守ること ${chosen.length} / ${CRITERIA_COUNT}${core ? '' : '・何の記事かが未選択'}`} payload={() => ({ decided: { criteria: chosen, core } })} />}
    >
      <Section title="何の記事か" hint="1 つ選ぶ。選んでから直せます">
        {cores.length ? <Choice name="何の記事か" options={cores.map((c) => ({ text: c.text, note: c.from }))} value={core} onChange={setCore} /> : <p className="text-fg-muted">{waitingNote(ctx) ?? 'まだ候補がありません。話すと、Claude が書きます'}</p>}
      </Section>
      <Section title="守ること" hint={`${CRITERIA_COUNT} つ選ぶ`}>
        <ul className="flex flex-col gap-2" role="group" aria-label="守ること">
          {candidates.map((c, i) => {
            const on = picked.includes(i)
            return (
              <li key={i}>
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  onClick={() => toggle(i)}
                  className={cn('motion-press-surface flex w-full items-start gap-3 rounded-lg border px-4 py-3 text-left', on ? 'border-brand bg-brand-soft' : 'border-line-subtle bg-surface-raised hover:border-line-strong')}
                >
                  <span className={cn('mt-1 flex size-4 shrink-0 items-center justify-center rounded border', on ? 'border-brand bg-brand text-fg-on-brand' : 'border-line-strong')}>{on && <Check className="size-3" aria-hidden />}</span>
                  <span className="flex min-w-0 flex-col gap-1">
                    <span className="text-base font-medium text-fg-strong">{c.text}</span>
                    <span className="text-sm text-fg-muted">判定の問い: {c.check}</span>
                  </span>
                </button>
              </li>
            )
          })}
        </ul>
      </Section>
    </Frame>
  )
}
