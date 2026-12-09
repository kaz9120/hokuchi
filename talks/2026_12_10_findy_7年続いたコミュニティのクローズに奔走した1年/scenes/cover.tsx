// 表紙。コミュニティの集合写真を全面に敷き、左を暗くして題を載せる
import { defineScene } from '@hokuchi/stage'
// 写っている人の掲載は話者が確かめた (2026-12-09)
import group from '../assets/20261209152109-1.png'

function Cover() {
  return (
    <>
      <div className="cl-cover-photo">
        <img src={group} alt="LINE Developer Community の集合写真" />
      </div>
      <div className="cl-cover-event">
        <b>ファインディ感謝祭2026</b>
        <span className="cl-label">今年がんばっていること発表会</span>
        <span className="cl-label">2026.12.10</span>
      </div>
      <div className="cl-cover-title">
        <div className="cl-kicker">メンバー7,800人！</div>
        <h1>
          7年続いた
          <br />
          コミュニティの
          <br />
          クローズに奔走した1年
        </h1>
      </div>
      <div className="cl-cover-who">
        <div className="cl-catch">焚き火を愛するエンジニア</div>
        <div className="cl-name">
          山本 一将<small>MOSH株式会社</small>
        </div>
      </div>
    </>
  )
}

export default defineScene({ id: 'cover', steps: 1, Component: Cover })
