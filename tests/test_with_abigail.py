"""Noah on a real mind, in a real browser: Abigail, Tirzah and Jethro as installed, with no stand-in.

Set NOAH_MIND to a mind made for this, since the test answers a suggestion and corrects a memory in it. It is copied first.
NOAH_BROWSER may name a Chromium. The person in this test is simulated.
"""

import json
import os
import shutil
import subprocess
import sys
import threading

import pytest

from noah.cli import abigail
from noah.provider import Provider, Providers
from noah.server import Server

# What Abigail would have kept about it: two readings of one thing, one of them revised, and a matter that is thought through.
THOUGHT = """
import json, pathlib, sys
from abigail import cognition, graph, retention
from abigail.interactive import LocalMind
mind = LocalMind(pathlib.Path(sys.argv[1]))
def say(text):
    mind.event({"hook_event_name": "UserPromptSubmit", "session_id": "noah", "turn_id": text, "prompt": text})
    return next(row["handle"] for row in (json.loads(path.read_text()) for path in (mind.home / "turns").glob("*.json")) if row["session"] == "noah")
turn = say("The hall is more than its walls.")
kept = retention.retain(mind, "The hall is more than its walls.", "experience", "speaker", {"consequentiality": "It decides what is to be saved."}, turn=turn, quote="The hall is more than its walls.")["reference"][1]
mind.by = {"host": "Codex", "model": "a-model"}
keys = graph.Graph(mind).keep(turn, [{"as": "use", "name": "Hall as gathering", "description": "The hall as what people do there.", "because": "It was said.", "grounds": [kept]},
    {"as": "walls", "name": "Hall as building", "description": "The hall as walls and roof.", "because": "It was said.", "grounds": [kept]}],
    [{"as": "r", "from": "walls", "to": "use", "label": "houses", "meaning": "Without the walls there is no gathering.", "because": "It was assumed.", "carries": "to the second", "grounds": [kept]},
     {"from": "walls", "to": "s-premises", "label": "rests on a premise among", "meaning": "That only what can be touched is a hall.", "because": "It has to be assumed.", "standing": "inferred", "how_sure": "Fairly."}])["keys"]
graph.Graph(mind).keep(say("They met in the barn."), [], [{"key": keys["r"].split("@")[0], "label": "can house", "meaning": "They gathered in a barn as well, so <i>these</i> walls are not needed for it.", "because": "The barn.", "carries": "to the second", "grounds": [kept]}])
thinking = cognition.Cognition(mind)
one = thinking.begin(turn := say("Think."), "research", "Whether the hall outlives its walls", "It was asked.", [kept])
thinking.advance(turn, one["id"], done=[{"step": "1", "found": "The barn had served before."}])
"""  # noqa: E501
MIND = os.environ.get("NOAH_MIND")
pytestmark = pytest.mark.skipif(not MIND, reason="set NOAH_MIND to a mind made for testing")


@pytest.fixture
def server(tmp_path):
    copy = shutil.copytree(MIND, tmp_path / "mind")
    program = abigail(str(copy))[:-1]
    subprocess.run([*program, "exchange", "connect", str(tmp_path / "drive")], check=True, capture_output=True)
    subprocess.run([sys.executable, "-c", THOUGHT, str(copy)], check=True)
    (tmp_path / "drive" / "Inbox" / "talk.json").write_text(json.dumps({
        "format": "abigail.exchange/1", "kind": "conversation", "id": "talk", "source": {"platform": "Elsewhere"},
        "conversation": {"title": "<b>not a tag</b>"}, "participants": [{"id": "p", "name": "Rowan", "role": "human"}],
        "contributions": [{"by": "p", "kind": "excerpt", "text": "It holds."}]}))
    providers = Providers([Provider(abigail(str(copy)))])
    server = Server(providers)
    server.home = copy
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield server
    server.shutdown()
    server.server_close()
    providers.close()


def test_a_person_reads_the_mind_answers_a_suggestion_and_puts_a_memory_right(server):
    api = pytest.importorskip("playwright.sync_api")
    ask = server.providers.ask
    asked = next(row for row in ask("work", {})["tasks"] if row["is"]["suggested_to_viewer"] and not row["is"]["blocked"])
    judged = next(row for row in ask("work", {})["tasks"] if row["is"]["to_reconsider"])
    with api.sync_playwright() as play:
        browser = play.chromium.launch(executable_path=os.environ.get("NOAH_BROWSER"))
        page, wrong = browser.new_page(), []
        page.set_default_timeout(10000)
        page.on("pageerror", lambda error: wrong.append(str(error)))
        page.on("console", lambda said: wrong.append(said.text) if said.type == "error" else None)
        page.goto(server.address)
        page.get_by_role("heading", name="The mind “mind”").wait_for()
        assert "key=" not in page.url and page.locator("#whose strong").inner_text() == "mind"
        assert page.locator(".parts li").count() >= 6
        page.locator("main").get_by_role("button", name=asked["what"]).first.wait_for()
        page.get_by_role("button", name="Something to report").click()
        page.locator("aside select").select_option("bad-suggestion")
        page.locator("aside textarea").fill("It came too early.")
        page.get_by_role("button", name="Note it").click()
        page.locator("aside h2", has_text="Noted").wait_for()
        page.get_by_role("link", name="The mind", exact=True).click()
        page.get_by_role("heading", name="How understanding has changed").wait_for()

        page.get_by_role("link", name="Work").click()
        page.locator("main").get_by_role("button", name=asked["what"]).click()
        page.get_by_role("button", name="I’ll take it on").click()
        page.locator("aside textarea").fill("I will do it on Monday.")
        page.get_by_role("button", name="Record it").click()
        page.locator("aside .steps").get_by_text("I will do it on Monday.").wait_for()
        after = next(row for row in ask("work", {})["tasks"] if row["task"] == asked["task"])
        assert after["is"]["undertaken_by_viewer"] and not after["is"]["suggested_to_viewer"]

        page.locator("main").get_by_role("button", name=judged["what"]).click()
        page.locator("aside").get_by_text("Look again, because").wait_for()
        page.get_by_role("button", name="Follow its relations").click()
        page.locator(".relations path").first.wait_for(state="attached")
        before = page.locator(".relations [data-side]").count()
        page.locator(".chips button").first.click()
        page.wait_for_function("count => document.querySelectorAll('.relations [data-side]').length < count", arg=before)
        page.locator(".chips button").first.click()
        page.wait_for_function("count => document.querySelectorAll('.relations [data-side]').length === count", arg=before)
        page.locator(".relations [data-side=left]", has_text="understanding").last.click()
        page.locator(".trail button.link").first.wait_for()
        page.get_by_role("button", name="Read it in full").click()
        page.get_by_role("button", name="Put this right").click()
        page.locator("aside textarea").fill("This was put right in the browser.")
        page.get_by_role("button", name="Record it").click()
        page.locator("aside h2", has_text="This was put right in the browser.").wait_for()

        page.get_by_role("link", name="Meaning", exact=True).click()
        page.get_by_role("link", name="Metaphysical Premises").wait_for()
        page.get_by_text("What this mind holds").wait_for()
        page.locator(".meanings", has_text="They gathered in a barn as well").first.wait_for(state="attached")
        page.get_by_role("searchbox").fill("gathering")
        page.get_by_role("button", name="Find").click()
        page.get_by_role("link", name="Hall as gathering", exact=True).click()
        page.get_by_role("heading", name="Hall as gathering").wait_for()
        page.locator(".meanings").get_by_text("so <i>these</i> walls are not needed").wait_for()  # as text
        page.get_by_role("link", name="this relationship").first.click()
        assert "[object" not in page.locator("main").inner_text()
        page.locator(".steps .was", has_text="Without the walls there is no gathering.").first.wait_for()
        page.get_by_role("button", name="Read the record").click()
        page.locator("aside h2", has_text="Hall as building").wait_for()
        page.get_by_role("link", name="Thinking", exact=True).click()
        page.locator("main summary", has_text="Whether the hall outlives its walls").wait_for()
        assert "Codex, a-model" in page.locator(".steps").first.inner_text()
        assert "The barn had served before." in page.locator("main").inner_text()

        page.get_by_role("link", name="Exchange").click()
        page.get_by_role("button", name="Import 1 new").click()
        page.get_by_text("waits for Abigail").wait_for()
        assert page.locator("main summary", has_text="<b>not a tag</b>").count() == 1 and not page.locator("main b").count()
        page.get_by_text("How it is set").wait_for()
        page.get_by_label("Done with").select_option("codex")
        page.get_by_label("Sessions a day, at most").fill("7")
        page.get_by_role("button", name="Keep these").click()
        page.get_by_text("Kept.").wait_for()
        ask("steer", {"action": "pause", "state": ""})  # so that no host is started in a test
        page.get_by_role("button", name="Start", exact=True).click()
        page.get_by_text("Paused. What arrives stays where it is.").wait_for(timeout=30000)
        assert page.get_by_text("of at most 7 sessions").count() == 1
        for name in ("sessions_a_day", "own_work_a_day", "think_a_day"):
            if not page.locator(f"input[name={name}]").is_visible():
                page.get_by_text("How it is set").click()
            page.fill(f"input[name={name}]", "")
        tells = page.locator("select[name=tells]")
        if tells.count():  # Abigail 0.8 and later
            tells.select_option("nothing")
        page.get_by_role("button", name="Keep these").click()
        page.get_by_text("sessions, without a limit").wait_for()
        if tells.count():
            assert ask("exchange", {})["automatic"]["settings"]["tells"] == "nothing"
        page.get_by_role("button", name="Stop", exact=True).click()
        page.get_by_text("does not run at present").wait_for(timeout=30000)
        page.get_by_role("searchbox", name="The subject of the briefing").fill("the browser")
        page.get_by_role("button", name="Show it").click()
        page.locator(".letter", has_text="This was put right in the browser.").wait_for()
        assert not list((server.home.parent / "drive" / "Outbox").iterdir())
        page.get_by_role("button", name="Send it").click()
        page.get_by_text("Sent. It is in").wait_for()
        assert len(list((server.home.parent / "drive" / "Outbox").iterdir())) == 2
        assert not wrong
        browser.close()
    assert "It came too early." in (server.home / "reports.jsonl").read_text()
    change = ask("understanding", {})["changes"][0]
    assert change["says"] == "This was put right in the browser." and change["by"] == "by hand"
