import { nanoid } from 'nanoid'
import type { Page } from './types'

const KEY = 'smart-notebook:v1'

export const uid = (n = 10) => nanoid(n)

export function loadPages(): Page[] | null {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed) && parsed.length) return parsed as Page[]
  } catch {
    /* storage unavailable */
  }
  return null
}

export function savePages(pages: Page[]): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(pages))
    return true
  } catch {
    return false
  }
}

export function blankPage(): Page {
  return {
    id: uid(),
    title: '',
    icon: '📄',
    doc: '<p></p>',
    nodes: [],
    edges: [],
    sync: false,
    updatedAt: Date.now(),
  }
}

const SAMPLE_DOC = `
<p>This is a sample page. Turn on <strong>Sync to canvas</strong> above: every Heading 1 becomes a card on the canvas, holding everything under it. Draw an arrow between two cards and the target section moves under its source here in the document.</p>
<h1 data-sid="s-goals">Goals</h1>
<ul><li><p>See the temples early, before the crowds</p></li><li><p>Eat well without booking months ahead</p></li><li><p>Keep one afternoon completely unplanned</p></li></ul>
<h1 data-sid="s-itin">Itinerary</h1>
<p>Three days, based in central Kyoto. Each day is its own section, linked from here on the canvas.</p>
<h1 data-sid="s-day1">Day 1: Eastern Kyoto</h1>
<h2>Morning</h2>
<ul><li><p>Kiyomizu-dera at opening time</p></li><li><p>Walk down Sannenzaka and Ninenzaka</p></li></ul>
<h2>Evening</h2>
<ul><li><p>Gion stroll, dinner near Pontocho</p></li></ul>
<h1 data-sid="s-day2">Day 2: Arashiyama</h1>
<ul><li><p>Bamboo grove before 8 am</p><ul><li><p>Then Tenryu-ji garden</p></li></ul></li><li><p>Boat ride on the Hozu river</p></li></ul>
<h1 data-sid="s-day3">Day 3: Nara day trip</h1>
<ul><li><p>Todai-ji and the deer park</p></li><li><p>Back to Kyoto for the evening</p></li></ul>
<h1 data-sid="s-budget">Budget</h1>
<table><tbody><tr><th><p>Item</p></th><th><p>Per person</p></th></tr><tr><td><p>Hotel, 3 nights</p></td><td><p>¥54,000</p></td></tr><tr><td><p>Food</p></td><td><p>¥18,000</p></td></tr><tr><td><p>Transport</p></td><td><p>¥6,000</p></td></tr></tbody></table>
<h1 data-sid="s-pack">Packing</h1>
<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><p>Passport</p></li><li data-type="taskItem" data-checked="false"><p>Comfortable walking shoes</p></li><li data-type="taskItem" data-checked="false"><p>IC card for trains</p></li></ul>
`

export function samplePage(): Page {
  return {
    id: uid(),
    title: 'Weekend in Kyoto',
    icon: '🗺️',
    doc: SAMPLE_DOC,
    nodes: [],
    edges: [
      { id: 'e-itin-1', source: 'sec:s-itin', target: 'sec:s-day1', sourceHandle: 'r', targetHandle: 'l' },
      { id: 'e-itin-2', source: 'sec:s-itin', target: 'sec:s-day2', sourceHandle: 'r', targetHandle: 'l' },
      { id: 'e-itin-3', source: 'sec:s-itin', target: 'sec:s-day3', sourceHandle: 'r', targetHandle: 'l' },
    ],
    sync: false,
    updatedAt: Date.now(),
  }
}
