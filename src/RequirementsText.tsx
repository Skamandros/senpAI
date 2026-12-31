import type { ReactNode } from 'react'
import { parseRequirements, type Line } from './structuredText'

/** Shows the additional requirements of a belt. */
export function RequirementsText({ text }: { text: string | undefined }) {
  const blocks: ReactNode[] = []
  let items: Line[] = []
  const endList = () => {
    if (items.length === 0) return
    blocks.push(
      <ul key={blocks.length}>
        {items.map((item, i) => (
          <li key={i} className={item.isNew ? 'new' : undefined}>
            {item.text} {item.isNew && <span className="badge">Neu</span>}
          </li>
        ))}
      </ul>,
    )
    items = []
  }
  for (const line of parseRequirements(text)) {
    if (line.kind === 'item') {
      items.push(line)
      continue
    }
    endList()
    if (line.kind === 'heading') {
      blocks.push(
        <h3 key={blocks.length}>
          {line.text} {line.isNew && <span className="badge">Neu</span>}
        </h3>,
      )
    } else {
      blocks.push(<p key={blocks.length}>{line.text || '\u00a0'}</p>)
    }
  }
  endList()
  return <div className="extra">{blocks}</div>
}
