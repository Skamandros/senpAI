import react from '@vitejs/plugin-react'
import { defineConfig, type Plugin } from 'vite'

/** Only in the production build, because the dev server needs inline scripts. */
const contentSecurityPolicy: Plugin = {
  name: 'content-security-policy',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      injectTo: 'head-prepend',
      attrs: {
        'http-equiv': 'Content-Security-Policy',
        content:
          "default-src 'self'; connect-src 'self' https://api.github.com; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' data: blob:; object-src 'none'; base-uri 'none'; form-action 'none'",
      },
    },
  ],
}

export default defineConfig({
  base: './', // works under https://<user>.github.io/<repo>/ as well as at a domain root
  plugins: [react(), contentSecurityPolicy],
})
