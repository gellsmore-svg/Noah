"""The pipe to a provider, and what the local server lets through. A stand-in provider is used only for these."""

import http.client
import json
import sys
import threading

import pytest

from noah.provider import Provider, Providers, Refused, Unreachable
from noah.server import Server

STAND_IN = '''
import json, sys
owner = sys.argv[1]
for line in sys.stdin:
    asked = json.loads(line); op = asked["op"]
    if asked.get("words") == "stop": sys.exit("it stopped")
    ok = op != "correct"
    result = {"owners": [owner], "viewer": "Hana"} if op == "hello" else {"by": owner, **asked}
    print(json.dumps({"id": asked["id"], "ok": ok, "error": "No.", "result": result}), flush=True)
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


def test_a_reference_goes_to_its_owner(providers):
    assert providers.ask("look", {"ref": "library:book:b1"})["by"] == "library"
    assert providers.ask("look", {"ref": "abigail:memory:m/u-1"})["by"] == "abigail"
    assert providers.ask("look", {"ref": "u-1"})["by"] == "abigail"  # a bare key belongs to the mind
    assert "held_elsewhere" in providers.ask("look", {"ref": "elsewhere:thing:t1"})["about"]


def test_a_provider_that_stops_is_said_and_started_again_and_nothing_is_sent_twice(providers):
    with pytest.raises(Unreachable, match="it stopped.*may have been recorded"):
        providers.ask("answer", {"words": "stop"})
    assert providers.ask("work", {})["id"] == 2
    with pytest.raises(Refused, match="No."):
        providers.ask("correct", {"ref": "u-1", "words": "x"})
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
    assert ask("POST", "/api/look", "{}", X_Noah="1")[0] == 404
    assert ask("POST", "/api/correct", json.dumps({"ref": "u-1", "words": "x" * 30000}), X_Noah="1")[0] == 413
    status, body, _ = ask("POST", "/api/correct", '{"ref": "u-1", "words": "x"}', X_Noah="1")
    assert status == 422 and json.loads(body)["error"] == "No."
