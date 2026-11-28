"""Korean tokenization and vocabulary candidates."""

import functools
import re

import kiwipiepy

# Morpheme tags worth a vocabulary entry: nouns, pronouns, verbs,
# adjectives, adverbs, determiners, and interjections. Particles, endings,
# auxiliary verbs, bound nouns, and symbols are left out.
CONTENT_TAGS = frozenset([
    "NNG", "NNP", "NP", "VV", "VA", "MAG", "MAJ", "MM", "IC",
])
# A noun or a root followed by one of these is one verb or adjective:
# 공부 + 하 is 공부하다, 깨끗 + 하 is 깨끗하다.
_STEM_TAGS = frozenset(["NNG", "NNP", "XR"])
_VERB_SUFFIX_TAGS = frozenset(["XSV", "XSA"])

_HANGUL_RE = re.compile(r"[가-힣]")
_WORD_RE = re.compile(r"\S+")
# Punctuation around a word stays outside the clickable part.
_EDGES_RE = re.compile(r"^(\W*)(.*?)(\W*)$", re.DOTALL)


@functools.cache
def _analyzer():
    return kiwipiepy.Kiwi()


def _tag(morpheme):
    # Kiwi marks regular and irregular conjugation: VV-R, VA-I.
    return morpheme.tag.split("-")[0]


def _lemma(morphemes, index):
    """Return the dictionary form that starts at a morpheme, or None."""
    morpheme = morphemes[index]
    tag = _tag(morpheme)
    following = morphemes[index + 1] if index + 1 < len(morphemes) else None
    if (tag in _STEM_TAGS and following is not None
            and _tag(following) in _VERB_SUFFIX_TAGS
            and following.start == morpheme.end):
        return morpheme.form + following.form + "다"
    if tag not in CONTENT_TAGS:
        return None
    if tag in ("VV", "VA"):
        return getattr(morpheme, "lemma", "") or morpheme.form + "다"
    return morpheme.form


def _word_starts(text):
    """Map the position where each content word starts to its lemma."""
    morphemes = _analyzer().tokenize(text)
    starts = {}
    for index in range(len(morphemes)):
        lemma = _lemma(morphemes, index)
        if lemma and _HANGUL_RE.search(lemma):
            starts.setdefault(morphemes[index].start, lemma)
    return starts


def tokenize(text):
    """Return the tokens of a sentence.

    Each token is a dict with ``s`` (surface). The surfaces put together
    give the sentence back. A content word has ``v``, its dictionary form,
    which is the key of its vocabulary entry. A word between two spaces
    (어절) is one token, unless it holds several content words, as in
    한국어공부를.
    """
    starts = _word_starts(text)
    tokens = []
    position = 0
    for match in _WORD_RE.finditer(text):
        if match.start() > position:
            tokens.append({"s": text[position:match.start()]})
        tokens.extend(_split_word(text, match.start(), match.end(), starts))
        position = match.end()
    if position < len(text):
        tokens.append({"s": text[position:]})
    return tokens


def _split_word(text, begin, end, starts):
    lead, core, trail = _EDGES_RE.fullmatch(text[begin:end]).groups()
    tokens = [{"s": lead}] if lead else []
    core_begin = begin + len(lead)
    core_end = core_begin + len(core)
    inside = sorted(
        position for position in starts if core_begin <= position < core_end)
    if not inside:
        if core:
            tokens.append({"s": core})
    else:
        bounds = [core_begin] + inside[1:] + [core_end]
        for index, position in enumerate(inside):
            tokens.append({
                "s": text[bounds[index]:bounds[index + 1]],
                "v": starts[position],
            })
    if trail:
        tokens.append({"s": trail})
    return tokens

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
