# Smart notebook (v1)

A document editor (Notion-style) and an infinite canvas (Miro-style) on the same page, with a **Sync to canvas** mode that links them.

## Run it

```bash
npm install
npm run dev          # http://localhost:5173
npm run build        # normal production build in dist/
npm run build:single # one self-contained HTML file in dist-single/
```

Stack: React 19, TypeScript, Vite, TipTap 3 (ProseMirror) for the document, React Flow (@xyflow/react 13) for the canvas. Data is saved in the browser's localStorage.

## Sync mode

- Each **Heading 1** starts a section: the heading plus everything under it until the next Heading 1. If a page has no Heading 1, each **top-level bullet** is a section instead (with its nested bullets).
- Every section becomes a card on the canvas. Edits in the document show up on the card live. Double-click a card (or press ↗) to jump to that section in the document.
- Draw an arrow from card A to card B and B's section moves directly under A in the document and reads one heading level lower: its title looks like a Heading 2 (Heading 3 at the next depth), and the headings inside it shift down by the same amount. This is display only, the stored blocks are unchanged, so removing the arrow restores the original levels. Every section is drawn as an outlined block in the document, and a nested section sits inside its parent's outline, so its title can't be mistaken for an ordinary subheading. In bullet mode a nested section is indented like a nested bullet. Several arrows out of A make parallel siblings, ordered top-to-bottom by their position on the canvas (drag a card up or down to reorder).
- A section has one parent: a second incoming arrow, or one that would make a loop, is kept on the canvas but drawn dashed grey and ignored.
- Section cards can't be deleted from the canvas (delete the heading in the document). Turning sync off hides the cards and keeps their positions.
- Tidy up: **Columns** (document order, three per column, left to right) or **Tree** (follows the arrows, parents left of children; unlinked sections in columns to the right). The first time sync is turned on, Tree is used if there are arrows, Columns otherwise.

## Code map

- `src/sync.ts`: finding sections, arrows to a tree, reordering the document
- `src/doc/`: editor, extensions (section ids, indentation, callout), slash menu, margin guides
- `src/canvas/`: canvas, node types, auto layout
- `src/App.tsx`: pages, persistence, and the glue between document and canvas
