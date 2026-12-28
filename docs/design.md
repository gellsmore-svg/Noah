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
| `hello` | `owners`: whose references it can show. `instances`: for each owner, which instances it holds, such as the identity of one mind. Also `name`, `viewer` and `paused` where they apply |
| `look` (`ref`) | `ref`, `title`, `current`, `about`, `links` (`type`, `to`, `title`, `standing`, `basis`) and `more` |
| `around` (`ref`, `depth`, `limit`) | `things`, each with the `path` to it, and `complete` |

References use the contract the suite shares, `keturah.reference.v1`, so a reference in one component's links opens in the component that owns it. A reference
that names an instance goes only to the provider that holds that instance of that owner. The same key in another mind is something
else, so Noah never falls back to it. When nothing open holds what a reference names, Noah shows the reference and says so, and refuses
to act on it. A reference that names no instance is refused when more than one provider could hold it.

Every provider is greeted at the same time. One that cannot be reached is named, and tried again after 15 seconds. The others are not
held up by it.

The first provider is the mind, and also answers `understanding`, `work`, `answer`, `correct` and `report`.
It answers `graph`, `mind_itself` and `thinking` too, for the pages *Meaning* and *Thinking*: the web of things and relationships with its history, what the mind counts of itself and
what changed in it, and what is thought about, why, and what goes first. All of it is read when the page asks. Noah keeps nothing of it and works out no counts of its own. An Abigail that is
older does not know these, and the pages say so.

## What is refused

The printed address holds a key made for that run, exchanged for a cookie that scripts cannot read. A request is refused
without it, under another host name, or, for an action, from another origin. Actions are never sent twice. If the mind stops
while answering, Noah says that the outcome is not known and asks you to look.

## Not here yet

- What one person may see and another may not. Abigail says that a mind has one audience, and Noah shows no more than it is
  given, so this can be added where the records are kept.
- Phones and other machines. That needs real sign-in, not a wider port.
