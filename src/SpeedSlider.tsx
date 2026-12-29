import { useRef, type CSSProperties } from 'react'
import { MAX_SPEED, MIN_SPEED, NAMED_SPEEDS, snapSpeed, speedName } from './speed'

/** The label above the thumb is always visible, because phones have no hovering. */
export function SpeedSlider({ value, onChange }: { value: number; onChange: (speed: number) => void }) {
  // Arrow keys move in single steps, which snapping would undo.
  const byKeyboard = useRef(false)
  const position = (speed: number) => (speed - MIN_SPEED) / (MAX_SPEED - MIN_SPEED)
  const name = speedName(value)
  const text = name ? `${name} (${value} %)` : `${value} %`
  return (
    <div className="speed" style={{ '--at': position(value) } as CSSProperties}>
      <label htmlFor="speed">Tempo</label>
      <div className="speed-tip" data-named={name !== undefined} aria-hidden="true">
        {text}
      </div>
      <input
        id="speed"
        type="range"
        min={MIN_SPEED}
        max={MAX_SPEED}
        value={value}
        aria-valuetext={text}
        onPointerDown={() => (byKeyboard.current = false)}
        onTouchStart={() => (byKeyboard.current = false)}
        onKeyDown={() => (byKeyboard.current = true)}
        onChange={(e) => {
          const speed = Number(e.target.value)
          onChange(byKeyboard.current ? speed : snapSpeed(speed))
        }}
      />
      <div className="speed-ticks" aria-hidden="true">
        {NAMED_SPEEDS.map((s) => (
          <span key={s.speed} style={{ '--at': position(s.speed) } as CSSProperties} />
        ))}
      </div>
    </div>
  )
}
