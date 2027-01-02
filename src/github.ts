import { upgradeCatalog, type Catalog } from './model'

export const REPOSITORY: string = import.meta.env.VITE_REPOSITORY || 'Skamandros/senpAI'
const BRANCH = 'main'
/** On the development server, the technique management edits the file in the working copy instead, see vite.config.ts. */
export const LOCAL = import.meta.env.DEV
const LOCAL_FILE = './data/techniques.json'
const FILE = `https://api.github.com/repos/${REPOSITORY}/contents/public/data/techniques.json`

export const NEW_TOKEN_URL = `https://github.com/settings/personal-access-tokens/new?${new URLSearchParams({
  name: 'SenpAI Technikverwaltung',
  target_name: REPOSITORY.split('/')[0],
  expires_in: '366',
  contents: 'write',
})}`

export interface StoredCatalog {
  /** Version of the file on GitHub that `catalog` is based on. */
  sha: string
  catalog: Catalog
}

export class GitHubError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message)
  }
}

async function request(token: string, url: string, init: RequestInit = {}): Promise<any> {
  const response = await fetch(url, {
    ...init,
    cache: 'no-store',
    headers: { Accept: 'application/vnd.github+json', Authorization: `Bearer ${token}` },
  })
  if (response.ok) return response.json()
  const message =
    {
      401: 'Der Schlüssel ist ungültig oder abgelaufen.',
      403: 'Der Schlüssel darf dieses Repository nicht ändern. Er braucht die Berechtigung „Contents: Read and write“.',
      404: 'Die Technikliste wurde nicht gefunden. Prüfe, ob der Schlüssel für dieses Repository gilt.',
      409: 'Die Technikliste wurde inzwischen an anderer Stelle geändert. Verwirf deinen Entwurf, um den neuen Stand zu laden.',
    }[response.status] ?? `GitHub antwortet mit Fehler ${response.status}.`
  throw new GitHubError(response.status, message)
}

export function encodeBase64(text: string): string {
  let binary = ''
  for (const byte of new TextEncoder().encode(text)) binary += String.fromCharCode(byte)
  return btoa(binary)
}

export function decodeBase64(base64: string): string {
  return new TextDecoder().decode(Uint8Array.from(atob(base64.replace(/\s/g, '')), (c) => c.charCodeAt(0)))
}

/** Reads from GitHub instead of the website, which lags behind by the time of a deployment. */
export async function loadFromGitHub(token: string): Promise<StoredCatalog> {
  if (LOCAL) {
    const response = await fetch(LOCAL_FILE, { cache: 'no-store' })
    return { sha: 'local', catalog: upgradeCatalog(await response.json()) as Catalog }
  }
  const file = await request(token, `${FILE}?ref=${BRANCH}`)
  return { sha: file.sha, catalog: upgradeCatalog(JSON.parse(decodeBase64(file.content))) as Catalog }
}

/** Commits the catalog, which triggers a deployment. Returns the new version of the file. */
export async function saveToGitHub(token: string, { sha, catalog }: StoredCatalog): Promise<string> {
  if (LOCAL) {
    const response = await fetch(LOCAL_FILE, { method: 'PUT', body: JSON.stringify(catalog, null, 2) + '\n' })
    if (!response.ok) throw new GitHubError(response.status, 'Die Datei konnte nicht gespeichert werden.')
    return sha
  }
  const result = await request(token, FILE, {
    method: 'PUT',
    body: JSON.stringify({
      message: 'Update techniques',
      branch: BRANCH,
      sha,
      content: encodeBase64(JSON.stringify(catalog, null, 2) + '\n'),
    }),
  })
  return result.content.sha
}
