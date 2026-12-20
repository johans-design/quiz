/* Ren logik för quizet (inga DOM-beroenden) så att den kan testas i node. */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.QuizLogic = factory();
})(typeof self !== "undefined" ? self : this, function () {
  var SIZE = 10;     // frågor per omgång
  var DELAY = 3;     // repetition tidigast 3 omgångar senare
  var MAX_REP = 2;   // högst 2 repetitioner per omgång

  function emptyState() {
    return {
      v: 1,
      round: 0,                 // aktuell omgång (0 = ingen ännu)
      seen: [],                 // id:n som visats
      queue: [],                // [{id, last}] frågor att repetera
      current: [],              // [{id, rep, mark}] aktuell omgång
      stats: { rounds: 0, right: 0, judged: 0 }
    };
  }

  function dedupe(bank) {
    var seen = {}, out = [];
    bank.forEach(function (x) {
      if (!x || typeof x.id === "undefined" || !x.q || !x.a) return;
      var k = String(x.q).trim().toLowerCase();
      if (seen[k]) return;
      seen[k] = 1; out.push(x);
    });
    return out;
  }

  function shuffle(arr, rng) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1));
      var t = a[i]; a[i] = a[j]; a[j] = t;
    }
    return a;
  }

  // Osedda frågor: nyaste "added"-datum först (blandade inom samma datum), sedan äldre.
  function orderUnseen(bank, seenIds, rng) {
    var seen = {}; seenIds.forEach(function (id) { seen[id] = 1; });
    var groups = {};
    bank.forEach(function (x) {
      if (seen[x.id]) return;
      var d = x.added || "0000-00-00";
      (groups[d] = groups[d] || []).push(x.id);
    });
    var dates = Object.keys(groups).sort().reverse();
    var out = [];
    dates.forEach(function (d) { out = out.concat(shuffle(groups[d], rng)); });
    return out;
  }

  // Frågor som ska övas: kön + fel i aktuell omgång (+ repetitioner som inte blivit rätt).
  function pending(state, round) {
    var q = state.queue.slice();
    state.current.forEach(function (c) {
      if (!c.cleared && (c.mark === "fel" || (c.rep && c.mark !== "ratt"))) {
        q = q.filter(function (e) { return e.id !== c.id; });
        q.push({ id: c.id, last: round });
      }
    });
    return q;
  }

  function practiceIds(state) {
    var out = [];
    state.queue.forEach(function (e) { if (out.indexOf(e.id) < 0) out.push(e.id); });
    state.current.forEach(function (c) {
      if (c.mark === "fel" && !c.cleared && out.indexOf(c.id) < 0) out.push(c.id);
    });
    return out;
  }

  // Markerar en övningsfråga som avklarad: tas bort ur kön och upprepas inte igen.
  function removeQuestion(state, id) {
    state.current = state.current.filter(function (c) { return c.id !== id; });
    state.queue = state.queue.filter(function (e) { return e.id !== id; });
    if (!Array.isArray(state.deleted)) state.deleted = [];
    if (state.deleted.indexOf(id) < 0) state.deleted.push(id);
    if (state.overrides && state.overrides[id]) delete state.overrides[id];
  }

  function clearPractice(state, id) {
    state.queue = state.queue.filter(function (e) { return e.id !== id; });
    state.current.forEach(function (c) { if (c.id === id) c.cleared = true; });
    return state;
  }

  function unseenCount(bank, state) {
    var seen = {}; state.seen.forEach(function (id) { seen[id] = 1; });
    return bank.filter(function (x) { return !seen[x.id]; }).length;
  }

  // Tar bort id:n som inte längre finns i banken.
  function sanitize(state, bank) {
    var ids = {}; bank.forEach(function (x) { ids[x.id] = 1; });
    state.queue = state.queue.filter(function (e) { return ids[e.id]; });
    state.current = state.current.filter(function (c) { return ids[c.id]; });
    state.seen = state.seen.filter(function (id) { return ids[id]; });
    return state;
  }

  // Bygger nästa omgång. Returnerar { state, exhausted }.
  function nextRound(bank, stateIn, rng) {
    rng = rng || Math.random;
    var state = JSON.parse(JSON.stringify(stateIn));
    var r = state.round;
    var judged = 0, right = 0;
    state.current.forEach(function (c) {
      if (c.mark === "ratt") { right++; judged++; }
      else if (c.mark === "fel") judged++;
    });
    var q = pending(state, r);
    var nr = r + 1;
    var unseen = orderUnseen(bank, state.seen, rng);
    var reps = [], take = [];
    if (unseen.length > 0) {
      reps = q.filter(function (e) { return nr - e.last >= DELAY; }).slice(0, MAX_REP);
      take = unseen.slice(0, SIZE - reps.length);
      if (take.length + reps.length < SIZE) { // fyll på med övriga repetitioner
        var rest = q.filter(function (e) { return reps.indexOf(e) < 0; });
        reps = reps.concat(rest.slice(0, SIZE - take.length - reps.length));
      }
    } else if (q.length > 0) {
      reps = q.slice(0, SIZE);
    } else {
      state.queue = q;
      if (r > 0 && judged > 0 && !state.counted) {
        state.stats.rounds += 1; state.stats.right += right; state.stats.judged += judged;
        state.counted = true;
      }
      return { state: state, exhausted: true };
    }
    if (r > 0 && judged > 0 && !state.counted) {
      state.stats.rounds += 1; state.stats.right += right; state.stats.judged += judged;
    }
    state.counted = false;
    state.queue = q.filter(function (e) { return reps.indexOf(e) < 0; });
    state.current = take.map(function (id) { return { id: id, rep: false, mark: null }; })
      .concat(reps.map(function (e) { return { id: e.id, rep: true, mark: null }; }));
    take.forEach(function (id) { if (state.seen.indexOf(id) < 0) state.seen.push(id); });
    state.round = nr;
    return { state: state, exhausted: false };
  }

  return { SIZE: SIZE, DELAY: DELAY, MAX_REP: MAX_REP, emptyState: emptyState, dedupe: dedupe,
    nextRound: nextRound, practiceIds: practiceIds, clearPractice: clearPractice, removeQuestion: removeQuestion,
    unseenCount: unseenCount, sanitize: sanitize, orderUnseen: orderUnseen };
});
