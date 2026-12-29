# SenpAI

Helps you with your martial arts practice. Pick a category, a belt and a duration, and SenpAI picks random techniques, announces them and counts the repetitions.

- **Training** (`/`): open to everyone, no login. On a phone, add it to the home screen to use it like an app.
- **Technique management** (`/#verwalten`): techniques, categories and belts. Publishing needs a GitHub token with write access to this repository.

## How it works

SenpAI is a static website without a server of its own. The techniques are in [`public/data/techniques.json`](public/data/techniques.json). The technique management commits that file to `main` through the GitHub API, and the workflow deploys the site again, so changes reach everyone after a minute or two.

The voice is the phone's own (Web Speech API). Technique names are converted to Hiragana for the Japanese voice, and each technique can have its own spelling where that conversion sounds wrong.

## Hosting

In the repository settings under *Pages*, set the source to *GitHub Actions* once. Every push to `main` is then tested and deployed.

## Development

```sh
npm install
npm run dev
npm test
npm run build
```

`src/session.ts` has the training logic, without any browser dependency. A fork's technique management writes to the fork, because the workflow sets `VITE_REPOSITORY`.
