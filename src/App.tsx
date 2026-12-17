import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Editor, JSONContent } from '@tiptap/react'
import type { Viewport } from '@xyflow/react'
import { DocEditor } from './doc/DocEditor'
import { Canvas } from './canvas/Canvas'
import { SEC_W } from './canvas/layout'
import { blankPage, loadPages, samplePage, savePages } from './storage'
import type { CEdge, CNode, Page, ViewMode } from './types'
import { depthMap, desiredOrder, getStructure, getUnits, reorderDoc, secId, sidOf, unitBodyHTML } from './sync'
import { structureKey } from './doc/extensions'

const MemoDoc = memo(DocEditor)

export default function App() {
  const [pages, setPages] = useState<Page[]>(() => loadPages() ?? [samplePage()])
  const [curId, setCurId] = useState(() => pages[0].id)
  const page = pages.find((p) => p.id === curId) ?? pages[0]
  const [view, setView] = useState<ViewMode>(() => (window.innerWidth < 900 ? 'doc' : 'split'))
  const [sidebar, setSidebar] = useState(() => window.innerWidth >= 900)
  const [editor, setEditor] = useState<Editor | null>(null)
  const [toastMsg, setToastMsg] = useState<string | null>(null)
  const [focusSid, setFocusSid] = useState<{ sid: string; n: number } | null>(null)
  const [tidy, setTidy] = useState<{ mode: 'columns' | 'tree' | 'auto'; n: number } | null>(null)
  const [stored, setStored] = useState(true)
  const [confirmDel, setConfirmDel] = useState<string | null>(null)

  const pageRef = useRef(page)
  pageRef.current = page

  /* ---------- persistence ---------- */
  useEffect(() => {
    const t = setTimeout(() => setStored(savePages(pages)), 400)
    return () => clearTimeout(t)
  }, [pages])

  const toast = useCallback((m: string) => {
    setToastMsg(m)
    clearTimeout((toast as unknown as { t?: number }).t)
    ;(toast as unknown as { t?: number }).t = window.setTimeout(() => setToastMsg(null), 4200)
  }, [])

  const patchPage = useCallback((id: string, fn: (p: Page) => Page) => {
    setPages((ps) => ps.map((p) => (p.id === id ? { ...fn(p), updatedAt: Date.now() } : p)))
  }, [])
  const setNodes = useCallback((u: (n: CNode[]) => CNode[]) => patchPage(pageRef.current.id, (p) => ({ ...p, nodes: u(p.nodes) })), [patchPage])
  const setEdges = useCallback((u: (e: CEdge[]) => CEdge[]) => patchPage(pageRef.current.id, (p) => ({ ...p, edges: u(p.edges) })), [patchPage])

  /* ---------- document → canvas ---------- */
  const reconcile = useCallback(
    (ed: Editor, force = false) => {
      const pg = pageRef.current
      if (!pg.sync && !force) return
      const doc = ed.state.doc
      const units = getUnits(doc)
      const data = units.map((u) => ({ sid: u.sid, kind: u.kind, title: u.title, html: unitBodyHTML(doc, u, ed.schema) }))
      setNodes((ns) => {
        const byId = new Map(ns.map((n) => [n.id, n]))
        const live = new Set(data.map((d) => secId(d.sid)))
        let changed = false
        let out = ns.filter((n) => {
          const keep = n.type !== 'section' || live.has(n.id)
          if (!keep) changed = true
          return keep
        })
        out = out.map((n) => {
          if (n.type !== 'section') return n
          const d = data.find((x) => secId(x.sid) === n.id)!
          const cur = n.data as { title: string; html: string; kind?: string }
          if (cur.title === d.title && cur.html === d.html && cur.kind === d.kind && !n.hidden) return n
          changed = true
          return { ...n, hidden: false, data: { ...n.data, ...d } }
        })
        // place new sections next to the one before them in the document
        data.forEach((d, i) => {
          const id = secId(d.sid)
          if (byId.has(id)) return
          changed = true
          let pos = { x: (Math.floor(i / 3) * (SEC_W + 90)), y: (i % 3) * 220 }
          const prev = i > 0 ? out.find((n) => n.id === secId(data[i - 1].sid)) : undefined
          if (prev) {
            const colMates = out.filter((n) => n.type === 'section' && Math.abs(n.position.x - prev.position.x) < 4)
            const ph = prev.measured?.height ?? prev.height ?? 180
            if (colMates.length < 3) pos = { x: prev.position.x, y: prev.position.y + ph + 36 }
            else {
              const right = Math.max(...out.filter((n) => n.type === 'section').map((n) => n.position.x + (n.measured?.width ?? SEC_W)))
              const top = Math.min(...colMates.map((n) => n.position.y))
              pos = { x: right + 90, y: top }
            }
          }
          out.push({ id, type: 'section', position: pos, width: SEC_W, data: d })
        })
        return changed ? out : ns
      })
    },
    [setNodes],
  )

  const reconcileTimer = useRef(0)
  const onDocUpdate = useCallback(
    (ed: Editor) => {
      clearTimeout(reconcileTimer.current)
      reconcileTimer.current = window.setTimeout(() => reconcile(ed), 120)
    },
    [reconcile],
  )
  const onDocChange = useCallback(
    (doc: JSONContent) => patchPage(pageRef.current.id, (p) => ({ ...p, doc })),
    [patchPage],
  )

  /* ---------- sync on / off ---------- */
  const setSync = (on: boolean) => {
    const first = on && !page.laidOut
    patchPage(page.id, (p) => ({
      ...p,
      sync: on,
      laidOut: p.laidOut || on,
      nodes: p.nodes.map((n) => (n.type === 'section' ? { ...n, hidden: !on } : n)),
    }))
    if (on && editor) {
      pageRef.current = { ...pageRef.current, sync: true }
      reconcile(editor, true)
      if (first) setTidy({ mode: 'auto', n: Date.now() })
      if (view === 'doc') setView('split')
    }
  }

  /* ---------- arrows → document structure ---------- */
  const sectionNodes = page.nodes.filter((n) => n.type === 'section')
  const sidsKey = sectionNodes.map((n) => n.id).join('|')
  const structure = useMemo(
    () => getStructure(page.edges, new Set(sidsKey.split('|').filter(Boolean).map(sidOf))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [page.edges, sidsKey],
  )
  const dragging = page.nodes.some((n) => n.dragging)
  const lastOrderKey = useRef('')
  const docOrder = editor && page.sync ? getUnits(editor.state.doc).map((u) => u.sid) : []
  const childOrderKey = useMemo(() => {
    if (dragging) return lastOrderKey.current
    const pos = new Map(sectionNodes.map((n) => [sidOf(n.id), n.position]))
    const parts: string[] = []
    const kids = new Map<string, string[]>()
    for (const [c, p] of structure.parentOf) kids.set(p, [...(kids.get(p) ?? []), c])
    for (const [p, cs] of kids) {
      cs.sort((a, b) => (pos.get(a)?.y ?? 0) - (pos.get(b)?.y ?? 0) || (pos.get(a)?.x ?? 0) - (pos.get(b)?.x ?? 0))
      parts.push(p + '>' + cs.join(','))
    }
    lastOrderKey.current = parts.sort().join(';')
    return lastOrderKey.current
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [structure, dragging, page.nodes])

  useEffect(() => {
    if (!editor) return
    const on = page.sync
    const depth = on ? depthMap(structure.parentOf) : {}
    editor.view.dispatch(editor.state.tr.setMeta(structureKey, { depth, on }).setMeta('addToHistory', false))
    if (!on || structure.parentOf.size === 0 || tidy) return
    const current = getUnits(editor.state.doc).map((u) => u.sid)
    const order = desiredOrder(current, structure.parentOf, pageRef.current.nodes)
    if (reorderDoc(editor, order)) toast('Document reordered to follow the arrows on the canvas.')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor, page.sync, childOrderKey, tidy])

  /* ---------- pages ---------- */
  const addPage = () => {
    const p = blankPage()
    setPages((ps) => [...ps, p])
    setCurId(p.id)
  }
  const deletePage = (id: string) => {
    setPages((ps) => {
      const rest = ps.filter((p) => p.id !== id)
      const next = rest.length ? rest : [blankPage()]
      if (id === curId) setCurId(next[0].id)
      return next
    })
    setConfirmDel(null)
  }

  const openSection = useCallback((sid: string) => {
    setView((v) => (v === 'canvas' ? (window.innerWidth < 900 ? 'doc' : 'split') : v))
    setFocusSid({ sid, n: Date.now() })
  }, [])

  const colorsKey = sectionNodes.map((n) => sidOf(n.id) + '=' + ((n.data as { color?: string }).color ?? '')).join('|')
  const framesProp = useMemo(
    () => ({
      on: page.sync,
      depth: depthMap(structure.parentOf),
      colors: Object.fromEntries(colorsKey.split('|').filter(Boolean).map((kv) => kv.split('=') as [string, string])),
    }),
    [page.sync, structure.parentOf, colorsKey],
  )
  const onTitle = useCallback((t: string) => patchPage(pageRef.current.id, (p) => ({ ...p, title: t })), [patchPage])
  const onIcon = useCallback((i: string) => patchPage(pageRef.current.id, (p) => ({ ...p, icon: i })), [patchPage])
  const onViewport = useCallback((v: Viewport) => patchPage(pageRef.current.id, (p) => ({ ...p, viewport: v })), [patchPage])
  const onTidyDone = useCallback(() => setTidy(null), [])
  const requestTidy = useCallback((mode: 'columns' | 'tree') => setTidy({ mode, n: Date.now() }), [])

  return (
    <div className={'app view-' + view + (sidebar ? '' : ' no-side')}>
      {sidebar && (
        <aside className="side">
          <div className="side-head">
            <span className="brand">Smart notebook</span>
            <button className="ghost" onClick={() => setSidebar(false)} aria-label="Hide sidebar" title="Hide sidebar">«</button>
          </div>
          <div className="side-label">Pages</div>
          <nav className="page-list">
            {pages.map((p) => (
              <div key={p.id} className={'page-row' + (p.id === page.id ? ' on' : '')}>
                <button className="page-link" onClick={() => { setCurId(p.id); if (window.innerWidth < 900) setSidebar(false) }}>
                  <span className="pl-icon">{p.icon}</span>
                  <span className="pl-title">{p.title || 'Untitled'}</span>
                  {p.sync && <span className="pl-sync" title="Sync to canvas is on">⇄</span>}
                </button>
                {confirmDel === p.id ? (
                  <button className="pl-del sure" onClick={() => deletePage(p.id)} onMouseLeave={() => setConfirmDel(null)}>Delete?</button>
                ) : (
                  <button className="pl-del" onClick={() => setConfirmDel(p.id)} aria-label={'Delete ' + (p.title || 'Untitled')} title="Delete page">×</button>
                )}
              </div>
            ))}
          </nav>
          <button className="new-page" onClick={addPage}>+ New page</button>
          <div className="side-foot">
            {stored ? 'Saved in this browser' : 'Not saved: this browser blocks storage'}
            <button className="link-btn" onClick={() => { const s = samplePage(); setPages((ps) => [...ps, s]); setCurId(s.id) }}>Add the sample page</button>
          </div>
        </aside>
      )}

      <main className="main">
        <header className="topbar">
          {!sidebar && (
            <button className="ghost" onClick={() => setSidebar(true)} aria-label="Show sidebar" title="Show sidebar">☰</button>
          )}
          <div className="crumb">
            <span>{page.icon}</span>
            <span className="crumb-title">{page.title || 'Untitled'}</span>
          </div>
          <div className="seg" role="tablist" aria-label="View">
            {(['doc', 'split', 'canvas'] as ViewMode[]).map((v) => (
              <button key={v} role="tab" aria-selected={view === v} className={view === v ? 'on' : ''} onClick={() => setView(v)}>
                {v === 'doc' ? 'Doc' : v === 'split' ? 'Split' : 'Canvas'}
              </button>
            ))}
          </div>
          <label className={'sync' + (page.sync ? ' on' : '')} title="Each Heading 1 becomes a card on the canvas. Arrows between cards nest sections in the document.">
            <input type="checkbox" checked={page.sync} onChange={(e) => setSync(e.target.checked)} />
            <span className="sync-track"><span className="sync-knob" /></span>
            <span className="sync-text">Sync to canvas</span>
          </label>
        </header>

        <div className="panes">
          <section className="pane-doc" hidden={view === 'canvas'}>
            <MemoDoc
              key={page.id}
              pageId={page.id}
              content={page.doc}
              title={page.title}
              icon={page.icon}
              onTitle={onTitle}
              onIcon={onIcon}
              onChange={onDocChange}
              onReady={setEditor}
              onUpdate={onDocUpdate}
              focusSid={focusSid}
              frames={framesProp}
            />
          </section>
          {view !== 'doc' && (
            <section className="pane-canvas">
              <Canvas
                pageId={page.id}
                nodes={page.nodes}
                edges={page.edges}
                setNodes={setNodes}
                setEdges={setEdges}
                viewport={page.viewport}
                onViewport={onViewport}
                sync={page.sync}
                structural={structure.structural}
                ignored={structure.ignored}
                parentOf={structure.parentOf}
                sectionOrder={docOrder}
                tidy={tidy}
                onTidyDone={onTidyDone}
                requestTidy={requestTidy}
                openSection={openSection}
                toast={toast}
              />
              {page.sync && (
                <div className="legend">
                  <span className="lg-struct" /> nests a section in the doc
                  <span className="lg-ign" /> ignored (2nd parent or loop)
                </div>
              )}
            </section>
          )}
        </div>
      </main>
      {toastMsg && (
        <div className="toast" role="status">
          {toastMsg}
        </div>
      )}
    </div>
  )
}

