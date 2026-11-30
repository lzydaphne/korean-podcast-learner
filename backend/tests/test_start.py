import pathlib
import sys

import pytest

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[2]
                       / "scripts"))
import start  # noqa: E402

NETSTAT = """
Active Connections

  Proto  Local Address          Foreign Address        State           PID
  TCP    0.0.0.0:8000           0.0.0.0:0              LISTENING       4120
  TCP    0.0.0.0:18000          0.0.0.0:0              LISTENING       999
  TCP    [::]:5173              [::]:0                 LISTENING       5300
  TCP    127.0.0.1:8000         127.0.0.1:51234        ESTABLISHED     4120
  TCP    127.0.0.1:51234        127.0.0.1:8000         ESTABLISHED     7777
"""


@pytest.mark.parametrize("port, pids", [
    (8000, {4120}),
    (5173, {5300}),
    (3000, set()),
])
def test_parse_netstat_finds_only_the_listener_of_the_port(port, pids):
    assert start.parse_netstat(NETSTAT, port) == pids


def test_install_runs_again_only_when_its_inputs_change(tmp_path):
    lock = tmp_path / "package-lock.json"
    lock.write_text("{}", encoding="utf-8")
    stamp_path = tmp_path / ".start-stamp"
    fingerprint = start.stamp(lock, "dev")

    assert start.needs_install(stamp_path, fingerprint)
    stamp_path.write_text(fingerprint, encoding="utf-8")
    assert not start.needs_install(stamp_path, start.stamp(lock, "dev"))

    lock.write_text('{"new": 1}', encoding="utf-8")
    assert start.needs_install(stamp_path, start.stamp(lock, "dev"))
    assert start.needs_install(
        stamp_path, start.stamp(tmp_path / "missing", "dev"))
    assert start.stamp(lock, "dev") != start.stamp(lock, "dev,whisper")

# vim: set ff=unix fenc=utf8 et sw=4 ts=4 sts=4 tw=79:
