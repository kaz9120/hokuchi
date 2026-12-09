// 2 本のお知らせ。公式のお知らせのページ (スクリーンショット) を、紙のように重ねていく
import { defineScene, useStep } from '@hokuchi/stage'
import lae from '../assets/20261209144844-3.png'
import ldc from '../assets/20261209144844-4.png'

function Notice({ n, date, title, src }: { n: number; date: string; title: string; src: string }) {
  const step = useStep()
  const state = step < n ? 'wait' : step === n ? 'front' : 'back'
  return (
    <div className={`cl-notice cl-notice-${n} is-${state}`}>
      <img src={src} alt={`LINE Developers のお知らせ「${title}」`} />
      <div className="cl-notice-date">{date}</div>
    </div>
  )
}

function News() {
  return (
    <>
      <Notice n={0} date="2026.10.15" title="日本におけるLINE API Expert制度終了のお知らせ" src={lae} />
      <Notice n={1} date="2026.11.18" title="日本におけるLINE Developer Communityへの運営支援終了のお知らせ" src={ldc} />
    </>
  )
}

export default defineScene({ id: 'news', steps: 2, Component: News })
