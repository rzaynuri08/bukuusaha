import { createContext, useContext, useEffect, useState } from 'react'
import type { AppContext, Bag, Read, Reply } from './model'
import { errorText } from './format'

export const Context = createContext<AppContext | null>(null)
export function useBook() {
  const app = useContext(Context)
  if (!app) throw Error('Pembukuan belum dibuka.')
  return app
}
export async function unwrap<T>(job: Reply<T>) {
  const result = await job
  if (!result.ok) throw Object.assign(new Error(result.message), { field: result.field })
  return result.data
}
export const read = <K extends keyof Read>(key: K, input?: Bag) => unwrap(window.buku.read(key, input))
export function useData<K extends keyof Read>(key: K, input: Bag = {}, enabled = true) {
  const { tick, initialQuery } = useBook()
  const [result, set] = useState<{ data?: Read[K]; error?: string; loading: boolean }>(() => ({
    loading: enabled && !initialQuery,
    data: enabled ? initialQuery?.(key, input) : undefined
  }))
  const json = JSON.stringify(input)
  useEffect(() => {
    let alive = true
    if (!enabled) {
      set({ loading: false })
      return
    }
    set(r => ({ ...r, loading: true, error: undefined }))
    read(key, JSON.parse(json))
      .then(data => {
        if (alive) set({ data, loading: false })
      })
      .catch(e => {
        if (alive) set({ error: errorText(e), loading: false })
      })
    return () => {
      alive = false
    }
  }, [key, json, tick, enabled])
  return result
}
export function useDelayed<T>(value: T, delay = 140) {
  const [current, set] = useState(value)
  useEffect(() => {
    const timer = window.setTimeout(() => set(value), delay)
    return () => clearTimeout(timer)
  }, [value, delay])
  return current
}
export function useProblem() {
  const [problem, set] = useState({ field: '', message: '' })
  function handle(error: unknown) {
    const obj = error as { field?: string }
    const field = obj?.field || ''
    set({ field, message: errorText(error) })
    requestAnimationFrame(() => {
      const root = document.querySelector('dialog[open]') || document
      const target = field ? root.querySelector<HTMLElement>('[name="' + CSS.escape(field) + '"]') : null
      if (target) {
        const details = target.closest('details')
        if (details) details.open = true
        target.focus()
      } else root.querySelector<HTMLElement>('[role="alert"]')?.scrollIntoView({ block: 'nearest' })
    })
  }
  return {
    problem,
    handle,
    clear: () => set({ field: '', message: '' }),
    invalid: (key: string) => (problem.field === key ? problem.message : '')
  }
}
export function useTask() {
  const { run, message } = useBook()
  return async <T,>(job: () => Promise<T>, success?: string) => {
    try {
      const result = await run(job)
      if (result != null && success) message(success)
      return result
    } catch (e) {
      message(errorText(e), 'error')
    }
  }
}
