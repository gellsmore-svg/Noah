"""The components that hold things, each asked over a pipe.

A provider is a program that reads one JSON request a line and writes one JSON answer a line. ``abigail view`` is one.
When it starts it is asked ``hello``, and says which owners' things it can show. A reference is then sent to the provider
of its owner. Noah keeps no copy of any answer.
"""

from __future__ import annotations

import json
import queue
import re
import subprocess
import threading

ACTS = ("answer", "correct")
OWNER = re.compile(r"([a-z][a-z0-9._-]{0,39})(?::[A-Za-z0-9._-]{1,100})?/([a-z][a-z0-9._-]{0,39})/.")  # keturah.reference.v1


class Refused(Exception):
    """The provider answered, and the answer was no. Its reason is meant to be read."""


class Unreachable(Exception):
    """The provider did not answer."""


class Provider:
    """One program, started when it is first asked and ended with Noah."""

    def __init__(self, command: list[str], wait: float = 30):
        self.command, self.wait = command, wait
        self._process, self._answers, self._number, self._turn = None, None, 0, threading.Lock()

    def _start(self):
        try:
            self._process = subprocess.Popen(self.command, stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                             text=True, encoding="utf-8")
        except OSError as error:
            raise Unreachable(f"{self.command[0]} could not be started: {error.strerror}.") from error
        self._answers = queue.Queue()
        threading.Thread(target=self._read, args=(self._process, self._answers), daemon=True).start()

    @staticmethod
    def _read(process, answers):
        for line in process.stdout:
            answers.put(line)
        answers.put(None)

    def ask(self, operation: str, **arguments):
        """One question at a time. A provider that has stopped is started again for the next question.

        Nothing is sent twice. Whoever acted is told that the outcome is not known, and can look.
        """
        with self._turn:
            if self._process is None or self._process.poll() is not None:
                self._start()
            self._number += 1
            try:
                self._process.stdin.write(json.dumps({"id": self._number, "op": operation, **arguments}) + "\n")
                self._process.stdin.flush()
                line = self._answers.get(timeout=self.wait)
            except (OSError, queue.Empty):
                line = None
            if line is None:
                self._process.kill()
                said = self._process.stderr.read().strip().splitlines()
                self._process.wait()
                self._process = None
                unknown = " Look again before repeating it: it may have been recorded." if operation in ACTS else ""
                raise Unreachable((said[-1] if said else f"{self.command[0]} stopped without an answer.") + unknown)
            answer = json.loads(line)
        if not answer["ok"]:
            raise Refused(answer["error"])
        return answer["result"]

    def close(self):
        with self._turn:
            if self._process is not None and self._process.poll() is None:
                self._process.stdin.close()
                try:
                    self._process.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    self._process.kill()


class Providers:
    """Every provider, and which of them answers for what."""

    def __init__(self, providers: list[Provider]):
        self.providers = providers

    def hello(self) -> dict:
        """What each can show. One that cannot be reached is named, and the others still answer."""
        found = []
        for provider in self.providers:
            try:
                found.append({"command": provider.command[0].rsplit("/", 1)[-1], **provider.ask("hello")})
            except (Refused, Unreachable) as error:
                found.append({"command": provider.command[0].rsplit("/", 1)[-1], "owners": [], "unreachable": str(error)})
        return {"providers": found}

    def answering_for(self, ref: str) -> Provider | None:
        """The provider for a reference. A bare key goes to the first, which is the mind that Noah was opened on."""
        named = OWNER.match(ref)
        if named is None or len(self.providers) == 1:
            return self.providers[0]
        for provider in self.providers:
            if named[1] in provider.ask("hello")["owners"]:
                return provider
        return None

    def ask(self, operation: str, arguments: dict) -> dict:
        ref = arguments.get("ref")
        provider = self.answering_for(ref) if ref else self.providers[0]
        if provider is None:
            return {"ref": ref, "title": ref, "current": None, "links": [], "more": 0,
                    "kind": OWNER.match(ref)[2], "service": OWNER.match(ref)[1],
                    "about": {"held_elsewhere": "Nothing that is connected here can show this. The reference is still good."}}
        return provider.ask(operation, **arguments)

    def close(self):
        for provider in self.providers:
            provider.close()
