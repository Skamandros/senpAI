import { jsPDF } from 'jspdf'
import type { Belt, Catalog } from './model'
import { examRequirements } from './examRequirements'
import { parseRequirements } from './structuredText'

/** TrueType files as base64. The fonts built into PDF have no letters like "ū". */
export interface PdfFonts {
  regular: string
  bold: string
}

export type PaperFormat = 'a4' | 'a5'

export interface PdfOptions {
  format: PaperFormat
  onlyNew: boolean
  date: Date
}

// All lengths are in millimetres. The text has the same size on all paper.
const PAPER = {
  a4: { margin: 12, gap: 7, titleSize: 14 },
  a5: { margin: 8, gap: 4, titleSize: 12 },
}
/** The margin for filing. Holes from a punch reach about 15 mm into the page. */
const BINDING = 18
const COLUMNS = 2
const LINE = 3.7
const SIZE = 9
const FONT = 'DejaVu'

interface Item {
  height: number
  isHeading?: boolean
  /** Of a heading: repeats it on the next page if its content continues there. */
  continued?: Item
  /** Of the additional requirements. */
  isSubheading?: boolean
  /** `y` is the baseline of the first line. */
  draw: (x: number, y: number) => void
}

interface Place {
  item: Item
  /** Counts on over all pages. */
  column: number
  y: number
}

/** Fills one column after the other. The first page starts at `top`, below its title, the others at `nextTop`. */
export function arrange(items: Item[], top: number, nextTop: number, bottom: number): Place[] {
  let column = 0
  let start = top
  let y = top
  let heading: Item | undefined
  const places: Place[] = []
  const place = (item: Item) => {
    places.push({ item, column, y })
    y += item.height
  }
  items.forEach((item, i) => {
    if (item.isHeading && y > start) y += 2.5
    if (item.isSubheading && !items[i - 1].isHeading && y > start) y += 1
    // A heading never stands alone at the end of a column, not even together with its first subheading.
    let needed = item.height
    for (let next = i + 1; next < items.length && (items[next - 1].isHeading || items[next - 1].isSubheading); next++) needed += items[next].height
    if (y + needed - LINE > bottom && y > start) {
      column += 1
      if (column === COLUMNS) start = nextTop
      y = start
      if (column % COLUMNS === 0 && !item.isHeading && heading?.continued) place(heading.continued)
    }
    if (item.isHeading) heading = item
    place(item)
  })
  return places
}

/** For printing on both sides: the holes are on the left of odd pages and on the right of even ones. */
export const leftMargin = (page: number, margin: number): number => (page % 2 ? BINDING : margin)

/** Breaks a technique name into lines, after a comma where possible, so that the parts of a combination stay whole. */
export function wrapName(name: string, measure: (text: string) => number, width: number): string[] {
  const lines: string[] = []
  let words = name.normalize('NFC').split(/\s+/)
  while (words.length > 0) {
    let count = words.length
    while (count > 1 && measure(words.slice(0, count).join(' ')) > width) count--
    if (count < words.length) {
      const atComma = words.slice(0, count).map((word) => word.endsWith(',')).lastIndexOf(true) + 1
      count = atComma || count
    }
    lines.push(words.slice(0, count).join(' '))
    words = words.slice(count)
  }
  return lines
}

/** The exam requirements of one belt for printing: black on white, in two columns. */
export function requirementsPdf(catalog: Catalog, belt: Belt, fonts: PdfFonts, { format, onlyNew, date }: PdfOptions): jsPDF {
  const { margin, gap, titleSize } = PAPER[format]
  const doc = new jsPDF({ format, compress: true })
  doc.addFileToVFS('regular.ttf', fonts.regular)
  doc.addFont('regular.ttf', FONT, 'normal')
  doc.addFileToVFS('bold.ttf', fonts.bold)
  doc.addFont('bold.ttf', FONT, 'bold')
  doc.setProperties({ title: `Prüfungsanforderungen ${belt.name}` })
  doc.setLineWidth(0.2)

  const pageWidth = doc.internal.pageSize.getWidth()
  const bottom = doc.internal.pageSize.getHeight() - margin - LINE
  const fullWidth = pageWidth - BINDING - margin
  const left = (page: number) => leftMargin(page, margin)
  const columnWidth = (fullWidth - gap * (COLUMNS - 1)) / COLUMNS
  const setFont = (style: 'normal' | 'bold', size = SIZE) => doc.setFont(FONT, style).setFontSize(size)
  const wrap = (text: string, width: number): string[] => doc.splitTextToSize(text.normalize('NFC'), width)

  /** Text colours are fill colours in PDF, so every shape sets its own again. */
  const box = (x: number, y: number, width: number, height: number) => doc.setFillColor('#000000').rect(x, y, width, height, 'F')
  const square = (x: number, y: number) => box(x, y - 2.4, 2, 2)
  const bullet = (x: number, y: number) => doc.text('•', x + 0.4, y)

  let y = margin + 4
  setFont('bold', titleSize)
  for (const line of wrap(`Prüfungsanforderungen ${belt.name}`, fullWidth - 26)) {
    doc.text(line, left(1), y)
    y += 6
  }
  setFont('normal', 8)
  doc.text(`Stand: ${date.toLocaleDateString('de-DE')}`, pageWidth - margin, margin + 4, { align: 'right' })
  square(left(1), y - 0.5)
  const legend = onlyNew ? 'Nur neue Techniken für diesen Gürtel' : 'Neu für diesen Gürtel. Bei den anderen steht, seit wann sie dazugehören.'
  for (const line of wrap(legend, fullWidth - 3.5)) {
    doc.text(line, left(1) + 3.5, y - 0.5)
    y += LINE
  }
  y += 6 - LINE

  /** White on black, ending at `right`. */
  const newLabel = (right: number, y: number) => {
    box(right - 9, y - 3, 9, 3.7)
    setFont('bold', 7)
    doc.setTextColor(255).text('NEU', right - 4.5, y - 0.3, { align: 'center' }).setTextColor(0)
  }

  const heading = (text: string, width: number, isNew = false, isContinued = false): Item => {
    setFont('bold', 10)
    const lines = wrap(text, width - (isNew ? 11 : 0))
    return {
      height: lines.length * LINE + 1.6,
      isHeading: true,
      continued: isContinued ? undefined : heading(`${text} (Fortsetzung)`, width, false, true),
      draw: (x, y) => {
        setFont('bold', 10)
        lines.forEach((line, i) => doc.text(line, x, y + i * LINE))
        const last = y + (lines.length - 1) * LINE
        if (isNew) newLabel(x + width, last)
        doc.line(x, last + 1.3, x + width, last + 1.3)
      },
    }
  }

  const items: Item[] = []
  for (const { category, isNew, fresh, earlier } of examRequirements(catalog, belt.id)) {
    const rows = [
      ...fresh.map((technique) => ({ technique, since: '' })),
      ...(onlyNew ? [] : earlier).map((technique) => ({
        technique,
        // The colour in brackets would take too much space.
        since: (catalog.belts.find((b) => b.id === technique.beltId)?.name ?? '').replace(/\s*\(.*\)$/, ''),
      })),
    ]
    if (rows.length === 0) continue
    items.push(heading(category.name, columnWidth, isNew))
    for (const { technique, since } of rows) {
      setFont('normal', 7)
      const sinceWidth = since ? doc.getTextWidth(since) + 2 : 0
      setFont(since ? 'normal' : 'bold')
      const width = columnWidth - 3.5 - sinceWidth
      const lines = wrapName(technique.name.trim(), (text) => doc.getTextWidth(text), width)
      items.push({
        height: lines.length * LINE,
        draw: (x, y) => {
          if (!since) square(x, y)
          setFont(since ? 'normal' : 'bold')
          if (since) bullet(x, y)
          lines.forEach((line, i) => doc.text(line, x + 3.5, y + i * LINE))
          if (!since) return
          setFont('normal', 7)
          doc.text(since, x + columnWidth, y, { align: 'right' })
        },
      })
    }
  }

  const extra = parseRequirements(belt.requirements)
  if (extra.length > 0) items.push(heading('Weitere Anforderungen', columnWidth))
  for (const { kind, text, isNew } of extra) {
    const style = kind === 'heading' || isNew ? 'bold' : 'normal'
    const indent = kind === 'item' ? 3.5 : 0
    setFont(style)
    const lines = wrap(text, columnWidth - indent - (kind === 'heading' && isNew ? 11 : 0))
    items.push({
      // An empty line only separates.
      height: text ? lines.length * LINE : LINE / 2,
      isSubheading: kind === 'heading',
      draw: (x, y) => {
        if (isNew && kind === 'item') square(x, y)
        else if (isNew) newLabel(x + columnWidth, y)
        setFont(style)
        if (kind === 'item' && !isNew) bullet(x, y)
        lines.forEach((line, i) => doc.text(line, x + indent, y + i * LINE))
      },
    })
  }

  let places = arrange(items, y, margin + 4, bottom)
  const isOnePage = (list: Place[]) => list.every((p) => p.column < COLUMNS)
  if (isOnePage(places)) {
    // Shorter columns, as long as everything still fits next to each other, so that they end at about the same height.
    for (let limit = bottom - LINE; limit > y + 4 * LINE; limit -= LINE) {
      const shorter = arrange(items, y, margin + 4, limit)
      if (!isOnePage(shorter)) break
      places = shorter
    }
  } else {
    // The page number takes the place of the last lines, because many printers cannot print below them.
    places = arrange(items, y, margin + 4, bottom - 1.7 * LINE)
  }
  const firstPage = doc.getNumberOfPages()
  places.forEach(({ item, column, y }) => {
    const page = firstPage + Math.floor(column / COLUMNS)
    while (doc.getNumberOfPages() < page) doc.addPage()
    doc.setPage(page)
    item.draw(left(page) + (column % COLUMNS) * (columnWidth + gap), y)
  })

  const pages = doc.getNumberOfPages()
  setFont('normal', 7)
  for (let page = 1; pages > 1 && page <= pages; page++) {
    doc.setPage(page).text(`${belt.name} · Seite ${page} von ${pages}`, left(page) + fullWidth / 2, bottom, { align: 'center' })
  }
  return doc
}

/** For example "Pruefungsanforderungen-7-Kyu-Orange.pdf", or "...-Orange-A5.pdf". */
export function pdfFileName(belt: Belt, format: PaperFormat): string {
  const ascii: Record<string, string> = { ä: 'ae', ö: 'oe', ü: 'ue', Ä: 'Ae', Ö: 'Oe', Ü: 'Ue', ß: 'ss' }
  const name = belt.name
    .replace(/[äöüÄÖÜß]/g, (c) => ascii[c])
    .replace(/[^a-z0-9]+/gi, '-')
    .replace(/^-|-$/g, '')
  return `Pruefungsanforderungen${name && `-${name}`}${format === 'a4' ? '' : `-${format.toUpperCase()}`}.pdf`
}
