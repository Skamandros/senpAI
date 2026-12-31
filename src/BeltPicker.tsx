import { beltBackground, type Belt } from './model'

export function BeltPicker({ belts, value, onChange }: { belts: Belt[]; value: string; onChange: (id: string) => void }) {
  return (
    <div className="belts">
      {belts.map((b) => (
        <label key={b.id} className="belt" title={b.name}>
          <input type="radio" name="belt" aria-label={b.name} checked={b.id === value} onChange={() => onChange(b.id)} />
          <span style={{ background: beltBackground(b) }} />
        </label>
      ))}
    </div>
  )
}
