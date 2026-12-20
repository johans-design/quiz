// Kör: npm i --no-save jsdom && node test-dom.js
const { JSDOM } = require("jsdom"); const fs = require("fs"); const assert = require("assert"); const { execSync } = require("child_process");
const dir = __dirname + "/";
const KEY = "allmanbildningsquiz.v1";
const fullBank = JSON.parse(fs.readFileSync(dir + "questions.json", "utf8"));
const maxAdded = fullBank.map(b => b.added).sort().pop();
const oldBank = fullBank.filter(b => b.added !== maxAdded);
const ctl = { data: fullBank };
async function boot(ls, data) {
  ctl.data = data || fullBank;
  const html = fs.readFileSync(dir + "index.html", "utf8").replace(/<script src[^>]*><\/script>/g, "");
  const dom = new JSDOM(html, { url: "http://localhost/", runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window, errs = [];
  if (ls) w.localStorage.setItem(KEY, typeof ls === "string" ? ls : JSON.stringify(ls));
  w.fetch = () => Promise.resolve({ ok: true, json: () => Promise.resolve(JSON.parse(JSON.stringify(ctl.data))) });
  w.confirm = () => true; w.scrollTo = () => {}; w.Element.prototype.scrollIntoView = () => {};
  w.addEventListener("error", e => errs.push(e.message));
  w.eval(fs.readFileSync(dir + "logic.js", "utf8")); w.eval(fs.readFileSync(dir + "app.js", "utf8"));
  await wait(); return { w, d: w.document, errs };
}
const wait = (ms = 40) => new Promise(r => setTimeout(r, ms));
const st = w => JSON.parse(w.localStorage.getItem(KEY));
const shown = d => [...d.querySelectorAll("#cards article")].map(a => a.querySelector(".t").textContent);
function answerAll(d, p = 0.7) {
  const n = d.querySelectorAll("#cards article").length;
  for (let i = 0; i < n; i++) {
    d.querySelectorAll("#cards article")[i].querySelector(".q").click();
    d.querySelectorAll("#cards article")[i].querySelector(Math.random() < p ? "[data-act=ratt]" : "[data-act=fel]").click();
  }
}
(async () => {
  // A) spela omgång 1, Ny omgång -> 10 andra frågor; efter omladdning samma
  let { w, d, errs } = await boot(null, oldBank);
  const r1 = shown(d); assert.strictEqual(r1.length, 10);
  answerAll(d, 1);
  d.querySelector("[data-act=next]").click(); await wait();
  const r2 = shown(d); assert.strictEqual(r2.length, 10);
  assert(r2.every(q => !r1.includes(q)), "A: nya frågor");
  ({ w, d, errs } = await boot(st(w), oldBank));
  assert.deepStrictEqual(shown(d), r2, "A: efter omladdning");

  // B) Bankens nya frågor syns efter Ny omgång även om appen hållits öppen med gammal bank (stale)
  ({ w, d, errs } = await boot(null, oldBank));
  for (let k = 0; k < 3; k++) { answerAll(d, 1); d.querySelector("[data-act=next]").click(); await wait(); }
  ctl.data = fullBank; // rutinen har lagt till frågor, appen laddades inte om
  answerAll(d, 1); d.querySelector("[data-act=next]").click(); await wait(100);
  const newQs = fullBank.filter(b => b.added === maxAdded).map(b => b.q);
  const got = shown(d);
  assert(got.filter(q => newQs.includes(q)).length === Math.min(10, newQs.length), "B: nyaste frågor först efter refresh");

  // C) Bank helt uttömd (allt sett) + nya frågor kommer -> Ny omgång ger de nya
  const all = oldBank.map(b => b.id);
  const exhaustedState = { v: 1, round: 60, seen: all, queue: [{ id: all[3], last: 50 }, { id: all[4], last: 55 }],
    current: all.slice(0, 10).map(id => ({ id, rep: false, mark: "ratt" })), stats: { rounds: 59, right: 400, judged: 590 }, day: "2000-01-01" };
  ({ w, d, errs } = await boot(exhaustedState, oldBank));
  // gammal dag + färdigbedömd omgång -> byts automatiskt (bara repetitioner finns kvar)
  ctl.data = fullBank; await w.document.dispatchEvent(new w.Event("visibilitychange")); await wait(100);
  answerAll(d, 1);
  d.querySelector("[data-act=next]").click(); await wait(100);
  const g = shown(d); assert(g.filter(q => newQs.includes(q)).length === Math.min(10, newQs.length), "C: nya efter uttömd bank");
  assert(!d.querySelector("[data-act=next]").disabled, "C: knappen ej låst");

  // D) Färdigbedömd omgång från igår -> ny omgång vid start, sparade fel bevaras
  const old = { v: 1, round: 5, seen: all.slice(0, 50), queue: [{ id: 7, last: 5 }, { id: 8, last: 4 }],
    current: all.slice(0, 10).map((id, i) => ({ id, rep: false, mark: i === 0 ? "fel" : "ratt" })), stats: { rounds: 4, right: 30, judged: 40 } };
  ({ w, d, errs } = await boot(old, fullBank));
  const s = st(w); assert.strictEqual(s.round, 6, "D: ny omgång vid start");
  const ids = s.current.map(c => c.id);
  assert(ids.every(id => !old.seen.includes(id) || s.current.find(c => c.id === id).rep), "D: inga besvarade frågor");
  const keepWrong = [1, 7, 8].map(x => x === 1 ? all[0] : x);
  keepWrong.forEach(id => assert(s.queue.some(e => e.id === id) || s.current.some(c => c.id === id && c.rep), "D: fel bevarat " + id));
  assert.deepStrictEqual(s.stats, { rounds: 5, right: 39, judged: 50 }, "D: statistik");

  // E) Halvfärdig omgång idag bevaras vid omladdning
  ({ w, d, errs } = await boot(null, fullBank));
  d.querySelector("#cards .q").click(); d.querySelector("[data-act=fel]").click();
  const sh = shown(d); ({ w, d, errs } = await boot(st(w), fullBank));
  assert.deepStrictEqual(shown(d), sh, "E"); assert(d.querySelector(".badge.bad"));
  assert.deepStrictEqual(errs, []);

  // F) Frågor att öva på: dolda svar, Berätta mer, Kan denna nu
  const withMore = fullBank.filter(b => b.more).slice(0, 2).map(b => b.id);
  const ps = { v: 1, round: 3, seen: withMore, queue: withMore.map(id => ({ id, last: 2 })),
    current: [], stats: { rounds: 2, right: 5, judged: 10 }, day: "2000-01-01" };
  ({ w, d, errs } = await boot(ps, fullBank));
  const qa = id => fullBank.find(b => b.id === id);
  let items = d.querySelectorAll("#practice li"); assert.strictEqual(items.length, 2, "F: två övningsfrågor");
  assert(!d.querySelector("#practice").textContent.includes(qa(withMore[0]).a) || qa(withMore[0]).q.includes(qa(withMore[0]).a), "F: svar dolt");
  assert(!d.querySelector("#practice .la"), "F: inget svar synligt");
  const li0 = () => d.querySelector('#practice li[data-pid="' + withMore[0] + '"]');
  li0().querySelector("[data-act=ptoggle]").click();
  assert(li0().querySelector(".la").textContent.includes(qa(withMore[0]).a), "F: svar visas");
  li0().querySelector("[data-act=pmore]").click();
  assert.strictEqual(li0().querySelector(".more").textContent, qa(withMore[0]).more, "F: berätta mer");
  assert.strictEqual(li0().querySelector("[data-act=pmore]").textContent, "Dölj mer");
  li0().querySelector("[data-act=ptoggle]").click(); assert(!li0().querySelector(".la"), "F: fäll ihop");
  li0().querySelector("[data-act=ptoggle]").click();
  li0().querySelector("[data-act=pclear]").click();
  assert.strictEqual(d.querySelectorAll("#practice li").length, 1, "F: borttagen ur listan");
  assert(!st(w).queue.some(e => e.id === withMore[0]), "F: sparat");
  const before = st(w);
  ({ w, d, errs } = await boot(before, fullBank));
  assert(!d.querySelector('#practice li[data-pid="' + withMore[0] + '"]'), "F: borta efter omladdning");
  assert(d.querySelector('#practice li[data-pid="' + withMore[1] + '"]'), "F: andra kvar");
  assert.deepStrictEqual(errs, []);
  console.log("DOM-tester OK");
})().catch(e => { console.error(e); process.exit(1); });
