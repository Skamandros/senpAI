"""Records every phrase of the app, the Japanese ones with VOICEVOX and the hints with Piper. Run it with `npm run voice`.

Reads the texts as JSON from stdin and writes audio files and an index to public/voice.
"""

import hashlib
import io
import json
import sys
import tarfile
import urllib.request
import wave
from pathlib import Path

import lameenc
import numpy as np
from piper_tts import PiperVoice
from voicevox_core.blocking import Onnxruntime, OpenJtalk, Synthesizer, VoiceModelFile

from loudness import level
from reading import is_kana, reading

STYLE_ID = 11  # Kurono Takehiro. The app has to show the credit "VOICEVOX:玄野武宏".
FAST_SECONDS = 0.4
MAX_SPEED = 1.8
GITHUB = "https://github.com"
THORSTEN = "https://huggingface.co/rhasspy/piper-voices/resolve/8d2c956a41f53fda9e69322732b123196795ab29/de/de_DE/thorsten/high/de_DE-thorsten-high"
FILES = {
    "model.vvm": (f"{GITHUB}/VOICEVOX/voicevox_vvm/releases/download/0.17.1/4.vvm", "716d2900f6b93ba22119af0e236c32fdbf6fea81c519b5d4830afcb2db349522"),
    "onnxruntime.tgz": (
        f"{GITHUB}/VOICEVOX/onnxruntime-builder/releases/download/voicevox_onnxruntime-1.17.3/voicevox_onnxruntime-linux-x64-1.17.3.tgz",
        "72b5287fdd48dc833a9929f6e9e3826e793b54ce1202181be93f63823a222f58",
    ),
    "dictionary.tgz": (
        f"{GITHUB}/r9y9/open_jtalk/releases/download/v1.11.1/open_jtalk_dic_utf_8-1.11.tar.gz",
        "fe6ba0e43542cef98339abdffd903e062008ea170b04e7e2a35da805902f382a",
    ),
    "thorsten.onnx": (f"{THORSTEN}.onnx", "9df1c43c61149ef9b39e618e2b861fbe41e1fcea9390b2dac62e8761573ea4f1"),
    "thorsten.onnx.json": (f"{THORSTEN}.onnx.json", "6de734444e4c3f9e33b7ebe2746dbc19b71e85f613e79c65acf623200b99a76a"),
}
ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "node_modules" / ".cache" / "voice"
OUTPUT = ROOT / "public" / "voice"
# The app only loads hints when a training needs them, so it has to tell them apart by their folder.
HINTS = OUTPUT / "hints"
# Recordings of hints by their text. Recording one takes a second or more, and most stay the same between deployments.
HINT_CACHE = ROOT / "node_modules" / ".cache" / "hints"
SENTENCE_PAUSE = 0.25
# These few sentences never change, so their recordings are in the repository. They were made with Piper and
# its voice "de_DE-thorsten-high", which is based on the Thorsten-Voice dataset (CC0).
GERMAN = ROOT / "voice" / "german"
GERMAN_FILES = {
    "Das Training beginnt.": "start.wav",
    "Das Training ist beendet.": "end.wav",
    "Partner A greift erst rechts an, dann links. Danach greift Partner B an.": "order-sides.wav",
    "Erst greifen beide Partner nacheinander rechts an, dann beide links.": "order-partners.wav",
    "Partner A wechselt nach jedem Angriff die Seite. Danach greift Partner B an.": "order-alternating.wav",
    "Partnerwechsel.": "partner.wav",
    "Ich zähle für dich.": "test.wav",
}


def download(name: str) -> Path:
    url, sha256 = FILES[name]
    path = CACHE / name
    if not path.exists() or hashlib.sha256(path.read_bytes()).hexdigest() != sha256:
        CACHE.mkdir(parents=True, exist_ok=True)
        with urllib.request.urlopen(url, timeout=120) as response:
            data = response.read()
        if hashlib.sha256(data).hexdigest() != sha256:
            raise RuntimeError(f"Unexpected content: {url}")
        path.write_bytes(data)
    return path


def unpack(name: str) -> Path:
    archive = download(name)
    target = archive.with_suffix("")
    if not target.exists():
        with tarfile.open(archive) as tar:
            tar.extractall(target, filter="data")
    return target


def synthesizer() -> Synthesizer:
    library = next(unpack("onnxruntime.tgz").rglob("libvoicevox_onnxruntime.so.*"))
    dictionary = next(unpack("dictionary.tgz").rglob("sys.dic")).parent
    result = Synthesizer(Onnxruntime.load_once(filename=str(library)), OpenJtalk(str(dictionary)))
    with VoiceModelFile.open(str(download("model.vvm"))) as model:
        result.load_voice_model(model)
    return result


def synthesize(voice: Synthesizer, text: str, speed: float = 1.0) -> tuple[np.ndarray, int]:
    if is_kana(text):
        query = voice.create_audio_query_from_kana(reading(text), STYLE_ID)
    else:
        query = voice.create_audio_query(text, STYLE_ID)  # Kanji: let the dictionary find the reading
    query.speed_scale = speed
    query.pre_phoneme_length = 0.02  # so that counting stays on the beat
    query.post_phoneme_length = 0.08
    wav = voice.synthesis(query, STYLE_ID)
    return np.frombuffer(wav[44:], dtype=np.int16) / 32768, query.output_sampling_rate


def to_pcm(samples: np.ndarray, rate: int) -> bytes:
    return (level(samples, rate) * 32767).astype(np.int16).tobytes()


def to_mp3(samples: np.ndarray, rate: int) -> bytes:
    encoder = lameenc.Encoder()
    encoder.set_channels(1)
    encoder.set_in_sample_rate(rate)
    encoder.set_bit_rate(64)
    encoder.silence()
    return bytes(encoder.encode(to_pcm(samples, rate)) + encoder.flush())


def record(voice: Synthesizer, text: str) -> bytes:
    return to_mp3(*synthesize(voice, text))


def record_german(_: Synthesizer, text: str) -> bytes:
    with wave.open(str(GERMAN / GERMAN_FILES[text])) as wav:
        samples = np.frombuffer(wav.readframes(wav.getnframes()), dtype=np.int16) / 32768
        return to_mp3(trim(samples, wav.getframerate()), wav.getframerate())


def trim(samples: np.ndarray, rate: int) -> np.ndarray:
    loud = np.flatnonzero(np.abs(samples) > 0.01)
    margin = int(0.02 * rate)
    return samples[max(0, loud[0] - margin) : loud[-1] + margin]


def record_fast(voice: Synthesizer, text: str) -> bytes:
    """A number that fits into half a second. WAV, because MP3 adds silence at both ends."""
    samples, rate = synthesize(voice, text)
    seconds = len(trim(samples, rate)) / rate
    if seconds > FAST_SECONDS:
        samples, rate = synthesize(voice, text, min(MAX_SPEED, seconds / FAST_SECONDS))
    buffer = io.BytesIO()
    with wave.open(buffer, "wb") as wav:
        wav.setnchannels(1)
        wav.setsampwidth(2)
        wav.setframerate(rate)
        wav.writeframes(to_pcm(trim(samples, rate), rate))
    return buffer.getvalue()


def record_hints(texts: list[str]) -> dict[str, bytes]:
    files = {text: HINT_CACHE / (hashlib.sha256(text.encode()).hexdigest() + ".mp3") for text in texts}
    HINT_CACHE.mkdir(parents=True, exist_ok=True)
    for old in set(HINT_CACHE.iterdir()) - set(files.values()):
        old.unlink()
    missing = [text for text, file in files.items() if not file.exists()]
    if missing:
        download("thorsten.onnx.json")
        voice = PiperVoice.load(str(download("thorsten.onnx")))
        for text in missing:
            try:
                files[text].write_bytes(record_hint(voice, text))
            except Exception as error:
                print(f"::warning::No recording for {text!r}: {error}", file=sys.stderr)
    return {text: file.read_bytes() for text, file in files.items() if file.exists()}


def record_hint(voice: PiperVoice, text: str) -> bytes:
    sentences = list(voice.synthesize(text))
    rate = sentences[0].sample_rate
    pause = np.zeros(int(SENTENCE_PAUSE * rate))
    parts = [part for s in sentences for part in (trim(s.audio_float_array, rate), pause)][:-1]
    return to_mp3(np.concatenate(parts), rate)


def main() -> None:
    texts = json.load(sys.stdin)
    jobs = [(t, t, record, ".mp3") for t in texts["phrases"]]
    jobs += [(t + "#fast", t, record_fast, ".wav") for t in texts["fast"]]
    jobs += [(t, t, record_german, ".mp3") for t in texts["german"]]
    voice = synthesizer()
    OUTPUT.mkdir(parents=True, exist_ok=True)
    for old in [*OUTPUT.glob("**/*.mp3"), *OUTPUT.glob("*.wav")]:
        old.unlink()
    index = {}
    for key, text, recorder, suffix in jobs:
        try:
            audio = recorder(voice, text)
        except Exception as error:  # One odd name must not cost all others their recording.
            print(f"::warning::No recording for {key!r}: {error}", file=sys.stderr)
            continue
        # The name depends on the content, so browsers never play an outdated recording.
        index[key] = hashlib.sha256(audio).hexdigest()[:16] + suffix
        (OUTPUT / index[key]).write_bytes(audio)
    hints = [text for text in texts["hints"] if text not in index]
    try:
        recorded = record_hints(hints)
    except Exception as error:  # Without hints, the other recordings are still good.
        print(f"::warning::No recordings of hints: {error}", file=sys.stderr)
        recorded = {}
    HINTS.mkdir(exist_ok=True)
    for text, audio in recorded.items():
        index[text] = f"{HINTS.name}/{hashlib.sha256(audio).hexdigest()[:16]}.mp3"
        (OUTPUT / index[text]).write_bytes(audio)
    (OUTPUT / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"Recorded {len(index)} of {len(jobs) + len(hints)} phrases")
    if not index:
        sys.exit(1)


if __name__ == "__main__":
    main()
