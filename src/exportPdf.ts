import boldUrl from './fonts/DejaVuSansCondensed-Bold.ttf?url'
import regularUrl from './fonts/DejaVuSansCondensed.ttf?url'
import type { Belt, Catalog } from './model'
import type { PaperFormat } from './pdf'

async function loadFont(url: string): Promise<string> {
  const response = await fetch(url)
  if (!response.ok) throw new Error(String(response.status))
  let binary = ''
  for (const byte of new Uint8Array(await response.arrayBuffer())) binary += String.fromCharCode(byte)
  return btoa(binary)
}

async function load() {
  const [pdf, regular, bold] = await Promise.all([import('./pdf'), loadFont(regularUrl), loadFont(boldUrl)])
  return { pdf, fonts: { regular, bold } }
}
let loading: ReturnType<typeof load> | undefined

/** The PDF library is large, so it only loads where it is needed. Call this early: sharing must start soon after the tap. */
export function preparePdf(): ReturnType<typeof load> {
  loading ??= load().catch((e) => {
    loading = undefined // The next attempt loads again.
    throw e
  })
  return loading
}

/** Offers the PDF to the user: phones get the share sheet with printing and saving, computers a download. */
export async function exportRequirements(catalog: Catalog, belt: Belt, onlyNew: boolean, format: PaperFormat): Promise<void> {
  const { pdf, fonts } = await preparePdf()
  const blob = pdf.requirementsPdf(catalog, belt, fonts, { format, onlyNew, date: new Date() }).output('blob')
  const file = new File([blob], pdf.pdfFileName(belt, format), { type: 'application/pdf' })
  // An app on the iPhone's home screen can get stuck on a downloaded file, see https://bugs.webkit.org/show_bug.cgi?id=290847.
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [file] })) {
    try {
      return await navigator.share({ files: [file] })
    } catch (e) {
      if ((e as Error).name === 'AbortError') return // Closed by the user.
    }
  }
  const url = URL.createObjectURL(file)
  const link = Object.assign(document.createElement('a'), { href: url, download: file.name })
  link.click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000)
}
