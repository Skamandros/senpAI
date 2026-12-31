import { useEffect, useRef, useState, type PointerEvent } from 'react'

interface Row {
  id: string
  top: number
  height: number
}

/** How far the dragged row moves, and where it would land. Rows are adjacent, and the row stays within them. */
export function dragTarget(rows: Row[], from: number, distance: number): { offset: number; to: number } {
  const row = rows[from]
  const last = rows[rows.length - 1]
  const offset = Math.min(last.top + last.height - row.top - row.height, Math.max(rows[0].top - row.top, distance))
  const middle = (r: Row) => r.top + r.height / 2
  const passedBelow = rows.filter((r, i) => i > from && row.top + row.height + offset > middle(r)).length
  const passedAbove = rows.filter((r, i) => i < from && row.top + offset < middle(r)).length
  return { offset, to: from + passedBelow - passedAbove }
}

interface Drag {
  rows: Row[]
  from: number
  to: number
  offset: number
}

/** Space at the edges of the visible list where dragging scrolls. */
const SCROLL_EDGE = 60
const SCROLL_STEP = 8

/**
 * Sorts a list by dragging, with mouse and touch. The elements in the list need `data-id`. They only move visually
 * until the row is dropped.
 */
export function useReorder(onDrop: (id: string, to: number) => void) {
  const [drag, setDrag] = useState<Drag>()
  const stop = useRef<() => void>(undefined)
  const drop = useRef(onDrop)
  drop.current = onDrop
  useEffect(() => () => stop.current?.(), [])

  /** `ids` are the rows that may change places with this one, in their order. */
  const start = (e: PointerEvent<HTMLElement>, id: string, ids: string[]) => {
    if (e.button !== 0 || stop.current) return
    const handle = e.currentTarget
    const rows = [...handle.closest('ul')!.children]
      .filter((x): x is HTMLElement => x instanceof HTMLElement && ids.includes(x.dataset.id ?? ''))
      .map((x) => {
        const { top, height } = x.getBoundingClientRect()
        return { id: x.dataset.id!, top: top + scrollY, height }
      })
    const from = ids.indexOf(id)
    const startY = e.clientY + scrollY
    // The bar for publishing covers the lower end of the list.
    const bottom = document.querySelector('.publish')?.getBoundingClientRect().top ?? innerHeight
    let y = e.clientY
    let current: Drag = { rows, from, to: from, offset: 0 }
    let frame = 0

    const update = () => {
      current = { rows, from, ...dragTarget(rows, from, y + scrollY - startY) }
      setDrag(current)
    }
    const scroll = () => {
      frame = requestAnimationFrame(scroll)
      const distance = y + scrollY - startY
      // Only as far as the row can still move.
      const up = y < SCROLL_EDGE && distance < 0 && current.offset === distance
      const down = y > bottom - SCROLL_EDGE && distance > 0 && current.offset === distance
      if (!up && !down) return
      scrollBy(0, up ? -SCROLL_STEP : SCROLL_STEP)
      update()
    }
    const move = (event: globalThis.PointerEvent) => {
      if (event.pointerId !== e.pointerId) return
      y = event.clientY
      update()
    }
    const end = (event: globalThis.PointerEvent) => {
      if (event.pointerId !== e.pointerId) return
      stop.current?.()
      setDrag(undefined)
      if (event.type === 'pointerup' && current.to !== from) drop.current(id, current.to)
    }
    stop.current = () => {
      stop.current = undefined
      cancelAnimationFrame(frame)
      handle.removeEventListener('pointermove', move)
      handle.removeEventListener('pointerup', end)
      handle.removeEventListener('pointercancel', end)
    }
    handle.setPointerCapture(e.pointerId)
    handle.addEventListener('pointermove', move)
    handle.addEventListener('pointerup', end)
    handle.addEventListener('pointercancel', end)
    frame = requestAnimationFrame(scroll)
    setDrag(current)
  }

  /** Class and position of a row while something is dragged. */
  const look = (id: string) => {
    if (!drag) return {}
    const { rows, from, to, offset } = drag
    const i = rows.findIndex((r) => r.id === id)
    if (i < 0) return { className: 'fixed' }
    if (i === from) return { className: 'dragged', style: { transform: `translateY(${offset}px)` } }
    const shift = i > from && i <= to ? -rows[from].height : i < from && i >= to ? rows[from].height : 0
    return { className: 'shifting', style: { transform: `translateY(${shift}px)` } }
  }

  return { start, look }
}
