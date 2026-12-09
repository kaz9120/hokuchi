// 自己紹介。トークをまたいで使う部品に、今日の立場 (LINE API Expert と LINE API Platform Evangelist) を入れる
import { profileScene } from '../../../parts/profile'

export default profileScene({
  roles: ['LINE API Expert', 'LINE API Platform Evangelist'],
  hobbies: 'キャンプ (焚き火)、ヤクルトスワローズ、将棋',
})
