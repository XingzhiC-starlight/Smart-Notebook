import { EditorContent, useEditor, useEditorState, type Editor, type JSONContent } from '@tiptap/react'
import { BubbleMenu } from '@tiptap/react/menus'
import StarterKit from '@tiptap/starter-kit'
import { TaskList, TaskItem } from '@tiptap/extension-list'
import Highlight from '@tiptap/extension-highlight'
import { TextStyle, Color } from '@tiptap/extension-text-style'
import { Placeholder, CharacterCount } from '@tiptap/extensions'
import { TableKit } from '@tiptap/extension-table'
import Image from '@tiptap/extension-image'
import { Details, DetailsContent, DetailsSummary } from '@tiptap/extension-details'
import DragHandle from '@tiptap/extension-drag-handle-react'
import type { Node as PMNode } from '@tiptap/pm/model'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Callout, SectionIds, SectionStructure } from './extensions'
import { SlashCommand, SlashMenu } from './slash'
import { DocFrames } from './DocFrames'

const TEXT_COLORS = [
  ['Default', ''],
  ['Gray', '#787774'],
  ['Brown', '#9f6b53'],
  ['Orange', '#d9730d'],
  ['Green', '#448361'],
  ['Blue', '#337ea9'],
  ['Purple', '#9065b0'],
  ['Red', '#d44c47'],
]
const HIGHLIGHTS = ['#fbf3db', '#ddebf1', '#eaf4ea', '#f4dfeb', '#fde2dd']

const ICONS = ['📄', '🗺️', '🧠', '📌', '🚀', '📚', '🧪', '🎯', '🗂️', '✏️', '🌱', '💼', '🎨', '🛠️', '📈', '🧭']

type Props = {
  pageId: string
  content: JSONContent | string | null
  title: string
  icon: string
  onTitle: (t: string) => void
  onIcon: (i: string) => void
  onChange: (doc: JSONContent) => void
  onReady: (e: Editor | null) => void
  onUpdate: (e: Editor) => void
  focusSid: { sid: string; n: number } | null
  frames: { on: boolean; depth: Record<string, number>; colors: Record<string, string> }
}

export function DocEditor(p: Props) {
  const onUpdateRef = useRef(p.onUpdate)
  onUpdateRef.current = p.onUpdate
  const onChangeRef = useRef(p.onChange)
  onChangeRef.current = p.onChange

  const editor = useEditor(
    {
      extensions: [
        StarterKit.configure({ link: { openOnClick: false, autolink: true } }),
        TaskList,
        TaskItem.configure({ nested: true }),
        Highlight.configure({ multicolor: true }),
        TextStyle,
        Color,
        TableKit.configure({ table: { resizable: true } }),
        Image.configure({ allowBase64: true }),
        Details.configure({ persist: true }),
        DetailsSummary,
        DetailsContent,
        Callout,
        SectionIds,
        SectionStructure,
        SlashCommand,
        CharacterCount,
        Placeholder.configure({
          includeChildren: true,
          placeholder: ({ node }) => {
            if (node.type.name === 'heading') return `Heading ${node.attrs.level}`
            if (node.type.name === 'detailsSummary') return 'Toggle'
            return "Write, or press '/' for blocks"
          },
        }),
      ],
      content: p.content ?? '<p></p>',
      editorProps: {
        attributes: { class: 'prose', spellcheck: 'true' },
        handlePaste: (view, event) => {
          const file = Array.from(event.clipboardData?.files ?? []).find((f) => f.type.startsWith('image/'))
          if (!file) return false
          const r = new FileReader()
          r.onload = () => {
            const node = view.state.schema.nodes.image.create({ src: String(r.result) })
            view.dispatch(view.state.tr.replaceSelectionWith(node))
          }
          r.readAsDataURL(file)
          return true
        },
      },
      onUpdate: ({ editor }) => {
        onUpdateRef.current(editor)
        onChangeRef.current(editor.getJSON())
      },
      onCreate: ({ editor }) => onUpdateRef.current(editor),
    },
    [p.pageId],
  )

  useEffect(() => {
    p.onReady(editor)
    return () => p.onReady(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editor])

  // jump to a section when a canvas card asks for it
  useEffect(() => {
    if (!editor || !p.focusSid) return
    let target = -1
    editor.state.doc.descendants((n, pos) => {
      if (target >= 0) return false
      if (n.attrs?.sid === p.focusSid!.sid) target = pos
      return true
    })
    if (target < 0) return
    editor.chain().focus().setTextSelection(target + 1).run()
    const dom = editor.view.nodeDOM(target) as HTMLElement | null
    dom?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    dom?.classList.add('flash')
    setTimeout(() => dom?.classList.remove('flash'), 1200)
  }, [editor, p.focusSid])

  const [iconOpen, setIconOpen] = useState(false)
  const titleRef = useRef<HTMLTextAreaElement>(null)
  useLayoutEffect(() => {
    const t = titleRef.current
    if (t) {
      t.style.height = '0'
      t.style.height = t.scrollHeight + 'px'
    }
  }, [p.title])

  const words = useEditorState({ editor, selector: (s) => s.editor?.storage.characterCount?.words?.() ?? 0 })

  return (
    <div className="doc-scroll">
      <div className="doc">
        <div className="page-head">
          <div className="icon-wrap">
            <button className="page-icon" onClick={() => setIconOpen((v) => !v)} aria-label="Change page icon">
              {p.icon}
            </button>
            {iconOpen && (
              <div className="icon-pop" onMouseLeave={() => setIconOpen(false)}>
                {ICONS.map((i) => (
                  <button key={i} onClick={() => { p.onIcon(i); setIconOpen(false) }}>{i}</button>
                ))}
              </div>
            )}
          </div>
          <textarea
            ref={titleRef}
            className="page-title"
            rows={1}
            placeholder="Untitled"
            value={p.title}
            onChange={(e) => p.onTitle(e.target.value.replace(/\n/g, ''))}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === 'ArrowDown') {
                e.preventDefault()
                editor?.commands.focus('start')
              }
            }}
          />
        </div>
        {editor && <FormatBar editor={editor} />}
        {editor && <BlockHandle editor={editor} />}
        <div className="doc-body">
          {editor && <DocFrames editor={editor} on={p.frames.on} depth={p.frames.depth} colors={p.frames.colors} />}
          <EditorContent editor={editor} />
        </div>
        <div className="doc-foot">{words} words</div>
      </div>
      <SlashMenu />
    </div>
  )
}

function FormatBar({ editor }: { editor: Editor }) {
  const s = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      bold: e.isActive('bold'),
      italic: e.isActive('italic'),
      underline: e.isActive('underline'),
      strike: e.isActive('strike'),
      code: e.isActive('code'),
      link: e.isActive('link'),
      href: e.getAttributes('link').href as string | undefined,
      block: e.isActive('heading', { level: 1 })
        ? 'h1'
        : e.isActive('heading', { level: 2 })
          ? 'h2'
          : e.isActive('heading', { level: 3 })
            ? 'h3'
            : e.isActive('bulletList')
              ? 'ul'
              : e.isActive('orderedList')
                ? 'ol'
                : e.isActive('taskList')
                  ? 'todo'
                  : 'p',
    }),
  })
  const [pane, setPane] = useState<'none' | 'link' | 'color'>('none')
  const [href, setHref] = useState('')
  useEffect(() => setPane('none'), [editor.state.selection.from])

  const turnInto = (v: string) => {
    const c = editor.chain().focus()
    if (v === 'p') c.setParagraph().run()
    else if (v === 'h1' || v === 'h2' || v === 'h3') c.setHeading({ level: Number(v[1]) as 1 | 2 | 3 }).run()
    else if (v === 'ul') c.toggleBulletList().run()
    else if (v === 'ol') c.toggleOrderedList().run()
    else if (v === 'todo') c.toggleTaskList().run()
  }

  return (
    <BubbleMenu
      editor={editor}
      className="bubble"
      shouldShow={({ editor: e, from, to }) => from !== to && !e.isActive('image') && !e.isActive('codeBlock')}
    >
      {pane === 'link' ? (
        <form
          className="bubble-link"
          onSubmit={(ev) => {
            ev.preventDefault()
            const v = href.trim()
            if (v) editor.chain().focus().extendMarkRange('link').setLink({ href: /^[a-z]+:/i.test(v) ? v : 'https://' + v }).run()
            else editor.chain().focus().extendMarkRange('link').unsetLink().run()
            setPane('none')
          }}
        >
          <input autoFocus value={href} onChange={(e) => setHref(e.target.value)} placeholder="Paste a link" />
          <button type="submit">Save</button>
        </form>
      ) : pane === 'color' ? (
        <div className="bubble-colors">
          <div className="bubble-sub">Text</div>
          {TEXT_COLORS.map(([n, c]) => (
            <button key={n} title={n} className="swatch-t" style={{ color: c || 'inherit' }} onClick={() => (c ? editor.chain().focus().setColor(c).run() : editor.chain().focus().unsetColor().run())}>
              A
            </button>
          ))}
          <div className="bubble-sub">Highlight</div>
          {HIGHLIGHTS.map((c) => (
            <button key={c} className="swatch-h" style={{ background: c }} onClick={() => editor.chain().focus().toggleHighlight({ color: c }).run()} aria-label={'Highlight ' + c} />
          ))}
          <button className="swatch-h" onClick={() => editor.chain().focus().unsetHighlight().run()} aria-label="No highlight">
            ⌀
          </button>
        </div>
      ) : (
        <>
          <select className="bubble-turn" value={s.block} onChange={(e) => turnInto(e.target.value)} aria-label="Turn into">
            <option value="p">Text</option>
            <option value="h1">Heading 1</option>
            <option value="h2">Heading 2</option>
            <option value="h3">Heading 3</option>
            <option value="ul">Bulleted list</option>
            <option value="ol">Numbered list</option>
            <option value="todo">To-do list</option>
          </select>
          <span className="bubble-sep" />
          <button className={s.bold ? 'on' : ''} onClick={() => editor.chain().focus().toggleBold().run()} title="Bold (Ctrl+B)"><b>B</b></button>
          <button className={s.italic ? 'on' : ''} onClick={() => editor.chain().focus().toggleItalic().run()} title="Italic (Ctrl+I)"><i>i</i></button>
          <button className={s.underline ? 'on' : ''} onClick={() => editor.chain().focus().toggleUnderline().run()} title="Underline (Ctrl+U)"><u>U</u></button>
          <button className={s.strike ? 'on' : ''} onClick={() => editor.chain().focus().toggleStrike().run()} title="Strikethrough"><s>S</s></button>
          <button className={s.code ? 'on' : ''} onClick={() => editor.chain().focus().toggleCode().run()} title="Inline code">{'<>'}</button>
          <button className={s.link ? 'on' : ''} onClick={() => { setHref(s.href ?? ''); setPane('link') }} title="Link">Link</button>
          <button onClick={() => setPane('color')} title="Color">A<span className="caret">▾</span></button>
        </>
      )}
    </BubbleMenu>
  )
}

function BlockHandle({ editor }: { editor: Editor }) {
  const [cur, setCur] = useState<{ node: PMNode | null; pos: number }>({ node: null, pos: -1 })
  const [open, setOpen] = useState(false)
  const act = (fn: () => void) => {
    fn()
    setOpen(false)
  }
  const node = cur.node
  const pos = cur.pos
  return (
    <DragHandle
      editor={editor}
      onNodeChange={({ node, pos }) => {
        if (!open) setCur({ node, pos })
      }}
    >
      <div className="handle-wrap">
        <button
          className="handle-add"
          title="Add a block below"
          onClick={() => {
            if (!node) return
            const at = pos + node.nodeSize
            editor.chain().insertContentAt(at, { type: 'paragraph', content: [{ type: 'text', text: '/' }] }).focus(at + 2).run()
          }}
        >
          +
        </button>
        <button className="handle-grip" title="Drag to move · click for options" onClick={() => setOpen((v) => !v)}>
          ⋮⋮
        </button>
        {open && node && (
          <div className="block-menu" onMouseLeave={() => setOpen(false)}>
            <button onClick={() => act(() => editor.chain().focus().deleteRange({ from: pos, to: pos + node.nodeSize }).run())}>Delete</button>
            <button onClick={() => act(() => editor.chain().focus().insertContentAt(pos + node.nodeSize, stripSid(node.toJSON())).run())}>Duplicate</button>
            <div className="bm-label">Turn into</div>
            {(
              [
                ['Text', (c: ReturnType<Editor['chain']>) => c.setParagraph()],
                ['Heading 1', (c: ReturnType<Editor['chain']>) => c.setHeading({ level: 1 })],
                ['Heading 2', (c: ReturnType<Editor['chain']>) => c.setHeading({ level: 2 })],
                ['Heading 3', (c: ReturnType<Editor['chain']>) => c.setHeading({ level: 3 })],
                ['Bulleted list', (c: ReturnType<Editor['chain']>) => c.toggleBulletList()],
                ['To-do list', (c: ReturnType<Editor['chain']>) => c.toggleTaskList()],
                ['Quote', (c: ReturnType<Editor['chain']>) => c.toggleBlockquote()],
              ] as const
            ).map(([label, f]) => (
              <button key={label} onClick={() => act(() => f(editor.chain().focus().setTextSelection(pos + 1)).run())}>
                {label}
              </button>
            ))}
          </div>
        )}
      </div>
    </DragHandle>
  )
}

function stripSid(j: JSONContent): JSONContent {
  const out: JSONContent = { ...j }
  if (out.attrs && 'sid' in out.attrs) out.attrs = { ...out.attrs, sid: null }
  if (out.content) out.content = out.content.map(stripSid)
  return out
}
