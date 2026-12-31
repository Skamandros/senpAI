import { useEffect, useState } from 'react'
import { Admin } from './Admin'
import { catalogProblems, upgradeCatalog, type Catalog } from './model'
import { Requirements } from './Requirements'
import { Training } from './Training'

function useHash(): string {
  const [hash, setHash] = useState(location.hash)
  useEffect(() => {
    const update = () => setHash(location.hash)
    addEventListener('hashchange', update)
    return () => removeEventListener('hashchange', update)
  }, [])
  return hash
}

export function App() {
  const hash = useHash()
  return hash === '#verwalten' ? <Admin /> : <PublicPages showRequirements={hash === '#pruefungsanforderungen'} />
}

function PublicPages({ showRequirements }: { showRequirements: boolean }) {
  const [catalog, setCatalog] = useState<Catalog>()
  const [failed, setFailed] = useState(false)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    setFailed(false)
    fetch('./data/techniques.json', { cache: 'no-cache' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((json) => {
        const data = upgradeCatalog(json)
        if (catalogProblems(data).length > 0) throw new Error('Invalid catalog')
        if (active) setCatalog(data as Catalog)
      })
      .catch(() => active && setFailed(true))
    return () => {
      active = false
    }
  }, [attempt])

  // Both pages are long, and the browser would keep the scroll position of the other one.
  useEffect(() => {
    scrollTo(0, 0)
  }, [showRequirements])

  if (catalog) return showRequirements ? <Requirements catalog={catalog} /> : <Training catalog={catalog} />
  return (
    <main className="page">
      <h1 className="brand">SenpAI</h1>
      {failed ? (
        <>
          <p role="alert">Die Techniken konnten nicht geladen werden. Prüfe deine Internetverbindung.</p>
          <button className="primary" onClick={() => setAttempt(attempt + 1)}>
            Erneut versuchen
          </button>
        </>
      ) : (
        <p>Techniken werden geladen …</p>
      )}
    </main>
  )
}
