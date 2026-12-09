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

/** 欄を 1 行の文にする。届けたい人と動くところは、決まった順に並べる (YAML のキーの順で差が出ないように) */
const text = (v: unknown, k?: keyof Plot): string => {
  if (!v) return ''
  if (Array.isArray(v)) return v.filter(Boolean).join(' / ')
  if (k === 'reader') {
    const r = v as Plot['reader']
    return [r.who, r.knows && `知っていること: ${r.knows}`, r.stuck && `引っかかっていること: ${r.stuck}`].filter(Boolean).join('。')
  }
  if (k === 'move') {
    const m = v as Plot['move']
    return [m.before, m.event, m.after].join(' → ')
  }
  return String(v)
}

export function PlotFix({ ctx }: { ctx: WorkCtx }) {
  const fix = ctx.view.proposals.plotFix
  const now = ctx.view.work.decided.plot
  if (!fix || !now) return null
  // 直し案が省いた欄は元のまま残る (サーバが重ねる) ので、書いてある欄だけを、重ねた後の形で比べる
  // 空の値は省いたものとして扱う (サーバと同じ重ね方)
  const given = Object.fromEntries(Object.entries(fix).filter(([, v]) => v != null && v !== '')) as Partial<Plot>
  const merged: Plot = { ...now, ...given, reader: { ...now.reader, ...(given.reader ?? {}) }, move: { ...now.move, ...(given.move ?? {}) } }
  const changed = FIELDS.filter(([k]) => given[k] != null && text(merged[k], k) !== text(now[k], k))
  if (!changed.length) return null
  return (
    <Callout variant="note">
      <CalloutTitle>プロットの直し案</CalloutTitle>
      <CalloutDescription>
        <dl className="mt-2 grid gap-x-4 gap-y-2 text-sm md:grid-cols-[7rem_1fr]">
          {changed.map(([k, label]) => (
            <div key={k} className="contents">
              <dt className="text-fg-muted">{label}</dt>
              <dd>
                <span className="text-fg-muted line-through">{text(now[k], k) || '(無し)'}</span>
                <br />
                <span className="text-fg">{text(merged[k], k) || '(無し)'}</span>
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
