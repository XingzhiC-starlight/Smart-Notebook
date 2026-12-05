import { Extension, type Editor, type Range } from '@tiptap/react'
import Suggestion from '@tiptap/suggestion'
import { PluginKey } from '@tiptap/pm/state'
import { useEffect, useState, useSyncExternalStore } from 'react'

export type SlashItem = {
  title: string
  hint: string
  glyph: string
  keywords: string
  run: (editor: Editor, range: Range) => void
}

export const pickImage = (editor: Editor) => {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = 'image/*'
  input.onchange = () => {
    const f = input.files?.[0]
    if (!f) return
    const r = new FileReader()
    r.onload = () => editor.chain().focus().setImage({ src: String(r.result) }).run()
    r.readAsDataURL(f)
  }
  input.click()
}

export const SLASH_ITEMS: SlashItem[] = [
  { title: 'Text', hint: 'Plain paragraph', glyph: 'Aa', keywords: 'paragraph text p', run: (e, r) => e.chain().focus().deleteRange(r).setParagraph().run() },
  { title: 'Heading 1', hint: 'Section · becomes a canvas card', glyph: 'H1', keywords: 'h1 heading title section #', run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 1 }).run() },
  { title: 'Heading 2', hint: 'Medium heading', glyph: 'H2', keywords: 'h2 heading subtitle ##', run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 2 }).run() },
  { title: 'Heading 3', hint: 'Small heading', glyph: 'H3', keywords: 'h3 heading ###', run: (e, r) => e.chain().focus().deleteRange(r).setHeading({ level: 3 }).run() },
  { title: 'Bulleted list', hint: 'Simple bullet list', glyph: '•', keywords: 'bullet ul list unordered -', run: (e, r) => e.chain().focus().deleteRange(r).toggleBulletList().run() },
  { title: 'Numbered list', hint: 'List with numbers', glyph: '1.', keywords: 'number ordered ol list', run: (e, r) => e.chain().focus().deleteRange(r).toggleOrderedList().run() },
  { title: 'To-do list', hint: 'Track tasks with checkboxes', glyph: '☑', keywords: 'todo task check checkbox []', run: (e, r) => e.chain().focus().deleteRange(r).toggleTaskList().run() },
  { title: 'Toggle list', hint: 'Hide content inside a toggle', glyph: '▸', keywords: 'toggle details collapse fold', run: (e, r) => e.chain().focus().deleteRange(r).setDetails().run() },
  { title: 'Quote', hint: 'Capture a quote', glyph: '❝', keywords: 'quote blockquote citation', run: (e, r) => e.chain().focus().deleteRange(r).toggleBlockquote().run() },
  { title: 'Callout', hint: 'Make writing stand out', glyph: '💡', keywords: 'callout note info tip', run: (e, r) => e.chain().focus().deleteRange(r).wrapIn('callout').run() },
  { title: 'Divider', hint: 'Separate blocks visually', glyph: '—', keywords: 'divider hr rule line separator', run: (e, r) => e.chain().focus().deleteRange(r).setHorizontalRule().run() },
  { title: 'Code', hint: 'Code block', glyph: '</>', keywords: 'code pre snippet', run: (e, r) => e.chain().focus().deleteRange(r).toggleCodeBlock().run() },
  { title: 'Table', hint: '3 × 3 table', glyph: '▦', keywords: 'table grid', run: (e, r) => e.chain().focus().deleteRange(r).insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run() },
  { title: 'Image', hint: 'Upload an image', glyph: '▣', keywords: 'image picture photo upload', run: (e, r) => { e.chain().focus().deleteRange(r).run(); pickImage(e) } },
]

type MenuState = { open: boolean; items: SlashItem[]; rect: DOMRect | null; index: number; command: ((i: SlashItem) => void) | null }

let menu: MenuState = { open: false, items: [], rect: null, index: 0, command: null }
const subs = new Set<() => void>()
const set = (p: Partial<MenuState>) => {
  menu = { ...menu, ...p }
  subs.forEach((s) => s())
}

export const SlashCommand = Extension.create({
  name: 'slashCommand',
  addProseMirrorPlugins() {
    return [
      Suggestion<SlashItem, SlashItem>({
        editor: this.editor,
        pluginKey: new PluginKey('slash'),
        char: '/',
        allowSpaces: false,
        startOfLine: false,
        items: ({ query }) => {
          const q = query.toLowerCase()
          return SLASH_ITEMS.filter((i) => (i.title + ' ' + i.keywords).toLowerCase().includes(q))
        },
        command: ({ editor, range, props }) => props.run(editor, range),
        render: () => ({
          onStart: (p) => set({ open: true, items: p.items, rect: p.clientRect?.() ?? null, index: 0, command: p.command }),
          onUpdate: (p) => set({ items: p.items, rect: p.clientRect?.() ?? null, index: 0, command: p.command }),
          onExit: () => set({ open: false }),
          onKeyDown: ({ event }) => {
            if (!menu.open) return false
            if (event.key === 'ArrowDown') {
              set({ index: (menu.index + 1) % Math.max(1, menu.items.length) })
              return true
            }
            if (event.key === 'ArrowUp') {
              set({ index: (menu.index - 1 + menu.items.length) % Math.max(1, menu.items.length) })
              return true
            }
            if (event.key === 'Enter') {
              const it = menu.items[menu.index]
              if (it && menu.command) menu.command(it)
              return true
            }
            if (event.key === 'Escape') {
              set({ open: false })
              return true
            }
            return false
          },
        }),
      }),
    ]
  },
})

export function SlashMenu() {
  const m = useSyncExternalStore(
    (cb) => {
      subs.add(cb)
      return () => subs.delete(cb)
    },
    () => menu,
  )
  const [el, setEl] = useState<HTMLDivElement | null>(null)
  useEffect(() => {
    el?.querySelector('.active')?.scrollIntoView({ block: 'nearest' })
  }, [m.index, el])
  if (!m.open || !m.rect) return null
  const below = m.rect.bottom + 320 < window.innerHeight
  const style: React.CSSProperties = {
    left: Math.min(m.rect.left, window.innerWidth - 300),
    ...(below ? { top: m.rect.bottom + 6 } : { bottom: window.innerHeight - m.rect.top + 6 }),
  }
  return (
    <div className="slash" style={style} ref={setEl} role="listbox">
      {m.items.length === 0 && <div className="slash-empty">No matching blocks</div>}
      {m.items.length > 0 && <div className="slash-label">Basic blocks</div>}
      {m.items.map((it, i) => (
        <button
          key={it.title}
          className={'slash-item' + (i === m.index ? ' active' : '')}
          onMouseEnter={() => set({ index: i })}
          onMouseDown={(e) => {
            e.preventDefault()
            m.command?.(it)
          }}
        >
          <span className="slash-glyph">{it.glyph}</span>
          <span>
            <span className="slash-title">{it.title}</span>
            <span className="slash-hint">{it.hint}</span>
          </span>
        </button>
      ))}
    </div>
  )
}
