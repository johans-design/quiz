// node append.js nya.json  -> lägger till frågor sist i questions.json (id + added sätts automatiskt)
const fs = require("fs");
const file = process.argv[2];
if (!file) { console.error("Användning: node append.js nya.json"); process.exit(1); }
const bank = JSON.parse(fs.readFileSync(__dirname + "/questions.json", "utf8"));
const add = JSON.parse(fs.readFileSync(file, "utf8"));
const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Stockholm" });
const seen = new Set(bank.map(x => x.q.trim().toLowerCase()));
let id = Math.max(0, ...bank.map(x => x.id)), n = 0;
for (const x of add) {
  if (!x.q || !x.a || !x.more) { console.error("Hoppar över ofullständig:", x.q); continue; }
  const k = x.q.trim().toLowerCase(); if (seen.has(k)) { console.error("Dubblett:", x.q); continue; }
  seen.add(k); bank.push({ id: ++id, q: x.q, a: x.a, d: x.d || "", more: x.more, added: today }); n++;
}
fs.writeFileSync(__dirname + "/questions.json", JSON.stringify(bank, null, 1) + "\n");
console.log("Lade till", n, "frågor. Totalt", bank.length);
