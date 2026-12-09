// トーク全体を通して残る物: LINE Developer Community の構造図と、イベントの実物 (300 回の横断幕の写真)。
// support で構造図が組み上がって (会社 → 人・お金・認定 → コミュニティ → イベント)、
// 認定と支援が終わると線が切れて写真の色が抜ける
import { useWorld } from '@hokuchi/stage'
import photo300 from './assets/20261209144844-2.png'

type State = {
  /** イベントの写真。on は構造図の矢印の先、ash は色が抜けた姿 */
  photo: 'none' | 'on' | 'ash'
  /** 会社の箱。'old' は 2019 年の LINE株式会社 */
  company: 'none' | 'old' | 'new' | 'ghost'
  /** 呼びかけの線 (2019) */
  call: boolean
  /** 人・お金・認定の線。cut は切れた姿 */
  links: 'none' | 'on' | 'cut'
  lae: 'none' | 'on' | 'ash'
  /** LINE API Expert の中の LINE API Platform Evangelist (話し手の立場)。focus は寄って見せる状態 */
  lape: 'none' | 'focus' | 'on' | 'ash'
  circle: 'none' | 'warm' | 'lit' | 'ash'
  events: 'none' | 'on' | 'ash'
  name: 'none' | 'on' | 'struck'
}

const HIDDEN: State = { photo: 'none', company: 'none', call: false, links: 'none', lae: 'none', lape: 'none', circle: 'none', events: 'none', name: 'none' }
const ENDED: State = { photo: 'ash', company: 'ghost', call: false, links: 'cut', lae: 'ash', lape: 'ash', circle: 'ash', events: 'ash', name: 'on' }

function state(scene: string, step: number): State {
  switch (scene) {
    case 'support':
      return [
        { ...HIDDEN, company: 'old', call: true, circle: 'warm', name: 'on' },
        { ...HIDDEN, company: 'new', links: 'on', lae: 'on', circle: 'warm', name: 'on' },
        { ...HIDDEN, company: 'new', links: 'on', lae: 'on', lape: 'focus', circle: 'warm', name: 'on' },
        { photo: 'on', company: 'new', call: false, links: 'on', lae: 'on', lape: 'on', circle: 'lit', events: 'on', name: 'on' },
        { ...ENDED, company: 'new' },
      ][step] as State
    case 'decided':
      return ENDED
    default:
      return HIDDEN
  }
}

const on = (v: boolean) => (v ? ' is-on' : '')

export function Structure() {
  const { scene, step } = useWorld()
  const s = state(scene, step)
  return (
    <>
      <svg className="cl-wires" viewBox="0 0 1280 720" width={1280} height={720}>
        {/* 2019 年の呼びかけ */}
        <path className={`cl-call${on(s.call)}`} d="M600 172 L600 276" />
        {/* 人・お金・認定 */}
        <g className={`cl-links cl-links-${s.links}`}>
          <path className="cl-pipe" d="M560 172 L548 288" />
          <path className="cl-pipe" d="M640 172 L652 288" />
          <path className="cl-pipe cl-cert" d="M600 172 L600 362" />
          <g className="cl-cuts">
            <path d="M542 190 L566 214 M566 190 L542 214" />
            <path d="M634 190 L658 214 M658 190 L634 214" />
            <path d="M588 300 L612 324 M612 300 L588 324" />
          </g>
        </g>
        {/* イベント */}
        <g className={`cl-events cl-events-${s.events}`}>
          <path d="M748 420 L836 420" />
          <path className="cl-head" d="M832 410 L850 420 L832 430 Z" />
        </g>
      </svg>

      <div className={`cl-company cl-company-${s.company}`}>
        <span className={`cl-co-name${on(s.company === 'old')}`}>LINE株式会社</span>
        <span className={`cl-co-name${on(s.company === 'new' || s.company === 'ghost')}`}>LINEヤフー株式会社</span>
      </div>
      <div className={`cl-link-label cl-ll-people cl-links-${s.links}`}>人</div>
      <div className={`cl-link-label cl-ll-cert cl-links-${s.links}`}>認定</div>
      <div className={`cl-link-label cl-ll-money cl-links-${s.links}`}>お金</div>
      <div className={`cl-call-label${on(s.call)}`}>呼びかけ</div>

      <div className={`cl-circle cl-circle-${s.circle}`} />
      <div className={`cl-lae cl-lae-${s.lae}`}>
        <svg viewBox="0 0 64 64" width={64} height={64}>
          <circle cx="32" cy="32" r="28" />
          <path d="M32 15 L36.7 26.5 L49 27.4 L39.6 35.3 L42.5 47.4 L32 40.8 L21.5 47.4 L24.4 35.3 L15 27.4 L27.3 26.5 Z" />
        </svg>
        <div>LINE API Expert</div>
      </div>
      <div className={`cl-lape cl-lape-${s.lape}`}>
        <span className="cl-lape-me">私</span>
        LINE API Platform Evangelist
      </div>
      <div className={`cl-cname cl-cname-${s.name}`}>LINE Developer Community</div>
      <div className={`cl-events-label cl-events-${s.events}`}>イベント</div>

      <div className={`cl-event-photo cl-event-photo-${s.photo}`}>
        <img src={photo300} alt="「LINE Developer Community イベント 300回！」の横断幕" />
      </div>
    </>
  )
}
