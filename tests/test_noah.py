"""The pipe to a provider, and what the local server lets through. A stand-in provider is used only for these."""

import http.client
import json
import sys
import threading
import time

import pytest

from noah import cli
from noah.provider import Provider, Providers, Refused, Unreachable
from noah.server import Server

STAND_IN = '''
import json, sys, time
owner, instance = sys.argv[1], (sys.argv + [""])[2]
for line in sys.stdin:
    asked = json.loads(line); op = asked["op"]
    if asked.get("words") == "stop" or owner == "broken": sys.exit("it stopped")
    if owner == "hanging": time.sleep(60)
    ok = op not in ("correct", "graph")
    hello = {"owners": [owner], "instances": {owner: [instance]} if instance else {}, "viewer": "Hana"}
    result = hello if op == "hello" else {"by": owner + instance, **asked}
    why = "No." if op == "correct" else "op must be one of: hello, look"
    print(json.dumps({"id": asked["id"], "ok": ok, "error": why, "result": result}), flush=True)
'''


@pytest.fixture
def providers(tmp_path):
    program = tmp_path / "stand_in.py"
    program.write_text(STAND_IN)
    both = Providers([Provider([sys.executable, str(program), owner], wait=10) for owner in ("abigail", "library")])
    yield both
    both.close()


@pytest.fixture
def ask(providers):
    server = Server(providers)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    port = server.server_address[1]

    def send(method, path, body=None, known=True, **headers):
        link = http.client.HTTPConnection("127.0.0.1", port, timeout=15)
        sent = {"Host": f"localhost:{port}", **({"Cookie": f"{server.cookie}={server.key}"} if known else {}),
                **{name.replace("_", "-"): value for name, value in headers.items()}}
        link.request(method, path, body=body, headers=sent)
        answer = link.getresponse()
        return answer.status, answer.read().decode(), answer.headers

    send.server = server
    yield send
    server.shutdown()
    server.server_close()


@pytest.fixture
def opened(tmp_path):
    program, made = tmp_path / "stand_in.py", []
    program.write_text(STAND_IN)

    def make(*rows, wait=10):
        made.append(Providers([Provider([sys.executable, str(program), *row.split()], wait=wait, name=row) for row in rows]))
        return made[-1]

    yield make
    for each in made:
        each.close()


def test_the_same_key_in_two_minds_is_never_confused(opened):
    both = opened("abigail mind-one", "abigail mind-two")
    assert both.ask("look", {"ref": "abigail:mind-one/memory/u-1"})["by"] == "abigailmind-one"
    assert both.ask("look", {"ref": "abigail:mind-two/memory/u-1@3"})["by"] == "abigailmind-two"
    accept = {"task": "abigail:mind-two/task/t1", "answer": "accept", "words": "Yes."}
    assert both.ask("answer", accept)["by"] == "abigailmind-two"
    assert both.ask("look", {"ref": "u-1"})["by"] == "abigailmind-one"  # a bare key means the mind that is open
    with pytest.raises(Refused, match="does not say which abigail"):
        both.ask("look", {"ref": "abigail/memory/u-1"})
    for open_here in (both, opened("abigail mind-one")):
        other = open_here.ask("look", {"ref": "abigail:mind-three/memory/u-1"})
        assert other["current"] is None and "held_elsewhere" in other["about"]
        for operation, given in (("answer", {"task": "abigail:mind-three/task/t1", "answer": "accept", "words": "Yes."}),
                                 ("report", {"kind": "other", "words": "x", "ref": "abigail:mind-three/memory/u-1"})):
            with pytest.raises(Refused, match="Nothing was changed"):
                open_here.ask(operation, given)
    with pytest.raises(Refused, match="More than one program"):
        opened("abigail mind-one", "abigail mind-one").ask("look", {"ref": "abigail:mind-one/memory/u-1"})


def test_one_that_cannot_be_reached_does_not_block_the_others(opened):
    for lost in ("broken", "hanging"):
        some = opened(lost, "library l1", "abigail m1", wait=2)
        started = time.monotonic()
        said = some.hello()["providers"]
        assert "unreachable" in said[0] and not any("unreachable" in row for row in said[1:])
        assert some.ask("look", {"ref": "library:l1/book/b1"})["by"] == "libraryl1"
        assert some.ask("look", {"ref": "abigail:m1/memory/u-1"})["by"] == "abigailm1"
        assert time.monotonic() - started < 5
        with pytest.raises(Unreachable):
            some.ask("work", {})


def test_a_mind_that_stopped_is_not_replaced_by_another(opened):
    both = opened("abigail mind-one", "abigail mind-two")
    both.hello()
    both.providers[0].command = ["/nowhere/abigail"]
    both.providers[0]._process.kill()
    both.providers[0]._process.wait()
    with pytest.raises(Unreachable, match="could not be started"):
        both.ask("look", {"ref": "abigail:mind-one/memory/u-1"})
    with pytest.raises(Refused, match="does not say which"):
        both.ask("look", {"ref": "abigail/memory/u-1"})
    assert both.ask("look", {"ref": "abigail:mind-two/memory/u-1"})["by"] == "abigailmind-two"


def test_the_usual_port_gives_way_and_a_named_one_does_not(opened, monkeypatch):
    first = cli.listen(opened("abigail m1"), 0)
    taken = first.server_address[1]
    monkeypatch.setattr(cli, "USUAL", taken)
    second = cli.listen(opened("abigail m2"), None)
    assert second.server_address[1] != taken
    with pytest.raises(SystemExit, match=f"port {taken} cannot be used"):
        cli.listen(opened("abigail m3"), taken)
    first.server_close()
    second.server_close()


def test_a_reference_goes_to_its_owner(providers):
    assert providers.ask("look", {"ref": "library/book/b1"})["by"] == "library"
    assert providers.ask("look", {"ref": "abigail/memory/u-1"})["by"] == "abigail"
    assert providers.ask("look", {"ref": "u-1"})["by"] == "abigail"  # a bare key belongs to the mind
    assert "held_elsewhere" in providers.ask("look", {"ref": "elsewhere/thing/t1"})["about"]


def test_a_provider_that_stops_is_said_and_started_again_and_nothing_is_sent_twice(providers):
    with pytest.raises(Unreachable, match="it stopped.*may have been recorded"):
        providers.ask("answer", {"words": "stop"})
    assert providers.ask("work", {})["id"] == 2
    with pytest.raises(Refused, match="No."):
        providers.ask("correct", {"ref": "u-1", "words": "x"})
    with pytest.raises(Refused, match="older than this page"):
        providers.ask("graph", {})
    lost = Providers([Provider(["/nowhere/abigail"])]).hello()["providers"][0]
    assert "could not be started" in lost["unreachable"]


def test_only_the_page_that_was_opened_can_read_or_act(ask):
    good = json.dumps({"task": "t", "answer": "accept", "words": "Yes."})
    assert ask.server.server_address[0] == "127.0.0.1"
    assert ask("GET", "/api/work", known=False)[0] == 403 and ask("GET", "/", known=False)[0] == 403
    assert ask("GET", "/api/work", Host="evil.example")[0] == 403  # another name pointed at this machine
    status, _, headers = ask("GET", f"/?key={ask.server.key}", known=False)
    assert status == 303 and "HttpOnly; SameSite=Strict" in headers["Set-Cookie"] and headers["Location"] == "/"
    status, page, headers = ask("GET", "/")
    assert status == 200 and "<title>Noah" in page and "script-src 'self'" in headers["Content-Security-Policy"]
    assert ask("POST", "/api/answer", good)[0] == 403  # a plain form from another site cannot add the header
    assert ask("POST", "/api/answer", good, X_Noah="1", Origin="https://evil.example")[0] == 403
    status, body, _ = ask("POST", "/api/answer", good, X_Noah="1", Origin=f"http://localhost:{ask.server.server_address[1]}")
    assert status == 200 and json.loads(body)["words"] == "Yes."


def test_requests_that_make_no_sense_are_refused(ask):
    assert ask("GET", "/api/delete")[0] == 404 and ask("GET", "/../cli.py")[0] == 404
    assert ask("GET", "/api/look?ref=u-1&op=correct")[0] == 400 and ask("GET", "/api/around?ref=u-1&depth=x")[0] == 400
    assert ask("POST", "/api/answer", '{"task": "t"}', X_Noah="1")[0] == 400
    assert ask("POST", "/api/report", '{"kind": "other", "words": " ", "ref": ""}', X_Noah="1")[0] == 400
    assert ask("POST", "/api/report", '{"kind": "other", "words": "x", "ref": ""}', X_Noah="1")[0] == 200
    assert ask("POST", "/api/look", "{}", X_Noah="1")[0] == 404
    assert ask("POST", "/api/correct", json.dumps({"ref": "u-1", "words": "x" * 30000}), X_Noah="1")[0] == 413
    status, body, _ = ask("POST", "/api/correct", '{"ref": "u-1", "words": "x"}', X_Noah="1")
    assert status == 422 and json.loads(body)["error"] == "No."
