import type { CNode } from '../types'
import { secId } from '../sync'

const GAP_X = 90
const GAP_Y = 36
export const SEC_W = 300
const est = (n?: CNode) => ({
  w: n?.measured?.width ?? n?.width ?? SEC_W,
  h: n?.measured?.height ?? n?.height ?? 180,
})

type Pos = Map<string, { x: number; y: number }>

/** Sections in document order, three to a column, columns flowing left to right. */
export function columnsLayout(order: string[], nodes: CNode[], origin = { x: 0, y: 0 }, perCol = 3): Pos {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const out: Pos = new Map()
  let x = origin.x
  for (let c = 0; c * perCol < order.length; c++) {
    const col = order.slice(c * perCol, c * perCol + perCol)
    let y = origin.y
    let w = 0
    for (const sid of col) {
      const n = byId.get(secId(sid))
      const s = est(n)
      out.set(secId(sid), { x, y })
      y += s.h + GAP_Y
      w = Math.max(w, s.w)
    }
    x += w + GAP_X
  }
  return out
}

/**
 * Left-to-right tree: each parent sits to the left of its children, vertically centred on them.
 * Sections with no arrows go in tidy columns to the right of the trees.
 */
export function treeLayout(order: string[], parentOf: Map<string, string>, nodes: CNode[], origin = { x: 0, y: 0 }): Pos {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const kids = new Map<string, string[]>()
  for (const s of order) {
    const p = parentOf.get(s)
    if (p) {
      if (!kids.has(p)) kids.set(p, [])
      kids.get(p)!.push(s)
    }
  }
  const hasLinks = (s: string) => parentOf.has(s) || kids.has(s)
  const roots = order.filter((s) => !parentOf.has(s) && kids.has(s))
  const loose = order.filter((s) => !hasLinks(s))

  // column x per depth: widest node at each depth
  const depthW: number[] = []
  const depthOf = new Map<string, number>()
  const walkD = (s: string, d: number) => {
    depthOf.set(s, d)
    depthW[d] = Math.max(depthW[d] ?? 0, est(byId.get(secId(s))).w)
    for (const k of kids.get(s) ?? []) walkD(k, d + 1)
  }
  roots.forEach((r) => walkD(r, 0))
  const colX: number[] = []
  depthW.reduce((acc, w, i) => {
    colX[i] = acc
    return acc + w + GAP_X * 1.4
  }, origin.x)

  const out: Pos = new Map()
  let cursor = origin.y
  const place = (s: string): { top: number; bottom: number } => {
    const h = est(byId.get(secId(s))).h
    const ks = kids.get(s) ?? []
    if (!ks.length) {
      const top = cursor
      out.set(secId(s), { x: colX[depthOf.get(s)!], y: top })
      cursor += h + GAP_Y
      return { top, bottom: top + h }
    }
    const spans = ks.map(place)
    const mid = (spans[0].top + spans[spans.length - 1].bottom) / 2
    let y = mid - h / 2
    if (y < spans[0].top - 10000) y = spans[0].top
    out.set(secId(s), { x: colX[depthOf.get(s)!], y })
    const top = Math.min(y, spans[0].top)
    const bottom = Math.max(y + h, spans[spans.length - 1].bottom)
    if (cursor < bottom + GAP_Y) cursor = bottom + GAP_Y
    return { top, bottom }
  }
  for (const r of roots) {
    place(r)
    cursor += GAP_Y
  }
  const treeRight = colX.length ? colX[colX.length - 1] + depthW[depthW.length - 1] + GAP_X * 1.5 : origin.x
  const rest = columnsLayout(loose, nodes, { x: treeRight, y: origin.y })
  for (const [k, v] of rest) out.set(k, v)
  return out
}
