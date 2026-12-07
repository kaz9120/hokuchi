// 防ぎたいことを 1 つ書く欄。見つけ方と落ちた例が無いと足せない (サーバでも断る)
import { useState } from 'react'
import { Button, Field, FieldLabel, Input, Textarea, ToggleGroup, ToggleGroupItem, toast } from 'takibi-design-system'
import type { Prevent } from '../../shared/types'
import { PREVENT_AT } from '../../shared/types'
import { forgetDesign } from './words'

export function PreventForm({ value, submit, onSave, onCancel, cancel = 'やめる' }: { value?: Partial<Prevent>; submit: string; onSave: (p: Prevent) => Promise<unknown>; onCancel?: () => void; cancel?: string }) {
  const [p, set] = useState<Prevent>({ at: '本文', prevent: '', check: '', fail: '', ...value })
  const ready = p.prevent.trim() && p.check.trim() && p.fail.trim()
  return (
    <form
      className="flex flex-col gap-3 rounded-lg border border-line-subtle bg-surface-raised p-4"
      onSubmit={async (e) => {
        e.preventDefault()
        try {
          await onSave(p)
          forgetDesign()
        } catch (err) {
          toast.add({ title: String((err as Error).message), type: 'error' })
        }
      }}
    >
      <ToggleGroup variant="segmented" size="sm" value={[p.at]} onValueChange={(v) => v[0] && set({ ...p, at: v[0] as Prevent['at'] })} aria-label="どこで起きるか">
        {PREVENT_AT.map((a) => (
          <ToggleGroupItem key={a} value={a}>
            {a}
          </ToggleGroupItem>
        ))}
      </ToggleGroup>
      <Field>
        <FieldLabel>防ぎたいこと</FieldLabel>
        <Input value={p.prevent} onChange={(e) => set({ ...p, prevent: e.target.value })} placeholder="話し言葉のまま、間延びする" />
      </Field>
      <Field>
        <FieldLabel>見つけ方（初めて読む AI が、同じように見つけられる書き方で）</FieldLabel>
        <Textarea rows={2} value={p.check} onChange={(e) => set({ ...p, check: e.target.value })} placeholder="段落ごとに、前の段落から増えたことを 1 つ言う。言えない段落を挙げる" />
      </Field>
      <Field>
        <FieldLabel>落ちた例</FieldLabel>
        <Textarea rows={2} value={p.fail} onChange={(e) => set({ ...p, fail: e.target.value })} />
      </Field>
      <div className="flex justify-end gap-2">
        {onCancel && (
          <Button type="button" variant="ghost" onClick={onCancel}>
            {cancel}
          </Button>
        )}
        <Button type="submit" variant="secondary" disabled={!ready}>
          {submit}
        </Button>
      </div>
    </form>
  )
}
