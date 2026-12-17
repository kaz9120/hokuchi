// 決まったプロット。原稿や絵コンテの上に畳んで置き、何を書くはずだったかをいつでも見られるようにする
import type { Plot } from '../../shared/types'

export function PlotCard({ plot: p }: { plot: Plot }) {
  const rows: [string, string | undefined][] = [
    ['届けたい人', [p.reader.who, p.reader.knows && `知っていること: ${p.reader.knows}`, p.reader.stuck && `引っかかっていること: ${p.reader.stuck}`].filter(Boolean).join('。')],
    ['はじまり', p.opening],
    ['動くところ', `${p.move.before} → ${p.move.event} → ${p.move.after}`],
    ['終わり', p.ending],
    ['通り道', p.path?.join(' / ')],
    ['話者の言葉', p.voice?.filter(Boolean).join(' / ')],
    ['重さ', p.weight],
    ['流れ', p.flow?.filter(Boolean).join(' / ')],
    ['要る実物', p.need?.filter(Boolean).join(' / ')],
    ['入れない話', p.out?.filter(Boolean).join(' / ')],
  ]
  return (
    <details className="rounded-lg border border-line-subtle bg-surface-raised px-4 py-3">
      <summary className="cursor-pointer font-medium text-fg-strong">{p.question}</summary>
      <dl className="mt-3 grid gap-x-4 gap-y-2 text-sm md:grid-cols-[7rem_1fr]">
        {rows
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-fg-muted">{k}</dt>
              <dd className="text-fg">{v}</dd>
            </div>
          ))}
      </dl>
    </details>
  )
}
