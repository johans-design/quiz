// Kör: node test.js  (logiktest, inga beroenden)
const L = require("./logic.js");
const assert = require("assert");
const bank = L.dedupe(require("./questions.json"));
let seed = 42; const rng = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
assert(bank.length >= 500);
const ids = new Set(bank.map(b => b.id)); assert.strictEqual(ids.size, bank.length, "id unika");
bank.forEach(b => { assert(b.q && b.a && b.more && b.added); });

// 1) Simulera hela banken: slumpmässigt rätt/fel
let st = L.nextRound(bank, L.emptyState(), rng).state;
const shownFresh = new Set(); let rounds = 0, maxRep = 0, minGap = 99;
const lastWrong = {};
function playRound(pRight) {
  const rep = st.current.filter(c => c.rep).length; maxRep = Math.max(maxRep, rep);
  st.current.forEach(c => {
    if (c.rep && lastWrong[c.id] !== undefined) minGap = Math.min(minGap, st.round - lastWrong[c.id]);
    if (!c.rep) { assert(!shownFresh.has(c.id), "ny fråga visades redan: " + c.id); shownFresh.add(c.id); }
    c.mark = rng() < pRight ? "ratt" : "fel";
    if (c.mark === "fel") lastWrong[c.id] = st.round; else delete lastWrong[c.id];
  });
}
assert.strictEqual(st.current.length, 10);
// första omgången ska ha de nyaste frågorna
const maxAdded = bank.map(b => b.added).sort().pop();
const newest = bank.filter(b => b.added === maxAdded).map(b => b.id);
assert.strictEqual(st.current.filter(c => newest.includes(c.id)).length, Math.min(10, newest.length), "nyaste först");
while (true) {
  playRound(0.7); rounds++;
  const r = L.nextRound(bank, st, rng); if (r.exhausted) break; st = r.state;
  assert(st.current.length >= 1 && st.current.length <= 10);
  assert(rounds < 400, "loop");
}
assert.strictEqual(shownFresh.size + 0, bank.length - 0 - (shownFresh.size - shownFresh.size), "alla visades");
assert(maxRep <= 10);
console.log("rundor:", rounds, "unika visade:", shownFresh.size, "/", bank.length, "kö kvar:", st.queue.length);
// medan nya frågor finns: max 2 repetitioner och minst 3 omgångar senare
seed = 7; st = L.nextRound(bank, L.emptyState(), rng).state; const w = {};
for (let k = 0; k < 40; k++) {
  const reps = st.current.filter(c => c.rep);
  assert(reps.length <= 2, "max 2 rep");
  reps.forEach(c => { assert(st.round - w[c.id] >= 3, "tidigast 3 omgångar"); });
  st.current.forEach(c => { c.mark = rng() < 0.5 ? "fel" : "ratt"; if (c.mark === "fel") w[c.id] = st.round; else delete w[c.id]; });
  st = L.nextRound(bank, st, rng).state;
}
// 2) Fel fråga kommer tillbaka tills rätt
seed = 3; st = L.nextRound(bank, L.emptyState(), rng).state;
const target = st.current[0].id; st.current.forEach((c, i) => c.mark = i === 0 ? "fel" : "ratt");
assert(L.practiceIds(st).includes(target));
let back = 0;
for (let k = 1; k <= 6 && !back; k++) {
  st = L.nextRound(bank, st, rng).state;
  const c = st.current.find(c => c.id === target && c.rep); if (c) { back = k; c.mark = "ratt"; }
  st.current.forEach(c => { if (!c.mark) c.mark = "ratt"; });
}
assert(back >= 3, "tidigast efter 3 omgångar, fick " + back);
st = L.nextRound(bank, st, rng).state;
assert(!L.practiceIds(st).includes(target) && !st.queue.some(e => e.id === target), "borta efter rätt");
// 3) Ej rättad repetition stannar kvar
// 4) nya frågor efter slut dyker upp först
const small = bank.slice(0, 12);
let s2 = L.nextRound(small, L.emptyState(), rng).state;
s2 = L.nextRound(small, s2, rng).state;
assert(L.nextRound(small, s2, rng).exhausted);
const bigger = small.concat([{ id: 9001, q: "Ny?", a: "Ja", more: "x", added: "9999-12-31" }]);
const s3 = L.nextRound(bigger, s2, rng); assert(!s3.exhausted && s3.state.current[0].id === 9001);
// 5) statistik
let s4 = L.nextRound(bank, L.emptyState(), rng).state;
s4.current.forEach((c, i) => c.mark = i < 6 ? "ratt" : "fel");
s4 = L.nextRound(bank, s4, rng).state;
assert.deepStrictEqual(s4.stats, { rounds: 1, right: 6, judged: 10 });
// 6) Regression: spela omgång, Ny omgång -> 10 olika osedda frågor, även efter att banken vuxit
{
  const old = bank.filter(b => b.added !== maxAdded);
  let s = L.nextRound(old, L.emptyState(), rng).state;
  const first = s.current.map(c => c.id);
  s.current.forEach(c => c.mark = "ratt");
  const grown = L.nextRound(bank, s, rng).state;
  const second = grown.current.map(c => c.id);
  assert.strictEqual(second.length, 10);
  assert(second.every(id => !first.includes(id)), "ny omgång ska inte upprepa besvarade frågor");
  assert(grown.current.filter(c => !c.rep && newest.includes(c.id)).length === Math.min(10, newest.length), "nyast först");
  // gammalt sparat tillstånd utan nya fält ska fungera
  const legacy = JSON.parse(JSON.stringify(s)); delete legacy.day; delete legacy.counted;
  assert.strictEqual(L.nextRound(bank, legacy, rng).state.current.length, 10);
}
{
  const ids = bank.slice(0, 3).map(b => b.id);
  let s = L.emptyState(); s.round = 4; s.queue = [{ id: ids[0], last: 2 }];
  s.current = [{ id: ids[1], rep: false, mark: "fel" }, { id: ids[2], rep: true, mark: null }];
  assert.deepStrictEqual(L.practiceIds(s), [ids[0], ids[1]]);
  L.clearPractice(s, ids[0]); L.clearPractice(s, ids[1]); L.clearPractice(s, ids[2]);
  assert.deepStrictEqual(L.practiceIds(s), [], "avklarade försvinner");
  const n = L.nextRound(bank, s, rng).state;
  assert(n.queue.every(e => !ids.includes(e.id)), "avklarade upprepas inte");
  assert(n.current.every(c => !(c.rep && ids.includes(c.id))));
}
// 7) Fråga 692 borttagen, 231 kvar, och removeQuestion fungerar
assert(!bank.some(b => b.id === 692), "fråga 692 ska vara borttagen");
assert(bank.some(b => b.id === 231), "fråga 231 ska finnas kvar");
{
  const id0 = bank[0].id, id1 = bank[1].id;
  let s = L.emptyState(); s.round = 2;
  s.current = [{ id: id0, rep: false, mark: "fel" }, { id: id1, rep: false, mark: null }];
  s.queue = [{ id: id0, last: 1 }];
  s.overrides = { [id0]: { q: "x", a: "y", d: "", more: "z" } };
  L.removeQuestion(s, id0);
  assert(!s.current.some(c => c.id === id0), "borta ur current");
  assert(!s.queue.some(e => e.id === id0), "borta ur queue");
  assert(s.deleted.includes(id0), "sparat i deleted");
  assert(!s.overrides[id0], "override rensat");
}
console.log("Alla logiktester OK");
