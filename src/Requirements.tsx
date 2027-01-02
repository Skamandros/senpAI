import { useEffect, useState } from 'react'
import { BeltPicker } from './BeltPicker'
import { exportRequirements, preparePdf } from './exportPdf'
import type { PaperFormat } from './pdf'
import { beltBackground, type Belt, type Catalog, type Category, type Technique } from './model'
import { examRequirements } from './examRequirements'
import { RequirementsText } from './RequirementsText'
import { load } from './storage'

export function Requirements({ catalog }: { catalog: Catalog }) {
  const belts = catalog.belts.filter((b) => !b.noExam)
  // Starts with the belt that was last chosen for training.
  const [beltId, setBeltId] = useState(() => load<{ beltId?: string }>('setup')?.beltId)
  const [onlyNew, setOnlyNew] = useState(false)
  const belt = belts.find((b) => b.id === beltId) ?? belts[0]

  const requirements = belt ? examRequirements(catalog, belt.id) : []
  const shown = onlyNew ? requirements.filter((r) => r.fresh.length > 0) : requirements
  const freshCount = requirements.reduce((sum, r) => sum + r.fresh.length, 0)
  const earlierCount = requirements.reduce((sum, r) => sum + r.earlier.length, 0)

  return (
    <main className="page">
      <header className="top">
        <h1>Prüfungsanforderungen</h1>
        <a href="#">Zum Training</a>
      </header>
      {!belt ? (
        <p>Es sind noch keine Gürtel mit Prüfung angelegt.</p>
      ) : (
        <>
          <fieldset>
            <legend>Gürtel</legend>
            <BeltPicker belts={belts} value={belt.id} onChange={setBeltId} />
            <p aria-live="polite">
              <strong>{belt.name}</strong>
              <br />
              <span className="hint">
                {freshCount === 1 ? '1 neue Technik' : `${freshCount} neue Techniken`}
                {earlierCount > 0 && `, ${earlierCount} aus früheren Gürteln`}
              </span>
            </p>
          </fieldset>

          <PdfButtons catalog={catalog} belt={belt} onlyNew={onlyNew && earlierCount > 0} />

          {earlierCount > 0 && (
            <fieldset>
              <legend>Techniken</legend>
              <div className="choices">
                {[false, true].map((o) => (
                  <label key={String(o)} className="choice">
                    <input type="radio" name="only-new" checked={o === onlyNew} onChange={() => setOnlyNew(o)} />
                    <span>{o ? 'Nur neue' : 'Alle'}</span>
                  </label>
                ))}
              </div>
            </fieldset>
          )}

          {shown.map(({ category, isNew, fresh, earlier }) => (
            <section key={category.id}>
              <h2>
                {category.name} {isNew && <span className="badge">Neue Kategorie</span>}
              </h2>
              {isNew && <ReplacedCategory category={category} catalog={catalog} />}
              <ul className="required">
                {fresh.map((t) => (
                  <Row key={t.id} technique={t} catalog={catalog} isNew />
                ))}
                {!onlyNew && earlier.map((t) => <Row key={t.id} technique={t} catalog={catalog} />)}
              </ul>
            </section>
          ))}
          {shown.length === 0 && <p>{onlyNew ? 'Für diesen Gürtel gibt es keine neuen Techniken.' : 'Für diesen Gürtel sind noch keine Techniken angelegt.'}</p>}

          {belt.requirements?.trim() && (
            <section>
              <h2>Weitere Anforderungen</h2>
              <RequirementsText text={belt.requirements} />
            </section>
          )}
        </>
      )}
    </main>
  )
}

function PdfButtons({ catalog, belt, onlyNew }: { catalog: Catalog; belt: Belt; onlyNew: boolean }) {
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle')
  useEffect(() => {
    preparePdf().catch(() => {}) // The buttons try again.
  }, [])
  const create = (format: PaperFormat) => {
    setState('busy')
    exportRequirements(catalog, belt, onlyNew, format).then(
      () => setState('idle'),
      () => setState('failed'),
    )
  }
  return (
    <div className="voice">
      <span id="pdf-label">{onlyNew ? 'PDF zum Drucken (nur neue)' : 'PDF zum Drucken'}</span>
      <div className="paper" role="group" aria-labelledby="pdf-label">
        {(['a4', 'a5'] as const).map((format) => (
          <button key={format} disabled={state === 'busy'} onClick={() => create(format)}>
            {format.toUpperCase()}
          </button>
        ))}
      </div>
      {state === 'failed' && <p role="alert">Das PDF konnte nicht erstellt werden. Prüfe deine Internetverbindung.</p>}
    </div>
  )
}

function ReplacedCategory({ category, catalog }: { category: Category; catalog: Catalog }) {
  const base = catalog.categories.find((c) => c.id === category.buildsOn)
  return base && <p className="hint">Ersetzt {base.name}.</p>
}

function Row({ technique: t, catalog, isNew }: { technique: Technique; catalog: Catalog; isNew?: boolean }) {
  const belt = catalog.belts.find((b) => b.id === t.beltId)
  const base = isNew && catalog.techniques.find((x) => x.id === t.buildsOn)
  return (
    <li className={isNew ? 'new' : undefined}>
      <span className="swatch" role="img" aria-label={belt?.name} title={belt?.name} style={{ background: belt && beltBackground(belt) }} />
      <span>
        {t.name}
        {base && <small className="hint">baut auf {base.name} auf</small>}
      </span>
      {isNew && <span className="badge">Neu</span>}
    </li>
  )
}
