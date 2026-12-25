import pytest

from podcast_learner import errors
from podcast_learner import screen


def seg(start, end, text):
    return {"start": start, "end": end, "text": text}


def test_subtitle_text_keeps_centered_korean_in_reading_order():
    boxes = [
        (520, 700, 200, 230, "좋아해요"),
        (300, 500, 202, 231, "강아지를"),
        (400, 600, 150, 180, "저는"),
        (10, 120, 200, 230, "로고"),
        (400, 600, 100, 130, "PICK GO"),
    ]

    assert screen.subtitle_text(boxes, 1000) == "저는 강아지를 좋아해요"


def test_subtitle_text_leaves_out_a_chat_beside_the_subtitle():
    boxes = [
        (350, 650, 200, 240, "이해는 필요하다"),
        (670, 760, 212, 228, "채팅입니다"),
    ]

    assert screen.subtitle_text(boxes, 1000) == "이해는 필요하다"


def test_merge_samples_joins_pictures_of_one_subtitle():
    samples = [
        (0.0, ""), (0.5, "몸도 챙기고"), (1.0, "몸도 챙기고"),
        (1.5, "몸도 챙기교"), (2.0, "주변도 챙겨"), (2.5, ""),
        (3.0, "주변도 챙겨")]

    assert screen.merge_samples(samples) == [
        seg(0.25, 1.75, "몸도 챙기고"),
        seg(1.75, 2.25, "주변도 챙겨"),
        seg(2.75, 3.25, "주변도 챙겨")]


def test_is_dialogue_needs_speech_and_screen_to_agree():
    heard = [seg(0, 2, "오늘 날씨가 좋네요"), seg(2, 4, "같이 산책할까요")]
    subtitles = [seg(0, 2, "오늘 날씨가 좋네요"), seg(2, 4, "같이 산책할까요?")]
    effects = [seg(6, 8, "드디어 도착한 맛있는 식당"),
               seg(9, 12, "참을 수 없는 사진 자랑 시간")]

    assert screen.is_dialogue(subtitles, heard)
    assert not screen.is_dialogue(subtitles[:1], heard)
    assert not screen.is_dialogue([*subtitles, *effects], heard)
    assert not screen.is_dialogue([], heard)


def test_fill_gaps_adds_only_speech_without_a_subtitle():
    subtitles = [seg(0, 2, "감튀 먹고 있다"), seg(10, 12, "가자")]
    heard = [seg(0.2, 2, "감기 먹고 있다"), seg(5, 7, "내일 다시 만나요"),
             seg(12.5, 13, "가자")]

    assert screen.fill_gaps(subtitles, heard) == [
        subtitles[0], heard[1], subtitles[1]]


def test_read_reports_a_file_that_is_no_video(tmp_path):
    pytest.importorskip("cv2")
    path = tmp_path / "video.mp4"
    path.write_bytes(b"no video")

    with pytest.raises(errors.PipelineError, match="無法讀取影片畫面"):
        screen.read(path)

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
