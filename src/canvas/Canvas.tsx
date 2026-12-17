import {
  Background,
  BackgroundVariant,
  ConnectionMode,
  Controls,
  MarkerType,
  MiniMap,
  Panel,
  ReactFlow,
  ReactFlowProvider,
  SelectionMode,
  useReactFlow,
  type Connection,
  type Viewport,
} from '@xyflow/react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { CEdge, CNode, ShapeKind, Tool } from '../types'
import { uid } from '../storage'
import { CanvasCtx, INK_COLORS, NOTE_COLORS, NOTE_PAPER, SHAPE_COLORS, STICKY_COLORS, nodeTypes, pendingEdit, type CanvasApi } from './nodes'
import { columnsLayout, treeLayout } from './layout'
import { isSec, sidOf } from '../sync'

type Setter<T> = (u: (prev: T) => T) => void

export type CanvasProps = {
  pageId: string
  nodes: CNode[]
  edges: CEdge[]
  setNodes: Setter<CNode[]>
  setEdges: Setter<CEdge[]>
  viewport?: Viewport
  onViewport: (v: Viewport) => void
  sync: boolean
  structural: Set<string>
  ignored: Set<string>
  parentOf: Map<string, string>
  sectionOrder: string[]
  tidy: { mode: 'columns' | 'tree' | 'auto'; n: number } | null
  onTidyDone: () => void
  requestTidy: (mode: 'columns' | 'tree') => void
  openSection: (sid: string) => void
  toast: (msg: string) => void
}

export function Canvas(p: CanvasProps) {
  return (
    <ReactFlowProvider key={p.pageId}>
      <CanvasInner {...p} />
    </ReactFlowProvider>
  )
}

type Snap = { nodes: CNode[]; edges: CEdge[] }

function CanvasInner(p: CanvasProps) {
  const rf = useReactFlow()
  const [tool, setTool] = useState<Tool>('select')
  const [shapeKind, setShapeKind] = useState<ShapeKind>('rect')
  const [penColor, setPenColor] = useState(INK_COLORS[0])
  const wrapRef = useRef<HTMLDivElement>(null)
  const active = useRef(false)
  const past = useRef<Snap[]>([])
  const future = useRef<Snap[]>([])
  const [, force] = useState(0)
  const latest = useRef({ nodes: p.nodes, edges: p.edges })
  latest.current = { nodes: p.nodes, edges: p.edges }
  const clip = useRef<Snap | null>(null)

  const commit = useCallback(() => {
    past.current.push({ nodes: latest.current.nodes, edges: latest.current.edges })
    if (past.current.length > 100) past.current.shift()
    future.current = []
    force((x) => x + 1)
  }, [])

  const restore = useCallback(
    (s: Snap) => {
      // keep live section content from the document, restore everything else
      const liveSec = new Map(latest.current.nodes.filter((n) => n.type === 'section').map((n) => [n.id, n]))
      const restored = s.nodes
        .filter((n) => n.type !== 'section' || liveSec.has(n.id))
        .map((n) => (n.type === 'section' ? { ...liveSec.get(n.id)!, position: n.position, width: n.width, height: n.height } : n))
      for (const [id, n] of liveSec) if (!restored.some((r) => r.id === id)) restored.push(n)
      p.setNodes(() => restored)
      p.setEdges(() => s.edges)
    },
    [p],
  )
  const undo = useCallback(() => {
    const s = past.current.pop()
    if (!s) return
    future.current.push({ nodes: latest.current.nodes, edges: latest.current.edges })
    restore(s)
    force((x) => x + 1)
  }, [restore])
  const redo = useCallback(() => {
    const s = future.current.pop()
    if (!s) return
    past.current.push({ nodes: latest.current.nodes, edges: latest.current.edges })
    restore(s)
    force((x) => x + 1)
  }, [restore])

  const api: CanvasApi = useMemo(
    () => ({
      commit,
      update: (id, data) => p.setNodes((ns) => ns.map((n) => (n.id === id ? { ...n, data: { ...n.data, ...data } } : n))),
      openSection: p.openSection,
    }),
    [commit, p],
  )

  /* ---------- creating things ---------- */
  const center = () => {
    const r = wrapRef.current!.getBoundingClientRect()
    return rf.screenToFlowPosition({ x: r.left + r.width / 2, y: r.top + r.height / 2 })
  }
  const addNode = (n: CNode, edit = true) => {
    commit()
    if (edit) pendingEdit.add(n.id)
    p.setNodes((ns) => [...ns.map((x) => ({ ...x, selected: false })), { ...n, selected: true }])
  }
  const createAt = (t: Tool, pos: { x: number; y: number }) => {
    const id = uid()
    if (t === 'sticky') addNode({ id, type: 'sticky', position: { x: pos.x - 100, y: pos.y - 100 }, width: 200, height: 200, data: { text: '', color: STICKY_COLORS[0] } })
    if (t === 'shape') addNode({ id, type: 'shape', position: { x: pos.x - 80, y: pos.y - 55 }, width: 160, height: 110, data: { text: '', color: SHAPE_COLORS[0], shape: shapeKind } })
    if (t === 'text') addNode({ id, type: 'text', position: { x: pos.x - 90, y: pos.y - 20 }, width: 180, height: 44, data: { text: '', fontSize: 20 } })
    if (t === 'frame') addNode({ id, type: 'frame', position: { x: pos.x - 300, y: pos.y - 200 }, width: 600, height: 400, zIndex: -1, data: { title: 'Frame', color: 'rgba(120,120,140,0.07)' } }, false)
    setTool('select')
  }
  const addImage = (file: File, at?: { x: number; y: number }) => {
    const r = new FileReader()
    r.onload = () => {
      const img = new Image()
      img.onload = () => {
        const scale = Math.min(1, 360 / img.width)
        const w = img.width * scale
        const h = img.height * scale
        const c = at ?? center()
        addNode({ id: uid(), type: 'image', position: { x: c.x - w / 2, y: c.y - h / 2 }, width: w, height: h, data: { src: String(r.result) } }, false)
      }
      img.src = String(r.result)
    }
    r.readAsDataURL(file)
  }
  const pickImage = () => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/*'
    input.onchange = () => input.files?.[0] && addImage(input.files[0])
    input.click()
    setTool('select')
  }

  /* ---------- connections ---------- */
  const onConnect = useCallback(
    (c: Connection) => {
      if (c.source === c.target) return
      commit()
      p.setEdges((es) => [
        ...es,
        { id: 'e-' + uid(8), source: c.source, target: c.target, sourceHandle: c.sourceHandle, targetHandle: c.targetHandle, data: {} },
      ])
      if (p.sync && isSec(c.source) && isSec(c.target)) {
        const child = sidOf(c.target)
        if (p.parentOf.has(child)) p.toast('That section already sits under another one, so this arrow is drawn but does not move it.')
      }
    },
    [commit, p],
  )

  const displayEdges = useMemo(
    (): CEdge[] =>
      p.edges.map((e): CEdge => {
        const d = (e.data ?? {}) as { kind?: string; dashed?: boolean; arrow?: 'end' | 'both' | 'none'; color?: string }
        const struct = p.sync && p.structural.has(e.id)
        const ign = p.sync && p.ignored.has(e.id)
        const color = struct ? '#823F1D' : (d.color ?? '#5b6170')
        const arrow = d.arrow ?? 'end'
        return {
          ...e,
          type: d.kind ?? 'default',
          className: struct ? 'edge-struct' : ign ? 'edge-ignored' : '',
          style: { stroke: color, strokeWidth: struct ? 2.2 : 1.6, strokeDasharray: d.dashed || ign ? '6 5' : undefined },
          markerEnd: arrow !== 'none' ? { type: MarkerType.ArrowClosed, color, width: 18, height: 18 } : undefined,
          markerStart: arrow === 'both' ? { type: MarkerType.ArrowClosed, color, width: 18, height: 18 } : undefined,
        }
      }),
    [p.edges, p.structural, p.ignored, p.sync],
  )

  /* ---------- frames carry their contents ---------- */
  const frameDrag = useRef<{ id: string; start: { x: number; y: number }; kids: Map<string, { x: number; y: number }> } | null>(null)
  const onNodeDragStart = (_e: unknown, node: CNode, dragged: CNode[]) => {
    commit()
    frameDrag.current = null
    if (node.type === 'frame' && dragged.length === 1) {
      const w = node.measured?.width ?? node.width ?? 0
      const h = node.measured?.height ?? node.height ?? 0
      const kids = new Map<string, { x: number; y: number }>()
      for (const n of latest.current.nodes) {
        if (n.id === node.id) continue
        const nw = n.measured?.width ?? n.width ?? 0
        const nh = n.measured?.height ?? n.height ?? 0
        if (n.position.x >= node.position.x && n.position.y >= node.position.y && n.position.x + nw <= node.position.x + w && n.position.y + nh <= node.position.y + h)
          kids.set(n.id, n.position)
      }
      frameDrag.current = { id: node.id, start: node.position, kids }
    }
  }
  const onNodeDrag = (_e: unknown, node: CNode) => {
    const f = frameDrag.current
    if (!f || f.id !== node.id || !f.kids.size) return
    const dx = node.position.x - f.start.x
    const dy = node.position.y - f.start.y
    p.setNodes((ns) => ns.map((n) => (f.kids.has(n.id) ? { ...n, position: { x: f.kids.get(n.id)!.x + dx, y: f.kids.get(n.id)!.y + dy } } : n)))
  }

  /* ---------- tidy (auto layout) ---------- */
  useEffect(() => {
    if (!p.tidy) return
    const secs = p.nodes.filter((n) => n.type === 'section' && !n.hidden)
    if (!secs.length) return
    if (secs.some((n) => !n.measured?.height)) return // wait until measured
    commit()
    const hasTree = p.parentOf.size > 0
    const mode = p.tidy.mode === 'auto' ? (hasTree ? 'tree' : 'columns') : p.tidy.mode
    const pos = mode === 'tree' ? treeLayout(p.sectionOrder, p.parentOf, p.nodes) : columnsLayout(p.sectionOrder, p.nodes)
    p.setNodes((ns) => ns.map((n) => (pos.has(n.id) ? { ...n, position: pos.get(n.id)! } : n)))
    p.onTidyDone()
    setTimeout(() => rf.fitView({ padding: { top: 0.12, bottom: 0.12, left: '80px', right: 0.06 }, maxZoom: 1, duration: 400 }), 180)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [p.tidy, p.nodes])

  /* ---------- selection helpers ---------- */
  const selN = p.nodes.filter((n) => n.selected)
  const selE = p.edges.filter((e) => e.selected)
  const setData = (ids: Set<string>, data: Record<string, unknown>) => {
    commit()
    p.setNodes((ns) => ns.map((n) => (ids.has(n.id) ? { ...n, data: { ...n.data, ...data } } : n)))
  }
  const setEdgeData = (ids: Set<string>, data: Record<string, unknown>) => {
    commit()
    p.setEdges((es) => es.map((e) => (ids.has(e.id) ? { ...e, data: { ...(e.data ?? {}), ...data } } : e)))
  }
  const duplicate = (src: Snap | null = null) => {
    const base = src ?? { nodes: selN.filter((n) => n.type !== 'section'), edges: [] as CEdge[] }
    if (!base.nodes.length) return
    if (!src) {
      const ids = new Set(base.nodes.map((n) => n.id))
      base.edges = p.edges.filter((e) => ids.has(e.source) && ids.has(e.target))
    }
    commit()
    const map = new Map<string, string>()
    const nn = base.nodes.map((n) => {
      const id = uid()
      map.set(n.id, id)
      return { ...n, id, selected: true, position: { x: n.position.x + 40, y: n.position.y + 40 } }
    })
    const ne = base.edges.map((e) => ({ ...e, id: 'e-' + uid(8), source: map.get(e.source)!, target: map.get(e.target)!, selected: false }))
    p.setNodes((ns) => [...ns.map((n) => ({ ...n, selected: false })), ...nn])
    p.setEdges((es) => [...es, ...ne])
    if (src) clip.current = { nodes: nn, edges: ne }
  }
  const deleteSel = () => {
    const secs = selN.filter((n) => n.type === 'section')
    if (secs.length) p.toast('Section cards come from the document. Delete the heading there to remove one.')
    const ids = new Set(selN.filter((n) => n.type !== 'section' && n.deletable !== false).map((n) => n.id))
    const eids = new Set(selE.map((e) => e.id))
    if (!ids.size && !eids.size) return
    commit()
    p.setNodes((ns) => ns.filter((n) => !ids.has(n.id)))
    p.setEdges((es) => es.filter((e) => !eids.has(e.id) && !ids.has(e.source) && !ids.has(e.target)))
  }
  const zMove = (dir: 1 | -1) => {
    const ids = new Set(selN.map((n) => n.id))
    const zs = p.nodes.map((n) => n.zIndex ?? 0)
    const z = dir > 0 ? Math.max(...zs) + 1 : Math.min(...zs) - 1
    commit()
    p.setNodes((ns) => ns.map((n) => (ids.has(n.id) ? { ...n, zIndex: z } : n)))
  }
  const toggleLock = () => {
    const ids = new Set(selN.map((n) => n.id))
    const lock = selN.some((n) => n.draggable !== false)
    commit()
    p.setNodes((ns) => ns.map((n) => (ids.has(n.id) ? { ...n, draggable: !lock, deletable: !lock, className: lock ? 'locked' : '' } : n)))
  }
  const align = (how: 'left' | 'top' | 'hcenter' | 'grid' | 'distH') => {
    if (selN.length < 2) return
    commit()
    const size = (n: CNode) => ({ w: n.measured?.width ?? n.width ?? 0, h: n.measured?.height ?? n.height ?? 0 })
    const pos = new Map<string, { x: number; y: number }>()
    if (how === 'left') {
      const x = Math.min(...selN.map((n) => n.position.x))
      selN.forEach((n) => pos.set(n.id, { x, y: n.position.y }))
    } else if (how === 'top') {
      const y = Math.min(...selN.map((n) => n.position.y))
      selN.forEach((n) => pos.set(n.id, { x: n.position.x, y }))
    } else if (how === 'hcenter') {
      const cx = selN.reduce((a, n) => a + n.position.x + size(n).w / 2, 0) / selN.length
      selN.forEach((n) => pos.set(n.id, { x: cx - size(n).w / 2, y: n.position.y }))
    } else if (how === 'distH') {
      const s = [...selN].sort((a, b) => a.position.x - b.position.x)
      const total = s.reduce((a, n) => a + size(n).w, 0)
      const span = s[s.length - 1].position.x + size(s[s.length - 1]).w - s[0].position.x
      const gap = (span - total) / (s.length - 1)
      let x = s[0].position.x
      s.forEach((n) => {
        pos.set(n.id, { x, y: n.position.y })
        x += size(n).w + gap
      })
    } else {
      const s = [...selN].sort((a, b) => a.position.y - b.position.y || a.position.x - b.position.x)
      const cols = Math.ceil(Math.sqrt(s.length))
      const cw = Math.max(...s.map((n) => size(n).w)) + 24
      const ch = Math.max(...s.map((n) => size(n).h)) + 24
      const x0 = Math.min(...s.map((n) => n.position.x))
      const y0 = Math.min(...s.map((n) => n.position.y))
      s.forEach((n, i) => pos.set(n.id, { x: x0 + (i % cols) * cw, y: y0 + Math.floor(i / cols) * ch }))
    }
    p.setNodes((ns) => ns.map((n) => (pos.has(n.id) ? { ...n, position: pos.get(n.id)! } : n)))
  }

  /* ---------- keyboard ---------- */
  const keyRef = useRef<(e: KeyboardEvent) => void>(() => {})
  keyRef.current = (e: KeyboardEvent) => {
    if (!active.current) return
    const t = e.target as HTMLElement
    if (t.closest('input, textarea, [contenteditable="true"], select')) return
    const mod = e.metaKey || e.ctrlKey
    const k = e.key.toLowerCase()
    if (mod && k === 'z') {
      e.preventDefault()
      if (e.shiftKey) redo()
      else undo()
      return
    }
    if (mod && k === 'y') return (e.preventDefault(), redo())
    if (mod && k === 'd') return (e.preventDefault(), duplicate())
    if (mod && k === 'c') {
      const nodes = selN.filter((n) => n.type !== 'section')
      const ids = new Set(nodes.map((n) => n.id))
      clip.current = { nodes, edges: p.edges.filter((ed) => ids.has(ed.source) && ids.has(ed.target)) }
      return
    }
    if (mod && k === 'v') {
      if (clip.current?.nodes.length) {
        e.preventDefault()
        duplicate(clip.current)
      }
      return
    }
    if (mod && k === 'a') {
      e.preventDefault()
      p.setNodes((ns) => ns.map((n) => ({ ...n, selected: !n.hidden })))
      return
    }
    if (mod) return
    const map: Record<string, Tool> = { v: 'select', h: 'hand', n: 'sticky', t: 'text', s: 'shape', f: 'frame', p: 'pen' }
    if (map[k]) setTool(map[k])
    if (k === 'escape') {
      setTool('select')
      p.setNodes((ns) => ns.map((n) => (n.selected ? { ...n, selected: false } : n)))
    }
  }
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyRef.current(e)
    const onDown = (e: PointerEvent) => {
      active.current = !!wrapRef.current?.contains(e.target as Node)
    }
    window.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onDown, true)
    return () => {
      window.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onDown, true)
    }
  }, [])

  /* ---------- pen ---------- */
  const [stroke, setStroke] = useState<{ x: number; y: number }[] | null>(null)
  const strokeFlow = useRef<{ x: number; y: number }[]>([])
  const penDown = (e: React.PointerEvent) => {
    ;(e.target as HTMLElement).setPointerCapture(e.pointerId)
    const r = wrapRef.current!.getBoundingClientRect()
    setStroke([{ x: e.clientX - r.left, y: e.clientY - r.top }])
    strokeFlow.current = [rf.screenToFlowPosition({ x: e.clientX, y: e.clientY })]
  }
  const penMove = (e: React.PointerEvent) => {
    if (!stroke) return
    const r = wrapRef.current!.getBoundingClientRect()
    setStroke((s) => [...(s ?? []), { x: e.clientX - r.left, y: e.clientY - r.top }])
    strokeFlow.current.push(rf.screenToFlowPosition({ x: e.clientX, y: e.clientY }))
  }
  const penUp = () => {
    const pts = strokeFlow.current
    setStroke(null)
    if (pts.length < 2) return
    const pad = 6
    const xs = pts.map((q) => q.x)
    const ys = pts.map((q) => q.y)
    const x0 = Math.min(...xs) - pad
    const y0 = Math.min(...ys) - pad
    const w = Math.max(...xs) - x0 + pad
    const h = Math.max(...ys) - y0 + pad
    const path = pts.map((q, i) => `${i ? 'L' : 'M'}${(q.x - x0).toFixed(1)} ${(q.y - y0).toFixed(1)}`).join(' ')
    commit()
    p.setNodes((ns) => [...ns, { id: uid(), type: 'drawing', position: { x: x0, y: y0 }, width: w, height: h, data: { path, w, h, color: penColor, stroke: 3 } }])
  }

  /* ---------- render ---------- */
  const one = selN.length === 1 ? selN[0] : null
  const types = new Set(selN.map((n) => n.type))
  const tools: [Tool, string, string][] = [
    ['select', 'Select (V)', '➤'],
    ['hand', 'Hand (H)', '✋'],
    ['sticky', 'Sticky note (N)', '▢'],
    ['text', 'Text (T)', 'T'],
    ['shape', 'Shape (S)', '◇'],
    ['frame', 'Frame (F)', '⌗'],
    ['pen', 'Pen (P)', '✎'],
    ['image', 'Image', '▣'],
  ]

  return (
    <CanvasCtx.Provider value={api}>
      <div
        ref={wrapRef}
        className={'canvas tool-' + tool}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          const f = Array.from(e.dataTransfer.files).find((x) => x.type.startsWith('image/'))
          if (f) {
            e.preventDefault()
            addImage(f, rf.screenToFlowPosition({ x: e.clientX, y: e.clientY }))
          }
        }}
      >
        <ReactFlow
          nodes={p.nodes}
          edges={displayEdges}
          nodeTypes={nodeTypes}
          // Like Miro, the board stays light at any hour: never follow the system's dark mode.
          forceColorMode="light"
          onNodesChange={(ch) => p.setNodes((ns) => ch.applyTo(ns))}
          onEdgesChange={(ch) => p.setEdges((es) => ch.applyTo(es as never) as CEdge[])}
          onConnect={onConnect}
          onConnectEnd={(ev, st) => {
            // Miro-style: dropping an arrow anywhere on a card connects to that card
            if (st.isValid || !st.fromNode) return
            const pt = 'changedTouches' in ev ? ev.changedTouches[0] : ev
            const el = document.elementFromPoint(pt.clientX, pt.clientY)?.closest('.react-flow__node') as HTMLElement | null
            const target = el?.dataset.id
            if (!target || target === st.fromNode.id) return
            const r = el!.getBoundingClientRect()
            const dx = (pt.clientX - (r.left + r.width / 2)) / r.width
            const dy = (pt.clientY - (r.top + r.height / 2)) / r.height
            const th = Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'l' : 'r') : dy < 0 ? 't' : 'b'
            onConnect({ source: st.fromNode.id, target, sourceHandle: st.fromHandle?.id ?? null, targetHandle: th })
          }}
          onBeforeDelete={async ({ nodes, edges }) => {
            const keep = nodes.filter((n) => n.type !== 'section')
            if (keep.length < nodes.length) p.toast('Section cards come from the document. Delete the heading there to remove one.')
            if (!keep.length && !edges.length) return false
            commit()
            return { nodes: keep, edges }
          }}
          onNodeDragStart={onNodeDragStart}
          onNodeDrag={onNodeDrag}
          onPaneClick={(e) => {
            if (tool === 'sticky' || tool === 'text' || tool === 'shape' || tool === 'frame') createAt(tool, rf.screenToFlowPosition({ x: e.clientX, y: e.clientY }))
          }}
          defaultViewport={p.viewport ?? { x: 40, y: 40, zoom: 0.8 }}
          fitView={!p.viewport}
          fitViewOptions={{ padding: 0.2, maxZoom: 1 }}
          onMoveEnd={(_e, v) => p.onViewport(v)}
          connectionMode={ConnectionMode.Loose}
          connectionRadius={36}
          panOnDrag={tool === 'hand' ? true : [1, 2]}
          selectionOnDrag={tool === 'select'}
          selectionMode={SelectionMode.Partial}
          panOnScroll
          zoomOnPinch
          zoomOnScroll={false}
          zoomActivationKeyCode={['Meta', 'Control']}
          minZoom={0.1}
          maxZoom={3}
          deleteKeyCode={['Backspace', 'Delete']}
          multiSelectionKeyCode={['Shift', 'Meta', 'Control']}
          elevateEdgesOnSelect
          defaultEdgeOptions={{ type: 'default' }}
        >
          <Background id="minor" variant={BackgroundVariant.Lines} gap={24} lineWidth={1} color="#eeebe4" />
          <Background id="major" variant={BackgroundVariant.Lines} gap={120} lineWidth={1} color="#e4e0d7" />
          <MiniMap pannable zoomable nodeStrokeWidth={2} nodeColor={(n) => (n.type === 'section' ? String((n.data as { color?: string }).color ?? '#d9c8a4') : n.type === 'sticky' ? String((n.data as { color?: string }).color) : '#dfe2e8')} />
          <Controls showInteractive={false} position="bottom-left" />

          <Panel position="top-left" className="toolbar" aria-label="Canvas tools">
            {tools.map(([t, label, g]) => (
              <button
                key={t}
                className={'tb' + (tool === t ? ' on' : '')}
                title={label}
                aria-label={label}
                onClick={() => {
                  if (t === 'image') return pickImage()
                  setTool(t)
                }}
              >
                {g}
              </button>
            ))}
            <span className="tb-sep" />
            <button className="tb" title="Undo (Ctrl+Z)" aria-label="Undo" disabled={!past.current.length} onClick={undo}>
              ↶
            </button>
            <button className="tb" title="Redo (Ctrl+Shift+Z)" aria-label="Redo" disabled={!future.current.length} onClick={redo}>
              ↷
            </button>
            {tool === 'shape' && (
              <div className="tool-flyout">
                {(['rect', 'ellipse', 'diamond', 'triangle'] as ShapeKind[]).map((k) => (
                  <button key={k} className={'tb' + (shapeKind === k ? ' on' : '')} onClick={() => setShapeKind(k)} title={k}>
                    {{ rect: '▭', ellipse: '◯', diamond: '◇', triangle: '△' }[k]}
                  </button>
                ))}
              </div>
            )}
            {tool === 'pen' && (
              <div className="tool-flyout">
                {INK_COLORS.map((c) => (
                  <button key={c} className={'dot' + (penColor === c ? ' on' : '')} style={{ background: c }} onClick={() => setPenColor(c)} aria-label={'Ink ' + c} />
                ))}
              </div>
            )}
          </Panel>

          {(selN.length > 0 || selE.length > 0) && (
            <Panel position="top-center" className="selbar">
              {selN.length > 0 && (
                <>
                  {(types.has('sticky') || types.has('shape') || types.has('frame')) && !types.has('section') && (
                    <div className="swatches">
                      {(types.has('sticky') ? STICKY_COLORS : SHAPE_COLORS).map((c) => (
                        <button
                          key={c}
                          className="dot"
                          style={{ background: c }}
                          aria-label={'Color ' + c}
                          onClick={() =>
                            setData(new Set(selN.map((n) => n.id)), types.has('frame') && selN.every((n) => n.type === 'frame') ? { color: c + '33' } : { color: c })
                          }
                        />
                      ))}
                    </div>
                  )}
                  {selN.every((n) => n.type === 'section') && (
                    <div className="swatches" title="Block colour">
                      <button className="dot" style={{ background: NOTE_PAPER }} title="Paper (default)" aria-label="Default paper colour" onClick={() => setData(new Set(selN.map((n) => n.id)), { color: null })} />
                      {NOTE_COLORS.map((c) => (
                        <button key={c} className="dot" style={{ background: c }} aria-label={'Block colour ' + c} onClick={() => setData(new Set(selN.map((n) => n.id)), { color: c })} />
                      ))}
                    </div>
                  )}
                  {one?.type === 'shape' && (
                    <select
                      value={(one.data as { shape: string }).shape}
                      onChange={(e) => setData(new Set([one.id]), { shape: e.target.value })}
                      aria-label="Shape"
                    >
                      <option value="rect">Rectangle</option>
                      <option value="ellipse">Ellipse</option>
                      <option value="diamond">Diamond</option>
                      <option value="triangle">Triangle</option>
                    </select>
                  )}
                  {one?.type === 'text' && (
                    <>
                      <button onClick={() => setData(new Set([one.id]), { fontSize: Math.max(10, Number(one.data.fontSize) - 4) })}>A−</button>
                      <button onClick={() => setData(new Set([one.id]), { fontSize: Math.min(96, Number(one.data.fontSize) + 4) })}>A+</button>
                    </>
                  )}
                  {one?.type === 'drawing' && (
                    <div className="swatches">
                      {INK_COLORS.map((c) => (
                        <button key={c} className="dot" style={{ background: c }} onClick={() => setData(new Set([one.id]), { color: c })} aria-label={'Ink ' + c} />
                      ))}
                    </div>
                  )}
                  {selN.length > 1 && (
                    <>
                      <button title="Align left" onClick={() => align('left')}>⇤</button>
                      <button title="Align top" onClick={() => align('top')}>⤒</button>
                      <button title="Center horizontally" onClick={() => align('hcenter')}>↔</button>
                      <button title="Distribute horizontally" onClick={() => align('distH')}>⋯</button>
                      <button title="Arrange in a grid" onClick={() => align('grid')}>▦</button>
                    </>
                  )}
                  {one?.type === 'section' && <button onClick={() => p.openSection(sidOf(one.id))}>Show in doc</button>}
                  {!types.has('section') && <button title="Duplicate (Ctrl+D)" onClick={() => duplicate()}>Duplicate</button>}
                  <button title="Bring to front" onClick={() => zMove(1)}>Front</button>
                  <button title="Send to back" onClick={() => zMove(-1)}>Back</button>
                  <button title="Lock / unlock" onClick={toggleLock}>{selN.some((n) => n.draggable !== false) ? 'Lock' : 'Unlock'}</button>
                  {!types.has('section') && (
                    <button className="danger" title="Delete" onClick={deleteSel}>
                      Delete
                    </button>
                  )}
                </>
              )}
              {selN.length === 0 && selE.length > 0 && (
                <EdgeBar
                  edges={selE}
                  onData={(d) => setEdgeData(new Set(selE.map((e) => e.id)), d)}
                  onLabel={(label) => {
                    commit()
                    const ids = new Set(selE.map((e) => e.id))
                    p.setEdges((es) => es.map((e) => (ids.has(e.id) ? { ...e, label } : e)))
                  }}
                  onDelete={deleteSel}
                />
              )}
            </Panel>
          )}

          {p.sync && (
            <Panel position="bottom-center" className="tidybar">
              <span className="tidy-label">Tidy up</span>
              <button onClick={() => p.requestTidy('columns')} title="Sections in document order, three per column">Columns</button>
              <button onClick={() => p.requestTidy('tree')} title="Follow the arrows, parents left of children">Tree</button>
            </Panel>
          )}
          {tool === 'pen' && (
            <div className="pen-layer" onPointerDown={penDown} onPointerMove={penMove} onPointerUp={penUp}>
              {stroke && (
                <svg>
                  <polyline points={stroke.map((q) => `${q.x},${q.y}`).join(' ')} fill="none" stroke={penColor} strokeWidth={3 * rf.getZoom()} strokeLinecap="round" strokeLinejoin="round" />
                </svg>
              )}
            </div>
          )}
        </ReactFlow>

        {p.nodes.filter((n) => !n.hidden).length === 0 && (
          <div className="canvas-empty">
            <p>An empty board.</p>
            <p>Press <kbd>N</kbd> for a sticky note, or switch on <strong>Sync to canvas</strong> to turn this page's Heading 1 sections into cards.</p>
          </div>
        )}
      </div>
    </CanvasCtx.Provider>
  )
}

function EdgeBar({
  edges,
  onData,
  onLabel,
  onDelete,
}: {
  edges: CEdge[]
  onData: (d: Record<string, unknown>) => void
  onLabel: (l: string) => void
  onDelete: () => void
}) {
  const e = edges[0]
  const d = (e.data ?? {}) as { kind?: string; dashed?: boolean; arrow?: string }
  const [label, setLabel] = useState(String(e.label ?? ''))
  useEffect(() => setLabel(String(e.label ?? '')), [e.id, e.label])
  return (
    <>
      <input
        className="edge-label-input"
        placeholder="Label"
        value={label}
        onChange={(ev) => setLabel(ev.target.value)}
        onBlur={() => label !== String(e.label ?? '') && onLabel(label)}
        onKeyDown={(ev) => ev.key === 'Enter' && (ev.target as HTMLInputElement).blur()}
        aria-label="Arrow label"
      />
      <select value={d.kind ?? 'default'} onChange={(ev) => onData({ kind: ev.target.value })} aria-label="Line type">
        <option value="default">Curved</option>
        <option value="straight">Straight</option>
        <option value="smoothstep">Elbow</option>
      </select>
      <select value={d.arrow ?? 'end'} onChange={(ev) => onData({ arrow: ev.target.value })} aria-label="Arrowheads">
        <option value="end">→ Arrow</option>
        <option value="both">↔ Both ends</option>
        <option value="none">— Line</option>
      </select>
      <button className={d.dashed ? 'on' : ''} onClick={() => onData({ dashed: !d.dashed })}>
        Dashed
      </button>
      <button className="danger" onClick={onDelete}>
        Delete
      </button>
    </>
  )
}
