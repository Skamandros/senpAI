"""Turns Hiragana into VOICEVOX's phonetic notation, with the accents used for technique names.

A text-to-speech dictionary knows few karate terms. From plain Hiragana it guesses word borders and
accents, and reads the "ha" of "hachi" as the particle "wa". So the reading is spelled out here instead:
"/" separates accent phrases, "'" follows the accented mora, "、" is a pause.
"""

import re

SMALL = "ァィゥェォャュョヮ"
O_ROW = "オコソトノホモヨロゴゾドボポョ"
E_ROW = "エケセテネヘメレゲゼデベペ"
# Technique names are flat: the pitch stays up until the end. Kata numbers carry an accent.
KATA_RANK = re.compile(r"^(.*?)(ショ|ニ|サン|ヨン|ゴ)ダン$")


# Commands and categories whose accent is known.
ACCENTS = {
    "ようい": "ヨ'オイ",
    "もういっかい": "モオイッカ'イ",
    "しんこきゅう": "シンコ'キュウ",
    "きをつけ": "キオツケ'",
    "れい": "レ'エ",
    "おたがいにれい": "オタガイニ'/レ'エ",
    "かまえ": "カマ'エ",
    "じゅんびうんどう": "ジュンビウ'ンドオ",
    "きほんれんしゅう": "キホンレ'ンシュウ",
    "かた": "カタ'",
}


def to_katakana(text: str) -> str:
    return "".join(chr(ord(c) + 0x60) if "ぁ" <= c <= "ゖ" else c for c in text)


def is_kana(text: str) -> bool:
    return re.fullmatch(r"[ァ-ヴー、,・\s]+", to_katakana(text)) is not None


def mora_count(word: str) -> int:
    return sum(c not in SMALL for c in word)


def _long_vowels(word: str) -> str:
    # "tou" is a long o, but in "soto-uke" the u starts a new word.
    word = re.sub(rf"([{O_ROW}])ウ(?!ケ|チ|シロ|ラ)", r"\1オ", word)
    word = re.sub(rf"([{E_ROW}])イ", r"\1エ", word)
    vowels = {"ア": "アカサタナハマヤラワガザダバパャ", "イ": "イキシチニヒミリギジビピ", "ウ": "ウクスツヌフムユルグズブプュ", "エ": E_ROW, "オ": O_ROW}
    out = ""
    for c in word:
        if c == "ー":
            c = next((v for v, row in vowels.items() if out and out[-1] in row), "")
        out += c
    return out


def _accent(phrase: str) -> str:
    if m := KATA_RANK.match(phrase):
        name, rank = m[1], m[2]
        first = rank if rank != "サン" and rank != "ヨン" else rank[0]
        return f"{name}{first}'{rank[len(first):]}ダン"
    return phrase + "'"


def reading(text: str) -> str:
    """Phonetic notation for a text for which is_kana() is true."""
    if text in ACCENTS:
        return ACCENTS[text]
    parts = []
    for part in re.split(r"[、,・]", to_katakana(text)):
        words = [_long_vowels(w.replace("ヅ", "ズ").replace("ヂ", "ジ")) for w in part.split()]
        phrases: list[str] = []
        for word in words:
            # Short words form one accent phrase, as in "mae geri", longer names get several.
            if phrases and mora_count(phrases[-1]) < 4:
                phrases[-1] += word
            else:
                phrases.append(word)
        if phrases:
            parts.append("/".join(_accent(p) for p in phrases))
    return "、".join(parts)
