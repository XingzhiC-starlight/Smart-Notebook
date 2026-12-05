import type { Editor } from '@tiptap/react'
import { useEffect, useRef, useState } from 'react'

type Rail = { x: number; y1: number; y2: number }

/**
 * Draws one soft vertical rail per group of child sections, in the indent to their left,
 * running from the top of the first child to the bottom of the last one (descendants included).
 * Sections that share a rail are siblings, like nested items in an outline.
 */
export function DocGuides({ editor, on, parentOf }: { editor: Editor; on: boolean; parentOf: Map<string, string> }) {
  const ref = useRef<SVGSVGElement>(null)
  const [segs, setSegs] = useState<Rail[]>([])

  useEffect(() => {
    if (!on || parentOf.size === 0) {
      setSegs([])
      return
    }
    let raf = 0
    const measure = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const svg = ref.current
        const root = editor.view.dom as HTMLElement
        if (!svg) return
        const base = svg.getBoundingClientRect()
        const blocks = (sid: string) => Array.from(root.querySelectorAll<HTMLElement>(`[data-unit="${CSS.escape(sid)}"]`))
        const kids = new Map<string, string[]>()
        for (const [c, p] of parentOf) {
          if (!kids.has(p)) kids.set(p, [])
          kids.get(p)!.push(c)
        }
        const out: Rail[] = []
        const span = (sid: string): { top: number; bottom: number; left: number } | null => {
          const els = blocks(sid)
          if (!els.length) return null
          let top = Infinity
          let bottom = -Infinity
          let left = Infinity
          for (const el of els) {
            const r = el.getBoundingClientRect()
            top = Math.min(top, r.top)
            bottom = Math.max(bottom, r.bottom)
            left = Math.min(left, r.left)
          }
          for (const k of kids.get(sid) ?? []) {
            const ks = span(k)
            if (ks) bottom = Math.max(bottom, ks.bottom)
          }
          return { top, bottom, left }
        }
        for (const cs of kids.values()) {
          const spans = cs.map(span).filter((x) => x !== null)
          if (!spans.length) continue
          out.push({
            x: Math.min(...spans.map((x) => x.left)) - base.left - 16,
            y1: Math.min(...spans.map((x) => x.top)) - base.top + 4,
            y2: Math.max(...spans.map((x) => x.bottom)) - base.top - 2,
          })
        }
        setSegs(out)
      })
    }
    measure()
    editor.on('update', measure)
    editor.on('transaction', measure)
    const ro = new ResizeObserver(measure)
    ro.observe(editor.view.dom)
    return () => {
      cancelAnimationFrame(raf)
      editor.off('update', measure)
      editor.off('transaction', measure)
      ro.disconnect()
    }
  }, [editor, on, parentOf])

  return (
    <svg ref={ref} className="doc-guides" aria-hidden="true">
      {segs.map((s, i) => (
        <line key={i} x1={s.x} x2={s.x} y1={s.y1} y2={s.y2} />
      ))}
    </svg>
  )
}
