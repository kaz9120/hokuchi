// ファインディ感謝祭2026 (2026-12-10) の 5 分の発表。
// LINE Developer Community の構造図とイベントの写真を world に置き、シーンをまたいで組み上げ・切る。
// public は studio の「サイトに出す」で true になる
import { defineTalk } from '@hokuchi/stage'
import { hokuchi } from '@hokuchi/stage/themes/hokuchi'
import cover from './scenes/cover'
import profile from './scenes/profile'
import news from './scenes/news'
import support from './scenes/support'
import decided from './scenes/decided'
import meta from './scenes/meta'
import work from './scenes/work'
import restart from './scenes/restart'
import { Structure } from './world'
import './talk.css'

export default defineTalk({
  title: 'メンバー7,800人！7年続いたコミュニティのクローズに奔走した1年',
  description: 'LINE Developer Community への支援が終わると決まり、畳むしかないと思ったところから、L-Developer Community として続けることになるまでの話をします。',
  event: { name: 'ファインディ感謝祭2026', title: '今年がんばっていること発表会', url: 'https://findy.connpass.com/event/412829/' },
  speaker: '山本 一将',
  affiliation: 'MOSH株式会社',
  public: true,
  theme: hokuchi,
  world: Structure,
  cut: 'fade',
  scenes: [cover, profile, news, support, decided, meta, work, restart],
})
