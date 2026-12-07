import { useEffect, useState } from 'react'

/** 候補か確定した値から始める下書き。Claude が候補を書き直したら、新しい候補に合わせる (会話で直してもらったものを出すため) */
export function useDraft<T>(proposed: T | undefined, decided: T | undefined, empty: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(proposed ?? decided ?? empty)
  const key = JSON.stringify(proposed ?? decided ?? null)
  useEffect(() => {
    if (proposed ?? decided) setV((proposed ?? decided) as T)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  return [v, setV]
}
