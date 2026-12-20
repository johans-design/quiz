(function () {
  "use strict";
  var L = window.QuizLogic;
  var KEY = "allmanbildningsquiz.v1";
  var bank = [];
  var byId = {};
  var state = null;
  var ui = { open: {}, more: {}, popen: {}, pmore: {}, exhausted: false };
  var app = document.getElementById("app");
  var subtitle = document.getElementById("subtitle");
  var storageOk = true;

  var VERSION = "3";
  function today() {
    try { return new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Stockholm" }); }
    catch (e) { return new Date().toISOString().slice(0, 10); }
  }
  function allJudged() {
    return state.current.length > 0 && state.current.every(function (c) { return c.mark === "ratt" || c.mark === "fel"; });
  }
  function setBank(data) {
    bank = L.dedupe(data);
    byId = {};
    bank.forEach(function (x) { byId[x.id] = x; });
  }
  function newRound() {
    var r = L.nextRound(bank, state);
    state = r.state; state.day = today(); ui.exhausted = r.exhausted;
    ui.open = {}; ui.more = {};
    save();
  }
  // Hämtar frågebanken på nytt (nya frågor läggs till dagligen; en öppen hemskärmsapp laddar inte om själv).
  function refreshBank() {
    return fetch("questions.json", { cache: "no-cache" })
      .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then(function (data) {
        var before = bank.length;
        setBank(data);
        if (bank.length !== before) {
          if (ui.exhausted && L.unseenCount(bank, state) > 0) ui.exhausted = false;
          var left = L.unseenCount(bank, state);
          subtitle.textContent = "Omgång " + state.round + " · " + left + " nya frågor kvar av " + bank.length;
          if (document.getElementById("results")) { renderResults(); renderStats(); renderAbout(); }
        }
      }).catch(function () {});
  }

  function esc(s) {
    return String(s).replace(/[&<>"']/g, function (c) {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function load() {
    try {
      var raw = localStorage.getItem(KEY);
      if (raw) {
        var s = JSON.parse(raw);
        if (s && s.v === 1 && Array.isArray(s.seen) && Array.isArray(s.queue) && Array.isArray(s.current) && s.stats) return s;
      }
    } catch (e) { storageOk = false; }
    return L.emptyState();
  }
  function save() {
    try { localStorage.setItem(KEY, JSON.stringify(state)); } catch (e) { storageOk = false; }
  }

  function start(data) {
    setBank(data);
    state = L.sanitize(load(), bank);
    // Se till att allt i pågående omgång räknas som sett (äldre sparad data).
    state.current.forEach(function (c) { if (state.seen.indexOf(c.id) < 0) state.seen.push(c.id); });
    // En färdigbedömd omgång från en tidigare dag ersätts av en ny när appen öppnas.
    if (state.current.length === 0 || (allJudged() && state.day !== today())) newRound();
    save();
    renderAll();
  }

  function pct() {
    return state.stats.judged ? Math.round((100 * state.stats.right) / state.stats.judged) + " %" : "–";
  }

  function renderAll() {
    var left = L.unseenCount(bank, state);
    subtitle.textContent = "Omgång " + state.round + " · " + left + " nya frågor kvar av " + bank.length;
    app.innerHTML =
      '<h2 id="top-h">Frågor, omgång ' + state.round + "</h2>" +
      '<div id="cards"></div>' +
      '<h2>Resultat</h2><div id="results" class="card pad"></div>' +
      '<div id="practice"></div>' +
      '<h2>Din statistik</h2><div id="stats" class="card pad"></div>' +
      '<h2>Om quizet</h2><div id="about" class="card pad"></div>' +
      '<button id="fab" class="btn primary fab" data-act="top" hidden>Till första frågan ↑</button>';
    renderCards(); renderResults(); renderPractice(); renderStats(); renderAbout();
  }

  function cardHtml(i) {
    var c = state.current[i], q = byId[c.id];
    var open = !!ui.open[c.id], more = !!ui.more[c.id];
    var cls = "card" + (c.mark === "ratt" ? " is-right" : c.mark === "fel" ? " is-wrong" : "");
    var h = '<article class="' + cls + '" data-i="' + i + '">';
    h += '<button class="q" data-act="toggle" aria-expanded="' + open + '"><span class="n">' + (i + 1) +
      '</span><span class="t">' + esc(q.q) + '</span><span class="hint">' + (open ? "Dölj" : "Visa svar") + "</span></button>";
    if (c.rep || c.mark) {
      h += '<div class="badges">';
      if (c.rep) h += '<span class="badge">Repetition</span>';
      if (c.mark === "ratt") h += '<span class="badge good">Hade rätt</span>';
      if (c.mark === "fel") h += '<span class="badge bad">Hade fel</span>';
      h += "</div>";
    }
    if (open) {
      h += '<div class="ans"><div class="a">' + esc(q.a) + "</div>";
      if (q.d) h += '<div class="d">' + esc(q.d) + "</div>";
      if (q.more) {
        h += '<button class="btn link" data-act="more" aria-expanded="' + more + '">' + (more ? "Dölj mer" : "Berätta mer") + "</button>";
        if (more) h += '<div class="more">' + esc(q.more) + "</div>";
      }
      h += '<div class="row"><button class="btn grow wrong' + (c.mark === "fel" ? " on" : "") +
        '" data-act="fel">Hade fel</button><button class="btn grow right' + (c.mark === "ratt" ? " on" : "") +
        '" data-act="ratt">Hade rätt</button></div></div>';
    }
    return h + "</article>";
  }

  function renderCards() {
    var el = document.getElementById("cards"), h = "";
    for (var i = 0; i < state.current.length; i++) h += cardHtml(i);
    el.innerHTML = h || '<p class="muted">Inga frågor just nu.</p>';
  }
  function renderCard(i) {
    var old = document.querySelector('#cards [data-i="' + i + '"]');
    if (!old) return renderCards();
    var t = document.createElement("div");
    t.innerHTML = cardHtml(i);
    old.replaceWith(t.firstChild);
  }

  function renderResults() {
    var ratt = 0, fel = 0;
    state.current.forEach(function (c) { if (c.mark === "ratt") ratt++; else if (c.mark === "fel") fel++; });
    var left = L.unseenCount(bank, state);
    var h = '<p class="small" style="margin-top:0">Din självskattning för den här omgången.</p>' +
      '<div class="metrics"><div class="metric good"><b>' + ratt + "</b><span>Rätt</span></div>" +
      '<div class="metric bad"><b>' + fel + "</b><span>Fel</span></div>" +
      '<div class="metric"><b>' + (state.current.length - ratt - fel) + "</b><span>Ej bedömda</span></div></div>" +
      '<div class="row"><button class="btn grow" data-act="resetround">Återställ omgången</button>' +
      '<button class="btn grow primary" data-act="next"' + (ui.exhausted ? " disabled" : "") + ">Ny omgång</button></div>";
    if (ui.exhausted) {
      h += '<div class="note">Alla ' + bank.length + " frågor är visade och inga repetitioner återstår. Nya frågor läggs till automatiskt – titta in igen senare.</div>";
    } else if (left <= 0) {
      h += '<div class="note">Alla frågor i banken är visade. Ny omgång visar nu bara dina repetitionsfrågor tills de är markerade rätt.</div>';
    }
    document.getElementById("results").innerHTML = h;
  }

  function renderPractice() {
    var ids = L.practiceIds(state), el = document.getElementById("practice");
    if (!ids.length) { el.innerHTML = ""; return; }
    var h = '<h2>Frågor att öva på (' + ids.length + ')</h2><div class="card pad"><ul class="list">';
    ids.forEach(function (id) {
      var q = byId[id];
      var o = !!ui.popen[id], m = !!ui.pmore[id];
      h += '<li data-pid="' + id + '"><button class="pq" data-act="ptoggle" aria-expanded="' + o + '">' +
        '<span>' + esc(q.q) + '</span><span class="chev" aria-hidden="true">' + (o ? "▴" : "▾") + "</span></button>";
      if (o) {
        h += '<div class="pans"><div class="la"><b>' + esc(q.a) + "</b></div>";
        if (q.d) h += '<div class="d">' + esc(q.d) + "</div>";
        if (q.more) {
          h += '<button class="btn link" data-act="pmore" aria-expanded="' + m + '">' + (m ? "Dölj mer" : "Berätta mer") + "</button>";
          if (m) h += '<div class="more">' + esc(q.more) + "</div>";
        }
        h += '<div class="row"><button class="btn grow right" data-act="pclear">Kan denna nu ✓</button></div></div>';
      } else h += '<div class="small muted">Tryck för att visa svaret</div>';
      h += "</li>";
    });
    el.innerHTML = h + "</ul></div>";
  }

  function renderStats() {
    var judged = state.stats.judged;
    document.getElementById("stats").innerHTML =
      '<div class="stats"><div class="metric"><b>' + state.stats.rounds + "</b><span>Spelade omgångar</span></div>" +
      '<div class="metric good"><b>' + pct() + "</b><span>Rätt</span></div>" +
      '<div class="metric"><b>' + state.seen.length + "</b><span>Sedda frågor</span></div></div>" +
      '<p class="small">' + judged + " bedömda svar totalt. " + L.practiceIds(state).length + " frågor väntar på repetition.</p>" +
      '<button class="btn danger" data-act="resetall">Nollställ allt</button>';
  }

  function renderAbout() {
    var t = "Banken har " + bank.length + " frågor, tio per omgång. De nyaste frågorna kommer först, och Ny omgång visar aldrig frågor du redan sett förrän alla är använda. " +
      "Frågor du markerar Hade fel kommer tillbaka som Repetition, högst " + L.MAX_REP + " per omgång och tidigast " + L.DELAY +
      " omgångar senare, och stannar i kön tills du markerar dem Hade rätt.";
    var s = storageOk
      ? "Din framgång sparas på den här enheten (i webbläsaren). Rensar du webbläsarens data eller byter enhet börjar du om."
      : "Obs: webbläsaren tillåter inte att något sparas just nu, så framgången försvinner när sidan stängs.";
    document.getElementById("about").innerHTML = '<p style="margin-top:0">' + esc(t) + '</p><p class="small" style="margin-bottom:0">' + esc(s) + "</p>";
  }

  function afterChange() {
    save(); renderResults(); renderPractice(); renderStats();
  }

  function scrollToFirst() {
    var h = document.getElementById("top-h");
    window.scrollTo(0, 0);
    if (h && h.scrollIntoView) h.scrollIntoView({ block: "start" });
    window.scrollTo(0, 0);
  }

  app.addEventListener("click", function (ev) {
    var b = ev.target.closest("[data-act]");
    if (!b) return;
    var act = b.getAttribute("data-act");
    var card = b.closest("[data-i]");
    var i = card ? +card.getAttribute("data-i") : -1;
    var c = i >= 0 ? state.current[i] : null;
    var li = b.closest("[data-pid]"), pid = li ? +li.getAttribute("data-pid") : null;
    if (pid !== null && !byId[pid]) pid = li.getAttribute("data-pid");
    if (act === "ptoggle" && pid !== null) { ui.popen[pid] = !ui.popen[pid]; if (!ui.popen[pid]) ui.pmore[pid] = false; renderPractice(); return; }
    if (act === "pmore" && pid !== null) { ui.pmore[pid] = !ui.pmore[pid]; renderPractice(); return; }
    if (act === "pclear" && pid !== null) { L.clearPractice(state, pid); delete ui.popen[pid]; delete ui.pmore[pid]; afterChange(); return; }
    if (act === "toggle" && c) { ui.open[c.id] = !ui.open[c.id]; renderCard(i); }
    else if (act === "more" && c) { ui.more[c.id] = !ui.more[c.id]; renderCard(i); }
    else if ((act === "fel" || act === "ratt") && c) {
      c.mark = c.mark === act ? null : act;
      renderCard(i); afterChange();
    }
    else if (act === "resetround") {
      state.current.forEach(function (x) { x.mark = null; });
      ui.open = {}; ui.more = {};
      renderCards(); afterChange();
    }
    else if (act === "next") {
      b.disabled = true;
      var go = function () { newRound(); renderAll(); scrollToFirst(); };
      refreshBank().then(go, go);
    }
    else if (act === "top") scrollToFirst();
    else if (act === "resetall") {
      if (confirm("Nollställa allt? Dina sparade fel, sedda frågor och statistik raderas.")) {
        state = L.emptyState();
        newRound(); renderAll(); scrollToFirst();
      }
    }
  });

  window.addEventListener("scroll", function () {
    var f = document.getElementById("fab");
    if (f) f.hidden = window.scrollY < 500;
  }, { passive: true });

  // Appen återupptas ofta från bakgrunden utan omladdning (iPhone): hämta nya frågor då.
  document.addEventListener("visibilitychange", function () {
    if (document.visibilityState !== "visible" || !state) return;
    refreshBank().then(function () {
      if (allJudged() && state.day !== today()) { newRound(); renderAll(); scrollToFirst(); }
    });
  });
  window.addEventListener("pageshow", function (e) { if (e.persisted && state) refreshBank(); });

  function fail(msg) {
    app.innerHTML = '<div class="err">' + esc(msg) + "</div>";
    subtitle.textContent = "Något gick fel";
  }

  fetch("questions.json", { cache: "no-cache" })
    .then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); })
    .then(start)
    .catch(function () { fail("Kunde inte ladda frågorna. Kontrollera din anslutning och ladda om sidan."); });

  if ("serviceWorker" in navigator) {
    var hadController = !!navigator.serviceWorker.controller, reloaded = false;
    // Ny service worker tar över -> ladda om en gång så att den nya appen används (framgången ligger kvar i localStorage).
    navigator.serviceWorker.addEventListener("controllerchange", function () {
      if (hadController && !reloaded) { reloaded = true; location.reload(); }
    });
    window.addEventListener("load", function () {
      navigator.serviceWorker.register("sw.js").then(function (reg) { reg.update(); }).catch(function () {});
    });
  }
})();
