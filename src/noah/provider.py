"""The components that hold things, each asked over a pipe.

A provider is a program that reads one JSON request a line and writes one JSON answer a line. ``abigail view`` is one.
It is asked ``hello`` first, and says which owners' things it can show, and of which instance: one mind's memory is not
another's, even under the same key. A reference is then sent only to the provider that holds that owner's instance.
Noah keeps no copy of any answer.
"""

from __future__ import annotations

import json
import queue
import re
import subprocess
import threading
import time
from collections import deque
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ACTS = ("answer", "correct", "report", "take_in", "send", "steer", "arrange")
# keturah.reference.v1: owner[:instance]/kind/identifier[@revision]
REFERENCE = re.compile(r"([a-z][a-z0-9._-]{0,39})(?::([A-Za-z0-9._-]{1,100}))?/([a-z][a-z0-9._-]{0,39})/.")
AGAIN = 15  # seconds before a provider that could not be reached is tried again only to see whether it is back


class Refused(Exception):
    """The provider answered, and the answer was no. Its reason is meant to be read."""


class Unreachable(Exception):
    """The provider did not answer."""


class Provider:
    """One program, started when it is first asked and ended with Noah."""

    def __init__(self, command: list[str], wait: float = 30, name: str | None = None):
        self.command, self.wait, self.name = command, wait, name or Path(command[0]).stem
        self._process, self._answers, self._said = None, None, deque(maxlen=20)
        self._number, self._turn = 0, threading.Lock()
        # What it last said it holds. This stays when the provider stops, so that its things are not sought elsewhere.
        self.known: dict | None = None
        self._lost: tuple[float, str] | None = None

    def _start(self):
        try:
            self._process = subprocess.Popen(self.command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                             text=True, encoding="utf-8", errors="replace")
        except OSError as error:
            raise Unreachable(f"{self.command[0]} could not be started: {error.strerror}.") from error
        self._answers, self._said = queue.Queue(), deque(maxlen=20)
        threading.Thread(target=self._read, args=(self._process, self._answers), daemon=True).start()
        self._errors = threading.Thread(target=self._said.extend, args=(self._process.stderr,), daemon=True)
        self._errors.start()

    @staticmethod
    def _read(process, answers):
        for line in process.stdout:
            answers.put(line)
        answers.put(None)

    def ask(self, operation: str, _patience: float | None = None, **arguments):
        """One question at a time. A provider that has stopped is started again for the next question.

        Nothing is sent twice. Whoever acted is told that the outcome is not known, and can look.
        """
        wait = self.wait if _patience is None else _patience
        if not self._turn.acquire(timeout=wait):
            raise Unreachable(f"{self.name} is still busy with an earlier question.")
        try:
            if self._process is None or self._process.poll() is not None:
                self._start()
            self._number += 1
            try:
                self._process.stdin.write(json.dumps({"id": self._number, "op": operation, **arguments}) + "\n")
                self._process.stdin.flush()
                line = self._answers.get(timeout=wait)
                answer = None if line is None else json.loads(line)
                if answer is not None and (not isinstance(answer, dict) or "ok" not in answer):
                    answer = None
            except (OSError, ValueError, queue.Empty):
                answer = None
            if answer is None:
                self._process.kill()
                self._process.wait()
                self._errors.join(timeout=2)
                said = [text.strip() for text in self._said if text.strip()]
                self._process = None
                unknown = " Look again before repeating it: it may have been recorded." if operation in ACTS else ""
                raise Unreachable((said[-1] if said else f"{self.name} stopped without an answer.") + unknown)
        finally:
            self._turn.release()
        if not answer["ok"]:
            if answer["error"].startswith("op must be one of"):
                raise Refused(f"What {self.name} runs on is older than this page and does not know it yet. An upgrade brings it.")
            raise Refused(answer["error"])
        return answer["result"]

    def hello(self) -> dict:
        """What it holds. One that was just found unreachable is not waited for again at once."""
        if self._lost and time.monotonic() - self._lost[0] < AGAIN:
            raise Unreachable(self._lost[1])
        try:
            self.known, self._lost = self.ask("hello", _patience=min(self.wait, 10)), None
        except (Refused, Unreachable) as error:
            self._lost = (time.monotonic(), str(error))
            raise Unreachable(str(error)) from error
        return self.known

    def holds(self, owner: str, instance: str | None) -> bool:
        """Whether it has said that it holds this owner's things, and this instance of them if one is named."""
        if self.known is None or owner not in self.known.get("owners", ()):
            return False
        return instance is None or instance in self.known.get("instances", {}).get(owner, ())

    def close(self):
        with self._turn:
            if self._process is not None and self._process.poll() is None:
                self._process.stdin.close()
                try:
                    self._process.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    self._process.kill()


class Providers:
    """Every provider, and which of them answers for what. The first is the mind that Noah was opened on."""

    def __init__(self, providers: list[Provider]):
        self.providers = providers

    def hello(self) -> dict:
        """What each can show, asked all at once. One that cannot be reached is named, and the others still answer."""
        def greet(provider):
            try:
                return {"command": provider.name, **provider.hello()}
            except Unreachable as error:
                return {"command": provider.name, **(provider.known or {"owners": []}), "unreachable": str(error)}
        with ThreadPoolExecutor(len(self.providers)) as pool:
            return {"providers": list(pool.map(greet, self.providers))}

    def answering_for(self, ref: str) -> Provider | None:
        """The provider that holds what a reference names, or none. It never settles for the same key in another mind."""
        named = REFERENCE.match(ref)
        if named is None:
            return self.providers[0]  # a bare key means the mind that is open
        found = [provider for provider in self.providers if provider.holds(named[1], named[2])]
        if not found and any(provider.known is None for provider in self.providers):
            self.hello()
            found = [provider for provider in self.providers if provider.holds(named[1], named[2])]
        if len(found) > 1:
            if named[2] is None:
                raise Refused(
                    f"{ref} does not say which {named[1]} it belongs to, and {len(found)} are open here. Use the full reference.")
            raise Refused(
                f"More than one program here answers for {named[1]}:{named[2]}, and Noah cannot tell which is right. Open one.")
        return found[0] if found else None

    def ask(self, operation: str, arguments: dict) -> dict:
        ref = arguments.get("ref") or arguments.get("task")
        provider = self.answering_for(ref) if ref else self.providers[0]
        if provider is not None:
            return provider.ask(operation, **arguments)
        silent = [row.name for row in self.providers if row.known is None]
        why = "Nothing that is open here holds this. The reference is still good." + (
            f" It may belong to {', '.join(silent)}, which cannot be reached." if silent else "")
        if operation in ACTS:
            raise Refused(why + " Nothing was changed.")
        return self._elsewhere(operation, arguments, why)

    def _elsewhere(self, operation, arguments, why) -> dict:
        """Something held elsewhere. The open mind may still know what it has to do with, but not what it says now."""
        asked = REFERENCE.match(arguments["ref"])
        try:
            answer = self.providers[0].ask(operation, **arguments)
        except (Refused, Unreachable):
            answer = {}
        if operation == "around":
            return answer or {"things": [], "complete": False}
        named = REFERENCE.match(str(answer.get("ref", "")))
        if named is None or named.groups() != asked.groups():
            answer = {"title": arguments["ref"], "links": [], "more": 0}
        return {**answer, "ref": arguments["ref"], "service": asked[1], "kind": asked[3], "current": None,
                "about": {**(answer.get("about") or {}), "held_elsewhere": why}}

    def close(self):
        for provider in self.providers:
            provider.close()
