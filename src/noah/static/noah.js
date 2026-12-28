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

// --- the overview ----------------------------------------------------------------------

const SHOWN = 4;
const all = (count, place, filter) => count > SHOWN ? h("button", { class: "link", type: "button",
  onclick: () => { if (filter) state.filter = filter; location.hash = place; } }, `All ${count}`) : null;

// Each part is asked for on its own, so that one that fails does not hide the others.
async function showOverview() {
  const [mind, work] = await Promise.all([ask("understanding", { limit: 8 }), ask("work")].map(part => part.catch(error => ({ failed: error.message }))));
  const hello = state.hello || {}, me = hello.viewer || "you", tasks = (work.tasks || []).filter(task => !task.is.closed);
  const memory = row => item(row.ref, row.says, meta(row.kind, row.from, day(row.at)));
  const task = row => item(row.ref, row.what, h("span", { class: "meta" }, tag(row.standing, row.is.to_reconsider), row.in_question_because[0] || row.why[0]));
  const works = (title, note, rows, filter, none) => section(title, rows.length, h("p", { class: "soft" }, note), list(rows.slice(0, SHOWN), task, none), all(rows.length, "#/work", filter));
  const lacking = work.failed ? work.failed : work.available ? "" : "This mind keeps no tasks, because Jethro is not here.";
  const waits = tasks.filter(row => row.is.to_reconsider || row.is.awaiting_assessment || row.is.blocked);
  const parts = (hello.components || []), lost = parts.filter(row => !row.available);
  const others = (hello.all || []).slice(1);
  return [
    h("section", {}, h("h2", {}, hello.name ? `The mind “${hello.name}”` : "No mind is open"),
      facts([["May remember", hello.remembers || "Nothing: retention is off"], ["For", hello.viewer], ["State", hello.paused ? "Paused. Nothing new is kept." : hello.unreachable ? "It cannot be reached." : "Open"],
        ["Not followed yet", hello.not_yet_followed ? `${hello.not_yet_followed} changes have not reached the work yet` : ""],
        ["Usual wait", hello.speed?.messages ? `${(hello.speed.usual_ms / 1000).toFixed(1)} s before each message, at most ${(hello.speed.slowest_ms / 1000).toFixed(1)} s` : ""],
        ["Last saved", day(hello.care?.filter(row => row.what === "saved").at(-1)?.at) || (hello.name ? "Never. ‘abigail backup FILE’ saves it." : "")],
        ["Other minds here", hello.others?.length ? `${hello.others.join(", ")}. Each opens on its own, with ‘noah --mind NAME’.` : ""],
        ["Identity", hello.mind], ["Version", [hello.version && `Abigail ${hello.version}`, hello.distribution && `distribution ${hello.distribution}`].filter(Boolean).join(", ")]]),
      parts.length ? h("ul", { class: "parts", "aria-label": "Components" }, parts.map(row => h("li", {}, tag(row.available ? row.name : `${row.name} is missing`, !row.available)))) : null,
      lost.map(row => h("p", { class: "soft" }, `${row.name}: ${row.why}`)),
      others.map(row => h("p", { class: "soft" }, row.unreachable ? `${row.command} cannot be reached. ${row.unreachable}` : `Also open: ${row.name || row.command}, for what it holds itself.`))),
    h("div", { class: "columns" },
      h("div", {},
        lacking ? h("p", { class: "none" }, lacking) : [
          works(`Suggested to ${me}`, "Suggestions, until you take one on.", tasks.filter(row => row.is.suggested_to_viewer), "all", "Nothing is suggested."),
          works(`Undertaken by ${me}`, "What you said you would do.", tasks.filter(row => row.is.undertaken_by_viewer), "all", "Nothing."),
          works("Waiting for understanding or evidence", "Work with something to find out, to judge or to look at again.", waits, waits.some(row => row.is.to_reconsider) ? "to_reconsider" : "blocked", "Nothing is waiting."),
          works("Abigail’s part", "What Abigail has taken on, alone or with others.", tasks.filter(row => row.is.abigails), "all", "Nothing.")]),
      mind.failed ? h("div", {}, h("p", { class: "none" }, mind.failed)) : h("div", {},
        section("Changed lately", null, list(mind.changes.slice(0, SHOWN), row => item(row.ref, row.what === "withdrawn" ? `Withdrawn: ${row.was.says}` : row.says,
          row.what === "withdrawn" ? null : h("span", { class: "was" }, h("b", {}, "Before: "), row.was.says), meta(day(row.at), row.by)), "Nothing that was held has changed yet.")),
        section("What it attends to", null, h("p", { class: "soft" }, "Open questions and conflicts, and what the work is for."),
          list([...mind.unsettled.slice(0, SHOWN).map(row => () => memory(row)), ...mind.intents.filter(row => row.open).slice(0, SHOWN).map(row => () => item(row.ref, row.says, meta("a purpose", `${row.open} open`)))],
            make => make(), "Nothing is open.")),
        section("Understood lately", null, list(mind.understanding.slice(0, SHOWN), memory, "Nothing has been kept yet. Talk with it first."),
          h("a", { href: "#/mind" }, "Ask what it understands")))),
  ];
}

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

// --- the web of meaning ------------------------------------------------------------------

const HOLDS = { stated: "stated", held: "held", inferred: "inferred", candidate: "proposed, not taken as so", unresolved: "not settled", withdrawn: "withdrawn" };
const open = (row, text) => row.ref ? h("a", { href: "#/meaning/" + encodeURIComponent(row.ref) }, text || row.is) : h("span", {}, text || row.is);
const account = one => [h("p", {}, h("strong", {}, one.label), " ", tag(HOLDS[one.standing] || one.standing, ["candidate", "unresolved", "inferred"].includes(one.standing)),
    h("span", { class: "meta" }, `as ${one.as_understood_by} understands it`, one.in_context ? ` · in ${one.in_context}` : "")),
  h("blockquote", {}, one.meaning)];
const between = row => h("p", {}, open(row.from), " → ", open(row.to), " ", h("small", {}, h("a", { href: "#/meaning/" + encodeURIComponent(row.ref) }, "this relationship")));
// Grounds and senses are lists of keys. How many came or went is said here, and the record shows which.
const told = value => value == null || value === "" ? "nothing" : Array.isArray(value) ? value.map(one => typeof one === "string" ? one : Array.isArray(one) ? one[1] : one.ref ? one.ref[1] : one.is || one.key || "").join(", ") || "nothing" : String(value);
const beforeAfter = changes => Object.entries(changes || {}).map(([name, one]) => one.before == null ? h("p", {}, h("b", {}, `${words(name)}: `), told(one.after))
  : [h("p", { class: "was" }, h("b", {}, `${words(name)}, before: `), told(one.before)), h("p", {}, h("b", {}, "After: "), told(one.after))]);

function searchMeaning(value) {
  const box = h("input", { type: "search", name: "find", value: value || "", "aria-label": "Find a thing, premise or relationship", placeholder: "Find a thing, a premise or a relationship by its words" });
  return h("form", { class: "ask", onsubmit: event => { event.preventDefault(); state.find = box.value.trim(); if (location.hash === "#/meaning") draw(); else location.hash = "#/meaning"; } }, box, h("button", { class: "main" }, "Find"));
}

async function showMeaning(ref) {
  if (ref) return showOneMeaning(ref);
  const [found, itself, changed] = await Promise.all([ask("graph", state.find ? { find: state.find } : {}), ask("mind_itself", { part: "measures" }), ask("mind_itself", { part: "changes", ...(state.since ? { since: state.since } : {}) })]);
  const rows = state.find ? [...found.in_the_graph, ...found.memories] : found.catalogue;
  return [
    searchMeaning(state.find),
    h("div", { class: "columns" },
      h("div", {}, section(state.find ? `What shares words with “${state.find}”` : "Where to begin", null, h("p", { class: "soft" }, state.find ? "Found by words, wherever it belongs." : found.note),
        list(rows, row => h("div", { class: "meanings" }, h("p", {}, open(row), " ", h("span", { class: "meta" }, row.directly_related == null ? words(row.sort) : `${row.directly_related} directly related`)), row.description ? h("p", { class: "soft" }, row.description) : null), "Nothing shares words with that.")),
        state.find ? h("button", { class: "link", type: "button", onclick: () => { state.find = ""; draw(); } }, "Back to where to begin") : null),
      h("div", {}, changes(changed), counts(itself))),
  ];
}

function changes(found) {
  const pick = h("input", { type: "date", "aria-label": "Changes since", value: (state.since || "").slice(0, 10), onchange: () => { state.since = pick.value; draw(); } });
  const numbers = Object.entries(found.counts).filter(([, count]) => count).map(([name, count]) => `${count} ${words(name)}`);
  const related = row => h("div", { class: "meanings" }, between(row), (row.means || []).map(account));
  const revised = row => h("div", { class: "meanings" }, h("p", {}, row.between.join(" → ")), row.steps.map(step => [h("p", { class: "soft" }, `${words(step.did)}, because: ${step.because}`),
    step.changed.map(one => beforeAfter(one.changes)), step.added.map(one => [h("p", { class: "soft" }, "Now also understood as:"), account({ as_understood_by: "Abigail", standing: "held", ...one })])]));
  const reworded = row => h("div", { class: "meanings" }, h("p", {}, open(row, row.is || row.says)), typeof row.changes === "object" ? beforeAfter(row.changes) : null);
  return section("What changed in it", null, h("label", { class: "soft" }, "Since ", pick), h("p", {}, numbers.join(", ") || "Nothing changed."),
    found.relationships_changed?.length ? [h("h3", {}, "Relationships that mean something else now"), found.relationships_changed.map(revised)] : null,
    [...(found.memories_changed || []), ...(found.things_changed || [])].length ? [h("h3", {}, "Put otherwise"), [...(found.memories_changed || []), ...(found.things_changed || [])].map(reworded)] : null,
    found.relationships_added?.length ? h("details", {}, h("summary", {}, `New relationships, ${found.relationships_added.length} shown`), found.relationships_added.map(related)) : null,
    found.may_bear_on?.length ? h("details", {}, h("summary", {}, "What this may bear on"), list(found.may_bear_on, row => open(row), ""), found.may_bear_on_is_complete ? null : h("p", { class: "soft" }, "There is more than was followed.")) : null);
}

function counts(found) {
  const extra = row => Object.entries(row).filter(([name, value]) => !["unit", "count", "means", "counted_in"].includes(name) && value && (typeof value !== "object" || Object.keys(value).length))
    .map(([name, value]) => h("p", { class: "soft" }, `${words(name)}: `, typeof value === "object" ? Object.entries(value).map(([key, number]) => `${words(key)} ${number}`).join(", ") : String(value)));
  return section("What this mind holds", null, h("p", { class: "soft" }, found.not_measured),
    found.measures.filter(row => row.count || /CUV/.test(row.unit)).map(row => h("div", { class: "count-row" }, h("strong", {}, row.count.toLocaleString()), h("div", {}, row.unit, h("p", { class: "soft" }, row.means), extra(row), h("p", { class: "soft" }, `Counted in: ${row.counted_in}`)))),
    h("p", { class: "soft" }, `After change ${found.at.change}. Units with a count of 0 are left out.`));
}

async function showOneMeaning(ref) {
  const node = await ask("graph", { ref, ...(state.asOf ? { as_of: state.asOf } : {}) });
  const about = facts([["Known also as", node.aliases], ["Because", node.because], ["Kind", node.kind], ["From", typeof node.from === "string" ? node.from : null], ["Applies", node.context], ["Told apart", node.distinct]]);
  const step = row => h("li", {}, h("time", {}, day(row.at)), row.did ? h("strong", {}, words(row.did)) : null, row.says ? h("p", {}, row.says) : null, row.because ? h("p", { class: "soft" }, `Because: ${row.because}`) : null,
    Array.isArray(row.changed) ? row.changed.map(one => beforeAfter(one.changes)) : beforeAfter(row.changed), (row.added || []).map(one => account({ as_understood_by: "Abigail", standing: "held", ...one })));
  const bears = node.a_change_bears_on;
  return [
    searchMeaning(""), h("p", {}, h("a", { href: "#/meaning" }, "Where to begin")),
    h("div", { class: "columns" },
      h("div", {}, h("section", {}, h("h2", {}, node.is), h("p", { class: "soft" }, words(node.sort), node.current === false ? " · no longer how it stands" : ""), node.description ? h("p", {}, node.description) : null,
        node.means ? [between({ ...node, from: node.from, to: node.to, ref: node.ref }), node.means.map(account)] : null, about,
        h("div", { class: "answers" }, h("button", { type: "button", onclick: () => select(node.ref) }, "Read the record"), h("button", { type: "button", onclick: () => explore(node.ref, true) }, "Follow its relations"))),
        section("What it is related to", node.relationships.length, node.relationships.length ? node.relationships.map(row => h("div", { class: "meanings" }, between(row), row.means.map(account),
          row.changed_since ? h("p", { class: "soft" }, "One end has been revised since this was said.") : null)) : h("p", { class: "none" }, "Nothing yet."), node.more ? h("p", { class: "soft" }, "There are more than are shown.") : null)),
      h("div", {}, node.history?.length ? section("How it came to be this", null, h("ol", { class: "steps" }, node.history.map(step))) : null,
        bears ? section("What a change to it bears on", bears.items.length, h("p", { class: "soft" }, "A reason to look again. It does not say that anything is wrong."),
          list(bears.items, row => h("div", {}, open(row), h("p", { class: "soft" }, `${row.steps} ${row.steps === 1 ? "step" : "steps"} away`)), "Nothing that was related to it."), bears.complete ? null : h("p", { class: "soft" }, "There is more than was followed.")) : null)),
  ];
}

// --- what Abigail thinks about by herself ------------------------------------------------

async function showThinking() {
  const found = await ask("thinking");
  const going = found.undertakings.filter(row => row.state === "under way" || row.state === "resting"), ended = found.undertakings.filter(row => !going.includes(row));
  const undertaking = row => h("details", { open: row.state === "under way" }, h("summary", {}, h("strong", {}, row.matter), " ", tag(row.state, row.state !== "finished"), h("span", { class: "meta" }, words(row.process), row.worked_on_by.length ? ` · ${row.worked_on_by.join("; ")}` : "")),
    row.end ? [h("p", {}, row.end.account), row.end.remains ? h("p", { class: "soft" }, `Still open: ${row.end.remains}`) : null] : null,
    row.resting ? h("p", { class: "soft" }, `It rests, because: ${row.resting.because} It goes on when: ${(row.resting.until || []).join("; ")}`) : null,
    row.found.length ? h("ol", { class: "steps" }, row.found.map(note => h("li", {}, h("time", {}, `${day(note.at)} · ${note.by}`), note.found))) : h("p", { class: "none" }, "Nothing was found yet."),
    row.next?.length && !row.end ? h("p", { class: "soft" }, `Next: ${row.next.map(one => one.do || one.step).join("; ")}`) : null,
    h("p", {}, h("button", { class: "link", type: "button", onclick: () => select(row.ref) }, "Read the record"), row.task ? [" ", h("button", { class: "link", type: "button", onclick: () => select(row.task) }, "Its place in the work")] : null));
  const order = found.order;
  const place = (group, index) => h("li", {}, h("strong", {}, `${index + 1}. `), group.map(row => h("div", {}, link(row.what, row.ref), row.ready ? "" : h("span", { class: "soft" }, " waits for something"),
    row.goes_first_because.map(why => h("p", { class: "soft" }, `Before “${why.before}”, because: ${why.because} (${why.reasons.map(one => `${one.tier}: ${words(one.weighs)}`).join("; ")})`)))));
  const doubts = order ? [["These judgements contradict each other", order.contradictions], ["To be judged again, since what they rested on has changed", order.look_again], ["No longer hold", order.lapsed], ["Passed over again and again", order.overlooked]].filter(([, rows]) => rows.length) : [];
  return [
    h("p", {}, found.a_day === null ? "Abigail thinks by herself whenever something is open. No limit is set." : found.a_day ? `Abigail may think by herself in ${found.a_day} sessions a day.` : "Abigail does not think by herself between conversations. The Exchange page can allow it, or ‘abigail think’ gives her one session now."),
    h("div", { class: "columns" },
      h("div", {}, section("Under way", going.length, going.length ? going.map(undertaking) : h("p", { class: "none" }, "Nothing at present.")), section("Worked out", ended.length, ended.length ? ended.map(undertaking) : h("p", { class: "none" }, "Nothing yet."))),
      h("div", {},
        section("What could come next", found.to_go_on_with.length, list(found.to_go_on_with, row => h("div", {}, h("p", {}, row.matter), h("p", { class: "soft" }, `${words(row.process)}: ${row.because}`)), "Nothing is waiting.")),
        order && order.groups.length ? section("What goes before what", null, h("p", { class: "soft" }, order.note), h("ol", { class: "list" }, order.groups.map(place)), doubts.map(([title, rows]) => h("p", { class: "soft" }, `${title}: ${rows.length}.`))) : null,
        section("Examined for what each side takes for granted", found.examinations.length, list(found.examinations, row => h("div", {}, link(row.matter, row.ref), h("p", { class: "soft" }, [row.outcome || "not concluded", row.finished ? "" : "not finished", `${row.rounds.length} ${row.rounds.length === 1 ? "round" : "rounds"}`, [...new Set(row.rounds.map(one => one.by))].join("; ")].filter(Boolean).join(" · "))), "Nothing yet.")))),
  ];
}

// --- conversations held elsewhere --------------------------------------------------------

const HOSTS = { claude: "Claude Code", codex: "Codex" };

// What goes by itself. It is shown and steered here, and none of it waits for this page to be open.
function byItself(found) {
  const it = found.automatic, set = it.settings, folder = found.exchanges.length;
  if (!folder) return null;
  const act = (text, action, given = "", main = false) => h("button", { type: "button", class: main && "main", onclick: async event => {
    event.target.disabled = true;
    try { await ask("steer", null, { action, state: given }); await draw(); } catch (error) { await draw(); say(error.message); } } }, text);
  const now = !set.on ? "Off. What arrives waits until you have it taken in." : set.paused ? "Paused. What arrives stays where it is." : it.busy ? { work: "Abigail is at work on a task of her own now.", think: "Abigail is thinking a matter through now.", weigh: "Abigail is deciding now what becomes of work that others were put ahead of." }[it.sessions[0]?.kind] ?? "Abigail is taking a conversation in now."
    : it.running ? "Waiting for something to arrive. This uses no AI." : "Turned on, and not running.";
  const pick = (name, rows, chosen) => h("select", { name }, rows.map(([value, text]) => h("option", { value, selected: value === chosen }, text)));
  const row = (text, field, note) => h("label", { class: "row" }, h("span", {}, text), field, note ? h("span", { class: "soft" }, note) : null);
  const hosts = Object.entries(HOSTS), number = (name, value, least) => h("input", { type: "number", name, min: least, value: value ?? "" });
  const form = h("form", { class: "sheet", onsubmit: async event => {
    event.preventDefault();
    const given = new FormData(form), count = name => given.get(name) === "" ? null : Number(given.get(name));
    const settings = { host: given.get("host"), fallback: given.get("fallback") === (set.fallback[0] || "") ? set.fallback : given.get("fallback") ? [given.get("fallback")] : [], answer: given.get("answer") !== "none",
      sessions_a_day: count("sessions_a_day"), minutes: count("minutes"), own_work_a_day: count("own_work_a_day"), think_a_day: count("think_a_day"), tokens_a_day: count("tokens_a_day"), ...(set.tells ? { tells: given.get("tells") } : {}) };
    if (settings.answer) settings.returns = given.get("answer");
    try { await ask("arrange", null, { settings: JSON.stringify(settings) }); await draw(); say("Kept."); } catch (error) { say(error.message); } } },
    row("Done with", pick("host", hosts, set.host), "With your own sign-in there."),
    row("If that cannot be used", pick("fallback", [["", "wait for it"], ...hosts.map(([key, text]) => [key, `use ${text}`])], set.fallback[0] || "")),
    row("An answer holds", pick("answer", [["exchanged", "what went through this folder"], ["related", "that, and what is tied to it"], ["none", "nothing: send no answer"]], set.answer ? set.returns : "none"),
      "What may not leave this mind is left out in every case, with all that rests on it."),
    row("Sessions a day, at most", number("sessions_a_day", set.sessions_a_day, 1), "Empty for no limit."), row("Minutes for one session", number("minutes", set.minutes, 1)),
    row("Tokens a day, at most", number("tokens_a_day", set.tokens_a_day, 1000), "Empty for no limit."),
    row("Sessions a day for Abigail’s own tasks", number("own_work_a_day", set.own_work_a_day, 0), "For tasks she took on. 0 turns this off, and empty is no limit."),
    row("Sessions a day for her own thinking", number("think_a_day", set.think_a_day, 0), "On what does not fit, what is open, and what follows from a change. 0 turns this off, and empty is no limit."),
    set.tells ? row("Of what she finds herself, tell me", pick("tells", [["what matters", "what corrects, answers or bears on a decision"], ["everything", "all that her tasks found"], ["nothing", "nothing until the subject comes up"]], set.tells)) : null,
    h("div", { class: "answers" }, h("button", { type: "submit" }, "Keep these")));
  return h("section", {}, h("h2", {}, "By itself"), h("p", {}, tag(set.on && it.running && !set.paused ? "on" : set.paused && set.on ? "paused" : set.on ? "not running" : "off", !(it.running && !set.paused)), now),
    it.attention.map(text => h("p", { class: "warn" }, text)), it.problems.map(text => h("p", { class: "warn" }, text)),
    h("div", { class: "answers" }, it.running ? [set.paused ? act("Go on", "resume", "", true) : act("Pause", "pause"), act("Stop", "stop")] : set.host ? act("Start", "start", "", true) : null,
      it.attention.length || Object.keys(it.hosts).length ? act("Try again", "retry") : null, set.on ? act(it.at_login ? "Do not start when I sign in" : "Start when I sign in", "at-login", it.at_login ? "off" : "on") : null),
    set.on ? h("p", { class: "soft" }, `With ${HOSTS[set.host]}. In the last day: ${it.last_day.sessions} ${set.sessions_a_day === null ? "sessions, without a limit" : `of at most ${set.sessions_a_day} sessions`}, and ${it.last_day.tokens.toLocaleString()} tokens.`) : null,
    h("details", { open: !set.host }, h("summary", {}, "How it is set"), form),
    it.sessions.length ? h("details", {}, h("summary", {}, "What the last sessions did"), list(it.sessions.slice(0, 10), one => h("div", {}, h("strong", {}, one.about), " ",
      h("span", { class: "meta" }, tag(one.outcome === "done" ? "done" : one.outcome === "still going" ? "now" : "failed", one.outcome !== "done"), [day(one.at), HOSTS[one.host] + (one.instead_of ? ` instead of ${HOSTS[one.instead_of]}` : ""), one.kind === "work" ? "own task" : one.kind === "think" ? "own thinking" : one.kind === "weigh" ? "deciding what goes first" : "", `${one.seconds} s`].filter(Boolean).join(" · ")),
      one.went_first ? h("p", { class: "soft" }, `Why it went first: ${one.went_first}`) : null, one.outcome !== "done" ? h("p", { class: "soft" }, one.outcome) : null, one.detail ? h("p", { class: "soft" }, `Its own words: ${one.detail}`) : null,
      one.said ? h("p", { class: "said" }, one.said.replaceAll("**", "")) : null), "")) : null);
}

const STATE_OF_FILE = { new: "new", imported: "imported", here: "here already", older: "an older revision", waiting: "still arriving", refused: "refused" };

async function showExchange() {
  let found;
  try { found = await ask("exchange"); } catch (error) { return [h("p", {}, `This cannot be shown: ${error.message}`)]; }
  if (!found.exchanges.length && !found.conversations.length) return [h("p", {}, "No folder is connected to this mind, so no conversation held elsewhere can reach it."),
    h("p", { class: "soft" }, "‘abigail exchange connect FOLDER’ connects one. It may be a folder that Google Drive or OneDrive keeps in step.")];
  const fresh = found.exchanges.flatMap(row => row.files).filter(row => row.state === "new").length;
  const take = h("button", { class: "main", type: "button", onclick: async () => {
    try { const done = await ask("take_in", null, {}); await draw(); say([done.imported ? `${done.imported} imported. ${found.automatic.running ? "Abigail takes them in by herself." : "Abigail has not taken them in yet: press Start, or ask her in a session."}` : "Nothing new.", ...done.problems].join(" ")); }
    catch (error) { say(error.message); } } }, fresh ? `Import ${fresh} new` : "Look again");
  const conversation = row => h("details", { open: row.status !== "processed" }, h("summary", {}, h("strong", {}, row.title || row.id), " ",
      h("span", { class: "meta" }, tag(row.status === "processed" ? "taken in" : "waits for Abigail", row.status !== "processed"), [row.platform, `${row.contributions} contributions`, `revision ${row.revision}`, day(row.imported_at)].join(" · "))),
    row.may_leave === false ? h("p", { class: "soft" }, "What comes of it does not leave this mind.") : null, row.notes.map(text => h("p", { class: "soft" }, text)),
    row.memories?.length ? [h("h3", {}, "What Abigail made of it"), list(row.memories, memory => item(memory.ref, memory.says, meta(memory.kind, memory.from)), "")] : row.status === "processed" ? h("p", { class: "none" }, "Abigail kept nothing from it.") : null,
    row.processing ? h("p", { class: "soft" }, [row.processing.state, row.processing.why].filter(Boolean).join(": ")) : null,
    row.tasks?.length ? [h("h3", {}, "Work that rests on it"), list(row.tasks, task => item(task.ref, task.says), "")] : null,
    row.answer ? h("details", {}, h("summary", {}, row.answer.something ? "What was answered" : "It was acknowledged. There was nothing new to say", " ", meta(day(row.answer.at), row.answer.published ? "" : "still to be written to the Outbox")),
      row.answer.left_out.may_not_leave ? h("p", { class: "soft" }, `${row.answer.left_out.may_not_leave} that bear on it were left out, because they may not go there.`) : null, h("pre", { class: "letter" }, row.answer.text)) : null);
  return [
    byItself(found),
    found.exchanges.map(row => h("section", {}, h("h2", {}, `The folder “${row.exchange}”`), h("p", { class: "soft" }, row.folder), row.problems.map(text => h("p", { class: "warn" }, text)),
      list(row.files.filter(file => !["here", "older"].includes(file.state)), file => h("div", {}, h("span", {}, file.title || file.file, " "), tag(STATE_OF_FILE[file.state], file.state === "refused"),
        [...(file.problems || []), file.why].filter(Boolean).map(text => h("p", { class: "soft" }, text))), "Nothing new is in the Inbox."))),
    found.exchanges.length ? h("div", { class: "answers" }, take) : null,
    h("div", { class: "columns" },
      section("Conversations", found.conversations.length, list(found.conversations.slice(0, 40), conversation, "None has arrived yet.")),
      h("div", {}, found.exchanges.length ? brief(found.exchanges.map(row => row.exchange)) : null,
        section("Briefings and answers that were sent", found.briefings.length, list(found.briefings.slice(0, 20), row => h("div", {}, h("span", {}, row.about), " ", meta(day(row.at), `to ${row.to}`, row.published ? "" : "still to be written to the Outbox")), "None.")))),
  ];
}

function brief(names) {
  const about = h("input", { type: "search", name: "subject", "aria-label": "The subject of the briefing", placeholder: "What is it to be about?" }), only = h("input", { type: "checkbox" });
  const to = names.length > 1 ? h("select", { "aria-label": "To which folder" }, names.map(name => h("option", { value: name }, name))) : { value: "" }, place = h("div", { "aria-live": "polite" });
  const look = async event => {
    event.preventDefault();
    const asked = { about: about.value.trim(), to: to.value, changes: only.checked ? "yes" : "" };
    if (!asked.about) return;
    try {
      const shown = await ask("brief", asked), kept = shown.left_out.may_not_leave;
      if (shown.nothing_changed) return put(place, h("p", {}, "Nothing has changed since the last briefing about this."));
      put(place, h("p", {}, h("strong", {}, "This is what would leave."), " Read it first.", kept ? ` ${kept} more bear on it and stay, because they may not leave.` : ""), h("pre", { class: "letter" }, shown.text),
        h("button", { class: "main", type: "button", onclick: async () => {
          try { const sent = await ask("send", null, { ...asked, digest: shown.digest }); await draw(); say(sent.problems?.length ? sent.problems.join(" ") : `Sent. It is in ${sent.file}`); } catch (error) { put(place, h("p", {}, error.message)); } } }, "Send it"));
    } catch (error) { put(place, h("p", {}, error.message)); }
  };
  return section("Brief another assistant", null, h("p", { class: "soft" }, "One subject at a time. You see it before anything leaves."),
    h("form", { class: "ask", onsubmit: look }, about, to.tagName ? to : null, h("button", {}, "Show it")), h("label", { class: "soft" }, only, " Only what changed since the last one about exactly this"), place);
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

const KINDS = { memory: "understanding", undertaking: "what Abigail thinks through", examination: "an examination of what each side takes for granted", change: "a saved change", question: "a question on the agenda", enquiry: "an enquiry", passage: "a passage" };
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
    inWords(ANSWERS[name][1], "", text => ask("answer", null, { task: node.ref.split("@")[0], answer: name, words: text }))) }, ANSWERS[name][0]))), place];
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
      ["Heard in", (about.heard_in || []).map(row => `a conversation in ${row.platform} (${row.id}${row.contribution ? `, contribution ${row.contribution}` : ""})`).join("; ")],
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
  const turn = ++drawing, [, place = "overview", rest] = location.hash.match(/^#\/(\w+)(?:\/(.+))?$/) || [];
  document.querySelectorAll("header nav a").forEach(node => node.hash === `#/${place}` ? node.setAttribute("aria-current", "page") : node.removeAttribute("aria-current"));
  try {
    const parts = await (place === "work" ? showWork() : place === "explore" ? showRelations(rest && decodeURIComponent(rest)) : place === "mind" ? showMind() : place === "exchange" ? showExchange() : place === "meaning" ? showMeaning(rest && decodeURIComponent(rest)) : place === "thinking" ? showThinking() : showOverview());
    if (turn !== drawing) return;
    put(main, parts);
    say(problem(place));
  } catch (error) { if (turn === drawing) say(error.message); }
}

function problem(place) {
  const lost = state.hello?.all.filter((row, index) => row.unreachable && (place !== "overview" || !index)).map(row => `${row.command} cannot be reached: ${row.unreachable}`) || [];
  if (state.hello?.paused) lost.push("This mind is paused, so nothing new is kept and nothing can be answered.");
  for (const row of state.hello?.components || []) if (!row.available && place !== "overview") lost.push(`${row.name} is not available. ${row.why}`);
  return lost.join(" ");
}

function report() {
  const kinds = Object.entries(state.hello?.reports || {}), about = detail.hidden ? "" : state.selected || "";
  if (!kinds.length) return say("This mind cannot take reports now.");
  const kind = h("select", { "aria-label": "What kind" }, kinds.map(([name, meaning]) => h("option", { value: name }, meaning)));
  const box = h("textarea", { rows: 4, required: true, maxlength: 1000, "aria-label": "What happened" }), refused = h("p", { role: "alert" });
  const form = h("form", { onsubmit: async event => {
    event.preventDefault();
    try {
      await ask("report", null, { kind: kind.value, words: box.value.trim(), ref: about.split("@")[0] });
      put(detail, h("h2", {}, "Noted"), h("p", {}, "It stays on this machine. ‘abigail reports’ writes all of them out, without anything the mind holds, so that you can pass them on."),
        h("button", { type: "button", onclick: () => { detail.hidden = true; } }, "Close"));
    } catch (error) { refused.textContent = error.message; }
  } }, h("label", {}, "What kind", kind), h("label", {}, "What happened", box), about ? h("p", { class: "soft" }, `About ${kindOf(about)} that you have open.`) : null,
    h("div", { class: "answers" }, h("button", { class: "main" }, "Note it"), h("button", { type: "button", onclick: () => { detail.hidden = true; } }, "Cancel")), refused);
  detail.hidden = false;
  put(detail, h("h2", {}, "Something to report"), h("p", { class: "soft" }, "This is about how Abigail behaves. To change what it remembers, open the memory and choose “Put this right”."), form);
  setTimeout(() => box.focus());
}
document.getElementById("report").addEventListener("click", report);

addEventListener("hashchange", () => { draw(); scrollTo(0, 0); });
addEventListener("focus", async () => { if (!document.querySelector("textarea")) { await meet(); draw(); } }); // a conversation may have changed something meanwhile
const meet = () => ask("hello").then(({ providers }) => {
  state.hello = { ...providers[0], all: providers };
  put(document.getElementById("whose"), "Mind: ", h("strong", {}, state.hello.name || "none"), state.hello.viewer ? ` · open for ${state.hello.viewer}` : "");
  document.title = state.hello.name ? `${state.hello.name} · Noah` : "Noah";
}).catch(error => say(error.message));
meet().finally(draw);
