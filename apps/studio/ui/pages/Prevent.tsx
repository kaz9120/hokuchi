// 防ぎたいこと。書いたあとにレビュー役が、この一覧の「見つけ方」のとおりに確かめる
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { Button, Heading, Skeleton, toast } from 'takibi-design-system'
import { PREVENT_AT } from '../../shared/types'
import { api, useLoad } from '../lib/api'
import { PreventForm } from '../panels/PreventForm'
import { forgetDesign } from '../panels/words'

export function PreventPage() {
  const { data, error, set } = useLoad(api.design, [])
  const [adding, setAdding] = useState(false)
  const [editing, setEditing] = useState<string | null>(null)
  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto flex max-w-[860px] flex-col gap-8 px-4 py-8 md:px-6">
        <div className="flex flex-wrap items-start gap-4">
          <div className="flex min-w-0 flex-1 basis-80 flex-col gap-1">
            <Heading level={1} size="xl">
              防ぎたいこと
            </Heading>
            <p className="text-fg-muted">「見てもらう」を頼むと、レビュー役がこの見つけ方のとおりに確かめます。増えるほど、同じ直しを繰り返さずに済みます</p>
          </div>
          {!adding && (
            <Button onClick={() => setAdding(true)}>
              <Plus aria-hidden />
              足す
            </Button>
          )}
        </div>
        {adding && (
          <PreventForm
            submit="足す"
            onCancel={() => setAdding(false)}
            onSave={async (p) => {
              set(await api.addPrevent(p))
              setAdding(false)
            }}
          />
        )}
        {error && <p className="text-danger">{error}</p>}
        {!data && !error && <Skeleton className="h-48" />}
        {data &&
          PREVENT_AT.map((at) => {
            const items = data.prevent.filter((p) => p.at === at)
            if (!items.length) return null
            return (
              <section key={at} className="flex flex-col gap-3">
                <Heading level={2} size="lg">
                  {at}
                </Heading>
                <ul className="flex flex-col divide-y divide-line-subtle border-y border-line-subtle">
                  {items.map((p) => (
                    <li key={p.prevent} className="py-4">
                      {editing === p.prevent ? (
                        <PreventForm
                          value={p}
                          submit="直す"
                          onCancel={() => setEditing(null)}
                          onSave={async (next) => {
                            set(await api.editPrevent(p.prevent, next))
                            setEditing(null)
                          }}
                        />
                      ) : (
                        <div className="flex items-start gap-3">
                          <div className="flex min-w-0 flex-1 flex-col gap-1">
                            <p className="font-semibold text-fg-strong">{p.prevent}</p>
                            <p className="text-sm text-fg">見つけ方: {p.check}</p>
                            <p className="text-sm text-fg-muted">落ちた例: {p.fail}</p>
                          </div>
                          <Button variant="ghost" size="icon-sm" aria-label={`「${p.prevent}」を直す`} onClick={() => setEditing(p.prevent)}>
                            <Pencil aria-hidden />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            aria-label={`「${p.prevent}」を消す`}
                            onClick={async () => {
                              try {
                                set(await api.editPrevent(p.prevent, null))
                                forgetDesign()
                                toast.add({ title: `「${p.prevent}」を消しました`, description: '戻したいときは、git の記録から戻せます' })
                              } catch (e) {
                                toast.add({ title: String((e as Error).message), type: 'error' })
                              }
                            }}
                          >
                            <Trash2 aria-hidden />
                          </Button>
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            )
          })}
      </div>
    </div>
  )
}
