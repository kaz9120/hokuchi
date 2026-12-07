// 欄の見出しに、design/words.yaml の定義と見分け方を添える。画面だけの説明を書かない
import { useEffect, useState, type ReactNode } from 'react'
import { Field, FieldLabel } from 'takibi-design-system'
import type { Design } from '../../shared/types'
import { api } from '../lib/api'

let cache: Promise<Design> | null = null
export function useDesign(): Design | null {
  const [d, set] = useState<Design | null>(null)
  useEffect(() => {
    let alive = true
    cache ??= api.design()
    cache.then((x) => alive && set(x)).catch(() => (cache = null))
    return () => {
      alive = false
    }
  }, [])
  return d
}
/** 防ぎたいことを変えたら、次に読み直す */
export const forgetDesign = () => (cache = null)

export function WordField({ id, label, children }: { id: string; label?: string; children: ReactNode }) {
  const w = useDesign()?.words.find((x) => x.id === id)
  return (
    <Field>
      <FieldLabel>{label ?? w?.name ?? ''}</FieldLabel>
      {children}
      {w && (
        <details className="text-sm text-fg-muted">
          <summary className="cursor-pointer hover:text-fg">見分け方</summary>
          <div className="mt-1 flex flex-col gap-0.5 border-l-2 border-line-subtle pl-3">
            <p>{w.what}</p>
            <p>{w.check}</p>
            <p>通る例: {w.pass}</p>
            <p>落ちる例: {w.fail}</p>
          </div>
        </details>
      )}
    </Field>
  )
}
