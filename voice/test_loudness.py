import unittest

import numpy as np

from loudness import PEAK, TARGET, level, speech_level

RATE = 24000


class LoudnessTest(unittest.TestCase):
    def test_same_level_without_clipping(self):
        time = np.arange(RATE) / RATE
        tone = np.sin(2 * np.pi * 200 * time)
        for name, samples in {
            "quiet": tone * 0.01,
            "loud": tone * 0.9,
            "peaky": tone * (0.05 + 0.9 * (time % 0.25 < 0.01)),
            "with a pause": tone * (time < 0.4) * 0.3,
        }.items():
            with self.subTest(name):
                result = level(samples, RATE)
                self.assertEqual(len(result), len(samples))
                self.assertLessEqual(np.abs(result).max(), PEAK + 1e-9)
                self.assertAlmostEqual(20 * np.log10(speech_level(result, RATE) / TARGET), 0, delta=1)


if __name__ == "__main__":
    unittest.main()
