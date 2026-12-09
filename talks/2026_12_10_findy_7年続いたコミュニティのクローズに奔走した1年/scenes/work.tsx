// 変わること・変わらないこと。上に名前の付け替え (LINE Developer Community → L-Developer Community)、
// 下に引き継ぐもの 3 つ。1: connpass、2: YouTube に寄り、やったこと → 気にしたこと → 落としどころを並べる
import { defineScene, useStep } from '@hokuchi/stage'

// サービスのロゴは使わない (各社のブランドガイドラインに沿った素材が手元にないため、名前だけを書く)
const KEEP = [
  { id: 'discord', name: 'Discord のサーバー', role: 'メンバーが話す場', status: 'そのまま引き継ぐ', focus: -1 },
  { id: 'connpass', name: 'connpass のグループ', role: 'イベントの告知と申し込み', status: '7,800 人のまま使い続ける', focus: 1 },
  { id: 'youtube', name: 'YouTube の動画', role: '過去の登壇の記録', status: 'アーカイブとして残す', focus: 2 },
]

// 寄った項目の 3 つの箱。最後の箱が落としどころ
const DETAIL: Record<number, { head: string; body: string; sub: string }[]> = {
  1: [
    { head: '守りたいもの', body: '7,800 人がいる\nいまのグループ', sub: '新しいグループは作らない' },
    { head: '変える必要があったもの', body: 'グループ名と\nドメイン', sub: 'LINEヤフー株式会社と\n調整した' },
    { head: '落としどころ', body: '同じグループのまま\n名前とドメインを変更', sub: '実現できるかを\nconnpass の担当の方と調整した' },
  ],
  2: [
    { head: 'やったこと', body: '過去の登壇動画の\n扱いを決める', sub: '消すか、残すか' },
    { head: '気にしたこと', body: '名刺代わりに\n使っている人がいる', sub: 'プロフィールに\n登壇動画を載せている' },
    { head: '落としどころ', body: 'アーカイブとして\n残す', sub: '断りなしに消えることはしない' },
  ],
}

function Work() {
  const step = useStep()
  const detail = DETAIL[step]
  return (
    <>
      <div className="wk-name">
        <div className="cl-label cl-hot">変わること</div>
        <div className="wk-name-row">
          <span className="wk-old">LINE Developer Community</span>
          <svg viewBox="0 0 56 24" width={56} height={24}>
            <path d="M2 12 H46" />
            <path className="wk-head" d="M42 4 L54 12 L42 20 Z" />
          </svg>
          <span className="wk-new">
            <b>L</b>-Developer Community
          </span>
        </div>
        <div className="wk-name-note">「L」を残して、そのまま移れる受け皿にする</div>
      </div>

      <div className={`cl-label wk-keep-head${detail ? ' is-hidden' : ''}`}>変わらないこと</div>
      {KEEP.map((k, i) => (
        <div
          key={k.id}
          className={`wk-keep${detail ? ' is-compact' : ''}${detail && step !== k.focus ? ' is-dim' : ''}${step === k.focus ? ' is-focus' : ''}`}
          style={{ left: 64 + i * 392 }}
        >
          <div className="wk-keep-name">{k.name}</div>
          <div className="wk-keep-role">{k.role}</div>
          <div className="wk-keep-status">{k.status}</div>
        </div>
      ))}

      {[1, 2].map((s) => (
        <div key={s} className={`wk-detail${step === s ? ' is-on' : ''}`}>
          {DETAIL[s].map((d, i) => (
            <div key={d.head} className={`wk-box${i === 2 ? ' is-goal' : ''}`} style={{ left: 64 + i * 392 }}>
              <div className="wk-box-head">{d.head}</div>
              <div className="wk-box-body">{d.body}</div>
              <div className="wk-box-sub">{d.sub}</div>
            </div>
          ))}
          <svg className="wk-arrows" viewBox="0 0 1280 720" width={1280} height={720}>
            {/* 箱の間 (424〜456・816〜848) のちょうど中に収める */}
            <path d="M430 500 L450 500 M443 493 L450 500 L443 507" />
            <path d="M822 500 L842 500 M835 493 L842 500 L835 507" />
          </svg>
        </div>
      ))}
    </>
  )
}

export default defineScene({ id: 'work', steps: 3, Component: Work })
