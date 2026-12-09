// 後の段 (絵コンテ・原稿) で Claude が出した、プロットの直し案。決まったプロットと違う欄だけを並べ、話者が押したら差し替える
import { Button, Callout, CalloutDescription, CalloutTitle } from 'takibi-design-system'
import type { Plot } from '../../shared/types'
import type { WorkCtx } from '../pages/Work'

const FIELDS: [keyof Plot, string][] = [
  ['reader', '届けたい人'],
  ['question', '問い'],
  ['opening', 'はじまり'],
  ['move', '動くところ'],
  ['ending', '終わり'],
  ['path', '通り道'],
  ['weight', '重さ'],
  ['put', '置くもの'],
  ['flow', '流れ'],
  ['need', '要る実物'],
  ['out', '入れない話'],
]

const text = (v: unknown): string => {
  if (!v) return ''
  if (Array.isArray(v)) return v.filter(Boolean).join(' / ')
  if (typeof v === 'object') return Object.values(v as Record<string, string>).join(' → ')
  return String(v)
}

export function PlotFix({ ctx }: { ctx: WorkCtx }) {
  const fix = ctx.view.proposals.plotFix
  const now = ctx.view.work.decided.plot
  if (!fix || !now) return null
  // 直し案が省いた欄は元のまま残る (サーバが重ねる) ので、書いてある欄だけを比べる
  const changed = FIELDS.filter(([k]) => fix[k] !== undefined && text(fix[k]) !== text(now[k]))
  return (
    <Callout variant="note">
      <CalloutTitle>プロットの直し案</CalloutTitle>
      <CalloutDescription>
        <dl className="mt-2 grid gap-x-4 gap-y-2 text-sm md:grid-cols-[7rem_1fr]">
          {changed.map(([k, label]) => (
            <div key={k} className="contents">
              <dt className="text-fg-muted">{label}</dt>
              <dd>
                <span className="text-fg-muted line-through">{text(now[k]) || '(無し)'}</span>
                <br />
                <span className="text-fg">{text(fix[k]) || '(無し)'}</span>
              </dd>
            </div>
          ))}
        </dl>
        <div className="mt-3 flex gap-2">
          <Button size="sm" disabled={ctx.locked} onClick={() => void ctx.press('revise-plot')}>
            このプロットに直す
          </Button>
          <Button size="sm" variant="ghost" onClick={() => void ctx.press('skip-plot-fix')}>
            直さない
          </Button>
        </div>
      </CalloutDescription>
    </Callout>
  )
}
