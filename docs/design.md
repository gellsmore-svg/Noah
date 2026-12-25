# How Noah is built

```
browser  ──HTTP on 127.0.0.1──  noah  ──lines of JSON──  abigail view  ──  Tirzah, Jethro
```

`noah` starts `abigail view` as a child process and ends it when it closes. There is no service to install and no copy to go
stale. `src/noah/provider.py` is the pipe, `src/noah/server.py` is what the browser may ask, and `src/noah/static/` is the page.

## Showing another component

A provider is a program that reads a JSON object a line, `{"id": 1, "op": "look", "ref": "owner:instance/kind/identifier@revision"}`, and
writes `{"id": 1, "ok": true, "result": {...}}` or `{"id": 1, "ok": false, "error": "why"}`. Add it with `--provider COMMAND`.

| `op` | Result |
|---|---|
| `hello` | `owners`: whose references it can show. Also `viewer` and `paused` where they apply |
| `look` (`ref`) | `ref`, `title`, `current`, `about`, `links` (`type`, `to`, `title`, `standing`, `basis`) and `more` |
| `around` (`ref`, `depth`, `limit`) | `things`, each with the `path` to it, and `complete` |

References use the contract the suite shares, `keturah.reference.v1`, so a reference in one component's links opens in the component that owns it. When no provider
answers for an owner, Noah shows the reference and says that nothing connected can show it. It does not guess.

The first provider is the mind, and also answers `understanding`, `work`, `answer` and `correct`.

## What is refused

The printed address holds a key made for that run, exchanged for a cookie that scripts cannot read. A request is refused
without it, under another host name, or, for an action, from another origin. Actions are never sent twice. If the mind stops
while answering, Noah says that the outcome is not known and asks you to look.

## Not here yet

- What one person may see and another may not. Abigail says that a mind has one audience, and Noah shows no more than it is
  given, so this can be added where the records are kept.
- Phones and other machines. That needs real sign-in, not a wider port.
