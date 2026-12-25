"""Noah on a real mind, in a real browser: Abigail, Tirzah and Jethro as installed, with no stand-in.

Set NOAH_MIND to a mind made for this, since the test answers a suggestion and corrects a memory in it. It is copied first.
NOAH_BROWSER may name a Chromium. The person in this test is simulated.
"""

import os
import shutil
import threading

import pytest

from noah.cli import abigail
from noah.provider import Provider, Providers
from noah.server import Server

MIND = os.environ.get("NOAH_MIND")
pytestmark = pytest.mark.skipif(not MIND, reason="set NOAH_MIND to a mind made for testing")


@pytest.fixture
def server(tmp_path):
    copy = shutil.copytree(MIND, tmp_path / "mind")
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
        page.locator(".relations [data-side=left]", has_text="understanding").last.click()
        page.locator(".trail button.link").first.wait_for()
        page.get_by_role("button", name="Read it in full").click()
        page.get_by_role("button", name="Put this right").click()
        page.locator("aside textarea").fill("This was put right in the browser.")
        page.get_by_role("button", name="Record it").click()
        page.locator("aside h2", has_text="This was put right in the browser.").wait_for()
        assert not wrong
        browser.close()
    assert "It came too early." in (server.home / "reports.jsonl").read_text()
    change = ask("understanding", {})["changes"][0]
    assert change["says"] == "This was put right in the browser." and change["by"] == "by hand"
