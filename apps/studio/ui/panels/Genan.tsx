// 原案の面。見方と支える話を読み、その場で直すか話して直す。決めたら、ここから記事や発表を作る
import { Plus, Trash2 } from 'lucide-react'
import { Button, Textarea, ToggleGroup, ToggleGroupItem } from 'takibi-design-system'
import type { Genan } from '../../shared/types'
import { lineOf, ngOf, wantsOf } from '../../shared/types'
import { api, useLoad } from '../lib/api'
import type { WorkCtx } from '../pages/Work'
import { Asks } from './Asks'
import { Advance, Frame, PointButton, Section, waitingNote } from './common'
import { Made } from './Made'
import { useDraft } from './useDraft'
import { WordField } from './words'

export function GenanPanel({ ctx }: { ctx: WorkCtx }) {
  const { work, proposals, state } = ctx.view
  const decided = state === 'decided'
  const [g, set] = useDraft<Genan>(proposals.genan, work.decided.genan, { view: '', stories: [] })
  const ready = !!g.view.trim() && g.stories.some((s) => s.text.trim())
  return (
    <Frame
      ctx={ctx}
      title="原案"
      lead={decided ? '決まった原案です。話を足すと、また開きます' : 'あなたの見方と、それを支える話です。記事や発表は、ここから作ります'}
      footer={decided ? undefined : <Advance ctx={ctx} action="decide-genan" label="この原案で決める" disabled={!ready} hint={ready ? undefined : '見方が 1 文と、支える話が 1 つあると決められます'} payload={() => ({ decided: { genan: g } })} />}
    >
      {decided && <Made ctx={ctx} />}
      {decided ? (
        <article className="flex flex-col gap-4">
          <p className="text-xl leading-9 font-semibold text-fg-strong">{g.view}</p>
          <ul className="flex flex-col gap-3">
            {g.stories.map((s, i) => (
              <li key={i} className="border-l-2 border-line-subtle pl-3 leading-8 text-fg">
                {s.text}
              </li>
            ))}
          </ul>
        </article>
      ) : (
        <Edit ctx={ctx} g={g} set={set} />
      )}
      {decided && wantsOf(g).length ? (
        <Section title="入れたい話" hint="プロットは、これを全部入れます。外すときは聞きます">
          <ul className="list-disc pl-5 text-fg">
            {wantsOf(g).map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </ul>
        </Section>
      ) : null}
      {decided && ngOf(g).length ? (
        <Section title="外に出さない範囲" hint="プロット・絵コンテ・スライドと、見てもらうときにも渡ります">
          <ul className="list-disc pl-5 text-fg">
            {ngOf(g).map((c, i) => (
              <li key={i}>{c}</li>
            ))}
          </ul>
        </Section>
      ) : null}
      {g.conflicts?.length ? (
        <Section title="食い違う話" hint="どちらが正しいか、どう変わったかを話すと、まとまります">
          <ul className="list-disc pl-5 text-fg">
            {g.conflicts.map((c) => (
              <li key={c}>{c}</li>
            ))}
          </ul>
        </Section>
      ) : null}
      {!decided && <Asks ctx={ctx} />}
      {!decided && <Made ctx={ctx} />}
      <SeriesPick ctx={ctx} />
    </Frame>
  )
}

function Edit({ ctx, g, set }: { ctx: WorkCtx; g: Genan; set: (g: Genan) => void }) {
  return (
    <>
      <WordField id="view">
        <Textarea rows={2} value={g.view} onChange={(e) => set({ ...g, view: e.target.value })} className="text-lg font-medium" placeholder={waitingNote(ctx) ?? '話すと、Claude が 1 文にまとめます'} />
      </WordField>
      <Section title="支える話" hint="いつ、何をして、どうなったか">
        <ul className="flex flex-col gap-3">
          {g.stories.map((s, i) => (
            <li key={i} className="group flex flex-col gap-1 border-l-2 border-line-subtle pl-3">
              <div className="flex items-start gap-1">
                <Textarea rows={2} value={s.text} onChange={(e) => set({ ...g, stories: g.stories.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)) })} aria-label={`支える話 ${i + 1}`} />
                <Button variant="ghost" size="icon-sm" aria-label={`支える話 ${i + 1} を消す`} onClick={() => set({ ...g, stories: g.stories.filter((_, j) => j !== i) })}>
                    <Trash2 aria-hidden />
                </Button>
              </div>
              <div className="flex flex-wrap items-center gap-2 text-sm text-fg-subtle">
                {s.from && <span>出どころ: {s.from}</span>}
                <PointButton ctx={ctx} anchor={{ ref: `story:${i}`, label: `支える話 ${i + 1}`, quote: s.text.slice(0, 30) }} />
              </div>
            </li>
          ))}
        </ul>
        <Button variant="ghost" size="sm" className="self-start" onClick={() => set({ ...g, stories: [...g.stories, { text: '' }] })}>
          <Plus aria-hidden />
          話を足す
        </Button>
      </Section>
      <Section title="入れたい話" hint="記事や発表に必ず入れる話。1 行に 1 つ。プロットは、これを全部入れます">
        <Textarea rows={2} value={(g.wants ?? []).map(lineOf).join('\n')} onChange={(e) => set({ ...g, wants: e.target.value.split('\n') })} aria-label="入れたい話" />
      </Section>
      <Section title="外に出さない範囲" hint="社名・人名・日付・社内のやり取りなど。1 行に 1 つ。記事や発表の書き手と、見てもらう相手に渡ります">
        <Textarea rows={2} value={(g.ng ?? []).map(lineOf).join('\n')} onChange={(e) => set({ ...g, ng: e.target.value.split('\n') })} aria-label="外に出さない範囲" />
      </Section>
    </>
  )
}

/** シリーズを選ぶ。原案と、原案を挟まずに始めた記事・発表で使う */
export function SeriesPick({ ctx }: { ctx: WorkCtx }) {
  const { data } = useLoad(api.series, [])
  if (!data?.length) return null
  const cur = ctx.view.work.series ?? ''
  return (
    <Section title="シリーズ" hint="答えがまだ出ていない、大きな問いの一部なら選びます">
      <ToggleGroup value={[cur || 'none']} onValueChange={(v) => v[0] && void ctx.press('set-series', { series: v[0] === 'none' ? '' : v[0] })} aria-label="シリーズ" size="sm">
        <ToggleGroupItem value="none">単独</ToggleGroupItem>
        {data.map((s) => (
          <ToggleGroupItem key={s.id} value={s.id}>
            {s.name}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
    </Section>
  )
}
