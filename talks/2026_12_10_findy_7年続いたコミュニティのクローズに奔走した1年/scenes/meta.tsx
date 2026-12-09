// 覚えて帰る瞬間。ブログの画面 →それを貼った Discord の投稿 → 「こういうブログポストを書いて終わりたい！」の順に寄る
import { defineScene, Reveal } from '@hokuchi/stage'
import discord from '../assets/20261209103945-1.png'
import medium from '../assets/20261209144844-6.png'

function Meta() {
  return (
    <>
      <Reveal at={0} until={1}>
        <div className="cl-meta-caption">
          Meta Developer
          <br />
          Circles の終了に
          <br />
          <span className="cl-hot">感謝を伝える</span>
          <br />
          ブログ
        </div>
        <div className="cl-medium">
          <img src={medium} alt="Medium の記事「DevC Closes— Thank you, Meta, for Empowering us to Build Communities Through Developer Circles!」" />
          <div className="cl-medium-mark" />
        </div>
      </Reveal>
      <Reveal at={1} y={24}>
        <div className="cl-discord">
          <img src={discord} alt="Discord の投稿「LINE DC に似た事例がないかなと思って Meta Developer Circles を調べています。こういうブログポストを書いて終わりたい！」" />
          <div className="cl-mark" />
        </div>
      </Reveal>
      <Reveal at={1} delay={0.5}>
        <div className="cl-quote">
          こういうブログポストを
          <br />
          書いて<span className="cl-hot">終わりたい！</span>
        </div>
      </Reveal>
    </>
  )
}

export default defineScene({ id: 'meta', steps: 2, Component: Meta })
