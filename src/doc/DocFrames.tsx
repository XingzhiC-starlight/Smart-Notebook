import type { Editor } from '@tiptap/react'
import { useEffect, useRef, useState } from 'react'
import { getUnits } from '../sync'

type Frame = { sid: string; left: number; right: number; top: number; height: number; depth: number }

export const FRAME_INSET = 18 // horizontal step per nesting level
export const FRAME_PAD = 10 // space between a frame and its content, top and bottom
export const FRAME_STEP = 12 // extra space per frame when several close at the same block

/**
 * Draws an outline behind every note (a Heading 1 section) in sync mode.
 * A note placed under another is drawn inside its parent's outline, so the page reads as nested blocks.
 */
export function DocFrames({ editor, on, depth, colors }: { editor: Editor; on: boolean; depth: Record<string, number>; colors: Record<string, string> }) {
  const ref = useRef<HTMLDivElement>(null)
  const [frames, setFrames] = useState<Frame[]>([])

  useEffect(() => {
    if (!on) {
      setFrames([])
      return
    }
    let raf = 0
    const measure = () => {
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(() => {
        const layer = ref.current
        const root = editor.view.dom as HTMLElement
        if (!layer) return
        const base = layer.getBoundingClientRect()
        const rootRect = root.getBoundingClientRect()
        const units = getUnits(editor.state.doc).filter((u) => u.kind === 'h1')
        const d = units.map((u) => depth[u.sid] || 0)
        const out: Frame[] = []
        units.forEach((u, i) => {
          const els = root.querySelectorAll<HTMLElement>(`[data-unit="${CSS.escape(u.sid)}"]`)
          if (!els.length) return
          // last unit of this note's subtree (document is kept in parent-then-children order)
          let j = i
          while (j + 1 < units.length && d[j + 1] > d[i]) j++
          const lastEls = root.querySelectorAll<HTMLElement>(`[data-unit="${CSS.escape(units[j].sid)}"]`)
          const last = lastEls[lastEls.length - 1] ?? els[els.length - 1]
          const top = els[0].getBoundingClientRect().top - base.top - FRAME_PAD
          const bottom = last.getBoundingClientRect().bottom - base.top + FRAME_PAD + (d[j] - d[i]) * FRAME_STEP
          out.push({
            sid: u.sid,
            depth: d[i],
            left: rootRect.left - base.left + (d[i] - 1) * FRAME_INSET,
            right: base.right - rootRect.right + (d[i] - 1) * FRAME_INSET,
            top,
            height: bottom - top,
          })
        })
        setFrames(out)
      })
    }
    measure()
    editor.on('transaction', measure)
    const ro = new ResizeObserver(measure)
    ro.observe(editor.view.dom)
    return () => {
      cancelAnimationFrame(raf)
      editor.off('transaction', measure)
      ro.disconnect()
    }
  }, [editor, on, depth])

  return (
    <div ref={ref} className="doc-frames" aria-hidden="true">
      {frames.map((f) => (
        <div key={f.sid} className={'doc-frame' + (f.depth ? ' nested' : '') + (colors[f.sid] ? ' tinted' : '')} style={{ left: f.left, right: f.right, top: f.top, height: f.height, ...(colors[f.sid] ? ({ '--note': colors[f.sid] } as React.CSSProperties) : {}) }} />
      ))}
    </div>
  )
}
