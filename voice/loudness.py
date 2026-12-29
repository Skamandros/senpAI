"""Brings speech to one common loudness, so that no phrase or voice stands out."""

import numpy as np

TARGET = 10 ** (-14 / 20)
PEAK = 10 ** (-1.5 / 20)  # leaves room for the small overshoot of MP3


def speech_level(samples: np.ndarray, rate: int) -> float:
    """RMS of the spoken parts, without pauses and silence."""
    size = rate // 50
    padded = np.pad(samples, (0, -len(samples) % size))
    power = (padded.reshape(-1, size) ** 2).mean(axis=1)
    return float(np.sqrt(power[power > power.max() * 10 ** (-25 / 10)].mean()))


def _limit(samples: np.ndarray, rate: int) -> np.ndarray:
    """Turns the volume down smoothly around peaks instead of clipping them."""
    size = rate // 200 * 2 + 1
    gain = np.minimum(1.0, PEAK / np.maximum(np.abs(samples), 1e-9))
    padded = np.pad(gain, size - 1, constant_values=1.0)
    lowest = np.lib.stride_tricks.sliding_window_view(padded, size).min(axis=1)
    return samples * np.convolve(lowest, np.ones(size) / size, mode="valid")


def level(samples: np.ndarray, rate: int) -> np.ndarray:
    """Samples between -1 and 1, at the common loudness."""
    samples = samples.astype(np.float64)
    gain = TARGET / max(speech_level(samples, rate), 1e-6)
    result = samples
    for _ in range(6):  # Limiting takes some loudness away again, so approach the target.
        result = _limit(samples * gain, rate)
        gain *= TARGET / speech_level(result, rate)
    return result
