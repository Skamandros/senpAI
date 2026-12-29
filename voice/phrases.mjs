// Prints the Japanese texts that need a recording as JSON.
import { readFileSync } from 'node:fs'
import { runnerImport } from 'vite'

const load = async (file) => (await runnerImport(file, { logLevel: 'error', configFile: false })).module
const { recordingList } = await load('./src/phrases.ts')
const { upgradeCatalog } = await load('./src/model.ts')
console.log(JSON.stringify(recordingList(upgradeCatalog(JSON.parse(readFileSync('public/data/techniques.json', 'utf8'))))))
