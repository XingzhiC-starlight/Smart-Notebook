import type { Edge, Node, Viewport } from '@xyflow/react'
import type { JSONContent } from '@tiptap/react'

export type SectionData = { sid: string; title: string; html: string; kind?: 'h1' | 'li'; color?: string | null }
export type StickyData = { text: string; color: string }
export type ShapeKind = 'rect' | 'ellipse' | 'diamond' | 'triangle'
export type ShapeData = { text: string; color: string; shape: ShapeKind }
export type TextData = { text: string; fontSize: number; color?: string | null }
export type FrameData = { title: string; color: string }
export type DrawingData = { path: string; w: number; h: number; color: string; stroke: number }
export type ImageData = { src: string }

export type AnyData =
  | SectionData
  | StickyData
  | ShapeData
  | TextData
  | FrameData
  | DrawingData
  | ImageData

export type CNode = Node<Record<string, unknown>>
export type CEdge = Edge<Record<string, unknown>>

export type Page = {
  id: string
  title: string
  icon: string
  doc: JSONContent | string | null
  nodes: CNode[]
  edges: CEdge[]
  viewport?: Viewport
  sync: boolean
  /** true once section nodes have been laid out for the first time */
  laidOut?: boolean
  updatedAt: number
}

export type Tool = 'select' | 'hand' | 'sticky' | 'text' | 'shape' | 'frame' | 'pen' | 'image'
export type ViewMode = 'doc' | 'split' | 'canvas'
