// Token Radar dashboard — renders window.RADAR (written by main.ts).
// No network: every byte of data is embedded in ../data.js.

(function () {
  "use strict";
  const D = window.RADAR;
  const rows = D.rows;
  const watchlist = new Set(D.rows.filter((r) => r.watchlist).map((r) => r.slug));
  // main.ts marks watchlist rows; fall back to the first 40 by rank order
  // only if the flag is absent (it is not — this is a safety net).
  const state = { q: "", cat: "all", wl: false, sort: "rank", dir: 1 };

  function esc(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
  function money(n) {
    if (n >= 1e9) return "$" + (n / 1e9).toFixed(2) + "B";
    if (n >= 1e6) return "$" + (n / 1e6).toFixed(1) + "M";
    if (n >= 1e3) return "$" + (n / 1e3).toFixed(1) + "K";
    return "$" + Math.round(n);
  }
  function pct(v) {
    if (v == null) return '<span class="flat">n/a</span>';
    const cls = v > 0.5 ? "up" : v < -0.5 ? "down" : "flat";
    const sign = v > 0 ? "+" : "";
    return '<span class="' + cls + '">' + sign + v.toFixed(1) + "%</span>";
  }
  function catOptions() {
    const cats = [...new Set(rows.map((r) => r.category))].sort();
    return cats.map((c) => '<option value="' + esc(c) + '">' + esc(c) + "</option>").join("");
  }
  function filtered() {
    const q = state.q.trim().toLowerCase();
    let out = rows.filter((r) => {
      if (state.wl && !r.watchlist) return false;
      if (state.cat !== "all" && r.category !== state.cat) return false;
      if (q && !(r.name.toLowerCase().includes(q) || r.slug.includes(q))) return false;
      return true;
    });
    const key = state.sort;
    const dir = state.dir;
    out.sort((a, b) => {
      let va, vb;
      if (key === "name") { va = a.name.toLowerCase(); vb = b.name.toLowerCase(); }
      else if (key === "category") { va = a.category; vb = b.category; }
      else { va = a[key]; vb = b[key]; }
      if (va == null) return 1;
      if (vb == null) return -1;
      return (va < vb ? -1 : va > vb ? 1 : 0) * dir;
    });
    return out;
  }
  function sortBtn(label, key) {
    const arrow = state.sort === key ? (state.dir === 1 ? " ▲" : " ▼") : "";
    return '<button data-sort="' + key + '">' + label + arrow + "</button>";
  }
  function renderBoard() {
    const list = filtered();
    const top = rows[0];
    const app = document.getElementById("app");
    app.setAttribute("aria-busy", "false");
    app.innerHTML =
      '<section class="stats" aria-label="Board summary">' +
      "<div class='stat'><b>" + rows.length + "</b><span>protocols ranked</span></div>" +
      "<div class='stat'><b>" + D.watchlist_size + "</b><span>on the watchlist (TVL ≥ $50M, no token)</span></div>" +
      "<div class='stat'><b>" + money(top.implied_value_usd) + "</b><span>top implied value — " + esc(top.name) + "</span></div>" +
      "<div class='stat'><b>" + esc(D.as_of) + "</b><span>snapshot date (DefiLlama)</span></div>" +
      "</section>" +
      '<div class="controls">' +
      '<input type="search" id="q" placeholder="Search name or slug…" value="' + esc(state.q) + '" aria-label="Search protocols">' +
      '<select id="cat" aria-label="Filter by category"><option value="all">All categories</option>' + catOptions() + "</select>" +
      '<label class="toggle"><input type="checkbox" id="wl"' + (state.wl ? " checked" : "") + "> Watchlist only</label>" +
      '<span class="count">' + list.length + " of " + rows.length + " shown</span>" +
      "</div>" +
      '<table class="board"><thead><tr>' +
      '<th class="num">' + sortBtn("Rank", "rank") + "</th>" +
      "<th>" + sortBtn("Protocol", "name") + "</th>" +
      "<th>" + sortBtn("Category", "category") + "</th>" +
      '<th class="num">' + sortBtn("TVL", "tvl_usd") + "</th>" +
      '<th class="num">' + sortBtn("7d", "change_7d") + "</th>" +
      '<th class="num">' + sortBtn("Implied value", "implied_value_usd") + "</th>" +
      '<th class="num">' + sortBtn("Age", "age_days") + "</th>" +
      "</tr></thead><tbody>" +
      list.map((r) =>
        '<tr data-slug="' + esc(r.slug) + '" tabindex="0">' +
        '<td class="num rank">#' + r.rank + "</td>" +
        '<td><span class="pname">' + esc(r.name) + "</span>" +
        (r.watchlist ? '<span class="badge">WATCHLIST</span>' : "") +
        '<div class="psub">' + esc(r.slug) + " · " + esc(r.chains.slice(0, 3).join(", ")) + (r.chains.length > 3 ? " +" + (r.chains.length - 3) : "") + "</div></td>" +
        "<td>" + esc(r.category) + "</td>" +
        '<td class="num">' + money(r.tvl_usd) + "</td>" +
        '<td class="num">' + pct(r.change_7d) + "</td>" +
        '<td class="num"><b>' + money(r.implied_value_usd) + "</b></td>" +
        '<td class="num">' + r.age_days + "d</td>" +
        "</tr>"
      ).join("") +
      (list.length ? "" : '<tr><td colspan="7" class="empty">No protocol matches that filter.</td></tr>') +
      "</tbody></table>" +
      modelBox() +
      '<p class="foot">Implied value is the entry\u2019s own claim from the snapshot\u2019s figures — not a prediction that a token will launch, or when. “Records no token” means the snapshot carries no token for the protocol, not that none exists. Data: DefiLlama public API, snapshot ' + esc(D.as_of) + '.</p>';

    document.getElementById("q").addEventListener("input", (e) => { state.q = e.target.value; renderBoardKeepFocus(); });
    document.getElementById("cat").addEventListener("change", (e) => { state.cat = e.target.value; renderBoard(); });
    document.getElementById("wl").addEventListener("change", (e) => { state.wl = e.target.checked; renderBoard(); });
    app.querySelectorAll("th button").forEach((b) =>
      b.addEventListener("click", () => {
        const k = b.getAttribute("data-sort");
        if (state.sort === k) state.dir = -state.dir;
        else { state.sort = k; state.dir = k === "name" || k === "category" ? 1 : -1; }
        renderBoard();
      })
    );
    app.querySelectorAll("tbody tr[data-slug]").forEach((tr) => {
      tr.addEventListener("click", () => { location.hash = "detail=" + tr.getAttribute("data-slug"); });
      tr.addEventListener("keydown", (e) => { if (e.key === "Enter") location.hash = "detail=" + tr.getAttribute("data-slug"); });
    });
  }
  function renderBoardKeepFocus() {
    const pos = document.getElementById("q");
    const start = pos ? pos.selectionStart : 0;
    renderBoard();
    const next = document.getElementById("q");
    if (next) { next.focus(); next.setSelectionRange(start, start); }
  }
  function modelBox() {
    const m = D.model;
    const rowsHtml = m.calibration.map((c) =>
      "<tr><td>" + esc(c.category) + '</td><td class="num">' + c.n + '</td><td class="num">' + c.median_mcap_tvl.toFixed(3) + "×</td></tr>"
    ).join("");
    return '<section class="modelbox" aria-label="How the value model works"><h2>How the implied value is built</h2>' +
      "<p><code>" + esc(m.formula) + "</code></p>" +
      "<p><b>Base multiple (per category).</b> " + esc(m.base_multiple) + " Global median across all token-trading protocols: <b>" + m.global_median_mcap_tvl.toFixed(3) + "×</b>.</p>" +
      "<p><b>Growth.</b> " + esc(m.growth_multiplier) + "</p>" +
      "<p><b>Maturity.</b> " + esc(m.maturity_multiplier) + "</p>" +
      "<p>Token-trading protocols never enter the board — they exist only to calibrate the multiples above, so the board separates “already trading” (calibration) from “still to come” (ranked).</p>" +
      "<table><thead><tr><th>Category</th><th class='num'>Trading protocols</th><th class='num'>Median mcap / TVL</th></tr></thead><tbody>" + rowsHtml + "</tbody></table></section>";
  }
  function renderDetail(slug) {
    const r = rows.find((x) => x.slug === slug);
    const app = document.getElementById("app");
    if (!r) { renderBoard(); return; }
    const m = r.model;
    app.setAttribute("aria-busy", "false");
    app.innerHTML =
      '<button class="back" id="back">← Back to the board</button>' +
      '<section class="detail"><h2>' + esc(r.name) + (r.watchlist ? '<span class="badge">WATCHLIST</span>' : "") + "</h2>" +
      '<p class="meta">Rank #' + r.rank + " · " + esc(r.category) + " · " + esc(r.chains.join(", ")) + " · slug " + esc(r.slug) + "</p>" +
      '<div class="kv">' +
      "<div><b>" + money(r.implied_value_usd) + "</b><span>implied value</span></div>" +
      "<div><b>" + money(r.tvl_usd) + "</b><span>TVL</span></div>" +
      "<div><b>" + (r.change_7d == null ? "n/a" : (r.change_7d > 0 ? "+" : "") + r.change_7d.toFixed(1) + "%") + "</b><span>TVL change, 7 days</span></div>" +
      "<div><b>" + r.age_days + " days</b><span>tracked with no token</span></div>" +
      "</div>" +
      "<h3>Why this value</h3><p>Implied value = TVL × base multiple × growth × maturity. " +
      "Base multiple <b>" + m.base_multiple.toFixed(3) + "×</b> is the median mcap/TVL of " +
      (m.category_median_n > 0 ? m.category_median_n + " token-trading " + esc(r.category) + " protocols in this snapshot" : "all token-trading protocols in this snapshot (global median)") +
      ". Growth multiplier <b>" + m.growth_multiplier.toFixed(3) + "×</b> from a 7-day change of " +
      (m.growth_pct == null ? "unreported" : m.growth_pct.toFixed(1) + "%") +
      ". Maturity multiplier <b>" + m.maturity_multiplier.toFixed(3) + "×</b> from " + m.age_days + " days tracked.</p>" +
      "<h3>How to farm it</h3><ol class='steps'>" +
      r.farm_steps.map((s) => "<li>" + esc(s) + "</li>").join("") +
      "</ol></section>" +
      modelBox();
    document.getElementById("back").addEventListener("click", () => { location.hash = ""; });
  }
  function route() {
    const h = location.hash.replace(/^#/, "");
    if (h.indexOf("detail=") === 0) renderDetail(h.slice(7));
    else {
      // Hash filters for staged views: #cat=Dexs or #wl=1 (watchlist only).
      const cat = (h.match(/cat=([^&]+)/) || [])[1];
      if (cat) state.cat = decodeURIComponent(cat);
      if (/(^|&)wl=1(&|$)/.test(h)) state.wl = true;
      renderBoard();
    }
  }
  window.addEventListener("hashchange", route);
  if (!D || !Array.isArray(D.rows) || !D.rows.length) {
    document.getElementById("app").innerHTML = '<p class="empty">No board data loaded.</p>';
    return;
  }
  // Keep the category select in sync when a hash filter is used.
  const catFromHash = (location.hash.match(/cat=([^&]+)/) || [])[1];
  if (catFromHash) state.cat = decodeURIComponent(catFromHash);
  route();
})();
