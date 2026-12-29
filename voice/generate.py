"""Records every Japanese phrase of the app with VOICEVOX. Run it with `npm run voice`.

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
from voicevox_core.blocking import Onnxruntime, OpenJtalk, Synthesizer, VoiceModelFile

from reading import is_kana, reading

STYLE_ID = 11  # Kurono Takehiro. The app has to show the credit "VOICEVOX:玄野武宏".
FAST_SECONDS = 0.4
MAX_SPEED = 1.8
GITHUB = "https://github.com"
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
}
ROOT = Path(__file__).resolve().parent.parent
CACHE = ROOT / "node_modules" / ".cache" / "voice"
OUTPUT = ROOT / "public" / "voice"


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
    samples = np.frombuffer(wav[44:], dtype=np.int16).astype(np.float32)
    samples *= 0.95 * 32767 / max(1.0, float(np.abs(samples).max()))
    return samples, query.output_sampling_rate


def record(voice: Synthesizer, text: str) -> bytes:
    samples, rate = synthesize(voice, text)
    encoder = lameenc.Encoder()
    encoder.set_channels(1)
    encoder.set_in_sample_rate(rate)
    encoder.set_bit_rate(64)
    encoder.silence()
    return bytes(encoder.encode(samples.astype(np.int16).tobytes()) + encoder.flush())


def trim(samples: np.ndarray, rate: int) -> np.ndarray:
    loud = np.flatnonzero(np.abs(samples) > 0.01 * 32767)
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
        wav.writeframes(trim(samples, rate).astype(np.int16).tobytes())
    return buffer.getvalue()


def main() -> None:
    texts = json.load(sys.stdin)
    jobs = [(t, t, record, ".mp3") for t in texts["phrases"]]
    jobs += [(t + "#fast", t, record_fast, ".wav") for t in texts["fast"]]
    voice = synthesizer()
    OUTPUT.mkdir(parents=True, exist_ok=True)
    for old in [*OUTPUT.glob("*.mp3"), *OUTPUT.glob("*.wav")]:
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
    (OUTPUT / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=1), encoding="utf-8")
    print(f"Recorded {len(index)} of {len(jobs)} phrases")
    if not index:
        sys.exit(1)


if __name__ == "__main__":
    main()
