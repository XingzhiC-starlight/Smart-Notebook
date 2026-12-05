import type { Editor } from '@tiptap/react'
import { useEffect, useRef, useState } from 'react'

type Seg = { x: number; y1: number; y2: number; ticks: { y: number; x2: number }[]; parent: { y: number; x2: number } }

/**
 * Draws a thin bracket in the document margin: from a parent section's heading
 * down to each of its child sections, so sections placed under the same parent read as parallel.
 */
export function DocGuides({ editor, on, parentOf }: { editor: Editor; on: boolean; parentOf: Map<string, string> }) {
  const ref = useRef<SVGSVGElement>(null)
  const [segs, setSegs] = useState<Seg[]>([])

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
        const head = (sid: string) => root.querySelector<HTMLElement>(`.sec-head[data-unit="${CSS.escape(sid)}"]`)
        const kids = new Map<string, string[]>()
        for (const [c, p] of parentOf) {
          if (!kids.has(p)) kids.set(p, [])
          kids.get(p)!.push(c)
        }
        const out: Seg[] = []
        for (const [p, cs] of kids) {
          const pe = head(p)
          if (!pe) continue
          const pr = pe.getBoundingClientRect()
          const ticks: Seg['ticks'] = []
          for (const c of cs) {
            const ce = head(c)
            if (!ce) continue
            const cr = ce.getBoundingClientRect()
            const lh = Math.min(cr.height, 44)
            ticks.push({ y: cr.top - base.top + lh / 2, x2: cr.left - base.left - 5 })
          }
          if (!ticks.length) continue
          ticks.sort((a, b) => a.y - b.y)
          // a bracket in the margin: from the parent heading down to each child heading
          const x = pr.left - base.left - 14
          const py = pr.top - base.top + Math.min(pr.height, 44) / 2
          out.push({ x, y1: py, y2: ticks[ticks.length - 1].y, ticks, parent: { y: py, x2: pr.left - base.left - 5 } })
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
        <g key={i}>
          <line x1={s.x} x2={s.x} y1={s.y1} y2={s.y2} />
          <line x1={s.x} x2={s.parent.x2} y1={s.parent.y} y2={s.parent.y} />
          {s.ticks.map((t, j) => (
            <g key={j}>
              <line x1={s.x} x2={t.x2} y1={t.y} y2={t.y} />
              <circle cx={t.x2} cy={t.y} r={2.5} />
            </g>
          ))}
        </g>
      ))}
    </svg>
  )
}
