// 400 回近いイベントを開けた構造。図そのものは world にあり、ここでは左の列に言葉を置く
// 0: 2019 年の呼びかけ → 1: 人・お金・認定の流れ → 2: 話し手の立場 (LINE API Platform Evangelist) に寄る
// → 3: イベントの写真が矢印の先に出る → 4: 線が切れて灰になる
import { defineScene, Reveal } from '@hokuchi/stage'

function Support() {
  return (
    <div className="cl-col">
      <Reveal at={0} until={1}>
        <div className="cl-col-big cl-hot">2019 年 2 月</div>
        <div className="cl-col-text">LINE API の公式な開発者コミュニティとして始まった</div>
      </Reveal>
      <Reveal at={1} until={2}>
        <div className="cl-key">
          <span className="cl-key-mark cl-key-star" />
          <div className="cl-col-text">
            <b>LINE API Expert</b> が<br />
            中心になって運営する
          </div>
        </div>
        <div className="cl-key">
          <span className="cl-key-mark cl-key-pipe" />
          <div className="cl-col-text">
            会社が <b>人</b>と <b>お金</b>で
            <br />
            運営を支援する
          </div>
        </div>
      </Reveal>
      <Reveal at={2} until={3}>
        <div className="cl-col-small">2026 年から</div>
        <div className="cl-col-role cl-hot">
          LINE API Platform
          <br />
          Evangelist
        </div>
        <div className="cl-col-text">
          LINE API Expert の中で
          <br />
          コミュニティの運営と
          <br />
          成長をリードする
        </div>
      </Reveal>
      <Reveal at={3} until={4}>
        <div className="cl-col-small">7 年間で</div>
        <div className="cl-col-num cl-hot">400 回近い</div>
        <div className="cl-col-small">イベント</div>
        <div className="cl-col-small cl-gap">メンバー</div>
        <div className="cl-col-num">7,800 人</div>
      </Reveal>
      <Reveal at={4}>
        <div className="cl-col-end">
          認定制度も
          <br />
          運営支援も
          <br />
          <span className="cl-hot cl-end-word">終わる</span>
        </div>
      </Reveal>
    </div>
  )
}

export default defineScene({ id: 'support', steps: 5, Component: Support })
