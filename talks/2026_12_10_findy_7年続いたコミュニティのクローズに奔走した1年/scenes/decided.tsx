// 畳むしかないと思った → それでも、もったいない。右には灰になった構造図と 393 粒 (world) が残っている
import { defineScene, Reveal } from '@hokuchi/stage'

function Decided() {
  return (
    <div className="cl-col">
      <Reveal at={0} until={1}>
        <div className="cl-fold">
          畳むしか
          <br />
          ないと思った
        </div>
      </Reveal>
      <Reveal at={1}>
        <div className="cl-fold-small">畳むしかないと思った</div>
        <div className="cl-but">
          <div className="cl-col-text">何の努力もせずに潰すのは</div>
          <div className="cl-mottai cl-hot">もったいない</div>
        </div>
        <div className="cl-but">
          <div className="cl-col-text">ポジティブに終われないのも</div>
          <div className="cl-mottai cl-hot">もったいない</div>
        </div>
      </Reveal>
    </div>
  )
}

export default defineScene({ id: 'decided', steps: 2, Component: Decided })
