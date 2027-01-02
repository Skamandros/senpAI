import { useEffect, useMemo, useRef, useState } from 'react'
import { BeltPicker } from './BeltPicker'
import { directionOf, eligibleTechniques, MAX_REPEAT, PARTNER_ORDERS, type Catalog } from './model'
import { buildProgram, drawProgram, type Program } from './program'
import {
  MIN_AFTER_BREAK_MS,
  hintPhrase,
  planSchedule,
  TrainingSession,
  VOICE_TEST,
  VOICE_TEST_GERMAN,
  type LogEntry,
  type Schedule,
  type SessionState,
} from './session'
import { MAX_SPEED, MIN_SPEED, paceOf } from './speed'
import { SpeedSlider } from './SpeedSlider'
import { appSpeaker as speaker, hasJapaneseVoice, speechSupported } from './speech'
import { load, store } from './storage'

const DURATIONS = [5, 10, 15, 20, 30, 45, 60]
/** Minutes between two breathing breaks. 0 means no breaks. */
const BREAK_INTERVALS = [0, 3, 5, 10, 15, 20]
const BREAK_SECONDS = [30, 60, 90, 120, 180, 300]

interface Setup {
  mode: 'category' | 'program'
  categoryId: string
  beltId: string
  minutes: number
  /** For the exam program: techniques of earlier belts, in percent. */
  completeness: number
  /** For the exam program: whether the number of people is odd. */
  odd: boolean
  /** In percent of the exam speed. */
  speed: number
  breakEvery: number
  breakSeconds: number
  hints: boolean
  /** Own choice per category. Categories without one use the value from the technique management. */
  repeat: Record<string, number>
}

function initialSetup(catalog: Catalog): Setup {
  // Until the slider came, the setup held the factor for the time of a repetition.
  const saved = load<Partial<Setup> & { pace?: number }>('setup')
  const savedSpeed = saved?.speed ?? (saved?.pace ? 100 / saved.pace : MAX_SPEED)
  return {
    mode: saved?.mode === 'program' ? 'program' : 'category',
    completeness: saved?.completeness ?? 50,
    odd: saved?.odd ?? false,
    categoryId: (catalog.categories.find((c) => c.id === saved?.categoryId) ?? catalog.categories[0])?.id ?? '',
    beltId: (catalog.belts.find((b) => b.id === saved?.beltId) ?? catalog.belts[0])?.id ?? '',
    minutes: DURATIONS.includes(saved?.minutes ?? 0) ? saved!.minutes! : 15,
    speed: savedSpeed >= MIN_SPEED && savedSpeed <= MAX_SPEED ? Math.round(savedSpeed) : MAX_SPEED,
    breakEvery: BREAK_INTERVALS.includes(saved?.breakEvery ?? -1) ? saved!.breakEvery! : 5,
    breakSeconds: BREAK_SECONDS.includes(saved?.breakSeconds ?? -1) ? saved!.breakSeconds! : 60,
    hints: saved?.hints ?? false,
    repeat: saved?.repeat ?? {},
  }
}

function formatTime(ms: number): string {
  const s = Math.ceil(ms / 1000)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** Rounded to minutes. */
function formatDuration(ms: number): string {
  const minutes = Math.max(1, Math.round(ms / 60_000))
  const hours = Math.floor(minutes / 60)
  const rest = minutes % 60
  return [hours > 0 && `${hours} Std.`, (rest > 0 || hours === 0) && `${rest} Min.`].filter(Boolean).join(' ')
}

/** Keeps the screen on while `active`. The browser drops the lock whenever the app is hidden. */
function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | undefined
    let ended = false
    const acquire = async () => {
      if (document.visibilityState !== 'visible') return
      try {
        const acquired = await navigator.wakeLock.request('screen')
        if (ended) void acquired.release()
        else lock = acquired
      } catch {
        // For example in low power mode. The session still works while the screen stays on.
      }
    }
    void acquire()
    document.addEventListener('visibilitychange', acquire)
    return () => {
      ended = true
      document.removeEventListener('visibilitychange', acquire)
      void lock?.release()
    }
  }, [active])
}

export function Training({ catalog }: { catalog: Catalog }) {
  const [setup, setSetup] = useState(() => initialSetup(catalog))
  const [state, setState] = useState<SessionState>()
  const [log, setLog] = useState<LogEntry[]>()
  const session = useRef<TrainingSession>(undefined)
  const [draw, setDraw] = useState(() => drawProgram(catalog))
  const [schedule, setSchedule] = useState<Schedule & { program: Program; timing: object }>()

  const running = state !== undefined && log === undefined
  useWakeLock(running)

  // Phones stop timers and speech of hidden apps, so pause cleanly instead of stumbling on.
  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && session.current?.pause()
    document.addEventListener('visibilitychange', onHide)
    return () => {
      document.removeEventListener('visibilitychange', onHide)
      session.current?.stop()
    }
  }, [])

  const { mode, beltId, completeness, odd, speed, breakEvery, breakSeconds, hints } = setup
  const program = useMemo(() => buildProgram(catalog, { beltId, completeness, odd }, draw), [catalog, beltId, completeness, odd, draw])
  const timing = useMemo(
    () => ({
      pace: paceOf(speed),
      breaks: breakEvery > 0 ? { everyMs: breakEvery * 60_000, lengthMs: breakSeconds * 1000 } : undefined,
      hints,
    }),
    [speed, breakEvery, breakSeconds, hints],
  )
  const techniques = useMemo(() => eligibleTechniques(catalog, setup.categoryId, beltId), [catalog, setup.categoryId, beltId])
  const chosen = useMemo(() => (mode === 'program' ? program.blocks.flatMap((b) => b.techniques) : techniques), [mode, program, techniques])
  const prepared = useMemo(
    () => (hints ? speaker.prepare(chosen.flatMap((t) => t.hints ?? []).map(hintPhrase)) : speaker.loaded),
    [hints, chosen],
  )
  useEffect(() => {
    if (mode !== 'program' || program.blocks.length === 0) return
    let outdated = false
    const plan = async () => {
      const next = await planSchedule({ program: program.blocks, ...timing }, (phrase) => speaker.lengthOf(phrase))
      if (!outdated) setSchedule({ ...next, program, timing })
    }
    void plan()
    // The recordings tell how long the announcements really take.
    void prepared.then(() => {
      if (!outdated) void plan()
    })
    return () => {
      outdated = true
    }
  }, [mode, program, timing, prepared])

  const change = (part: Partial<Setup>) => {
    const next = { ...setup, ...part }
    setSetup(next)
    store('setup', next)
  }

  const category = catalog.categories.find((c) => c.id === setup.categoryId)
  if (!category) return <main className="page">Es sind noch keine Kategorien angelegt.</main>
  const repeatProbability = Math.min(setup.repeat[category.id] ?? category.repeatProbability, MAX_REPEAT)

  const isProgram = mode === 'program'
  const withHints = chosen.filter((t) => t.hints?.length).length
  const nothing = isProgram ? program.blocks.length === 0 : techniques.length === 0

  const start = () => {
    const common = { ...timing, speaker, onChange: setState }
    const next = isProgram
      ? new TrainingSession({ ...common, program: program.blocks, schedule: schedule! })
      : new TrainingSession({ ...common, category, techniques, durationMs: setup.minutes * 60_000, repeatProbability })
    session.current = next
    speaker.unlock()
    setLog(undefined)
    void next.run().then(() => setLog(next.log))
  }

  if (running) return <Running session={session.current!} state={state} />

  if (log) {
    return (
      <main className="page">
        <h1>Training beendet</h1>
        {log.length === 0 ? (
          <p>Es wurde kein Satz abgeschlossen.</p>
        ) : (
          <ol className="log">
            {log.map((entry, i) => (
              <li key={i}>
                <span>{entry.technique.name}</span>
                {!isProgram && <span>{entry.sets === 1 ? '1 Satz' : `${entry.sets} Sätze`}</span>}
              </li>
            ))}
          </ol>
        )}
        <button
          className="primary"
          onClick={() => {
            setLog(undefined)
            setState(undefined)
            setDraw(drawProgram(catalog))
          }}
        >
          Fertig
        </button>
      </main>
    )
  }

  return (
    <main className="page">
      <h1 className="brand">SenpAI</h1>

      <fieldset>
        <legend>Training</legend>
        <div className="choices">
          {(['category', 'program'] as const).map((m) => (
            <label key={m} className="choice">
              <input type="radio" name="mode" checked={m === mode} onChange={() => change({ mode: m })} />
              <span>{m === 'category' ? 'Kategorie' : 'Prüfungsprogramm'}</span>
            </label>
          ))}
        </div>
        {isProgram && <p className="hint">Alle Kategorien nacheinander, jede Technik einmal und ohne weiteren Satz.</p>}
      </fieldset>

      {!isProgram && (
        <fieldset>
          <legend>Kategorie</legend>
          <div className="choices">
            {catalog.categories.map((c) => (
              <label key={c.id} className="choice">
                <input type="radio" name="category" checked={c.id === category.id} onChange={() => change({ categoryId: c.id })} />
                <span>{c.name}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      <fieldset>
        <legend>Gürtel</legend>
        <BeltPicker belts={catalog.belts} value={setup.beltId} onChange={(beltId) => change({ beltId })} />
        {!isProgram && (
          <p className="hint">
            Bis {catalog.belts.find((b) => b.id === setup.beltId)?.name}:{' '}
            {techniques.length === 1 ? '1 Technik' : `${techniques.length} Techniken`}
          </p>
        )}
        {isProgram && <p className="hint">{catalog.belts.find((b) => b.id === beltId)?.name}</p>}
        <a className="textlink" href="#pruefungsanforderungen">
          Prüfungsanforderungen ansehen
        </a>
      </fieldset>

      {!isProgram && (
        <fieldset>
          <legend>Dauer in Minuten</legend>
          <div className="choices">
            {DURATIONS.map((m) => (
              <label key={m} className="choice">
                <input type="radio" name="duration" checked={m === setup.minutes} onChange={() => change({ minutes: m })} />
                <span>{m}</span>
              </label>
            ))}
          </div>
        </fieldset>
      )}

      {isProgram && (
        <>
          <label className="field">
            <span>
              Vollständigkeit <output>{completeness} %</output>
            </span>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              value={completeness}
              disabled={program.earlierTotal === 0}
              aria-describedby="program-size"
              onChange={(e) => change({ completeness: Number(e.target.value) })}
            />
            <small className="hint" id="program-size">
              {program.fresh === 1 ? '1 neue Technik' : `${program.fresh} neue Techniken`} für diesen Gürtel
              {program.earlierTotal > 0 && `, dazu ${program.earlier} von ${program.earlierTotal} aus früheren Gürteln`}.
            </small>
          </label>
          <fieldset>
            <legend>Anzahl der Trainierenden</legend>
            <div className="choices">
              {[false, true].map((o) => (
                <label key={String(o)} className="choice">
                  <input type="radio" name="odd" checked={o === odd} onChange={() => change({ odd: o })} />
                  <span>{o ? 'Ungerade' : 'Gerade'}</span>
                </label>
              ))}
            </div>
            {odd && <p className="hint">Partnerübungen werden ausgelassen.</p>}
          </fieldset>
        </>
      )}

      {(isProgram || category.type !== 'free') && <SpeedSlider value={setup.speed} onChange={(speed) => change({ speed })} />}

      <fieldset>
        <legend>Atempause</legend>
        <div className="pair">
          <label className="field">
            <span>Wie oft</span>
            <select value={setup.breakEvery} onChange={(e) => change({ breakEvery: Number(e.target.value) })}>
              {BREAK_INTERVALS.map((m) => (
                <option key={m} value={m}>
                  {m === 0 ? 'Keine Pausen' : `Alle ${m} Minuten`}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            <span>Wie lange</span>
            <select
              disabled={setup.breakEvery === 0}
              value={setup.breakSeconds}
              onChange={(e) => change({ breakSeconds: Number(e.target.value) })}
            >
              {BREAK_SECONDS.map((s) => (
                <option key={s} value={s}>
                  {s < 60 ? `${s} Sekunden` : s === 60 ? '1 Minute' : `${(s / 60).toLocaleString('de')} Minuten`}
                </option>
              ))}
            </select>
          </label>
        </div>
        {setup.breakEvery > 0 && (
          <p className="hint">
            {isProgram || setup.minutes * 60 > setup.breakEvery * 60 + setup.breakSeconds + MIN_AFTER_BREAK_MS / 1000
              ? 'Die Pausen zählen zur Dauer des Trainings.'
              : 'Dieses Training ist zu kurz für eine Pause.'}
          </p>
        )}
      </fieldset>

      <div>
        <label className="check">
          <input type="checkbox" checked={hints} aria-describedby="hints-info" onChange={(e) => change({ hints: e.target.checked })} />
          <span>Tipps geben</span>
        </label>
        <p className="hint" id="hints-info">
          {withHints === 0
            ? 'Für diese Auswahl gibt es noch keine Tipps.'
            : `Nach der Ansage einer Technik hörst du einen Tipp dazu. ${withHints} von ${chosen.length} Techniken ${withHints === 1 ? 'hat' : 'haben'} Tipps.`}
        </p>
      </div>

      {!isProgram && (
        <label className="field">
          <span>
            Chance auf einen weiteren Satz <output>{Math.round(repeatProbability * 100)} %</output>
          </span>
          <input
            type="range"
            min={0}
            max={MAX_REPEAT * 100}
            step={5}
            value={Math.round(repeatProbability * 100)}
            onChange={(e) => change({ repeat: { ...setup.repeat, [category.id]: Number(e.target.value) / 100 } })}
          />
        </label>
      )}

      {isProgram && !nothing && schedule && (
        <p className="total">
          Dauer des Trainings: <strong>etwa {formatDuration(schedule.totalMs)}</strong>
        </p>
      )}
      <button className="primary" disabled={nothing || (isProgram && (schedule?.program !== program || schedule.timing !== timing))} onClick={start}>
        Training starten
      </button>
      {nothing && (
        <p className="hint">
          {isProgram ? 'Für diese Auswahl gibt es keine Techniken.' : `Für diesen Gürtel gibt es in ${category.name} noch keine Technik.`}
        </p>
      )}

      <VoiceTest />
      <a className="quiet" href="#verwalten">
        Techniken verwalten
      </a>
      <p className="credit">
        Japanische Stimme: <span lang="ja">VOICEVOX:玄野武宏</span>
      </p>
    </main>
  )
}

function VoiceTest() {
  const [tested, setTested] = useState(false)
  if (!speechSupported()) return <p role="alert">Dieser Browser hat keine Sprachausgabe. Nutze Safari oder Chrome.</p>
  const test = async () => {
    setTested(true)
    speaker.unlock()
    await speaker.speak(VOICE_TEST_GERMAN)
    await speaker.speak(VOICE_TEST)
  }
  return (
    <div className="voice">
      <button onClick={test}>Stimme testen</button>
      {tested && (
        <p className="hint">
          {speaker.hasRecordings() || hasJapaneseVoice()
            ? 'Nichts gehört? Stelle die Lautstärke hoch und schalte den Stummmodus aus.'
            : 'Auf diesem Gerät fehlt eine japanische Stimme, deshalb zählt die deutsche. Du kannst Japanisch in den Einstellungen der Sprachausgabe laden.'}
        </p>
      )}
    </div>
  )
}

function Running({ session, state }: { session: TrainingSession; state: SessionState }) {
  const { category, techniqueCount } = session
  const [remaining, setRemaining] = useState(() => session.remainingMs())
  useEffect(() => {
    const timer = setInterval(() => setRemaining(session.remainingMs()), 250)
    return () => clearInterval(timer)
  }, [session])

  const { technique, phase, paused, count, set, side, attack, hint } = state
  const breakRemaining = session.breakRemainingMs()
  let big = ''
  if (paused) big = 'Pause'
  else if (phase === 'category') big = category.name
  else if (phase === 'yoi') big = 'Yoi'
  else if (phase === 'ready') big = 'Bereit'
  else if (phase === 'hint') big = hint ?? ''
  else if (phase === 'rest') big = 'Yame'
  else if (phase === 'break') big = breakRemaining > 0 ? formatTime(breakRemaining) : 'Yame'
  else if (phase === 'mawate') big = 'Mawate'
  else if (phase === 'kotai') big = 'Kotai'
  else if (phase === 'side') big = 'Hantai'
  else if (phase === 'partner') big = `Partner ${attack?.partner}`
  else if (phase === 'kiotsuke') big = 'Ki o tsuke'
  else if (phase === 'rei') big = 'Rei'
  else if (phase === 'otagainirei') big = 'Otagai ni rei'
  else if (phase === 'kamae') big = 'Kamae'
  else if (phase === 'work') big = technique && session.repetitions(technique) > 1 ? String(count) : 'Hajime'

  let title = technique?.name
  if (phase === 'start') title = 'Das Training beginnt'
  else if (phase === 'category') title = 'Nächste Kategorie'
  else if (!technique && (phase === 'kiotsuke' || phase === 'otagainirei' || phase === 'kamae')) title = 'Gruß zum Partner'
  else if (phase === 'yoi') title = 'Nächste Technik'
  else if (phase === 'break') title = 'Shin Kokyū'

  return (
    <main className="running">
      <p className="time">{remaining > 0 || techniqueCount ? formatTime(remaining) : 'Letzter Satz'}</p>
      <div className="now">
        <h1>{title}</h1>
        <p className={/^\d+$/.test(big) ? 'count' : phase === 'hint' && !paused ? 'cue tip' : 'cue'}>{big}</p>
        {techniqueCount && technique && (
          <p className="detail">
            {category.name} · Technik {session.starts.length} von {techniqueCount}
          </p>
        )}
        <p className="detail">
          {technique &&
            [
              !techniqueCount && `Satz ${set}`,
              directionOf(technique, category) === 'twoSided' && `Seite ${side} von 2`,
              attack && `Partner ${attack.partner} greift ${attack.side === 'right' ? 'rechts' : 'links'} an`,
            ]
              .filter(Boolean)
              .join(' · ')}
        </p>
        {session.order && <p className="detail">{PARTNER_ORDERS[session.order]}</p>}
      </div>
      <div className="controls">
        <button className="primary" onClick={() => (paused ? session.resume() : session.pause())}>
          {paused ? 'Weiter' : 'Pause'}
        </button>
        <button disabled={!technique && phase !== 'break'} onClick={() => session.skip()}>
          Nächste Technik
        </button>
        <button onClick={() => session.stop()}>Beenden</button>
      </div>
    </main>
  )
}
