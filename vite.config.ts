import { existsSync } from 'node:fs'
import { writeFile } from 'node:fs/promises'
import { text } from 'node:stream/consumers'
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

/** Lets the technique management save to the working copy, so that trying something out never changes the live site. */
const localTechniques: Plugin = {
  name: 'local-techniques',
  apply: 'serve',
  configureServer(server) {
    server.middlewares.use('/data/techniques.json', (request, response, next) => {
      if (request.method !== 'PUT') return next()
      text(request)
        .then((json) => writeFile('public/data/techniques.json', json))
        .then(() => response.end(), next)
    })
  },
}

export default defineConfig({
  base: './', // works under https://<user>.github.io/<repo>/ as well as at a domain root
  plugins: [react(), contentSecurityPolicy, localTechniques],
  server: {
    // Recording needs Linux. Without own recordings, the development server uses those of the live site.
    proxy: existsSync('public/voice/index.json')
      ? undefined
      : { '/voice': { target: 'https://skamandros.github.io', changeOrigin: true, rewrite: (path) => `/senpAI${path}` } },
  },
})
