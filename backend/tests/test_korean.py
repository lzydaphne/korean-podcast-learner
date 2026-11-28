import pytest

from podcast_learner import korean


def linked(text):
    return {
        token["s"]: token.get("v") for token in korean.tokenize(text)}


@pytest.mark.parametrize("text", [
    "안녕하세요, 저는 고양이를 좋아해요!",
    "  어제  친구랑 영화를 봤는데…",
    "\"깨끗해요\" iPhone을 3개 샀다",
    "",
])
def test_tokenize_gives_the_sentence_back(text):
    tokens = korean.tokenize(text)

    assert "".join(token["s"] for token in tokens) == text


def test_tokenize_links_content_words_by_dictionary_form():
    words = linked("저는 고양이를 좋아해요.")

    assert words["저는"] == "저"
    assert words["고양이를"] == "고양이"
    assert words["좋아해요"] == "좋아하다"
    # Punctuation and spaces get no vocabulary entry.
    assert words["."] is None
    assert words[" "] is None


def test_tokenize_joins_a_noun_and_its_verb_suffix():
    words = linked("공부하고 깨끗해요")

    assert words["공부하고"] == "공부하다"
    assert words["깨끗해요"] == "깨끗하다"


def test_tokenize_splits_a_word_with_two_nouns():
    tokens = korean.tokenize("한국어공부를")

    assert [(token["s"], token.get("v")) for token in tokens] == [
        ("한국어", "한국어"), ("공부를", "공부")]


def test_tokenize_skips_numbers_latin_words_and_auxiliaries():
    tokens = korean.tokenize("iPhone을 3개 사고 싶다")

    assert [token["v"] for token in tokens if "v" in token] == ["사다"]

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
