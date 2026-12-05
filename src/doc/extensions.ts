import { Extension, Node, mergeAttributes } from '@tiptap/react'
import { Plugin, PluginKey } from '@tiptap/pm/state'
import { Decoration, DecorationSet } from '@tiptap/pm/view'
import { nanoid } from 'nanoid'
import { getUnits } from '../sync'
import { FRAME_INSET, FRAME_PAD, FRAME_STEP } from './DocFrames'

/** Gives every Heading 1 and every top-level bullet item a stable section id (sid). */
export const SectionIds = Extension.create({
  name: 'sectionIds',
  addGlobalAttributes() {
    return [
      {
        types: ['heading', 'listItem'],
        attributes: {
          sid: {
            default: null,
            keepOnSplit: false,
            parseHTML: (el) => el.getAttribute('data-sid'),
            renderHTML: (attrs) => (attrs.sid ? { 'data-sid': attrs.sid } : {}),
          },
        },
      },
    ]
  },
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: new PluginKey('sectionIds'),
        appendTransaction: (trs, _old, state) => {
          if (!trs.some((t) => t.docChanged) && _old.doc.eq(state.doc)) return null
          const seen = new Set<string>()
          const fixes: { pos: number; attrs: Record<string, unknown> }[] = []
          const check = (n: import('@tiptap/pm/model').Node, pos: number) => {
            const sid = n.attrs.sid as string | null
            if (!sid || seen.has(sid)) fixes.push({ pos, attrs: { ...n.attrs, sid: 's-' + nanoid(8) } })
            else seen.add(sid)
          }
          state.doc.forEach((n, offset) => {
            if (n.type.name === 'heading' && n.attrs.level === 1) check(n, offset)
            if (n.type.name === 'bulletList') n.forEach((li, o) => check(li, offset + 1 + o))
          })
          if (!fixes.length) return null
          const tr = state.tr
          for (const f of fixes) tr.setNodeMarkup(f.pos, undefined, f.attrs)
          tr.setMeta('addToHistory', false)
          return tr
        },
      }),
    ]
  },
})

/** Indents sections that sit under another section (because of a canvas arrow). */
export const structureKey = new PluginKey<{ depth: Record<string, number>; on: boolean }>('sectionStructure')

export const SectionStructure = Extension.create({
  name: 'sectionStructure',
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: structureKey,
        state: {
          init: () => ({ depth: {} as Record<string, number>, on: false }),
          apply: (tr, value) => tr.getMeta(structureKey) ?? value,
        },
        props: {
          decorations(state) {
            const st = structureKey.getState(state)
            if (!st || !st.on) return null
            const decos: Decoration[] = []
            const doc = state.doc
            const units = getUnits(doc)
            units.forEach((u, idx) => {
              const d = st.depth[u.sid] || 0
              if (u.kind === 'h1') {
                // Each note is outlined (see DocFrames). A nested note sits inside its parent's outline
                // and its headings read one level lower per depth.
                const next = units[idx + 1]
                const dNext = next ? st.depth[next.sid] || 0 : 0
                const closes = Math.max(0, d - dNext + 1) // outlines that end after this note's last block
                const side = d * FRAME_INSET
                let pos = u.pos
                for (let i = u.start; i < u.end; i++) {
                  const n = doc.child(i)
                  let style = side ? `margin-left:${side}px;margin-right:${side}px;` : ''
                  if (i === u.end - 1 && closes) style += `margin-bottom:${FRAME_PAD + (closes - 1) * FRAME_STEP + 26}px;`
                  decos.push(
                    Decoration.node(pos, pos + n.nodeSize, {
                      class: `sec lvl-${Math.min(d, 3)}` + (i === u.start ? ' sec-head' : ''),
                      style,
                      'data-unit': u.sid,
                    }),
                  )
                  pos += n.nodeSize
                }
              } else {
                // Bullets: a nested section is indented, like a nested bullet.
                const li = doc.resolve(u.pos).nodeAfter
                if (li)
                  decos.push(
                    Decoration.node(u.pos, u.pos + li.nodeSize, {
                      class: (d ? 'sec sec-child' : 'sec') + ' sec-head',
                      style: d ? `margin-left:${d * 28}px` : '',
                      'data-unit': u.sid,
                    }),
                  )
              }
            })
            return DecorationSet.create(doc, decos)
          },
        },
      }),
    ]
  },
})

export const Callout = Node.create({
  name: 'callout',
  group: 'block',
  content: 'block+',
  defining: true,
  addAttributes() {
    return { icon: { default: '💡', parseHTML: (el) => el.getAttribute('data-icon') || '💡' } }
  },
  parseHTML() {
    return [{ tag: 'div[data-callout]' }]
  },
  renderHTML({ HTMLAttributes, node }) {
    return ['div', mergeAttributes(HTMLAttributes, { 'data-callout': '', 'data-icon': node.attrs.icon, class: 'callout' }), 0]
  },
  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement('div')
      dom.className = 'callout'
      dom.setAttribute('data-callout', '')
      const icon = document.createElement('span')
      icon.className = 'callout-icon'
      icon.contentEditable = 'false'
      icon.textContent = node.attrs.icon
      const content = document.createElement('div')
      content.className = 'callout-body'
      dom.append(icon, content)
      return { dom, contentDOM: content }
    }
  },
})
