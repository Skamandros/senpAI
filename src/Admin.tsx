import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react'
import { flushSync } from 'react-dom'
import { GitHubError, loadFromGitHub, LOCAL, NEW_TOKEN_URL, REPOSITORY, saveToGitHub, type StoredCatalog } from './github'
import {
  beltBackground,
  CATEGORY_TYPES,
  countOf,
  catalogProblems,
  directionOf,
  easierOnes,
  DIRECTIONS,
  firstBelt,
  hasDirection,
  hasTargetTime,
  MAX_COUNT,
  MAX_REPEAT,
  moveTechnique,
  orderChances,
  PARTNER_ORDERS,
  possibleBaseCategories,
  possibleBases,
  SECOND_STEPS,
  unlink,
  upgradeCatalog,
  type Belt,
  type Catalog,
  sumOfChances,
  type Category,
  type CategoryType,
  type Direction,
  type PartnerOrder,
  type Technique,
} from './model'
import { useReorder } from './reorder'
import { RequirementsText } from './RequirementsText'
import { toggleLines } from './structuredText'
import { hintPhrase, namePhrase } from './session'
import { appSpeaker as speaker } from './speech'
import { load, store } from './storage'

export function Admin() {
  const [token, setToken] = useState(() => (LOCAL ? 'local' : load<string>('token')))
  const [stored, setStored] = useState<StoredCatalog>()
  const [error, setError] = useState('')

  useEffect(() => {
    if (!token) return
    let active = true
    setError('')
    loadFromGitHub(token)
      .then((result) => {
        if (!active) return
        if (catalogProblems(result.catalog).length > 0) throw new Error('Die Technikliste auf GitHub ist beschädigt.')
        if (!LOCAL) store('token', token)
        setStored(result)
      })
      .catch((e: Error) => {
        if (!active) return
        setError(e instanceof TypeError ? 'GitHub ist nicht erreichbar. Prüfe deine Internetverbindung.' : e.message)
        if (e instanceof GitHubError && e.status === 401) store('token', undefined)
        setToken(undefined)
      })
    return () => {
      active = false
    }
  }, [token])

  const logout = () => {
    store('token', undefined)
    setToken(undefined)
    setStored(undefined)
  }

  return (
    <main className="page wide">
      <header className="top">
        <h1>Techniken verwalten</h1>
        <a href="#">Zum Training</a>
      </header>
      {stored && token ? (
        <Editor stored={stored} token={token} onStored={setStored} onLogout={logout} />
      ) : token ? (
        <p>Techniken werden geladen …</p>
      ) : (
        <Login error={error} onToken={setToken} />
      )}
    </main>
  )
}

function Login({ error, onToken }: { error: string; onToken: (token: string) => void }) {
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault()
    onToken(String(new FormData(e.currentTarget).get('token')).trim())
  }
  return (
    <form className="login" onSubmit={submit}>
      <p>Zum Bearbeiten brauchst du einmalig einen Zugangsschlüssel von GitHub. Fürs Training ist er nicht nötig.</p>
      <ol>
        <li>
          <a href={NEW_TOKEN_URL} target="_blank" rel="noreferrer">
            Schlüssel auf GitHub erstellen
          </a>
        </li>
        <li>Wähle dort unter „Repository access“ nur {REPOSITORY} aus.</li>
        <li>Prüfe, dass „Contents“ auf „Read and write“ steht, erstelle den Schlüssel und füge ihn hier ein.</li>
      </ol>
      <label className="field">
        <span>Zugangsschlüssel</span>
        <input name="token" type="password" autoComplete="off" required placeholder="github_pat_…" />
      </label>
      <p className="hint">Er bleibt in diesem Browser gespeichert. Melde dich auf fremden Geräten danach ab.</p>
      {error && <p role="alert">{error}</p>}
      <button className="primary">Anmelden</button>
    </form>
  )
}

interface EditorProps {
  stored: StoredCatalog
  token: string
  onStored: (stored: StoredCatalog) => void
  onLogout: () => void
}

function Editor({ stored, token, onStored, onLogout }: EditorProps) {
  // An unpublished draft survives closing the browser. It keeps the version it was based on, so publishing
  // it over newer changes fails instead of overwriting them.
  const [draft, setDraftState] = useState<StoredCatalog | undefined>(() => {
    const saved = load<StoredCatalog>('draft')
    return saved && { ...saved, catalog: upgradeCatalog(saved.catalog) as Catalog }
  })
  const [tab, setTab] = useState<'techniques' | 'categories' | 'belts'>('techniques')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState<{ error: boolean; text: string }>()

  const setDraft = (next: StoredCatalog | undefined) => {
    setDraftState(next)
    store('draft', next)
  }
  const { catalog, sha } = draft ?? stored
  const change = (part: Partial<Catalog>) => {
    setMessage(undefined)
    setDraft({ sha, catalog: { ...catalog, ...part } })
  }
  const problems = catalogProblems(catalog)

  const publish = async () => {
    setBusy(true)
    setMessage(undefined)
    try {
      const newSha = await saveToGitHub(token, { sha, catalog })
      onStored({ sha: newSha, catalog })
      setDraft(undefined)
      setMessage({ error: false, text: LOCAL ? 'Nur auf diesem Computer gespeichert, in public/data/techniques.json.' : 'Veröffentlicht. In etwa zwei Minuten sehen es alle im Training.' })
    } catch (e) {
      setMessage({
        error: true,
        text: e instanceof GitHubError ? e.message : 'GitHub ist nicht erreichbar. Dein Entwurf bleibt gespeichert.',
      })
    } finally {
      setBusy(false)
    }
  }

  const discard = async () => {
    setBusy(true)
    try {
      onStored(await loadFromGitHub(token))
      setDraft(undefined)
      setMessage(undefined)
    } catch (e) {
      setMessage({ error: true, text: (e as Error).message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <nav className="tabs">
        {(
          [
            ['techniques', 'Techniken'],
            ['categories', 'Kategorien'],
            ['belts', 'Gürtel'],
          ] as const
        ).map(([id, name]) => (
          <button key={id} aria-pressed={tab === id} onClick={() => setTab(id)}>
            {name}
          </button>
        ))}
        {!LOCAL && (
          <button className="end" onClick={onLogout}>
            Abmelden
          </button>
        )}
      </nav>

      <fieldset disabled={busy} className="editor">
        {tab === 'techniques' && <Techniques catalog={catalog} onChange={(techniques) => change({ techniques })} />}
        {tab === 'categories' && <Categories catalog={catalog} onChange={(categories) => change({ categories })} />}
        {tab === 'belts' && <Belts catalog={catalog} onChange={(belts) => change({ belts })} />}
      </fieldset>

      {(draft || message) && (
        <footer className="publish">
          <div role="status">
            {message ? (
              <p className={message.error ? 'error' : ''}>{message.text}</p>
            ) : problems.length > 0 ? (
              problems.map((p) => (
                <p key={p} className="error">
                  {p}
                </p>
              ))
            ) : (
              <p>Du hast unveröffentlichte Änderungen.</p>
            )}
          </div>
          {draft && (
            <>
              <button disabled={busy} onClick={discard}>
                Verwerfen
              </button>
              <button className="primary" disabled={busy || problems.length > 0} onClick={publish}>
                {busy ? 'Moment …' : LOCAL ? 'Lokal speichern' : 'Veröffentlichen'}
              </button>
            </>
          )}
        </footer>
      )}
    </>
  )
}

function replace<T extends { id: string }>(list: T[], id: string, part: Partial<T>): T[] {
  return list.map((x) => (x.id === id ? { ...x, ...part } : x))
}

function move<T>(list: T[], index: number, by: -1 | 1): T[] {
  const next = [...list]
  ;[next[index], next[index + by]] = [next[index + by], next[index]]
  return next
}

function formatSeconds(s: number): string {
  if (s < 60) return `${s.toLocaleString('de')} s`
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')} min`
}

function Techniques({ catalog, onChange }: { catalog: Catalog; onChange: (t: Technique[]) => void }) {
  const [categoryId, setCategoryId] = useState(catalog.categories[0]?.id ?? '')
  const [openId, setOpenId] = useState<string>()
  const reorder = useReorder((id, to) => onChange(moveTechnique(catalog.techniques, id, to)))
  if (catalog.categories.length === 0 || catalog.belts.length === 0) {
    return <p>Lege zuerst eine Kategorie und einen Gürtel an.</p>
  }

  const rank = new Map(catalog.belts.map((b, i) => [b.id, i]))
  const shown = catalog.techniques
    .filter((t) => t.categoryId === categoryId)
    .sort((a, b) => (rank.get(a.beltId) ?? 0) - (rank.get(b.beltId) ?? 0))

  const add = () => {
    const technique: Technique = {
      id: crypto.randomUUID(),
      name: 'Neue Technik',
      categoryId,
      beltId: catalog.belts[0].id,
      seconds: catalog.categories.find((c) => c.id === categoryId)?.type === 'free' ? 120 : 2,
    }
    onChange([...catalog.techniques, technique])
    setOpenId(technique.id)
  }

  const moveByKey = (e: KeyboardEvent<HTMLElement>, id: string, index: number, count: number) => {
    const to = index + ({ ArrowUp: -1, ArrowDown: 1 }[e.key] ?? 0)
    if (to === index) return
    e.preventDefault()
    if (to < 0 || to >= count) return
    const handle = e.currentTarget
    // The browser takes the focus away from an element that changes its place in the page.
    flushSync(() => onChange(moveTechnique(catalog.techniques, id, to)))
    handle.focus()
  }

  return (
    <>
      <div className="toolbar">
        <label className="field">
          <span>Kategorie</span>
          <select value={categoryId} onChange={(e) => setCategoryId(e.target.value)}>
            {catalog.categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>
        <button onClick={add}>Technik hinzufügen</button>
      </div>
      {shown.length === 0 && <p>In dieser Kategorie gibt es noch keine Technik.</p>}
      {shown.some((t, i) => t.beltId === shown[i + 1]?.beltId) && (
        <p className="hint">Am Griff rechts kannst du Techniken innerhalb ihres Gürtels verschieben.</p>
      )}
      <ul className="items">
        {shown.map((t) => {
          const belt = catalog.belts.find((b) => b.id === t.beltId)
          const open = t.id === openId
          const base = catalog.techniques.find((x) => x.id === t.buildsOn)
          const direction = directionOf(t, catalog.categories.find((c) => c.id === t.categoryId))
          const group = shown.filter((x) => x.beltId === t.beltId).map((x) => x.id)
          return (
            <li key={t.id} data-id={t.id} {...reorder.look(t.id)}>
              <div className="techniquerow">
                <button className="row" aria-expanded={open} onClick={() => setOpenId(open ? undefined : t.id)}>
                  <span className="swatch" style={{ background: belt && beltBackground(belt) }} />
                  <strong>{t.name || 'Ohne Namen'}</strong>
                  <span className="meta">
                    {[belt?.name, formatSeconds(t.seconds), direction !== 'none' && DIRECTIONS[direction], base && `baut auf ${base.name || 'Ohne Namen'} auf`, t.hints && (t.hints.length === 1 ? '1 Tipp' : `${t.hints.length} Tipps`)]
                      .filter(Boolean)
                      .join(' · ')}
                  </span>
                </button>
                {group.length > 1 && (
                  <button
                    className="handle"
                    aria-label={`${t.name || 'Ohne Namen'} verschieben`}
                    title="Ziehen oder Pfeiltasten benutzen"
                    onPointerDown={(e) => reorder.start(e, t.id, group)}
                    onKeyDown={(e) => moveByKey(e, t.id, group.indexOf(t.id), group.length)}
                  >
                    <svg viewBox="0 0 20 14" aria-hidden="true">
                      <path d="M1 2h18M1 7h18M1 12h18" />
                    </svg>
                  </button>
                )}
              </div>
              {open && (
                <TechniqueForm
                  technique={t}
                  catalog={catalog}
                  onChange={(part) =>
                    // Chains stay within a category.
                    onChange(replace(part.categoryId ? unlink(catalog.techniques, t.id) : catalog.techniques, t.id, part))
                  }
                  onDelete={() => onChange(unlink(catalog.techniques, t.id).filter((x) => x.id !== t.id))}
                />
              )}
            </li>
          )
        })}
      </ul>
    </>
  )
}

interface TechniqueFormProps {
  technique: Technique
  catalog: Catalog
  onChange: (part: Partial<Technique>) => void
  onDelete: () => void
}

const TURN_LABELS: Record<Direction, string> = { none: '', twoSided: ' pro Seite', mawate: ' pro Richtung', zenshinKotai: ' pro Richtung' }

/** How the Japanese voice says the name of a technique or category. */
function SpokenField({ item, onChange }: { item: { id: string; name: string; spoken?: string }; onChange: (spoken?: string) => void }) {
  const phrase = namePhrase(item)
  return (
    <div className="field">
      <label htmlFor={`spoken-${item.id}`}>Aussprache in japanischer Schrift (optional)</label>
      <div className="inline">
        <input
          id={`spoken-${item.id}`}
          lang="ja"
          value={item.spoken ?? ''}
          placeholder={namePhrase({ ...item, spoken: undefined }).text}
          onChange={(e) => onChange(e.target.value || undefined)}
        />
        <button
          onClick={() => {
            speaker.unlock()
            void speaker.speak(phrase)
          }}
        >
          Anhören
        </button>
      </div>
      {!speaker.hasRecording(phrase) && (
        <p className="hint">Die richtige Stimme wird beim Veröffentlichen aufgenommen. Bis dahin hörst du die Stimme deines Geräts.</p>
      )}
    </div>
  )
}

function TechniqueForm({ technique: t, catalog, onChange, onDelete }: TechniqueFormProps) {
  // The nearest step, so that a value written directly into the file still has a position.
  const step = SECOND_STEPS.reduce((best, s, i) => (Math.abs(s - t.seconds) < Math.abs(SECOND_STEPS[best] - t.seconds) ? i : best), 0)
  const category = catalog.categories.find((c) => c.id === t.categoryId)
  return (
    <div className="form">
      <label className="field">
        <span>Name</span>
        <input value={t.name} onChange={(e) => onChange({ name: e.target.value })} />
      </label>
      <SpokenField item={t} onChange={(spoken) => onChange({ spoken })} />
      <label className="field">
        <span>Kategorie</span>
        <select value={t.categoryId} onChange={(e) => onChange({ categoryId: e.target.value })}>
          {catalog.categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <label className="field">
        <span>Ab Gürtel</span>
        <select value={t.beltId} onChange={(e) => onChange({ beltId: e.target.value })}>
          {catalog.belts.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </select>
      </label>
      <BaseField technique={t} catalog={catalog} onChange={(buildsOn) => onChange({ buildsOn })} />
      <label className="field">
        <span>
          {category?.type === 'free' ? 'Dauer einer Runde' : 'Mindestdauer einer Wiederholung'} <output>{formatSeconds(t.seconds)}</output>
        </span>
        <input
          type="range"
          min={0}
          max={SECOND_STEPS.length - 1}
          value={step}
          aria-valuetext={formatSeconds(t.seconds)}
          onChange={(e) => onChange({ seconds: SECOND_STEPS[Number(e.target.value)] })}
        />
        {category && hasTargetTime(category) && (
          <small className="hint">
            Ergibt {countOf(category, t)} {countOf(category, t) === 1 ? 'Wiederholung' : 'Wiederholungen'}
            {TURN_LABELS[directionOf(t, category)]}
            {countOf(category, t) === MAX_COUNT
              ? '. Weiter zählt SenpAI nicht, deshalb kann die Technik kürzer dauern als eingestellt.'
              : ` bei Prüfungsgeschwindigkeit, damit die Technik etwa ${category.targetSeconds} Sekunden dauert.`}
          </small>
        )}
      </label>
      {hasDirection(category) && (
        <DirectionField
          label="Seiten und Richtung"
          value={t.direction}
          inherited={directionOf({ ...t, direction: undefined }, category)}
          onChange={(direction) => onChange({ direction })}
        />
      )}
      <HintsField hints={t.hints ?? []} onChange={(hints) => onChange({ hints: hints.length > 0 ? hints : undefined })} />
      <button className="danger" onClick={onDelete}>
        Technik löschen
      </button>
    </div>
  )
}

function HintsField({ hints, onChange }: { hints: string[]; onChange: (hints: string[]) => void }) {
  return (
    <fieldset className="field full">
      <legend>Tipps (optional)</legend>
      <div className="hints">
        {hints.map((hint, i) => {
          const phrase = hintPhrase(hint)
          return (
            <div key={i}>
              <textarea
                aria-label={`Tipp ${i + 1}`}
                rows={2}
                value={hint}
                autoFocus={!hint}
                onChange={(e) => onChange(hints.map((h, j) => (j === i ? e.target.value : h)))}
              />
              <div className="inline">
                <button
                  disabled={!phrase.text}
                  aria-label={`Tipp ${i + 1} anhören`}
                  onClick={() => {
                    speaker.unlock()
                    void speaker.speak(phrase)
                  }}
                >
                  Anhören
                </button>
                <button aria-label={`Tipp ${i + 1} entfernen`} onClick={() => onChange(hints.filter((_, j) => j !== i))}>
                  Entfernen
                </button>
              </div>
            </div>
          )
        })}
        <button onClick={() => onChange([...hints, ''])}>Tipp hinzufügen</button>
      </div>
      <small className="hint">
        Mit „Tipps geben“ sagt die deutsche Stimme vor jedem Satz einen zufälligen Tipp, bei weiteren Sätzen einen anderen.
        {hints.some((h) => h.trim() && !speaker.hasRecording(hintPhrase(h))) &&
          ' Neue Tipps werden beim Veröffentlichen aufgenommen. Bis dahin hörst du die Stimme deines Geräts.'}
      </small>
    </fieldset>
  )
}

function BaseField({ technique: t, catalog, onChange }: { technique: Technique; catalog: Catalog; onChange: (buildsOn?: string) => void }) {
  const options = possibleBases(catalog, t)
  const base = catalog.techniques.find((x) => x.id === t.buildsOn)
  // After a change of belts, the current choice can be invalid. It stays visible, next to the message about it.
  if (base && !options.includes(base)) options.push(base)
  const beltName = (id: string) => catalog.belts.find((b) => b.id === id)?.name
  const replaced = easierOnes(catalog.techniques, t).map((x) => x.name || 'Ohne Namen')
  return (
    <label className="field">
      <span>Baut auf</span>
      <select value={t.buildsOn ?? ''} onChange={(e) => onChange(e.target.value || undefined)}>
        <option value="">Keiner anderen Technik</option>
        {options.map((x) => (
          <option key={x.id} value={x.id}>
            {x.name || 'Ohne Namen'} · {beltName(x.beltId)}
          </option>
        ))}
      </select>
      <small className="hint">
        {replaced.length > 0
          ? `Ab ${beltName(t.beltId)} wird nur noch die schwierigere Technik geübt. Es ${replaced.length === 1 ? 'entfällt' : 'entfallen'}: ${replaced.join('; ')}.`
          : options.length === 0
            ? 'In dieser Kategorie gibt es keine Technik für einen niedrigeren Gürtel.'
            : 'Für schwierigere Varianten: Die einfachere Technik entfällt, sobald der gewählte Gürtel beide enthält.'}
      </small>
    </label>
  )
}

const DIRECTION_HINTS: Record<Direction, string> = {
  none: 'Volle Anzahl einmal.',
  twoSided: 'Volle Anzahl links und rechts.',
  mawate: 'Volle Anzahl vorwärts, wenden, volle Anzahl zurück, wieder wenden.',
  zenshinKotai: 'Volle Anzahl vorwärts, dann volle Anzahl rückwärts, ohne zu wenden.',
}

const TYPE_HINTS: Record<CategoryType, string> = {
  normal: 'Jede Person übt für sich.',
  partner:
    'Beide Partner greifen mit beiden Seiten an. Partner A beginnt rechts. Zu Beginn und am Ende des Trainings grüßen sich die Partner.',
  free: 'Eine Runde ohne Zählen, Seiten- und Partnerwechsel. Zu Beginn und am Ende des Trainings grüßen sich die Partner.',
  kata: 'Vor jeder Kata: Ki o tsuke, Rei, Kamae, Hajime.',
}

const DEFAULT_TARGET_SECONDS = 60
const COUNTING = { fixed: 'Feste Anzahl', time: 'Nach Zeit' }

const ORDER_HINTS: Record<PartnerOrder, string> = {
  sides: 'A rechts, A links, B rechts, B links.',
  partners: 'A rechts, B rechts, A links, B links.',
  alternating: 'A abwechselnd rechts und links, dann B. Es wird bis zur doppelten Anzahl gezählt.',
}

interface SelectFieldProps<T extends string> {
  label: string
  options: Record<T, string>
  hint: string
  value: T
  onChange: (value: T) => void
}

function SelectField<T extends string>({ label, options, hint, value, onChange }: SelectFieldProps<T>) {
  return (
    <label className="field">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value as T)}>
        {(Object.entries(options) as [T, string][]).map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
      <small className="hint">{hint}</small>
    </label>
  )
}

interface DirectionFieldProps {
  label: string
  value: Direction | undefined
  /** Default of the category. If given, it can be chosen as well, and then the value is undefined. */
  inherited?: Direction
  onChange: (direction: Direction | undefined) => void
}

function DirectionField({ label, value, inherited, onChange }: DirectionFieldProps) {
  return (
    <label className="field">
      <span>{label}</span>
      <select value={value ?? ''} onChange={(e) => onChange((e.target.value || undefined) as Direction | undefined)}>
        {inherited && <option value="">Wie Kategorie ({DIRECTIONS[inherited]})</option>}
        {Object.entries(DIRECTIONS).map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </select>
      <small className="hint">{DIRECTION_HINTS[value ?? inherited ?? 'none']}</small>
    </label>
  )
}

function OrderChances({ value, onChange }: { value: Record<PartnerOrder, number>; onChange: (value: Record<PartnerOrder, number>) => void }) {
  const orders = Object.keys(PARTNER_ORDERS) as PartnerOrder[]
  const sum = sumOfChances(value)
  return (
    <fieldset className="field">
      <legend>Wahrscheinlichkeit der Reihenfolgen</legend>
      <small className="hint">Für jedes Training wird eine Reihenfolge ausgelost, die bis zum Ende gilt.</small>
      {orders.map((order) => (
        <div key={order} className="field">
          <NumberField
            label={`${PARTNER_ORDERS[order]} (%)`}
            min={0}
            max={100}
            value={value[order]}
            onChange={(chance) => onChange({ ...value, [order]: chance })}
          />
          <small className="hint">{ORDER_HINTS[order]}</small>
        </div>
      ))}
      {sum !== 100 && <p className="error">Zusammen sind es {sum} %, es müssen 100 % sein.</p>}
    </fieldset>
  )
}

function NumberField(props: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  return (
    <label className="field">
      <span>{props.label}</span>
      <input
        type="number"
        inputMode="numeric"
        min={props.min}
        max={props.max}
        value={props.value || (props.min === 0 ? 0 : '')}
        onChange={(e) => props.onChange(Number(e.target.value))}
      />
    </label>
  )
}

/** Tells categories apart in the closed rows of the list. Short, so that the rows stay low on a phone. */
function categorySummary(c: Category, techniqueCount: number, base?: Category): string {
  const counts = c.type !== 'kata' && c.type !== 'free'
  return [
    CATEGORY_TYPES[c.type ?? 'normal'],
    hasTargetTime(c) ? formatSeconds(c.targetSeconds!) : counts && `${c.repetitions} ×`,
    `${techniqueCount} ${techniqueCount === 1 ? 'Technik' : 'Techniken'}`,
    base !== undefined && `baut auf ${base.name || 'Ohne Namen'} auf`,
  ]
    .filter((part) => part !== false)
    .map((part) => part.replaceAll(' ', '\u00a0')) // Lines break only between the parts.
    .join(' · ')
}

function BaseCategoryField({ category: c, catalog, onChange }: { category: Category; catalog: Catalog; onChange: (buildsOn?: string) => void }) {
  const options = possibleBaseCategories(catalog.categories, c)
  const replaced = easierOnes(catalog.categories, c).map((x) => x.name || 'Ohne Namen')
  const belt = firstBelt(catalog, c.id)
  return (
    <label className="field">
      <span>Baut auf</span>
      <select value={c.buildsOn ?? ''} onChange={(e) => onChange(e.target.value || undefined)}>
        <option value="">Keiner anderen Kategorie</option>
        {options.map((x) => (
          <option key={x.id} value={x.id}>
            {x.name || 'Ohne Namen'}
          </option>
        ))}
      </select>
      <small className="hint">
        {replaced.length === 0
          ? 'Die einfachere Kategorie entfällt in Prüfungen, sobald der gewählte Gürtel eine Technik aus dieser Kategorie enthält.'
          : `${belt ? `Ab ${belt.name}` : 'Sobald diese Kategorie eine Technik hat,'} ${replaced.length === 1 ? 'entfällt' : 'entfallen'} im Prüfungsprogramm und in den Prüfungsanforderungen: ${replaced.join('; ')}. Einzeln trainieren geht weiterhin.`}
      </small>
    </label>
  )
}

function Categories({ catalog, onChange }: { catalog: Catalog; onChange: (c: Category[]) => void }) {
  const [openId, setOpenId] = useState<string>()
  const { categories, techniques } = catalog
  const add = () => {
    const category: Category = { id: crypto.randomUUID(), name: 'Neue Kategorie', repetitions: 10, repeatProbability: 0.3, pauseSeconds: 3 }
    onChange([...categories, category])
    setOpenId(category.id)
  }
  return (
    <>
      <p>In dieser Reihenfolge stehen die Kategorien zur Auswahl. Tippe auf eine Kategorie, um sie zu bearbeiten.</p>
      <ol className="items">
        {categories.map((c, i) => {
          const change = (part: Partial<Category>) => onChange(replace(categories, c.id, part))
          const techniqueCount = techniques.filter((t) => t.categoryId === c.id).length
          const used = techniqueCount > 0
          const open = c.id === openId
          const name = c.name || 'Ohne Namen'
          return (
            <li key={c.id}>
              <div className="categoryrow">
                <button className="expand" aria-expanded={open} onClick={() => setOpenId(open ? undefined : c.id)}>
                  <strong>{name}</strong>
                  <span className="meta">{categorySummary(c, techniqueCount, categories.find((x) => x.id === c.buildsOn))}</span>
                </button>
                <button aria-label={`${name} nach oben`} disabled={i === 0} onClick={() => onChange(move(categories, i, -1))}>
                  ↑
                </button>
                <button aria-label={`${name} nach unten`} disabled={i === categories.length - 1} onClick={() => onChange(move(categories, i, 1))}>
                  ↓
                </button>
              </div>
              {open && (
                <div className="form">
                  <label className="field">
                    <span>Name</span>
                    <input value={c.name} onChange={(e) => change({ name: e.target.value })} />
                  </label>
                  <SpokenField item={c} onChange={(spoken) => change({ spoken })} />
                  <SelectField
                    label="Art"
                    options={CATEGORY_TYPES}
                    hint={TYPE_HINTS[c.type ?? 'normal']}
                    value={c.type ?? 'normal'}
                    onChange={(type) => change({ type })}
                  />
                  <BaseCategoryField category={c} catalog={catalog} onChange={(buildsOn) => change({ buildsOn })} />
                  {c.type === 'partner' && (
                    <OrderChances value={orderChances(c)} onChange={(orderChances) => change({ orderChances })} />
                  )}
                  {hasDirection(c) && (
                    <SelectField
                      label="Wiederholungen"
                      options={COUNTING}
                      hint={c.targetSeconds === undefined ? 'Jede Technik gleich oft.' : 'Jede Technik ungefähr gleich lange, egal wie lange eine Wiederholung dauert. Beide Seiten zählen zusammen. Bei langsamerem Tempo sind es weniger Wiederholungen.'}
                      value={c.targetSeconds === undefined ? 'fixed' : 'time'}
                      onChange={(counting) => change({ targetSeconds: counting === 'time' ? DEFAULT_TARGET_SECONDS : undefined })}
                    />
                  )}
                  {hasTargetTime(c) && (
                    <NumberField
                      label="Zeit pro Technik in Sekunden"
                      min={5}
                      max={600}
                      value={c.targetSeconds!}
                      onChange={(targetSeconds) => change({ targetSeconds })}
                    />
                  )}
                  {c.type !== 'kata' && c.type !== 'free' && !hasTargetTime(c) && (
                    <NumberField
                      label={c.type === 'partner' ? 'Angriffe pro Seite und Partner' : 'Anzahl (1 = ohne Zählen)'}
                      min={1}
                      max={99}
                      value={c.repetitions}
                      onChange={(repetitions) => change({ repetitions })}
                    />
                  )}
                  <NumberField
                    label="Sekunden zum Bereitmachen"
                    min={0}
                    max={60}
                    value={c.pauseSeconds}
                    onChange={(pauseSeconds) => change({ pauseSeconds })}
                  />
                  <label className="field">
                    <span>
                      Chance auf einen weiteren Satz <output>{Math.round(c.repeatProbability * 100)} %</output>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={MAX_REPEAT * 100}
                      step={5}
                      value={Math.round(c.repeatProbability * 100)}
                      onChange={(e) => change({ repeatProbability: Number(e.target.value) / 100 })}
                    />
                  </label>
                  {hasDirection(c) && (
                    <DirectionField
                      label="Standard für Seiten und Richtung"
                      value={c.defaultDirection ?? 'none'}
                      onChange={(defaultDirection) => change({ defaultDirection })}
                    />
                  )}
                  <button className="danger" disabled={used} onClick={() => onChange(unlink(categories, c.id).filter((x) => x.id !== c.id))}>
                    {used ? 'Löschen erst ohne Techniken möglich' : 'Kategorie löschen'}
                  </button>
                </div>
              )}
            </li>
          )
        })}
      </ol>
      <button onClick={add}>Kategorie hinzufügen</button>
    </>
  )
}

const LINE_BUTTONS = { heading: 'Überschrift', item: 'Listenpunkt', new: 'Neu' }

function RequirementsField({ beltId, value, onChange }: { beltId: string; value: string; onChange: (value: string) => void }) {
  const area = useRef<HTMLTextAreaElement>(null)
  const id = `requirements-${beltId}`
  const toggle = (change: keyof typeof LINE_BUTTONS) => {
    const { selectionStart, selectionEnd } = area.current!
    const result = toggleLines(value, selectionStart, selectionEnd, change)
    // The selection can only be set once the new text is in the field.
    flushSync(() => onChange(result.text))
    area.current!.focus()
    area.current!.setSelectionRange(selectionStart === selectionEnd ? result.to : result.from, result.to)
  }
  return (
    <div className="field full">
      <label htmlFor={id}>Weitere Anforderungen (optional)</label>
      <div className="linebuttons">
        {(Object.entries(LINE_BUTTONS) as [keyof typeof LINE_BUTTONS, string][]).map(([change, name]) => (
          // Without preventDefault, the phone's keyboard would close and open again.
          <button key={change} onPointerDown={(e) => e.preventDefault()} onClick={() => toggle(change)}>
            {name}
          </button>
        ))}
      </div>
      <textarea
        ref={area}
        id={id}
        rows={8}
        value={value}
        placeholder={'# Theorie\n- Begrüßung\n- Vokabeln (neu)'}
        onChange={(e) => onChange(e.target.value)}
      />
      <small className="hint">
        Die Knöpfe ändern die Zeile mit dem Cursor oder alle markierten Zeilen. Du kannst auch tippen: „# “ für eine Überschrift, „- “ für einen
        Listenpunkt, „(neu)“ am Ende für neu. Der Text erscheint nur bei diesem Gürtel.
      </small>
      {value.trim() && (
        <>
          <span>Vorschau</span>
          <div className="preview">
            <RequirementsText text={value} />
          </div>
        </>
      )}
    </div>
  )
}

/** Tells in the closed row what is set for the exam. */
function beltSummary(b: Belt, techniqueCount: number): string {
  return [
    `${techniqueCount} ${techniqueCount === 1 ? 'Technik' : 'Techniken'}`,
    b.noExam ? 'keine Prüfung' : b.requirements?.trim() && 'weitere Anforderungen',
  ]
    .filter(Boolean)
    .join(' · ')
}

function Belts({ catalog, onChange }: { catalog: Catalog; onChange: (b: Belt[]) => void }) {
  const [openId, setOpenId] = useState<string>()
  const { belts, techniques } = catalog
  const add = () => {
    const belt: Belt = { id: crypto.randomUUID(), name: 'Neuer Gürtel', color: '#ffffff' }
    onChange([...belts, belt])
    setOpenId(belt.id)
  }
  return (
    <>
      <p>Die Reihenfolge geht vom niedrigsten zum höchsten Rang. Tippe auf einen Gürtel, um ihn zu bearbeiten.</p>
      <ol className="items">
        {belts.map((b, i) => {
          const change = (part: Partial<Belt>) => onChange(replace(belts, b.id, part))
          const techniqueCount = techniques.filter((t) => t.beltId === b.id).length
          const used = techniqueCount > 0
          const open = b.id === openId
          const name = b.name || 'Ohne Namen'
          return (
            <li key={b.id}>
              <div className="categoryrow">
                <button className="row" aria-expanded={open} onClick={() => setOpenId(open ? undefined : b.id)}>
                  <span className="swatch" style={{ background: beltBackground(b) }} />
                  <strong>{name}</strong>
                  <span className="meta">{beltSummary(b, techniqueCount)}</span>
                </button>
                <button aria-label={`${name} nach oben`} disabled={i === 0} onClick={() => onChange(move(belts, i, -1))}>
                  ↑
                </button>
                <button aria-label={`${name} nach unten`} disabled={i === belts.length - 1} onClick={() => onChange(move(belts, i, 1))}>
                  ↓
                </button>
              </div>
              {open && (
                <div className="form">
                  <label className="field">
                    <span>Name</span>
                    <input value={b.name} onChange={(e) => change({ name: e.target.value })} />
                  </label>
                  <div className="field">
                    <span>Farbe</span>
                    <div className="inline">
                      <input type="color" aria-label={`Farbe von ${name}`} value={b.color} onChange={(e) => change({ color: e.target.value })} />
                      {b.color2 !== undefined && (
                        <input type="color" aria-label={`Zweite Farbe von ${name}`} value={b.color2} onChange={(e) => change({ color2: e.target.value })} />
                      )}
                      <button onClick={() => change({ color2: b.color2 === undefined ? (b.color === '#ffffff' ? '#f5cf2e' : '#ffffff') : undefined })}>
                        {b.color2 === undefined ? 'Zweifarbig' : 'Einfarbig'}
                      </button>
                    </div>
                  </div>
                  {!b.noExam && (
                    <RequirementsField beltId={b.id} value={b.requirements ?? ''} onChange={(requirements) => change({ requirements: requirements || undefined })} />
                  )}
                  <label className="check full">
                    <input type="checkbox" checked={!b.noExam} onChange={(e) => change({ noExam: e.target.checked ? undefined : true })} />
                    <span>In den Prüfungsanforderungen anzeigen</span>
                  </label>
                  <button className="danger" disabled={used} onClick={() => onChange(belts.filter((x) => x.id !== b.id))}>
                    {used ? 'Löschen erst ohne Techniken möglich' : 'Gürtel löschen'}
                  </button>
                </div>
              )}
            </li>
          )
        })}
      </ol>
      <button onClick={add}>Gürtel hinzufügen</button>
    </>
  )
}
