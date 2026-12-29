import unittest

from reading import is_kana, reading


class ReadingTest(unittest.TestCase):
    def test_readings(self):
        for text, expected in {
            "はち": "ハチ'",  # not "wa chi"
            "まえ げり": "マエゲリ'",
            "おいづき": "オイズキ'",
            "しゅとううけ": "シュトオウケ'",
            "そとうけ": "ソトウケ'",
            "そとうけ、ぎゃくづき": "ソトウケ'、ギャクズキ'",
            "よこ げり けあげ": "ヨコゲリ'/ケアゲ'",
            "へいあんしょだん": "ヘエアンショ'ダン",
            "へいあん さんだん": "ヘエアン'/サ'ンダン",
            "へいあんさんだん": "ヘエアンサ'ンダン",
            "もういっかい": "モオイッカ'イ",
            "こうたい": "コオタイ'",
            "かた の ほぐし": "カタノホグシ'",
            "ラーメン": "ラアメン'",
        }.items():
            with self.subTest(text):
                self.assertEqual(reading(text), expected)

    def test_is_kana(self):
        self.assertTrue(is_kana("まえ げり、つき"))
        self.assertFalse(is_kana("前蹴り"))
        self.assertFalse(is_kana("Kata x"))


if __name__ == "__main__":
    unittest.main()
