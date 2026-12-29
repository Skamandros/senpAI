/** JSON in localStorage. Storage can be blocked or full, and the app must work without it. */
export function load<T>(key: string): T | undefined {
  try {
    const text = localStorage.getItem(`senpai.${key}`)
    return text === null ? undefined : JSON.parse(text)
  } catch {
    return undefined
  }
}

export function store(key: string, value: unknown): void {
  try {
    if (value === undefined) localStorage.removeItem(`senpai.${key}`)
    else localStorage.setItem(`senpai.${key}`, JSON.stringify(value))
  } catch {
    // Nothing to do: the value is only a convenience.
  }
}
