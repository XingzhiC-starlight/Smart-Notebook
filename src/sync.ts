import { Fragment, type Node as PMNode, type Schema } from '@tiptap/pm/model'
import { getHTMLFromFragment, type Editor } from '@tiptap/react'
import type { CEdge, CNode } from './types'

/**
 * A "unit" is one document section that becomes one canvas card.
 * - h1 mode: a Heading 1 plus every top-level block after it, until the next Heading 1.
 * - li mode (the document has no Heading 1): each top-level bullet item, with its nested items.
 */
export type Unit = {
  sid: string
  kind: 'h1' | 'li'
  title: string
  /** h1: top-level child indexes [start, end). li: index of the list and of the item. */
  start: number
  end: number
  item: number
  /** position of the title node (heading or list item) in the doc */
  pos: number
}

export const SEC = 'sec:'
export const secId = (sid: string) => SEC + sid
export const isSec = (id: string) => id.startsWith(SEC)
export const sidOf = (id: string) => id.slice(SEC.length)

export function docMode(doc: PMNode): 'h1' | 'li' | 'none' {
  let hasH1 = false
  let hasList = false
  doc.forEach((n) => {
    if (n.type.name === 'heading' && n.attrs.level === 1) hasH1 = true
    if (n.type.name === 'bulletList') hasList = true
  })
  return hasH1 ? 'h1' : hasList ? 'li' : 'none'
}

export function getUnits(doc: PMNode): Unit[] {
  const mode = docMode(doc)
  const units: Unit[] = []
  if (mode === 'h1') {
    let cur: Unit | null = null
    let pos = 0
    doc.forEach((n, offset, i) => {
      pos = offset
      if (n.type.name === 'heading' && n.attrs.level === 1) {
        if (cur) cur.end = i
        cur = { sid: n.attrs.sid || '', kind: 'h1', title: n.textContent, start: i, end: doc.childCount, item: 0, pos }
        units.push(cur)
      }
    })
  } else if (mode === 'li') {
    doc.forEach((n, offset, i) => {
      if (n.type.name !== 'bulletList') return
      n.forEach((li, liOffset, j) => {
        const first = li.firstChild
        units.push({
          sid: li.attrs.sid || '',
          kind: 'li',
          title: first && first.type.name === 'paragraph' ? first.textContent : li.textContent.slice(0, 80),
          start: i,
          end: i + 1,
          item: j,
          pos: offset + 1 + liOffset,
        })
      })
    })
  }
  return units.filter((u) => u.sid)
}

export function unitBodyHTML(doc: PMNode, u: Unit, schema: Schema): string {
  if (u.kind === 'h1') {
    const nodes: PMNode[] = []
    for (let i = u.start + 1; i < u.end; i++) nodes.push(doc.child(i))
    return getHTMLFromFragment(Fragment.from(nodes), schema)
  }
  const li = doc.child(u.start).child(u.item)
  const nodes: PMNode[] = []
  li.forEach((c, _o, i) => {
    if (i > 0 || c.type.name !== 'paragraph') nodes.push(c)
  })
  return getHTMLFromFragment(Fragment.from(nodes), schema)
}

/* ---------------- structure from arrows ---------------- */

export type Structure = {
  parentOf: Map<string, string> // child sid -> parent sid
  structural: Set<string> // edge ids that define structure
  ignored: Set<string> // arrows between sections that don't (second parent or loop)
}

/**
 * Arrows between section cards define the tree. Earlier arrows win:
 * a section keeps the first parent it was given, and an arrow that would close a loop is ignored.
 */
export function getStructure(edges: CEdge[], validSids: Set<string>): Structure {
  const parentOf = new Map<string, string>()
  const structural = new Set<string>()
  const ignored = new Set<string>()
  for (const e of edges) {
    if (!isSec(e.source) || !isSec(e.target)) continue
    const p = sidOf(e.source)
    const c = sidOf(e.target)
    if (!validSids.has(p) || !validSids.has(c) || p === c) continue
    if (parentOf.has(c)) {
      ignored.add(e.id)
      continue
    }
    let a: string | undefined = p
    let loop = false
    while (a) {
      if (a === c) {
        loop = true
        break
      }
      a = parentOf.get(a)
    }
    if (loop) {
      ignored.add(e.id)
      continue
    }
    parentOf.set(c, p)
    structural.add(e.id)
  }
  return { parentOf, structural, ignored }
}

export function depthMap(parentOf: Map<string, string>): Record<string, number> {
  const out: Record<string, number> = {}
  for (const c of parentOf.keys()) {
    let d = 0
    let a: string | undefined = c
    while ((a = parentOf.get(a))) d++
    out[c] = d
  }
  return out
}

/** Doc order: roots keep their current order, each followed by its children (sorted by canvas position). */
export function desiredOrder(
  current: string[],
  parentOf: Map<string, string>,
  nodes: CNode[],
): string[] {
  const posOf = new Map<string, { x: number; y: number }>()
  for (const n of nodes) if (isSec(n.id)) posOf.set(sidOf(n.id), n.position)
  const kids = new Map<string, string[]>()
  for (const [c, p] of parentOf) {
    if (!kids.has(p)) kids.set(p, [])
    kids.get(p)!.push(c)
  }
  for (const list of kids.values())
    list.sort((a, b) => {
      const pa = posOf.get(a) ?? { x: 0, y: 0 }
      const pb = posOf.get(b) ?? { x: 0, y: 0 }
      return pa.y - pb.y || pa.x - pb.x
    })
  const out: string[] = []
  const seen = new Set<string>()
  const visit = (s: string) => {
    if (seen.has(s)) return
    seen.add(s)
    out.push(s)
    for (const k of kids.get(s) ?? []) visit(k)
  }
  for (const s of current) if (!parentOf.has(s)) visit(s)
  for (const s of current) visit(s)
  return out
}

/** Rearranges the document so its sections follow `order`. Returns true if anything moved. */
export function reorderDoc(editor: Editor, order: string[]): boolean {
  const { state } = editor
  const doc = state.doc
  const units = getUnits(doc)
  const current = units.map((u) => u.sid)
  if (current.join('|') === order.join('|')) return false
  const bySid = new Map(units.map((u) => [u.sid, u]))
  const mode = units[0]?.kind
  if (!mode) return false
  let content: PMNode[] = []
  if (mode === 'h1') {
    for (let i = 0; i < units[0].start; i++) content.push(doc.child(i))
    for (const s of order) {
      const u = bySid.get(s)
      if (!u) continue
      for (let i = u.start; i < u.end; i++) content.push(doc.child(i))
    }
  } else {
    // All top-level bullet items are gathered into the first bullet list, in the new order.
    const firstList = units[0].start
    const items = order.map((s) => bySid.get(s)).filter(Boolean).map((u) => doc.child(u!.start).child(u!.item))
    const listIdx = new Set(units.map((u) => u.start))
    doc.forEach((n, _o, i) => {
      if (i === firstList) content.push(n.type.create(n.attrs, Fragment.from(items)))
      else if (!listIdx.has(i)) content.push(n)
    })
  }
  content = content.filter(Boolean)
  const tr = state.tr.replaceWith(0, doc.content.size, Fragment.from(content))
  tr.setMeta('smartReorder', true)
  editor.view.dispatch(tr)
  return true
}
