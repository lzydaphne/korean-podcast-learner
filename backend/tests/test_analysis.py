import json

import pytest

from podcast_learner import analysis
from podcast_learner import errors
from podcast_learner import korean

import fakes


def segments_of(*texts):
    return [
        {"start": float(index), "end": index + 1.0, "text": text}
        for index, text in enumerate(texts)]


def test_build_chunks_lists_a_word_only_where_it_first_appears(monkeypatch):
    monkeypatch.setattr(analysis, "MAX_CHUNK_SEGMENTS", 2)
    segments = segments_of("고양이를 본다.", "개를 본다.", "고양이와 개를 키운다.")
    tokens = [korean.tokenize(segment["text"]) for segment in segments]

    chunks = analysis.build_chunks("題", segments, tokens)

    assert [[s["id"] for s in chunk["segments"]] for chunk in chunks] == [
        [0, 1], [2]]
    assert chunks[0]["words"] == ["고양이", "보다", "개"]
    assert chunks[1]["words"] == ["키우다"]
    assert chunks[1]["context"] == ["고양이를 본다.", "개를 본다."]


def test_build_chunks_starts_a_new_chunk_at_the_character_budget(
        monkeypatch):
    monkeypatch.setattr(analysis, "MAX_CHUNK_CHARS", 10)
    segments = segments_of("가" * 6, "나" * 6, "다" * 3)
    tokens = [[] for _ in segments]

    chunks = analysis.build_chunks("題", segments, tokens)

    assert [len(chunk["segments"]) for chunk in chunks] == [1, 2]


def test_analyze_links_tokens_to_vocabulary(tmp_path):
    segments = segments_of("고양이를 본다.", "고양이가 좋다.")

    content = analysis.analyze("題", segments, fakes.FakeRunner(), tmp_path)

    assert [s["zh"] for s in content["segments"]] == ["譯文0", "譯文1"]
    words = {entry["id"]: entry for entry in content["vocabulary"]}
    assert words["고양이"]["count"] == 2
    assert words["고양이"]["segments"] == [0, 1]
    assert words["고양이"]["example"] == {"ko": "예문.", "zh": "例句。"}
    linked = [t["v"] for t in content["segments"][0]["tokens"] if "v" in t]
    assert linked == ["고양이", "보다"]


def test_analyze_unlinks_words_that_claude_left_out(tmp_path):
    def runner(prompt, system, schema):
        result = fakes.FakeRunner()(prompt, system, schema)
        result["vocabulary"] = [
            entry for entry in result["vocabulary"] if entry["word"] != "고양이"]
        # An entry that was never requested has nothing to link to.
        result["vocabulary"].append(fakes.vocab_entry("유령"))
        return result

    content = analysis.analyze(
        "題", segments_of("고양이를 본다."), runner, tmp_path)

    assert [entry["id"] for entry in content["vocabulary"]] == ["보다"]
    linked = [t.get("v") for t in content["segments"][0]["tokens"]]
    assert "고양이" not in linked


def test_analyze_merges_one_grammar_pattern_across_chunks(
        tmp_path, monkeypatch):
    monkeypatch.setattr(analysis, "MAX_CHUNK_SEGMENTS", 1)

    def runner(prompt, system, schema):
        result = fakes.FakeRunner()(prompt, system, schema)
        index = json.loads(prompt)["segments"][0]["id"]
        pattern = "-아/어 버리다" if index == 0 else "～아/어 버리다（完了）"
        result["grammar"] = [fakes.grammar_entry(pattern, [
            (index, "버렸"),
            # Claude may cite a segment that it was not given.
            (99, "버렸"),
        ])]
        return result

    content = analysis.analyze(
        "題", segments_of("봐 버렸어요.", "먹었다."),
        runner, tmp_path, workers=1)

    assert len(content["grammar"]) == 1
    entry = content["grammar"][0]
    assert entry["pattern"] == "-아/어 버리다"
    # The second sentence has no 버렸, so there is nothing to mark.
    assert entry["occurrences"] == [
        {"segment": 0, "text": "버렸"}, {"segment": 1, "text": ""}]
    assert [s["grammar"] for s in content["segments"]] == [["g1"], ["g1"]]


def test_analyze_reuses_finished_chunks(tmp_path):
    segments = segments_of("고양이를 본다.")
    first = fakes.FakeRunner()
    second = fakes.FakeRunner()

    analysis.analyze("題", segments, first, tmp_path)
    analysis.analyze("題", segments, second, tmp_path)

    assert first.calls == 1
    assert second.calls == 0


def test_analyze_retries_when_a_translation_is_missing(tmp_path):
    good = fakes.FakeRunner()
    calls = []

    def runner(prompt, system, schema):
        calls.append(prompt)
        result = good(prompt, system, schema)
        if len(calls) == 1:
            result["translations"].pop()
        return result

    content = analysis.analyze(
        "題", segments_of("고양이를 본다.", "개를 본다."), runner, tmp_path)

    assert len(calls) == 2
    assert all(segment["zh"] for segment in content["segments"])


def test_analyze_reports_a_failing_runner(tmp_path):
    def runner(prompt, system, schema):
        raise RuntimeError("boom")

    with pytest.raises(errors.PipelineError, match="boom"):
        analysis.analyze("題", segments_of("고양이를 본다."), runner, tmp_path)

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
