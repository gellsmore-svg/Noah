"""Open Noah on a mind."""

from __future__ import annotations

import argparse
import shlex
import shutil
import sys
import webbrowser
from pathlib import Path

from noah.provider import Provider, Providers
from noah.server import Server


def abigail(mind: str | None) -> list[str]:
    """The Abigail beside this Noah, or the one on the path."""
    beside = Path(sys.executable).parent / "abigail"
    found = str(beside) if beside.is_file() else shutil.which("abigail")
    if found is None:
        sys.exit("noah: Abigail was not found. Install Noah in the same environment as Abigail.")
    return [found, *(["--mind", mind] if mind else []), "view"]


def main() -> None:
    parser = argparse.ArgumentParser(prog="noah", description=(
        "See what a Digital Mind understands, the work it gives rise to, and how things are related. "
        "It runs until you stop it with Ctrl-C."))
    parser.add_argument("--mind", help="The mind to open. Without it, the one that 'abigail' opens.")
    parser.add_argument("--port", type=int, default=8797, help="A port on this machine. 0 takes any that is free.")
    parser.add_argument("--no-browser", action="store_true", help="Only print the address.")
    parser.add_argument("--provider", action="append", default=[], metavar="COMMAND",
                        help="Another component's program that answers as 'abigail view' does. May be given more than once.")
    args = parser.parse_args()
    providers = Providers([Provider(abigail(args.mind)), *(Provider(shlex.split(command)) for command in args.provider)])
    first = providers.hello()["providers"][0]
    if "unreachable" in first:
        providers.close()
        sys.exit(f"noah: {first['unreachable']}")
    try:
        server = Server(providers, args.port)
    except OSError as error:
        providers.close()
        sys.exit(f"noah: port {args.port} cannot be used ({error.strerror}). Another Noah may be open. Try --port 0.")
    print(f"Noah is open for {first.get('viewer') or 'someone unnamed'} at\n  {server.address}\nCtrl-C closes it.", flush=True)
    if not args.no_browser:
        webbrowser.open(server.address)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nClosed. Nothing was kept here.")
    finally:
        server.server_close()
        providers.close()
