import { Handle, NodeResizer, Position, type NodeProps } from '@xyflow/react'
import { createContext, memo, useContext, useEffect, useRef, useState } from 'react'
import type { CNode, DrawingData, FrameData, ImageData, SectionData, ShapeData, StickyData, TextData } from '../types'

export type CanvasApi = {
  update: (id: string, data: Record<string, unknown>) => void
  commit: () => void
  openSection: (sid: string) => void
}
export const CanvasCtx = createContext<CanvasApi>({ update: () => {}, commit: () => {}, openSection: () => {} })

export const STICKY_COLORS = ['#fff9b1', '#ffd3a8', '#ffc6d9', '#c9e2ff', '#d5f0c0', '#e4d7ff', '#e6e6e6']
/** Ideator's eight card colours (clay, amber, olive, sage, teal, slate, plum, rose). No colour means Ideator's plain paper. */
export const NOTE_COLORS = ['#B05A35', '#A87414', '#76822A', '#58866A', '#2E7A7C', '#4D6C9A', '#7E4F8E', '#B04F68']
export const NOTE_PAPER = '#F4ECDE'
export const SHAPE_COLORS = ['#ffffff', '#dbeafe', '#dcfce7', '#fef3c7', '#fee2e2', '#ede9fe', '#1f2937']
export const INK_COLORS = ['#1f2328', '#2563eb', '#dc2626', '#16a34a', '#d97706', '#7c3aed']

function Handles() {
  return (
    <>
      <Handle id="t" type="source" position={Position.Top} />
      <Handle id="r" type="source" position={Position.Right} />
      <Handle id="b" type="source" position={Position.Bottom} />
      <Handle id="l" type="source" position={Position.Left} />
    </>
  )
}

function EditableText({
  value,
  onCommit,
  className,
  placeholder,
  style,
  autoStart,
}: {
  autoStart?: boolean
  value: string
  onCommit: (v: string) => void
  className?: string
  placeholder?: string
  style?: React.CSSProperties
}) {
  const [editing, setEditing] = useState(!!autoStart)
  const [draft, setDraft] = useState(value)
  const ref = useRef<HTMLTextAreaElement>(null)
  const api = useContext(CanvasCtx)
  useEffect(() => {
    if (editing) {
      ref.current?.focus()
      ref.current?.select()
    }
  }, [editing])
  if (editing)
    return (
      <textarea
        ref={ref}
        className={'node-edit nodrag nowheel ' + (className ?? '')}
        style={style}
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => {
          setEditing(false)
          if (draft !== value) {
            api.commit()
            onCommit(draft)
          }
        }}
        onKeyDown={(e) => {
          e.stopPropagation()
          if (e.key === 'Escape' || (e.key === 'Enter' && (e.metaKey || e.ctrlKey))) (e.target as HTMLTextAreaElement).blur()
        }}
      />
    )
  return (
    <div
      className={'node-text ' + (className ?? '') + (value ? '' : ' is-empty')}
      style={style}
      onDoubleClick={(e) => {
        e.stopPropagation()
        setDraft(value)
        setEditing(true)
      }}
    >
      {value || placeholder}
    </div>
  )
}

/** Freshly created stickies, shapes and text open straight into editing */
function useAutoEdit(id: string, _wrap?: unknown) {
  const [auto] = useState(() => pendingEdit.has(id))
  useEffect(() => {
    pendingEdit.delete(id)
  }, [id])
  return auto
}
export const pendingEdit = new Set<string>()

export const StickyNode = memo(({ id, data, selected }: NodeProps<CNode>) => {
  const d = data as unknown as StickyData
  const api = useContext(CanvasCtx)
  const wrap = useRef<HTMLDivElement>(null)
  const auto = useAutoEdit(id, wrap)
  return (
    <div ref={wrap} className="n-sticky" style={{ background: d.color }}>
      <NodeResizer color="#DDB880" handleStyle={{ width: 8, height: 8, borderRadius: 2 }} isVisible={selected} minWidth={100} minHeight={80} onResizeStart={api.commit} />
      <Handles />
      <EditableText autoStart={auto} value={d.text} placeholder="Double-click to type" onCommit={(text) => api.update(id, { text })} />
    </div>
  )
})

export const ShapeNode = memo(({ id, data, selected }: NodeProps<CNode>) => {
  const d = data as unknown as ShapeData
  const api = useContext(CanvasCtx)
  const wrap = useRef<HTMLDivElement>(null)
  const auto = useAutoEdit(id, wrap)
  const dark = d.color === '#1f2937'
  const sp: React.CSSProperties = { fill: d.color, stroke: '#1f2328', strokeWidth: 1.5, vectorEffect: 'non-scaling-stroke' }
  return (
    <div ref={wrap} className="n-shape">
      <NodeResizer color="#DDB880" handleStyle={{ width: 8, height: 8, borderRadius: 2 }} isVisible={selected} minWidth={40} minHeight={40} onResizeStart={api.commit} />
      <Handles />
      <svg className="shape-bg" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {d.shape === 'rect' && <rect x="1" y="1" width="98" height="98" rx="6" style={sp} />}
        {d.shape === 'ellipse' && <ellipse cx="50" cy="50" rx="49" ry="49" style={sp} />}
        {d.shape === 'diamond' && <polygon points="50,1 99,50 50,99 1,50" style={sp} />}
        {d.shape === 'triangle' && <polygon points="50,2 98,98 2,98" style={sp} />}
      </svg>
      <EditableText autoStart={auto} value={d.text} onCommit={(text) => api.update(id, { text })} style={{ color: dark ? '#fff' : undefined }} />
    </div>
  )
})

export const TextNode = memo(({ id, data, selected }: NodeProps<CNode>) => {
  const d = data as unknown as TextData
  const api = useContext(CanvasCtx)
  const wrap = useRef<HTMLDivElement>(null)
  const auto = useAutoEdit(id, wrap)
  return (
    <div ref={wrap} className="n-textnode" style={{ fontSize: d.fontSize, color: d.color ?? undefined }}>
      <NodeResizer color="#DDB880" handleStyle={{ width: 8, height: 8, borderRadius: 2 }} isVisible={selected} minWidth={60} minHeight={30} onResizeStart={api.commit} />
      <Handles />
      <EditableText autoStart={auto} value={d.text} placeholder="Text" onCommit={(text) => api.update(id, { text })} style={{ fontSize: d.fontSize }} />
    </div>
  )
})

export const FrameNode = memo(({ id, data, selected }: NodeProps<CNode>) => {
  const d = data as unknown as FrameData
  const api = useContext(CanvasCtx)
  return (
    <div className="n-frame" style={{ background: d.color }}>
      <NodeResizer color="#DDB880" handleStyle={{ width: 8, height: 8, borderRadius: 2 }} isVisible={selected} minWidth={160} minHeight={120} onResizeStart={api.commit} />
      <EditableText className="frame-title" value={d.title} placeholder="Frame" onCommit={(title) => api.update(id, { title })} />
    </div>
  )
})

export const DrawingNode = memo(({ data, selected }: NodeProps<CNode>) => {
  const d = data as unknown as DrawingData
  const api = useContext(CanvasCtx)
  return (
    <div className="n-drawing">
      <NodeResizer color="#DDB880" handleStyle={{ width: 8, height: 8, borderRadius: 2 }} isVisible={selected} minWidth={10} minHeight={10} onResizeStart={api.commit} />
      <svg viewBox={`0 0 ${d.w} ${d.h}`} preserveAspectRatio="none" width="100%" height="100%">
        <path d={d.path} fill="none" stroke={d.color} strokeWidth={d.stroke} strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
      </svg>
    </div>
  )
})

export const ImageNode = memo(({ data, selected }: NodeProps<CNode>) => {
  const d = data as unknown as ImageData
  const api = useContext(CanvasCtx)
  return (
    <div className="n-image">
      <NodeResizer color="#DDB880" handleStyle={{ width: 8, height: 8, borderRadius: 2 }} isVisible={selected} keepAspectRatio minWidth={40} minHeight={40} onResizeStart={api.commit} />
      <Handles />
      <img src={d.src} alt="" draggable={false} />
    </div>
  )
})

export const SectionNode = memo(({ data, selected }: NodeProps<CNode>) => {
  const d = data as unknown as SectionData
  const api = useContext(CanvasCtx)
  return (
    <div className={'n-section' + (d.color ? ' tinted' : '')} style={d.color ? ({ '--note': d.color } as React.CSSProperties) : undefined} onDoubleClick={() => api.openSection(d.sid)}>
      <NodeResizer color="#DDB880" handleStyle={{ width: 8, height: 8, borderRadius: 2 }} isVisible={selected} minWidth={200} minHeight={90} onResizeStart={api.commit} />
      <Handles />
      <div className="sec-card-head">
        <span className="sec-tag">{d.kind === 'li' ? '•' : 'Note'}</span>
        <span className="sec-title">{d.title || 'Untitled section'}</span>
        <button className="sec-open nodrag" title="Show in document" onClick={() => api.openSection(d.sid)}>
          ↗
        </button>
      </div>
      {d.html && d.html !== '<p></p>' ? (
        <div className="sec-body prose-mini nowheel" dangerouslySetInnerHTML={{ __html: d.html }} />
      ) : (
        <div className="sec-body sec-empty">{d.kind === 'li' ? 'No nested bullets yet' : 'Nothing under this heading yet'}</div>
      )}
    </div>
  )
})

export const nodeTypes = {
  sticky: StickyNode,
  shape: ShapeNode,
  text: TextNode,
  frame: FrameNode,
  drawing: DrawingNode,
  image: ImageNode,
  section: SectionNode,
}
