/**
 * The additional requirements of a belt are plain text with a little structure, line by line:
 * "# " starts a subheading, "- " a list item, and "(neu)" at the end of either marks it as new for the belt.
 */
export interface Line {
  kind: 'heading' | 'item' | 'text'
  text: string
  /** Only for subheadings and list items. */
  isNew: boolean
}

const NEW = /\s*\(neu\)\s*$/i

export function parseLine(line: string): Line {
  const [, sign, rest] = /^\s*(#+|[-*•](?=\s|$))\s*(.*)$/.exec(line) ?? []
  if (sign === undefined) return { kind: 'text', text: line.trim(), isNew: false }
  return { kind: sign.startsWith('#') ? 'heading' : 'item', text: rest.replace(NEW, '').trim(), isNew: NEW.test(rest) }
}

function formatLine({ kind, text, isNew }: Line): string {
  return { heading: '# ', item: '- ', text: '' }[kind] + text + (isNew && kind !== 'text' ? ' (neu)' : '')
}

/** Lines to show. Empty text lines separate paragraphs, and there is never more than one in a row. */
export function parseRequirements(text: string | undefined): Line[] {
  const lines = (text ?? '').split('\n').map(parseLine)
  const kept = lines.filter((line, i) => line.text || (line.kind === 'text' && lines[i - 1]?.text))
  while (kept.length > 0 && !kept.at(-1)!.text) kept.pop()
  return kept
}

/**
 * Changes the lines that the selection touches, or changes them back if all of them are like that already.
 * Returns the new text and the range of the changed lines in it.
 */
export function toggleLines(text: string, from: number, to: number, change: 'heading' | 'item' | 'new'): { text: string; from: number; to: number } {
  const start = text.lastIndexOf('\n', from - 1) + 1
  const next = text.indexOf('\n', to)
  const end = next === -1 ? text.length : next
  const lines = text.slice(start, end).split('\n')
  const isAffected = (line: string) => line.trim() !== '' || lines.length === 1
  const affected = lines.filter(isAffected).map(parseLine)
  const undo = affected.every((line) => (change === 'new' ? line.isNew : line.kind === change))
  const changed = lines
    .map((raw) => {
      if (!isAffected(raw)) return raw
      const line = parseLine(raw)
      // Plain text cannot be new, so it becomes a list item.
      if (change === 'new') return formatLine({ ...line, kind: line.kind === 'text' ? 'item' : line.kind, isNew: !undo })
      return formatLine({ ...line, kind: undo ? 'text' : change })
    })
    .join('\n')
  return { text: text.slice(0, start) + changed + text.slice(end), from: start, to: start + changed.length }
}
