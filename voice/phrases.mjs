// Prints every Japanese text that needs a recording, as a JSON list.
import { readFileSync } from 'node:fs'
import { runnerImport } from 'vite'

const { module } = await runnerImport('./src/phrases.ts', { logLevel: 'error', configFile: false })
console.log(JSON.stringify(module.japanesePhrases(JSON.parse(readFileSync('public/data/techniques.json', 'utf8')))))
