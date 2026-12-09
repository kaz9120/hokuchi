// まとめ。記事の頭 → 記事の最後の感謝 → L-Developer Community とラストイベントの QR
import { defineScene, Reveal } from '@hokuchi/stage'
// ラストイベントの connpass ページの QR コード (話者が用意したもの)
import qr from '../assets/20261209144844-1.png'
// note の記事の QR コード (話者が用意したもの)
import noteQr from '../assets/20261209145756-2.png'
import note from '../assets/20261209145756-1.png'

function Restart() {
  return (
    <>
      <Reveal at={0} until={1}>
        <div className="cl-note-shot">
          <img src={note} alt="note の記事「LINE Developer Community は「L-Developer Community」として活動を続けます」" />
        </div>
        <div className="cl-note-date">2026.12.08</div>
      </Reveal>
      <Reveal at={0} until={1} delay={0.5}>
        <div className="cl-qr" style={{ left: 960, top: 196, width: 256, height: 256 }}>
          <img src={noteQr} alt="note の記事の QR コード" />
        </div>
        <div className="cl-qr-caption" style={{ left: 960, top: 476, width: 256 }}>
          記事はこちら
        </div>
      </Reveal>
      <Reveal at={1} until={2}>
        <div className="cl-thanks">
          <div className="cl-lead">
            2019年から長年にわたりコミュニティを支えてくださった
            <br />
            LINEヤフー株式会社の皆さまに、
          </div>
          <div className="cl-big">心から感謝します。</div>
          <div className="cl-label">note「LINE Developer Community は「L-Developer Community」として活動を続けます」より</div>
        </div>
      </Reveal>
      <Reveal at={2}>
        <div className="cl-next">
          <h2>
            L-Developer
            <br />
            Community
          </h2>
          <div className="cl-ls">
            <span>
              <b>L</b>earn
            </span>
            <span>
              <b>L</b>evel up
            </span>
            <span>
              <b>L</b>aunch
            </span>
          </div>
        </div>
      </Reveal>
      <Reveal at={2} delay={0.6}>
        <div className="cl-last">
          <div className="cl-when">
            12 月 23 日 <span className="cl-hot">LINE DC ラストイベント</span>
          </div>
          <div className="cl-link">linedevelopercommunity.connpass.com/event/414802</div>
        </div>
      </Reveal>
      <Reveal at={2} delay={0.9}>
        <div className="cl-qr" style={{ left: 836, top: 96, width: 400, height: 400 }}>
          <img src={qr} alt="ラストイベントの connpass ページの QR コード" />
        </div>
        <div className="cl-qr-caption" style={{ left: 836, top: 520, width: 400, fontSize: 28 }}>
          ラストイベントはこちら
        </div>
      </Reveal>
    </>
  )
}

export default defineScene({ id: 'restart', steps: 3, Component: Restart })
