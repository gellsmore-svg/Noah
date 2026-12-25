"""Open Noah on a mind."""

from __future__ import annotations

import argparse
import shlex
import shutil
import sys
import webbrowser
from pathlib import Path

from noah import __version__
from noah.provider import Provider, Providers
from noah.server import Server

USUAL = 8797


def abigail(mind: str | None) -> list[str]:
    """The Abigail delivered with this Noah, the one in the same environment, or the one on the path."""
    delivered = Path(__file__).resolve().parents[2]
    beside = Path(sys.executable).parent / ("abigail.exe" if sys.platform == "win32" else "abigail")
    if (delivered / "manifest.json").is_file() and (delivered / "abigail.py").is_file():
        program = [sys.executable, "-X", "utf8", str(delivered / "abigail.py")]
    elif found := str(beside) if beside.is_file() else shutil.which("abigail"):
        program = [found]
    else:
        sys.exit("noah: Abigail was not found. Install Noah in the same environment as Abigail.")
    return [*program, *(["--mind", mind] if mind else []), "view"]


def split(command: str) -> list[str]:
    """A command line into its parts. On Windows a backslash belongs to a path."""
    if sys.platform != "win32":
        return shlex.split(command)
    return [part[1:-1] if len(part) > 1 and part[0] == part[-1] == '"' else part for part in shlex.split(command, posix=False)]


def listen(providers: Providers, port: int | None) -> Server:
    """The usual port, or another free one when that is taken. A port that was asked for is used or refused."""
    try:
        return Server(providers, USUAL if port is None else port)
    except OSError as error:
        if port is None:
            return Server(providers, 0)
        providers.close()
        sys.exit(f"noah: port {port} cannot be used ({error.strerror}). Leave out --port to take one that is free.")


def main() -> None:
    parser = argparse.ArgumentParser(prog="noah", description=(
        "See what a Digital Mind understands, the work it gives rise to, and how things are related. "
        "It runs until you stop it with Ctrl-C."))
    parser.add_argument("--version", action="version", version=f"noah {__version__}")
    parser.add_argument("--mind", help="The mind to open, by name or folder. Without it, the one that 'abigail' opens.")
    parser.add_argument("--port", type=int, help=f"A port on this machine. Without it, {USUAL} or one that is free.")
    parser.add_argument("--no-browser", action="store_true", help="Only print the address.")
    parser.add_argument("--provider", action="append", default=[], metavar="COMMAND",
                        help="Another component's program that answers as 'abigail view' does. May be given more than once.")
    args = parser.parse_args()
    others = [Provider(split(command)) for command in args.provider]
    providers = Providers([Provider(abigail(args.mind), name="Abigail"), *others])
    found = providers.hello()["providers"]
    if all("unreachable" in row for row in found):
        providers.close()
        sys.exit(f"noah: {found[0]['unreachable']}")
    server, first = listen(providers, args.port), found[0]
    for row in found:
        if "unreachable" in row:
            print(f"{row['command']} cannot be reached: {row['unreachable']} The rest can be used.", file=sys.stderr)
    print(f"Noah is open on the mind '{first.get('name') or 'unknown'}' for {first.get('viewer') or 'someone unnamed'} at\n"
          f"  {server.address}\nCtrl-C closes it.", flush=True)
    if not args.no_browser:
        webbrowser.open(server.address)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nClosed. Nothing was kept here.")
    finally:
        server.server_close()
        providers.close()
