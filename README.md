# SenpAI

Helps you with your martial arts practice. Pick a category, a belt and a duration, and SenpAI picks random techniques, announces them and counts the repetitions.

- **Training** (`/`): open to everyone, no login. On a phone, add it to the home screen to use it like an app.
- **Exam requirements** (`/#pruefungsanforderungen`): what an exam for each belt asks for, open to everyone.
- **Technique management** (`/#verwalten`): techniques, categories and belts. Publishing needs a GitHub token with write access to this repository.

## How it works

SenpAI is a static website without a server of its own. The techniques are in [`public/data/techniques.json`](public/data/techniques.json). The technique management commits that file to `main` through the GitHub API, and the workflow deploys the site again, so changes reach everyone after a minute or two.

All phrases are recorded, so they sound the same and equally loud on every phone. Every deployment records the Japanese ones with [VOICEVOX](https://voicevox.hiroshiba.jp/). Technique names are converted to Hiragana for that, and each technique can have its own spelling where the conversion is wrong. `voice/reading.py` decides on long vowels and accents, `voice/loudness.py` on the volume. German is spoken by the free Thorsten voice with [Piper](https://github.com/OHF-Voice/piper1-gpl): the few fixed sentences are in `voice/german`, and hints are recorded with every deployment. If a recording is missing, the phone's own voice speaks (Web Speech API).

Voice credit: VOICEVOX:玄野武宏. The [terms](https://github.com/VOICEVOX/voicevox_vvm) require this credit wherever the recordings are used.

### Hints

A technique can have any number of hints in German. With "Tipps geben", a training speaks a random one after the announcement and a different one before each further set, until none is left. Their recordings are only loaded for a training that uses them.

### Exam program

Instead of one category, a training can go through all of them ("Prüfungsprogramm"). It has every technique that is new for the chosen belt, and a random share of those from earlier belts, each once. With an odd number of people, partner exercises are left out. The app plays the program through on a simulated clock (`planSchedule`) to show how long it takes.

### Exam requirements

For each belt, the page lists all techniques up to that belt by category and highlights techniques and categories that are new. Requirements besides the techniques, such as theory or fitness, are text per belt, entered in the technique management. Lines can start with `# ` for a subheading or `- ` for a list item, and `(neu)` at the end marks either as new for the belt. They apply to that belt only. An entry that only groups techniques can be left out of the page.

The page also creates a compact black-and-white PDF for printing on A4 or A5. The text has the same size on both, so long requirements take more pages on A5. A wider margin leaves space for punched holes, on the left of odd pages and on the right of even ones, for printing on both sides (`src/pdf.ts`, with [jsPDF](https://github.com/parallax/jsPDF)). It has its own font, a subset of DejaVu Sans Condensed for European languages, because the fonts built into PDF lack letters like "ū". Japanese script does not appear in it.

### Techniques that build on each other

A technique can build on an easier one of the same category and a lower belt, for example the same punch in a more difficult stance. If the chosen belt includes both, only the harder one is practised, in every kind of training. The exam requirements list only that one, too. Chains are possible.

A whole category can build on another one, too, for example Jiyu Kumite on Kumite Waza. From the first belt with a technique in the harder category, the easier one drops out of the exam program and the exam requirements. It can still be trained as a single category.

### Order of techniques

Within a category, techniques are sorted by belt. Those of the same belt can be dragged into any order in the technique management. The exam program follows this order, while training a single category draws techniques at random.

### Category types

- **Einzelübung**: everyone practises alone. Techniques can have two sides, a Mawate or a Zenshin-Kotai. The number of repetitions is fixed, or it follows from a target time per technique, so that short and long exercises take about equally long at any speed.
- **Festgelegte Partnerübung**: both partners attack with both sides. Each session draws one of three orders of attack, announces it at the start and keeps it. The technique management sets how likely each order is.
- **Freie Partnerübung**: one round for the duration of the technique, without counting or changes. The training speed does not apply.
- **Kata**: "Ki o tsuke", "Rei", "Kamae" and "Hajime" come before each Kata.

Categories with a partner start with "Ki o tsuke", "Otagai ni rei", "Kamae" and end with "Ki o tsuke", "Otagai ni rei".

## Hosting

In the repository settings under *Pages*, set the source to *GitHub Actions* once. Every push to `main` is then tested and deployed.

## Development

```sh
npm install
npm run dev
npm test
npm run build

# optional, Linux only: record the voices
pip install -r voice/requirements.txt
npm run voice
```

On the development server, the technique management needs no token. It saves to `public/data/techniques.json` in the working copy, so the live site stays as it is. To undo such changes, run `git restore public/data/techniques.json`; to keep them, commit the file. Without own recordings, the development server plays those of the live site, and the voice of the device speaks what they lack, such as new hints.

`src/session.ts` has the training logic, without any browser dependency. A fork's technique management writes to the fork, because the workflow sets `VITE_REPOSITORY`.
