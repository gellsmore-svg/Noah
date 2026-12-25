"use strict";
// Everything shown here was asked for a moment ago and is kept only while the page shows it.

const main = document.getElementById("main"), detail = document.getElementById("detail"), notice = document.getElementById("notice");
const state = { selected: null, about: "", filter: "all", trail: [], hidden: new Set(), open: new Set(), hello: null };

function h(tag, attributes = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(attributes || {})) {
    if (value === false || value == null) continue;
    if (name.startsWith("on")) node.addEventListener(name.slice(2), value);
    else node.setAttribute(name, value === true ? "" : value);
  }
  node.append(...flat(children));
  return node;
}
const flat = children => children.flat(Infinity).filter(child => child != null && child !== false && child !== "");
const put = (node, ...children) => node.replaceChildren(...flat(children));

async function ask(operation, given, body) {
  const query = given ? "?" + new URLSearchParams(given) : "";
  let response;
  try {
    response = await fetch(`/api/${operation}${query}`, body && {
      method: "POST", headers: { "Content-Type": "application/json", "X-Noah": "1" }, body: JSON.stringify(body) });
  } catch { throw new Error("Noah has been closed. Start it again, and open the address it prints."); }
  const answer = await response.json().catch(() => ({ error: "Open the address that Noah printed when it started." }));
  if (!response.ok) throw new Error(answer.error);
  return answer;
}

function say(text) { notice.textContent = text || ""; notice.hidden = !text; }
const day = at => at ? at.slice(0, 10) + " " + at.slice(11, 16) : "";
const words = text => (text || "").replaceAll("_", " ");
const list = (rows, make, none) => rows.length ? h("ul", { class: "list" }, rows.map(row => h("li", {}, make(row)))) : h("p", { class: "none" }, none);
const section = (title, count, ...body) => h("section", {}, h("h2", {}, title, " ", count == null ? null : h("small", {}, String(count))), body);
const link = (text, ref) => h("button", { class: "link", type: "button", onclick: () => select(ref) }, text);
const tag = (text, ask) => h("span", { class: ask ? "tag ask" : "tag" }, text);

function item(ref, title, ...rest) {
  return h("button", { class: "item", type: "button", "data-ref": ref, "aria-current": state.selected === ref && "true", onclick: () => select(ref) },
    h("span", {}, title), rest);
}
const meta = (...parts) => h("span", { class: "meta" }, parts.filter(Boolean).join(" · "));

// --- the mind -------------------------------------------------------------------------

async function showMind() {
  const found = await ask("understanding", { about: state.about });
  const box = h("input", { type: "search", name: "about", value: state.about, "aria-label": "What bears on these words", placeholder: "What do you want to know about?" });
  const memory = row => item(row.ref, row.says, meta(row.kind, row.from, day(row.at), state.about && row.because,
    row.leaned_on_by ? `${row.leaned_on_by} linked to it` : ""));
  return [
    h("form", { class: "ask", onsubmit: event => { event.preventDefault(); state.about = box.value.trim(); draw(); } }, box,
      h("button", { class: "main" }, "Look")),
    h("div", { class: "columns" },
      h("div", {},
        section(state.about ? `What bears on “${state.about}”` : "Understood lately", null, list(found.understanding, memory, "Nothing is held that bears on that.")),
        section("Not settled", found.unsettled.length, list(found.unsettled, memory, "No question or conflict is open."))),
      h("div", {},
        section("How understanding has changed", null, list(found.changes, row => item(row.ref,
          row.what === "withdrawn" ? `Withdrawn: ${row.was.says}` : row.says,
          row.what === "withdrawn" ? null : h("span", { class: "was" }, h("b", {}, "Before: "), row.was.says),
          meta(day(row.at), row.by, row.bears_on ? `${row.bears_on} other ${row.bears_on === 1 ? "memory rests" : "memories rest"} on it` : "nothing else rests on it",
            row.bears_on_is_complete ? "" : "more may")), "Nothing that was held has changed yet.")),
        section("What the work is for", found.intents.length, list(found.intents, row => item(row.ref, row.says,
          meta(`${row.open} open`, `${row.closed} closed`)), "No work serves an intent yet.")),
        found.questions.length || found.questions_waiting ? section("Questions taken up", found.questions.length,
          list(found.questions, row => item(row.ref, row.says, meta(row.state)), "None has been decided."),
          h("p", { class: "soft" }, `${found.questions_waiting} more wait on the agenda.`)) : null)),
  ];
}

// --- the work -------------------------------------------------------------------------

const STATES = [["all", "All open"], ["to_reconsider", "Look again"], ["awaiting_assessment", "Result to judge"], ["actionable", "Can be started"],
  ["ongoing", "Under way"], ["blocked", "Waiting"], ["put_off", "Put off"], ["closed", "Finished or let go"]];

async function showWork() {
  const { tasks, available } = await ask("work");
  if (!available) return [h("p", {}, "This mind keeps no tasks, because Jethro is not installed for it. Run ‘abigail setup’ with access to its repository.")];
  const chosen = tasks.filter(task => state.filter === "all" ? !task.is.closed : task.is[state.filter]);
  const names = people => people.map(row => row.name).join(", ");
  const card = task => item(task.ref, task.what,
    h("span", { class: "meta" }, tag(task.standing, task.is.to_reconsider), task.is.together ? tag("joint") : null,
      task.serves.length ? `for: ${task.serves.map(row => row.says).join("; ")}` : ""),
    task.in_question_because.length ? meta(task.in_question_because[0]) : meta(task.why[0]));
  const me = state.hello?.viewer || "you", group = (title, note, rows, none) => section(title, rows.length, h("p", { class: "soft" }, note), list(rows, card, none));
  const closed = state.filter === "closed";
  const yours = task => task.is.suggested_to_viewer || task.is.undertaken_by_viewer;
  return [
    h("div", { class: "chips", role: "group", "aria-label": "Which work" }, STATES.map(([key, title]) => {
      const count = tasks.filter(task => key === "all" ? !task.is.closed : task.is[key]).length;
      return h("button", { type: "button", "aria-pressed": String(state.filter === key), onclick: () => { state.filter = key; draw(); } }, `${title} ${count}`);
    })),
    closed ? group("Finished, declined, set aside or let go", "Kept, with why.", chosen, "Nothing yet.") : h("div", { class: "columns" },
      h("div", {},
        group(`Suggested to ${me}`, "Abigail’s suggestions. None is a commitment unless you make it one.", chosen.filter(task => task.is.suggested_to_viewer), "Nothing."),
        group(`Undertaken by ${me}`, "What you said you would do.", chosen.filter(task => task.is.undertaken_by_viewer), "Nothing.")),
      h("div", {},
        group("Abigail’s own work", "What Abigail has taken on.", chosen.filter(task => task.is.abigails && !task.is.together), "Nothing."),
        group("Joint work", "One task, with more than one person or mind in it.", chosen.filter(task => task.is.together), "Nothing.")),
      chosen.some(task => !yours(task) && !task.is.abigails) ? h("div", {}, group("Other people’s", "Suggested to or undertaken by someone else.",
        chosen.filter(task => !yours(task) && !task.is.abigails).map(task => ({ ...task, why: [names([...task.undertaken_by, ...task.suggested_to]) + ": " + (task.why[0] || "")] })), "")) : null),
  ];
}

// --- relations ------------------------------------------------------------------------

// Link names read from the thing in the middle outwards. These lead to what it comes from. The rest lead to what comes of it.
const SOURCES = new Set(["rests on", "depends on", "arose from", "serves", "is enough when", "waits for", "follows", "was said by", "was kept in",
  "came from", "consulted", "is in question because of", "fulfils", "was reported by", "takes up", "is part of", "is realised by the process", "answers", "refines"]);
const MOST = 5;

async function showRelations(ref) {
  if (!ref) {
    const [mind, work] = await Promise.all([ask("understanding", { limit: 6 }), ask("work")]);
    const go = row => h("button", { class: "item", type: "button", onclick: () => explore(row.ref, true) }, h("span", {}, row.says || row.what));
    return [h("p", {}, "Choose where to start. From there you follow one relation at a time."),
      h("div", { class: "columns" },
        section("Work", null, list(work.tasks.filter(task => !task.is.closed).slice(0, 6), go, "No open work.")),
        section("Changed lately", null, list(mind.changes, go, "Nothing has changed.")),
        section("Understood lately", null, list(mind.understanding, go, "Nothing yet.")))];
  }
  const node = await ask("look", { ref });
  if (state.trail.at(-1)?.ref !== node.ref) state.trail.push({ ref: node.ref, title: node.title, via: state.via });
  const kinds = [...new Set(node.links.map(row => row.type))].sort();
  const groups = left => kinds.filter(kind => SOURCES.has(kind) === left && !state.hidden.has(kind)).map(kind => {
    const rows = node.links.filter(row => row.type === kind), all = state.open.has(kind), shown = all ? rows : rows.slice(0, MOST);
    return h("div", {}, h("h3", {}, words(kind)), shown.map(row => h("button", {
      class: "item", type: "button", "data-side": left ? "left" : "right", "data-doubt": row.standing !== "supplied" && "true", title: row.basis,
      onclick: () => explore(row.to, false, kind) }, h("span", {}, row.title), h("span", { class: "kind" }, kindOf(row.to), row.standing === "supplied" ? "" : ` · ${row.standing}`))),
    rows.length > shown.length ? h("button", { class: "link", type: "button", onclick: () => { state.open.add(kind); draw(); } }, `${rows.length - shown.length} more`) : null);
  });
  const middle = h("div", { class: "middle" }, h("div", { class: "item", "data-middle": "true" }, h("span", { class: "kind" }, kindOf(node.ref),
    node.current === false ? " · no longer current" : ""), h("strong", {}, node.title),
    node.about.held_elsewhere ? h("span", { class: "meta" }, node.about.held_elsewhere) : null,
    h("span", { class: "meta" }, link("Read it in full", node.ref))));
  const left = groups(true), right = groups(false);
  const picture = h("div", { class: "relations" }, document.createElementNS("http://www.w3.org/2000/svg", "svg"),
    h("div", { class: "side" }, h("h2", {}, "What it comes from"), left.length ? left : h("p", { class: "none" }, "Nothing is recorded.")), middle,
    h("div", { class: "side" }, h("h2", {}, "What comes of it"), right.length ? right : h("p", { class: "none" }, "Nothing is recorded.")));
  requestAnimationFrame(() => join(picture));
  return [
    h("nav", { class: "trail", "aria-label": "The way here" }, state.trail.map((step, index) => [
      index ? h("span", { class: "soft" }, step.via ? `${words(step.via)} →` : "→") : null,
      index === state.trail.length - 1 ? h("strong", {}, step.title) : h("button", { class: "link", type: "button", title: step.title,
        onclick: () => { state.trail.length = index; state.via = step.via; explore(step.ref); } }, step.title)]),
      h("button", { class: "link", type: "button", onclick: () => { state.trail = []; location.hash = "#/explore"; } }, "Start elsewhere")),
    kinds.length > 1 ? h("div", { class: "chips", role: "group", "aria-label": "Relations shown" }, kinds.map(kind => h("button", {
      type: "button", "aria-pressed": String(!state.hidden.has(kind)), onclick: () => { state.hidden.has(kind) ? state.hidden.delete(kind) : state.hidden.add(kind); draw(); } },
      words(kind)))) : null,
    picture,
    node.more ? h("p", { class: "soft" }, `${node.more} more relations are not shown.`) : null,
    further(node.ref),
  ];
}

function further(ref) {
  const place = h("div"), pick = depth => h("button", { type: "button", onclick: async () => {
    put(place, h("p", { class: "soft" }, "Looking…"));
    try {
      const found = await ask("around", { ref, depth, limit: 80 });
      const rows = found.things.slice(1).filter(row => !row.path.some(step => state.hidden.has(step.type)));
      put(place, h("p", { class: "soft" }, `${rows.length} things. ` + (found.complete ? "This is all of them." : "There are more than are shown here, so do not read this as everything.")),
        h("ul", { class: "tree" }, rows.map(row => h("li", {}, h("button", { class: "link", type: "button", onclick: () => explore(row.ref, false, row.path.at(-1).type) }, row.title),
          h("div", { class: "way" }, row.path.map(step => words(step.type)).join(" → "), ` · ${kindOf(row.ref)}`)))));
    } catch (error) { put(place, h("p", {}, error.message)); }
  } }, `Within ${depth} steps`);
  return section("Further out", null, h("div", { class: "answers" }, pick(2), pick(3)), place);
}

const KINDS = { memory: "understanding", change: "a saved change", question: "a question on the agenda", enquiry: "an enquiry", passage: "a passage" };
function kindOf(ref) { const kind = ref.split("/")[1] || ""; return KINDS[kind] || (kind ? `${/^[aeiou]/.test(kind) ? "an" : "a"} ${kind}` : ""); }

function join(picture) {
  const svg = picture.querySelector("svg"), middle = picture.querySelector("[data-middle]");
  if (!middle || !picture.isConnected) return;
  const base = picture.getBoundingClientRect(), centre = middle.getBoundingClientRect(), y = centre.top + centre.height / 2 - base.top;
  svg.replaceChildren(...[...picture.querySelectorAll("[data-side]")].map(node => {
    const box = node.getBoundingClientRect(), left = node.dataset.side === "left", path = document.createElementNS(svg.namespaceURI, "path");
    const from = (left ? box.right : box.left) - base.left, to = (left ? centre.left : centre.right) - base.left, half = (from + to) / 2, at = box.top + box.height / 2 - base.top;
    path.setAttribute("d", `M${from} ${at} C${half} ${at} ${half} ${y} ${to} ${y}`);
    if (node.dataset.doubt) path.setAttribute("class", "ask");
    return path;
  }));
}
addEventListener("resize", () => { const picture = document.querySelector(".relations"); if (picture) join(picture); });

function explore(ref, afresh, via) {
  if (afresh) state.trail = [];
  state.via = via; state.open.clear();
  const next = "#/explore/" + encodeURIComponent(ref);
  if (location.hash === next) draw(); else location.hash = next;
}

// --- one thing in full ------------------------------------------------------------------

async function select(ref) {
  state.selected = ref;
  document.querySelectorAll("main .item[data-ref]").forEach(node => node.dataset.ref === ref ? node.setAttribute("aria-current", "true") : node.removeAttribute("aria-current"));
  try { showDetail(await ask("look", { ref })); } catch (error) { say(error.message); }
}

function showDetail(node) {
  state.selected = node.ref;
  detail.hidden = false;
  put(detail,
    h("p", { class: "soft" }, kindOf(node.ref), node.current === false ? " · no longer current" : ""), h("h2", {}, node.title),
    h("div", { class: "answers" }, h("button", { class: "main", type: "button", onclick: () => explore(node.ref, true) }, "Follow its relations"),
      h("button", { type: "button", onclick: () => { detail.hidden = true; state.selected = null; } }, "Close")),
    node.task ? taskParts(node) : node.revisions ? memoryParts(node) : otherParts(node),
    h("p", { class: "soft" }, node.ref));
  detail.scrollIntoView({ block: "nearest" });
}

const facts = rows => h("dl", { class: "facts" }, rows.filter(([, value]) => value != null && value !== "" && !(Array.isArray(value) && !value.length))
  .map(([name, value]) => [h("dt", {}, name), h("dd", {}, Array.isArray(value) ? value.map(one => h("div", {}, one)) : value)]));

function taskParts(node) {
  const task = node.task, links = kind => node.links.filter(row => row.type === kind).map(row => link(row.title, row.to));
  return [
    h("p", {}, tag(task.standing, task.standing === "to reconsider"), (node.about.aspects || []).join(", ")),
    task.reconsider_because ? [h("h3", {}, "Look again, because"), task.reconsider_because.map(text => h("p", {}, text))] : null,
    facts([["Why", task.why], ["Serves", links("serves")], ["Enough when", task.enough_when], ["Keeping to", task.constraints],
      ["Undertaken by", links("is undertaken by")], ["Suggested to", links("is suggested to")], ["Waits for", links("waits for")], ["Waiting to know", task.awaits],
      ["Waited for by", links("is waited for by")], ["Came from", links("arose from")], ["Follows", links("follows")], ["Enough so far for", task.enough_for], ["Worded before as", task.worded_before]]),
    h("h3", {}, "What it rests on"),
    list(task.rests_on, row => h("div", {}, row.says ? link(row.says, row.ref) : h("span", {}, ({ withdrawn: "Something that was withdrawn since", "no longer held": "Something this mind no longer holds" })[row.stands] || row.ref),
      row.now ? h("p", { class: "soft" }, "It now reads: ", link(row.now.says, row.now.ref)) : null, row.note ? h("p", { class: "soft" }, `${row.checked}: ${row.note}`) : null), "Nothing."),
    task.results.length ? [h("h3", {}, "What it produced"), list([...task.results].reverse(), row => h("div", {}, h("p", {}, row.found), h("p", { class: "soft" }, `${row.status} · ${day(row.at)}`)))] : null,
    answers(node),
    happened(task.history),
  ];
}

// Jethro also writes down each link it makes or ends. Those are kept back until they are asked for, so that the events can be read.
function happened(history) {
  const steps = rows => [...rows].reverse().map(row => h("li", {}, h("time", {}, [day(row.at), row.by].filter(Boolean).join(" · ")), h("strong", {}, row.what), " ", row.because,
    row.known_by && row.by !== "Abigail" ? h("div", { class: "soft" }, row.known_by) : null));
  const events = history.filter(row => !/^(relationship|revision|instance|reference) /.test(row.what)), hidden = history.length - events.length, line = h("ol", { class: "steps" }, steps(events));
  const all = h("button", { class: "link", type: "button", onclick: () => { put(line, steps(history)); all.remove(); } }, `Show ${hidden} more steps, where links were made or ended`);
  return [h("h3", {}, "What has happened"), line, hidden ? all : null];
}

const ANSWERS = { accept: ["I’ll take it on", "What you will do, in your words"], decline: ["No", "Why not"], later: ["Not now", "Why, or until when"], begin: ["I’ve started", "What you have begun"],
  done: ["I’ve done it", "What you did"], enough: ["It is enough", "What shows it"], "still enough": ["It still holds", "Why the change does not matter here"],
  release: ["I’m letting it go", "Why"], "that was misread": ["That isn’t what I meant", "What you meant"] };

function answers(node) {
  if (!node.viewer_can.length) return null;
  const place = h("div");
  return [h("h3", {}, `Your part, as ${state.hello?.viewer}`), h("div", { class: "answers" }, node.viewer_can.map(name => h("button", { type: "button", onclick: () => put(place, 
    inWords(ANSWERS[name][1], "", text => ask("answer", null, { task: node.task.task, answer: name, words: text }))) }, ANSWERS[name][0]))), place];
}

function inWords(label, value, act) {
  const box = h("textarea", { rows: 3, required: true, "aria-label": label, maxlength: 500 }), refused = h("p", { role: "alert" });
  box.value = value;
  const form = h("form", { onsubmit: async event => {
    event.preventDefault();
    const button = form.querySelector("button"); button.disabled = true;
    try { showDetail(await act(box.value.trim())); await draw(); } catch (error) { refused.textContent = error.message; button.disabled = false; }
  } }, h("label", {}, label, box), h("div", { class: "answers" }, h("button", { class: "main" }, "Record it")), refused);
  setTimeout(() => box.focus());
  return form;
}

function memoryParts(node) {
  const about = node.about, place = h("div"), latest = node.revisions[0];
  return [
    facts([["Kind", about.kind], ["From", about.attribution === "self" ? "Abigail’s own conclusion" : about.attribution || "someone unnamed"], ["In their words", about.quote && `“${about.quote}”`],
      ["Applies", about.context], ["Useful when", about.useful_when], ["Why it was kept", Object.entries(about.pertinence || {}).map(([name, text]) => `${name}: ${text}`)]]),
    ["rests on", "is relied on by", "gives grounds for", "contradicts", "answers", "supports", "refines"].map(kind => {
      const rows = node.links.filter(row => row.type === kind);
      return rows.length ? [h("h3", {}, words(kind)[0].toUpperCase() + words(kind).slice(1)), list(rows, row => h("div", {}, link(row.title, row.to), row.standing === "supplied" ? null : h("span", { class: "soft" }, ` (${row.standing})`)))] : null;
    }),
    node.revisions.length > 1 ? [h("h3", {}, "How it has read"), h("ol", { class: "steps" }, node.revisions.map(row => h("li", {}, h("time", {}, `${day(row.at)} · ${row.state}`), link(row.says, row.ref))))] : null,
    latest.state === "held now" ? h("div", { class: "answers" }, h("button", { type: "button", onclick: () => put(place, 
      h("p", { class: "soft" }, "The earlier wording stays readable, and finished work that rested on it is looked at again."),
      inWords("What it should say", latest.says, text => ask("correct", null, { ref: node.ref.split("@")[0], words: text }))) }, "Put this right")) : null, place,
  ];
}

function otherParts(node) {
  const plain = value => typeof value === "string" || typeof value === "number" ? String(value) : Array.isArray(value) ? value.map(plain).join("; ") : typeof value === "boolean" ? (value ? "yes" : "no")
    : Object.values(value || {}).filter(Boolean).map(plain).join(", ");
  const kinds = [...new Set(node.links.map(row => row.type))];
  return [facts(Object.entries(node.about).map(([name, value]) => [words(name), plain(value)])),
    kinds.map(kind => [h("h3", {}, words(kind)[0].toUpperCase() + words(kind).slice(1)), list(node.links.filter(row => row.type === kind), row => link(row.title, row.to))]),
    node.more ? h("p", { class: "soft" }, `${node.more} more are not shown.`) : null];
}

// --- which perspective ------------------------------------------------------------------

let drawing = 0;
async function draw() {
  const turn = ++drawing, [, place = "mind", rest] = location.hash.match(/^#\/(\w+)(?:\/(.+))?$/) || [];
  document.querySelectorAll("header nav a").forEach(node => node.hash === `#/${place}` ? node.setAttribute("aria-current", "page") : node.removeAttribute("aria-current"));
  try {
    const parts = await (place === "work" ? showWork() : place === "explore" ? showRelations(rest && decodeURIComponent(rest)) : showMind());
    if (turn !== drawing) return;
    put(main, parts);
    say(problem());
  } catch (error) { if (turn === drawing) say(error.message); }
}

function problem() {
  const lost = state.hello?.all.filter(row => row.unreachable).map(row => `${row.command} cannot be reached: ${row.unreachable}`) || [];
  if (state.hello?.paused) lost.push("This mind is paused, so nothing new is kept and nothing can be answered.");
  return lost.join(" ");
}

addEventListener("hashchange", () => { draw(); scrollTo(0, 0); });
addEventListener("focus", () => { if (!document.querySelector("textarea")) draw(); }); // a conversation may have changed something meanwhile
ask("hello").then(({ providers }) => {
  state.hello = { ...providers[0], all: providers };
  document.getElementById("whose").textContent = [state.hello.viewer && `Open for ${state.hello.viewer}`, state.hello.remembers].filter(Boolean).join(" · ");
}).catch(error => say(error.message)).finally(draw);
