import pytest

from podcast_learner import scenes


def make_segments(count):
    return [{"id": index, "start": index * 2.5, "zh": f"譯文{index}"}
            for index in range(count)]


def answer(*ranges):
    def runner(prompt, system, schema):
        return {"ranges": [
            {"id": index, "scene": scene} for index, scene in ranges]}
    return runner


def test_scenes_start_at_the_time_of_their_first_line(tmp_path):
    runner = answer((0, "交通旅行"), (4, "吃飯點餐"), (6, "吃飯點餐"))
    segments = make_segments(8)
    segments[0]["start"] = 1.5

    # What is said before the first line belongs to the first scene.
    assert scenes.classify("제목", segments, runner, tmp_path) == [
        {"start": 0, "scene": "交通旅行"},
        {"start": 10.0, "scene": "吃飯點餐"},
    ]


def test_scene_goes_on_across_chunks(tmp_path, monkeypatch):
    monkeypatch.setattr(scenes, "MAX_CHUNK_SEGMENTS", 2)

    def runner(prompt, system, schema):
        first = 0 if "譯文0" in prompt else 2
        return {"ranges": [{"id": first, "scene": "工作"}]}

    assert scenes.classify(
        "제목", make_segments(4), runner, tmp_path) == [
            {"start": 0, "scene": "工作"}]


@pytest.mark.parametrize("ranges", [
    [], [(1, "工作")], [(0, "工作"), (9, "購物")],
    [(0, "工作"), (2, "購物"), (1, "學校")]])
def test_unusable_answer_is_refused(tmp_path, ranges):
    with pytest.raises(ValueError):
        scenes.classify(
            "제목", make_segments(3), answer(*ranges), tmp_path)

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
