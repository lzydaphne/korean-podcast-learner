import json

import pytest

from podcast_learner import analysis
from podcast_learner import errors
from podcast_learner import proofread

import fakes


def segments_of(*texts):
    return [
        {"start": float(index), "end": index + 1.0, "text": text}
        for index, text in enumerate(texts)]


def test_proofread_replaces_only_the_corrected_lines(tmp_path):
    segments = segments_of("오늘은 비가 오고 있어여.", "우산을 챙겼어요.")
    runner = fakes.FakeRunner(corrections={0: "오늘은 비가 오고 있어요."})

    result = proofread.proofread("題", segments, runner, tmp_path)

    assert result == [
        {"start": 0.0, "end": 1.0, "text": "오늘은 비가 오고 있어요."},
        {"start": 1.0, "end": 2.0, "text": "우산을 챙겼어요."}]
    assert segments[0]["text"] == "오늘은 비가 오고 있어여."


def test_proofread_ignores_a_rewrite(tmp_path):
    segments = segments_of("오늘은 비가 오고 있어여.", "우산을 챙겼어요.")
    runner = fakes.FakeRunner(corrections={
        0: "비.",
        1: "우산을 챙겼어요. 그리고 집을 나와서 역까지 걸어갔어요."})

    result = proofread.proofread("題", segments, runner, tmp_path)

    assert result == segments


def test_proofread_ignores_a_different_sentence_of_similar_length(tmp_path):
    segments = segments_of("오늘은 비가 오고 있어여.")
    runner = fakes.FakeRunner(corrections={0: "내일 아침에 같이 나갑시다."})

    result = proofread.proofread("題", segments, runner, tmp_path)

    assert result == segments


def test_proofread_accepts_a_short_line_that_is_one_misheard_name(tmp_path):
    segments = segments_of("민쥬!")
    runner = fakes.FakeRunner(corrections={0: "민주!"})

    result = proofread.proofread("題", segments, runner, tmp_path)

    assert result[0]["text"] == "민주!"


def test_proofread_asks_again_after_a_malformed_answer(tmp_path):
    segments = segments_of("고양이를 본다.", "개를 본다.")
    answers = [
        {"corrections": [{"id": True, "ko": "새를 본다."}]},
        {"corrections": [{"id": 1, "ko": None}]},
        {"corrections": []}]

    def runner(prompt, system, schema):
        return answers.pop(0)

    result = proofread.proofread("題", segments, runner, tmp_path)

    assert result == segments
    assert answers == []


def test_proofread_does_not_trust_a_malformed_cached_answer(tmp_path):
    segments = segments_of("고양이를 본다.")
    proofread.proofread("題", segments, fakes.FakeRunner(), tmp_path)
    for path in tmp_path.iterdir():
        path.write_text('{"corrections": [{"id": 0}]}')
    runner = fakes.FakeRunner()

    result = proofread.proofread("題", segments, runner, tmp_path)

    assert result == segments
    assert runner.calls == 1


def test_proofread_ignores_a_line_outside_the_chunk(tmp_path, monkeypatch):
    monkeypatch.setattr(analysis, "MAX_CHUNK_SEGMENTS", 1)
    segments = segments_of("고양이를 본다.", "개를 본다.")

    def runner(prompt, system, schema):
        chunk = json.loads(prompt)
        if chunk["segments"][0]["id"] == 0:
            return {"corrections": [{"id": 1, "ko": "물고기를 본다."}]}
        return {"corrections": []}

    result = proofread.proofread("題", segments, runner, tmp_path)

    assert result == segments


def test_proofread_reuses_finished_chunks(tmp_path):
    segments = segments_of("고양이를 본다.")
    first = fakes.FakeRunner()
    second = fakes.FakeRunner()

    proofread.proofread("題", segments, first, tmp_path)
    proofread.proofread("題", segments, second, tmp_path)

    assert first.calls == 1
    assert second.calls == 0


def test_proofread_reports_a_failing_runner(tmp_path):
    def runner(prompt, system, schema):
        raise RuntimeError("boom")

    with pytest.raises(errors.PipelineError, match="校對失敗：boom"):
        proofread.proofread("題", segments_of("고양이를 본다."), runner, tmp_path)


def cue(start, text):
    return {"start": start, "end": start + 1.0, "text": text}


def test_proofread_shows_claude_the_captions_of_the_same_time(tmp_path):
    prompts = []

    def runner(prompt, system, schema):
        prompts.append(json.loads(prompt))
        return {"corrections": []}

    proofread.proofread(
        "題", segments_of("개립비티."), runner, tmp_path,
        {"auto": [cue(0.5, "겟잇뷰티"), cue(60.0, "나중에")],
         "reference": [cue(0.0, "Get It Beauty")]})

    assert prompts[0]["segments"] == [{"id": 0, "ko": "개립비티.", "t": 0.0}]
    assert prompts[0]["auto"] == [{"t": 0.5, "text": "겟잇뷰티"}]
    assert prompts[0]["reference"] == [{"t": 0.0, "text": "Get It Beauty"}]


def test_proofread_accepts_a_rewrite_that_youtube_heard_too(tmp_path):
    segments = segments_of("이것은 전혀 다른 문장이에요.")
    runner = fakes.FakeRunner(corrections={0: "피자를 만들어서 왔어요."})

    alone = proofread.proofread("題", segments, runner, tmp_path / "a")
    supported = proofread.proofread(
        "題", segments, runner, tmp_path / "b",
        {"auto": [cue(0.0, "밑에서 피자를 만들어서 왔어요 이제")]})

    assert alone == segments
    assert supported[0]["text"] == "피자를 만들어서 왔어요."


def test_proofread_removes_only_a_line_that_youtube_did_not_hear(tmp_path):
    segments = segments_of("시청해주셔서 감사합니다.", "우산을 챙겼어요.")
    runner = fakes.FakeRunner(corrections={0: "", 1: ""})

    without = proofread.proofread("題", segments, runner, tmp_path / "a")
    result = proofread.proofread(
        "題", segments, runner, tmp_path / "b",
        {"auto": [cue(1.0, "우산을 챙겼어요")]})

    assert without == segments
    assert result == segments[1:]


def test_proofread_removes_text_of_the_picture_that_nobody_says(tmp_path):
    segments = segments_of("드디어 도착한 맛집", "우산을 챙겼어요.")
    runner = fakes.FakeRunner(corrections={0: "", 1: ""})

    result = proofread.proofread(
        "題", segments, runner, tmp_path,
        {"whisper": [cue(1.0, "우산을 챙겼어요")]},
        system=proofread.SCREEN_SYSTEM)

    assert result == segments[1:]


def test_proofread_accepts_a_rewrite_that_is_on_the_screen(tmp_path):
    segments = segments_of("이것은 전혀 다른 문장이에요.")
    runner = fakes.FakeRunner(corrections={0: "피자를 만들어서 왔어요."})

    result = proofread.proofread(
        "題", segments, runner, tmp_path,
        {"screen": [cue(0.0, "피자를 만들어서 왔어요")]})

    assert result[0]["text"] == "피자를 만들어서 왔어요."

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
