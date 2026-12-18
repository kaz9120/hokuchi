// ステップごとの右の面を選ぶ
import type { WorkCtx } from '../pages/Work'
import { DecidePanel } from './Decide'
import { GenanPanel } from './Genan'
import { InterviewPanel } from './Interview'
import { NoteDraft } from './NoteDraft'
import { NotePublish } from './NotePublish'
import { PlotPanel } from './Plot'
import { Shipped } from './Shipped'
import { TalkBoard } from './TalkBoard'
import { TrailerDeliver, TrailerPanel } from './Trailer'

export function Panel({ ctx }: { ctx: WorkCtx }) {
  const w = ctx.view.work
  if (w.shipped && !w.revising && !w.reworking) return <Shipped ctx={ctx} />
  switch (w.step) {
    case 'genan':
      return <GenanPanel ctx={ctx} />
    case 'interview':
      return <InterviewPanel ctx={ctx} />
    case 'decide':
      return <DecidePanel ctx={ctx} />
    case 'plot':
      return <PlotPanel ctx={ctx} />
    case 'draft':
      return <NoteDraft ctx={ctx} />
    case 'publish':
      return <NotePublish ctx={ctx} />
    case 'trailer':
      return <TrailerPanel ctx={ctx} />
    case 'deliver':
      return <TrailerDeliver ctx={ctx} />
    default:
      return <TalkBoard ctx={ctx} />
  }
}
