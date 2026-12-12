/* debt-payoff.js — the Debt Payoff Planner.
   Part 1, the calculations (DebtEngine): interest, payments, the month-by-month simulation. No page code.
   Part 2, the page: inputs, results, charts, the dial, "Show me the math". It uses DebtEngine for every number. */

/* ==================== Part 1: calculations ==================== */
/* Debt payoff engine — pure functions, no page access (also used by tests). Amounts in cents. */
var DebtEngine = (function () {
  "use strict";
  var TYPES = {
    card:     { label: "Credit card",   method: "compound-daily", minRule: "card", months: 0 },
    car:      { label: "Car loan",      method: "simple-daily",   minRule: "loan", months: 48 },
    student:  { label: "Student loan",  method: "simple-daily",   minRule: "loan", months: 120 },
    personal: { label: "Personal loan", method: "simple-daily",   minRule: "loan", months: 36 },
    mortgage: { label: "Mortgage",      method: "simple-monthly", minRule: "loan", months: 300 },
    medical:  { label: "Medical bill",  method: "simple-monthly", minRule: "loan", months: 12 },
    other:    { label: "Other",         method: "simple-monthly", minRule: "loan", months: 36 }
  };
  var METHODS = {
    "compound-daily":   "Compounds daily",
    "compound-monthly": "Compounds monthly",
    "simple-daily":     "Simple interest, charged daily",
    "simple-monthly":   "Simple interest, charged monthly"
  };
  var CARD_FLOOR = 3500, MAX_MONTHS = 600;
  function isCompound(method) { return method === "compound-daily" || method === "compound-monthly"; }
  function daysIn(y, m0) { return new Date(y, m0 + 1, 0).getDate(); }            // m0 = 0-based month
  function monthOf(start, k) { var d = new Date(start.y, start.m0 + k, 1); return { y: d.getFullYear(), m0: d.getMonth() }; }

  // One month of interest, in cents, on a principal in cents.
  // The APR exactly as written, as a fraction n / d (from its shortest decimal form: 22.9 -> 229 / 10).
  // BigInt(...) calls rather than 10n literals, so older browsers can still parse the file.
  function aprExact(apr) {
    var m = String(apr).match(/^(\d+)(?:\.(\d+))?(?:e([+-]?\d+))?$/);
    if (!m) return null;
    var frac = m[2] || "", scale = frac.length - Number(m[3] || 0), digits = BigInt(m[1] + frac);
    if (scale < 0) { digits = digits * BigInt(10) ** BigInt(-scale); scale = 0; }
    return { n: digits, d: BigInt(10) ** BigInt(scale) };
  }
  // Exact interest in whole-number arithmetic, rounded half up. Only used to settle near-ties.
  function exactInterest(method, principal, apr, days) {
    var a = aprExact(apr); if (!a) return null;
    var P = BigInt(Math.round(principal)), num, den, two = BigInt(2);
    if (method === "compound-daily") {                  // P × ((D + n)^days − D^days) / D^days, with D = 36500·d
      var D = BigInt(36500) * a.d, k = BigInt(days);
      den = D ** k; num = P * ((D + a.n) ** k - den);
    } else if (method === "simple-daily") { num = P * a.n * BigInt(days); den = BigInt(36500) * a.d; }
    else { num = P * a.n; den = BigInt(1200) * a.d; }   // compound- or simple-monthly: P × APR / 12
    return Number((two * num + den) / (two * den));
  }
  function interestFor(method, principal, apr, days) {
    var r = apr / 100;
    if (principal <= 0 || !(r > 0)) return 0;
    var x = method === "compound-daily" ? principal * Math.expm1(days * Math.log1p(r / 365))
          : method === "simple-daily" ? principal * r / 365 * days
          : principal * r / 12;                                                    // compound- or simple-monthly
    // Floating point can put a true half-cent tie on either side of .5 (82,610.5 can come out as 82,610.49999...).
    // Within a hair of .5 (far wider than floating-point error), settle it exactly; real ties round up.
    if (Math.abs(x - Math.floor(x) - 0.5) < Math.max(1e-6, x * 1e-12) && typeof BigInt === "function") {
      var e = exactInterest(method, principal, apr, days);
      if (e !== null) return e;
    }
    return Math.round(x);
  }
  // Standard loan payment (cents) for a balance, rate, and number of monthly payments; rounded up.
  function loanPayment(balance, apr, months) {
    var n = Math.max(1, Math.round(months)), i = apr / 100 / 12;
    if (!(i > 1e-12)) return Math.ceil(balance / n);
    return Math.ceil(balance * i / -Math.expm1(-n * Math.log1p(i)));
  }
  // Estimated loan payment: the smallest whole-cent payment that pays the loan off within `months`
  // under its own interest method and calendar (daily interest and leap years included). The textbook
  // formula assumes rate ÷ 12 every month, so on a daily-interest loan it can leave a few dollars
  // for one extra month.
  var estimateCache = {};
  function loanEstimate(balance, apr, method, months, start) {
    var n = Math.max(1, Math.round(months)), key = [balance, apr, method, n, start.y, start.m0].join("|");
    if (estimateCache[key] !== undefined) return estimateCache[key];
    function clears(pay) {
      var P = balance, U = 0;
      for (var k = 0; k < n; k++) {
        var c = monthOf(start, k), I = interestFor(method, P, apr, daysIn(c.y, c.m0));
        if (isCompound(method)) P += I; else U += I;
        var owed = P + U, p = Math.min(pay, owed);
        if (isCompound(method)) P -= p; else { var toU = Math.min(p, U); U -= toU; P -= p - toU; }
        if (P + U <= 0) return true;
      }
      return false;
    }
    var lo = 0, hi = Math.max(1, loanPayment(balance, apr, n));
    while (!clears(hi)) { lo = hi; hi *= 2; }
    while (hi - lo > 1) { var mid = Math.floor((lo + hi) / 2); if (clears(mid)) hi = mid; else lo = mid; }
    if (Object.keys(estimateCache).length > 2000) estimateCache = {};
    return (estimateCache[key] = hi);
  }
  // Typical card minimum: 1% of the balance plus the month's interest, at least $35.
  function cardMinimum(balance, interest) { return Math.max(CARD_FLOOR, Math.floor((balance + 50) / 100) + interest); }   // 1%, exact half-up

  // debts: [{id, type, balance(¢), apr, method, minMode('auto'|'fixed'), minFixed(¢), months}]
  // opts: {extra(¢), order:'avalanche'|'snowball'|'even', mode:'plan'|'minimums', start:{y,m0}, rollover:true|false, fast:bool}
  //   even: the money that moves is shared equally among the debts still owed; anything a debt can't use is
  //         re-shared among the rest; leftover single cents go in highest-rate order.
  //   fast: summary only (no month-by-month rows kept), for quick searches.
  //   plan + rollover:  the monthly total stays what it was in month 1 (payments + extra); money freed when a
  //                     debt is paid off (or a card's payment shrinks) moves to the next debt in the order.
  //   plan, no rollover: each debt gets its own payment; only the extra moves, one debt at a time.
  //   minimums:          each debt gets only its own payment, nothing extra, nothing moved.
  function simulate(debts, opts) {
    var live = debts.filter(function (d) { return d.balance > 0; }).map(function (d) {
      var rule = d.minMode === "fixed" ? "fixed" : (TYPES[d.type] || TYPES.other).minRule;
      return { id: d.id, apr: Math.max(0, d.apr || 0), method: d.method, P: d.balance, U: 0, startBal: d.balance,
               rule: rule, fixed: Math.max(0, d.minFixed || 0), loanPay: rule === "loan" ? loanEstimate(d.balance, d.apr || 0, d.method, d.months, opts.start) : 0 };
    });
    var order = live.slice().sort(opts.order === "snowball"
      ? function (a, b) { return a.startBal - b.startBal || b.apr - a.apr || a.id - b.id; }
      : function (a, b) { return b.apr - a.apr || a.startBal - b.startBal || a.id - b.id; });
    var months = [], payoff = {}, budget = null, interestTotal = 0, paidTotal = 0;
    var owedHist = [], m = 0, runaway = false, startTotal = live.reduce(function (s, x) { return s + x.P; }, 0);
    var maxM = opts.limit > 0 ? Math.min(MAX_MONTHS, opts.limit) : MAX_MONTHS;   // limit: stop early (for quick checks)
    while (live.some(function (x) { return x.P + x.U > 0; }) && m < maxM) {
      var cal = monthOf(opts.start, m); m++;
      var days = daysIn(cal.y, cal.m0), rows = [];
      live.forEach(function (x) {
        if (x.P + x.U <= 0) return;
        var start = x.P + x.U, base = x.P, I = interestFor(x.method, x.P, x.apr, days), owed;
        if (isCompound(x.method)) { x.P += I; owed = x.P; } else { x.U += I; owed = x.P + x.U; }
        var due = x.rule === "card" ? cardMinimum(start, I) : x.rule === "loan" ? x.loanPay : x.fixed;
        var full = due;                                   // the payment before it's capped at what's owed (for notes only)
        due = Math.min(due, owed);
        rows.push({ id: x.id, start: start, base: base, unpaidBefore: start - base, interest: I, owed: owed, min: due, full: full, extra: 0, payment: due, x: x });
      });
      if (budget === null) budget = rows.reduce(function (s, r) { return s + r.min; }, 0) + Math.max(0, opts.extra || 0);
      if (opts.mode !== "minimums") {
        var left = (opts.rollover === false ? Math.max(0, opts.extra || 0) : budget) - (opts.rollover === false ? 0 : rows.reduce(function (s, r) { return s + r.payment; }, 0));
        if (opts.order === "even") {
          var open = order.map(function (o) { return rows.find(function (q) { return q.id === o.id; }); })
                          .filter(function (r) { return r && r.owed - r.payment > 0; });
          while (left > 0 && open.length) {
            var share = Math.floor(left / open.length);
            if (share === 0) {                       // fewer cents than debts: one cent each, highest rate first
              open.forEach(function (r) { if (left > 0) { r.payment += 1; r.extra += 1; left -= 1; } });
              break;
            }
            open = open.filter(function (r) {
              var add = Math.min(share, r.owed - r.payment);
              r.payment += add; r.extra += add; left -= add;
              return r.owed - r.payment > 0;
            });
          }
        } else {
          for (var k = 0; k < order.length && left > 0; k++) {
            var r = rows.find(function (q) { return q.id === order[k].id; });
            if (!r) continue;
            var add = Math.min(r.owed - r.payment, left);
            if (add > 0) { r.payment += add; r.extra += add; left -= add; }
          }
        }
      }
      rows.forEach(function (r) {
        var x = r.x, pay = r.payment;
        if (isCompound(x.method)) { r.toInterest = Math.min(pay, r.interest); x.P -= pay; }
        else { var toU = Math.min(pay, x.U); x.U -= toU; x.P -= pay - toU; r.toInterest = toU; }
        r.toPrincipal = pay - r.toInterest; r.end = x.P + x.U; r.unpaidAfter = x.U;
        interestTotal += r.interest; paidTotal += pay;
        if (r.end <= 0 && payoff[x.id] === undefined) payoff[x.id] = m;
        delete r.x;
      });
      var owedNow = live.reduce(function (s, x) { return s + x.P + x.U; }, 0);
      owedHist.push(owedNow);
      if (!opts.fast) months.push({ m: m, y: cal.y, m0: cal.m0, days: days, rows: rows, owed: owedNow });
      // Owing 1,000x what you started with can't turn around, and stopping here keeps every amount far
      // inside the range JavaScript stores exactly (about 9 quadrillion cents).
      if (owedNow > 1000 * startTotal) { runaway = true; break; }
    }
    var done = live.every(function (x) { return x.P + x.U <= 0; });
    // Not paid off within the limit: "stalled" if what's owed hasn't shrunk over the last year
    // (judged year over year, because daily interest makes long months rise and short months fall).
    var n = owedHist.length;
    var stalled = !done && (runaway || (n >= 13 && owedHist[n - 1] >= owedHist[n - 13]));
    return { months: months, count: n, payoff: payoff, interest: interestTotal, paid: paidTotal, budget: budget || 0,
             done: done, stalled: stalled, order: order.map(function (x) { return x.id; }),
             startOwed: live.reduce(function (s, x) { return s + x.startBal; }, 0) };
  }
  // The suggested first-month minimum for a debt as entered (what the Minimum box shows in "suggested" mode).
  function suggestedMinimum(d, start) {
    if (!(d.balance > 0)) return 0;
    var rule = (TYPES[d.type] || TYPES.other).minRule;
    if (rule === "loan") return loanEstimate(d.balance, d.apr || 0, d.method, d.months, start);
    var I = interestFor(d.method, d.balance, d.apr || 0, daysIn(start.y, start.m0));
    return Math.min(cardMinimum(d.balance, I), d.balance + I);
  }
  return { TYPES: TYPES, METHODS: METHODS, simulate: simulate, suggestedMinimum: suggestedMinimum, interestFor: interestFor,
           loanPayment: loanPayment, loanEstimate: loanEstimate, cardMinimum: cardMinimum, isCompound: isCompound, daysIn: daysIn, monthOf: monthOf };
})();

/* ==================== Part 2: the page ==================== */
/* Debt payoff planner — page logic. Uses DebtEngine (engine.js) and Site (site.js). */
(function () {
  "use strict";
  var E = DebtEngine, $ = function (id) { return document.getElementById(id); };
  var announce = Site.makeAnnouncer("debtStatus");
  // 20 distinct colors, one per possible debt. A new debt takes the first color no current debt is using,
  // so colors never repeat and existing debts keep theirs when others are added or removed.
  var COLORS = ["#16325C", "#2F6FED", "#2C7A7B", "#7A4E7E", "#8A5A2B", "#5B6B7F", "#B0466A", "#3F7D20",
                "#C2410C", "#0E7490", "#A21CAF", "#A16207", "#4338CA", "#BE123C", "#047857", "#9A3412",
                "#0284C7", "#6D28D9", "#65A30D", "#475569"];
  var usedColors = function () { return (typeof debts === "undefined" ? [] : debts).map(function (d) { return d.color; }); };
  var MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  var MONTH_FULL = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  var MAX_DEBTS = 20;
  function cents(v) { return Math.round((isFinite(v) ? v : 0) * 100); }
  function fmtC(c) { var v = c / 100; return (v < 0 ? "\u2212$" : "$") + Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 }); }
  function fmtD(c) { return Site.money(c / 100); }
  function monthName(y, m0) { return MON[m0] + " " + y; }
  function duration(n) {
    var y = Math.floor(n / 12), mo = n % 12, parts = [];
    if (y) parts.push(y + (y === 1 ? " year" : " years"));
    if (mo || !y) parts.push(mo + (mo === 1 ? " month" : " months"));
    return parts.join(", ");
  }
  function el(tag, attrs, kids) {
    var e = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) {
      if (k === "text") e.textContent = attrs[k]; else if (k === "cls") e.className = attrs[k]; else e.setAttribute(k, attrs[k]);
    });
    (kids || []).forEach(function (c) { if (c) e.appendChild(c); });
    return e;
  }
  // ---------------- state ----------------
  var nextId = 1;
  var pendingColors = [];
  function makeDebt(type, o) {
    var t = E.TYPES[type];
    var d = { id: nextId++, type: type, name: t.label, nameTouched: false, balance: 0, apr: 0, method: t.method,
              methodTouched: false, months: t.months || 60, monthsTouched: false, minMode: "auto", minFixed: 0, open: false };
    Object.keys(o || {}).forEach(function (k) { d[k] = o[k]; });
    var used = usedColors().concat(pendingColors);
    d.color = COLORS.find(function (c) { return used.indexOf(c) < 0; }) || COLORS[(d.id - 1) % COLORS.length];
    pendingColors.push(d.color);        // the initial list is built before "debts" exists
    return d;
  }

  // Example debts shown when the page opens.
  var debts = [
    makeDebt("card", { name: "Visa card", nameTouched: true, balance: 6000, apr: 22.9 }),
    makeDebt("car", { name: "Car loan", nameTouched: true, balance: 14500, apr: 6.9, months: 48 }),
    makeDebt("student", { name: "Student loan", nameTouched: true, balance: 22000, apr: 5.5, months: 120 })
  ];
  var strategy = "avalanche", plan = null, alt = null, mins = null, byOrder = {};
  var TERM_PHRASE = { car: "a typical 48-month car loan", student: "a typical 10-year student loan", personal: "a typical 3-year personal loan",
                      mortgage: "a typical 25-year mortgage", medical: "a typical 12-month payment plan", other: "a typical 3-year payoff" };
  var ORDER_NAMES = { avalanche: "Highest rate first", snowball: "Smallest balance first", even: "Split evenly" };
  var view = { debt: "all", month: 1, timer: null };
  var now = new Date(); var firstMonth = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  $("startMonth").value = firstMonth.getFullYear() + "-" + String(firstMonth.getMonth() + 1).padStart(2, "0");

  // ---------------- first-payment dial: two rings you turn ----------------
  // Outer ring: months. Inner ring: years, endless like an odometer: its 12 slots relabel as they pass the
  // bottom, so you can keep turning (it stops at this year going back). Drag a ring around to turn it;
  // whatever sits under the pointer at the top is chosen, and the ring settles into place when you let go.
  // Turning the month ring past December moves the year ring along. Keyboard: focus a ring, use the arrows.
  var Dial = (function () {
    var NS = "http://www.w3.org/2000/svg", C = 100, MR = [66, 93], YR = [36, 61], GAP = 1.2, STEP = 30;
    var y0 = new Date().getFullYear(), YMAX = y0 + 100;
    var host = $("startDial"), svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 200 200");
    // lighting and depth: a fixed light at the top-left that doesn't turn with the rings
    var defs = document.createElementNS(NS, "defs");
    defs.innerHTML =
      '<radialGradient id="dlLight" cx="34%" cy="26%" r="82%"><stop offset="0%" stop-color="#fff" stop-opacity=".34"/><stop offset="48%" stop-color="#fff" stop-opacity="0"/><stop offset="100%" stop-color="#3a2a14" stop-opacity=".2"/></radialGradient>' +
      '<radialGradient id="dlHub" cx="40%" cy="34%" r="72%"><stop offset="0%" stop-color="#FFFBF3"/><stop offset="100%" stop-color="#E5D2B1"/></radialGradient>' +
      '<radialGradient id="dlBase" cx="50%" cy="45%" r="60%"><stop offset="80%" stop-color="#E9D8BA"/><stop offset="100%" stop-color="#D8C29C"/></radialGradient>' +
      '<linearGradient id="dlRim" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color="#BFA67C"/></linearGradient>' +
      '<filter id="dlShadow" x="-30%" y="-30%" width="160%" height="160%"><feDropShadow dx="0" dy="1.6" stdDeviation="1.4" flood-color="#2b2420" flood-opacity=".38"/></filter>';
    svg.appendChild(defs);
    function mk(parent, tag, attrs, text) { var e = document.createElementNS(NS, tag); Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); }); if (text != null) e.textContent = text; parent.appendChild(e); return e; }
    function pt(r, deg) { var a = (deg - 90) * Math.PI / 180; return (C + r * Math.cos(a)).toFixed(2) + "," + (C + r * Math.sin(a)).toFixed(2); }
    function sector(r0, r1, a0, a1) { return "M" + pt(r1, a0) + "A" + r1 + "," + r1 + " 0 0 1 " + pt(r1, a1) + "L" + pt(r0, a1) + "A" + r0 + "," + r0 + " 0 0 0 " + pt(r0, a0) + "Z"; }
    function ring(label, r, texts, cls) {
      var g = mk(svg, "g", { role: "slider", tabindex: "0", "aria-label": label, "class": "ring" });
      var spin = mk(g, "g", { "class": "spin" });
      var segs = texts.map(function (t, i) {     // segment i is centered i*30° clockwise from the top
        var mid = pt((r[0] + r[1]) / 2, i * STEP).split(",");
        return { p: mk(spin, "path", { d: sector(r[0], r[1], i * STEP - STEP / 2 + GAP, i * STEP + STEP / 2 - GAP), "class": "seg" }),
                 t: mk(spin, "text", { x: mid[0], y: +mid[1] + 3.3, "text-anchor": "middle", "class": "seg-t " + cls }, t) };
      });
      mk(g, "circle", { cx: C, cy: C, r: r[1] + 1.4, "stroke-width": 2, "class": "ring-focus" });   // thin keyboard-focus outline, drawn on top
      return { g: g, spin: spin, segs: segs, angle: 0 };
    }
    mk(svg, "circle", { cx: C, cy: C, r: 98, fill: "url(#dlBase)", stroke: "url(#dlRim)", "stroke-width": 1.5, "class": "plate" });
    var months = ring("Month of first payment", MR, MON, "mo");
    var yrs = ring("Year of first payment", YR, ["", "", "", "", "", "", "", "", "", "", "", ""], "yr");
    // grooves between the rings, the shared light, then the raised hub and the pointer
    [[YR[1] + 2.5, 2.2], [MR[1] + 2, 1.6]].forEach(function (g) {
      mk(svg, "circle", { cx: C, cy: C, r: g[0], fill: "none", stroke: "#B49C74", "stroke-width": g[1], "class": "groove" });
      mk(svg, "circle", { cx: C, cy: C, r: g[0] + g[1] * 0.75, fill: "none", stroke: "#fff", "stroke-opacity": ".55", "stroke-width": 0.8, "class": "groove" });
    });
    mk(svg, "circle", { cx: C, cy: C, r: MR[1], fill: "url(#dlLight)", "class": "light" });
    mk(svg, "circle", { cx: C, cy: C, r: 32, fill: "url(#dlHub)", stroke: "url(#dlRim)", "stroke-width": 1.2, filter: "url(#dlShadow)", "class": "hub" });
    mk(svg, "path", { d: "M100,11 L95,2.5 L105,2.5 Z", "class": "pointer", filter: "url(#dlShadow)" });            // fixed pointer at the top
    var ctrM = mk(svg, "text", { x: C, y: C + 3, "text-anchor": "middle", "class": "ctr-m" });
    var ctrY = mk(svg, "text", { x: C, y: C + 18, "text-anchor": "middle", "class": "ctr-y" });
    host.appendChild(svg);

    function get() { var c = startCal(); return { y: c.y, m0: c.m0 }; }
    // The year slot at physical position i shows the year nearest the top whose index matches i (mod 12),
    // so slots only change label on the far side of the ring.
    function relabelYears() {
      var k = Math.round(-yrs.angle / STEP);
      yrs.segs.forEach(function (sg, i) {
        var d = ((i - k) % 12 + 12) % 12; if (d > 5) d -= 12;
        var yr = y0 + k + d; sg.t.textContent = yr >= y0 && yr <= YMAX ? "\u2019" + String(yr).slice(2) : "";
        sg.year = yr;
      });
    }
    function set(y, m0) {
      if (y < y0 || y > YMAX) return false;
      var v = y + "-" + String(m0 + 1).padStart(2, "0");
      if ($("startMonth").value === v) return true;
      $("startMonth").value = v; $("startMonth").dispatchEvent(new Event("change", { bubbles: true }));
      return true;
    }
    function turn(rg, deg, ease) {   // rotate a ring; its labels counter-rotate so they stay upright
      rg.angle = deg;
      var tr = ease ? "transform .32s cubic-bezier(.2,.8,.3,1)" : "none";
      rg.spin.style.transition = tr; rg.spin.style.transform = "rotate(" + deg + "deg)";
      rg.segs.forEach(function (s) { s.t.style.transition = tr; s.t.style.transform = "rotate(" + (-deg) + "deg)"; });
    }
    function nearest(cur, target) { while (target - cur > 180) target -= 360; while (target - cur < -180) target += 360; return target; }
    function highlight(rg, idx) { rg.segs.forEach(function (s, i) { s.p.classList.toggle("on", i === idx); s.t.classList.toggle("on", i === idx); }); }
    var drag = null;
    function yearHighlight(y) { yrs.segs.forEach(function (sg) { var on = sg.year === y; sg.p.classList.toggle("on", on); sg.t.classList.toggle("on", on); }); }
    function render() {
      var v = get();
      if (!drag || drag.rg !== months) turn(months, nearest(months.angle, -v.m0 * STEP), true);
      if (!drag || drag.rg !== yrs) turn(yrs, -(v.y - y0) * STEP, true);
      relabelYears(); highlight(months, v.m0); yearHighlight(v.y);
      ctrM.textContent = MON[v.m0]; ctrY.textContent = String(v.y);
      months.g.setAttribute("aria-valuemin", "1"); months.g.setAttribute("aria-valuemax", "12");
      months.g.setAttribute("aria-valuenow", String(v.m0 + 1)); months.g.setAttribute("aria-valuetext", MONTH_FULL[v.m0] + " " + v.y);
      yrs.g.setAttribute("aria-valuemin", String(y0)); yrs.g.setAttribute("aria-valuemax", String(YMAX));
      yrs.g.setAttribute("aria-valuenow", String(v.y)); yrs.g.setAttribute("aria-valuetext", MONTH_FULL[v.m0] + " " + v.y);
    }
    function stepMonths(n) { var v = get(), t = v.y * 12 + v.m0 + n; set(Math.floor(t / 12), ((t % 12) + 12) % 12); }
    relabelYears();
    months.g.addEventListener("keydown", function (e) {
      var k = e.key, v = get();
      if (k === "ArrowRight" || k === "ArrowUp") stepMonths(1);
      else if (k === "ArrowLeft" || k === "ArrowDown") stepMonths(-1);
      else if (k === "Home") set(v.y, 0); else if (k === "End") set(v.y, 11); else return;
      e.preventDefault();
    });
    yrs.g.addEventListener("keydown", function (e) {
      var k = e.key, v = get();
      if (k === "ArrowRight" || k === "ArrowUp") set(v.y + 1, v.m0);
      else if (k === "ArrowLeft" || k === "ArrowDown") set(v.y - 1, v.m0);
      else if (k === "Home") set(y0, v.m0); else return;
      e.preventDefault();
    });
    function polar(e) {
      var b = svg.getBoundingClientRect(), x = (e.clientX - b.left) / b.width * 200 - C, y = (e.clientY - b.top) / b.height * 200 - C;
      return { dist: Math.sqrt(x * x + y * y), ang: Math.atan2(y, x) * 180 / Math.PI };
    }
    svg.addEventListener("pointerdown", function (e) {
      var p = polar(e), rg = p.dist >= MR[0] - 3 && p.dist <= MR[1] + 7 ? months : p.dist >= YR[0] - 4 && p.dist <= YR[1] + 2 ? yrs : null;
      if (!rg) return;
      var v = get();
      drag = { rg: rg, last: p.ang, total: 0, startAngle: rg.angle, startMonths: v.y * 12 + v.m0 };
      svg.setPointerCapture(e.pointerId); rg.g.focus({ preventScroll: true }); e.preventDefault();
    });
    svg.addEventListener("pointermove", function (e) {
      if (!drag) return;
      var p = polar(e), d = p.ang - drag.last;
      if (d > 180) d -= 360; if (d < -180) d += 360;
      drag.last = p.ang; drag.total += d;
      var rot = drag.startAngle + drag.total, steps = -Math.round(drag.total / STEP);   // turning clockwise goes back in time
      if (drag.rg === yrs) rot = Math.max(-(YMAX - y0) * STEP - 10, Math.min(10, rot));       // stops at this year going back
      turn(drag.rg, rot, false);
      if (drag.rg === months) { var t = drag.startMonths + steps; set(Math.floor(t / 12), ((t % 12) + 12) % 12); }
      else { set(y0 + Math.max(0, Math.round(-rot / STEP)), get().m0); }
      relabelYears(); var v = get(); highlight(months, v.m0); yearHighlight(v.y);
    });
    function release() { if (!drag) return; drag = null; render(); }     // settles into the nearest notch
    svg.addEventListener("pointerup", release);
    svg.addEventListener("pointercancel", release);
    $("startMonth").addEventListener("change", render);
    return { render: render };
  })();

  function startCal() {
    var p = ($("startMonth").value || "").split("-");
    var y = parseInt(p[0], 10), m = parseInt(p[1], 10);
    if (!(y > 1900 && m >= 1 && m <= 12)) { y = firstMonth.getFullYear(); m = firstMonth.getMonth() + 1; }
    return { y: y, m0: m - 1 };
  }
  function engineDebts() {
    return debts.map(function (d) {
      return { id: d.id, type: d.type, balance: cents(d.balance), apr: d.apr, method: d.method,
               minMode: d.minMode, minFixed: cents(d.minFixed), months: d.months };
    });
  }
  function byId(id) { return debts.find(function (d) { return d.id === id; }); }
  function uniqueName(label, skipId) {
    var n = 1, name = label;
    while (debts.some(function (d) { return d.id !== skipId && d.name === name; })) name = label + " " + (++n);
    return name;
  }

  // ---------------- debt cards ----------------
  function buildList(focusId) {
    var list = $("debtList"); list.textContent = "";
    debts.forEach(function (d) { list.appendChild(debtCard(d)); });
    $("addDebt").disabled = debts.length >= MAX_DEBTS;
    $("debtLimitNote").textContent = debts.length >= MAX_DEBTS ? "Up to " + MAX_DEBTS + " debts." : "";
    Site.initTooltips();                      // set up the (i) on rows added since the page loaded
    if (focusId) { var f = document.querySelector('[data-focus="' + focusId + '"]'); if (f) f.focus(); }
  }
  function numField(d, key, label, opts) {
    var id = key + "-" + d.id;
    var input = el("input", { type: "number", id: id, min: "0", max: String(opts.max), step: "any", "data-step": String(opts.step), inputmode: "decimal" });   // data-step: site.css hides the spinner
    input.value = d[key] === "" ? "" : d[key];
    
    var wrap = el("div", { cls: "amt" }, [opts.prefix ? el("span", { text: opts.prefix, "aria-hidden": "true" }) : null, input,
      opts.suffix ? el("span", { text: opts.suffix, "aria-hidden": "true" }) : null]);
    var lab = el("label", { for: id, text: label });
    if (opts.tip) {               // glue the (i) to the label's last word, so it never wraps onto a line by itself
      var cut = label.lastIndexOf(" ");
      lab.textContent = cut > 0 ? label.slice(0, cut + 1) : "";
      lab.appendChild(el("span", { cls: "info-anchor" }, [document.createTextNode(cut > 0 ? label.slice(cut + 1) : label), document.createTextNode("\u00a0"),
        el("span", { cls: "info pay-info", "data-tip": opts.tip })]));
    }
    return { box: el("div", { cls: "amt-field" }, [lab, wrap]), input: input, wrap: wrap };
  }
  function typeSelect(d, cls) {
    var sel = el("select", { cls: cls, "aria-label": "Type of debt" });
    Object.keys(E.TYPES).forEach(function (k) { var o = el("option", { value: k, text: E.TYPES[k].label }); if (k === d.type) o.selected = true; sel.appendChild(o); });
    return sel;
  }
  function debtCard(d) {
    var card = el("div", { cls: "debt", "data-id": String(d.id) }); card.style.setProperty("--swatch", d.color);
    var type = typeSelect(d, "type-select");
    var name = el("input", { type: "text", cls: "name-input", "aria-label": "Debt name", maxlength: "40", "data-focus": "name-" + d.id }); name.value = d.name;
    var bal = numField(d, "balance", "Balance", { prefix: "$", max: 100000000, step: 100 });
    var apr = numField(d, "apr", "Rate (APR)", { suffix: "%", max: 100, step: 0.1 });
    var pay = numField(d, "minFixed", "Monthly payment", { prefix: "$", max: 10000000, step: 10, tip: "Enter the minimum payment due, or the amount you pay on this debt each month." });
    pay.input.setAttribute("data-role", "min");

    var more = el("button", { type: "button", cls: "icon-btn more-btn link-btn", "aria-expanded": d.open ? "true" : "false", text: "\u22ef" });
    var remove = el("button", { type: "button", cls: "icon-btn remove-btn", text: "\u00d7" });
    card.appendChild(el("div", { cls: "debt-main" }, [el("div", { cls: "debt-name" }, [el("span", { cls: "cat-dot", "aria-hidden": "true" }), name]),
      type, bal.box, apr.box, pay.box, el("div", { cls: "row-actions" }, [more, remove])]));
    // details: type (phones), interest method, where the suggested payment comes from
    var typeMobile = typeSelect(d, "");
    var method = el("select", { id: "method-" + d.id });
    Object.keys(E.METHODS).forEach(function (k) { var o = el("option", { value: k, text: E.METHODS[k] }); if (k === d.method) o.selected = true; method.appendChild(o); });
    var note = el("span", { cls: "note-text" });
    var reset = el("button", { type: "button", cls: "toggle-btn", text: "Use the suggested payment" });
    var details = el("div", { cls: "debt-more" }, [
      el("div", { cls: "type-field-mobile" }, [el("label", { text: "Type" }), typeMobile]),
      el("div", {}, [el("label", { for: "method-" + d.id, text: "Interest method" }), method]),
      el("div", { cls: "pay-note" }, [note, el("br"), reset])]);
    details.hidden = !d.open; card.appendChild(details);
    var warn = el("p", { cls: "warn", role: "note", id: "warn-" + d.id }); card.appendChild(warn);
    var printMeta = el("p", { cls: "print-meta" }); card.appendChild(printMeta);       // type and method, for printing

    function labels() {
      var who = whoOf(d);
      name.setAttribute("aria-label", "Name of debt " + (debts.indexOf(d) + 1));
      remove.setAttribute("aria-label", "Remove " + who); more.setAttribute("aria-label", "More settings for " + who);
      bal.input.setAttribute("aria-label", "Balance for " + who); apr.input.setAttribute("aria-label", "Interest rate for " + who);
      pay.input.setAttribute("aria-label", "Monthly payment for " + who); type.setAttribute("aria-label", "Type of debt for " + who);
      typeMobile.setAttribute("aria-label", "Type of debt for " + who); method.setAttribute("aria-label", "Interest method for " + who);
      reset.setAttribute("aria-label", "Use the suggested payment for " + who);
    }
    labels();
    card._refresh = function () {   // everything that depends on the inputs, without rebuilding while someone types
      var t = E.TYPES[d.type], ed = engineDebts().find(function (x) { return x.id === d.id; });
      var sug = E.suggestedMinimum(Object.assign({}, ed, { minMode: "auto" }), startCal());
      if (d.minMode === "auto" && document.activeElement !== pay.input) pay.input.value = sug > 0 ? (sug / 100).toFixed(2) : "";
      var typed = d.minMode === "fixed";
      note.textContent = t.minRule === "card"
        ? (typed ? "A typical minimum for this card this month is about " + fmtC(sug) + " (1% of the balance plus interest, at least $35)."
                 : "Suggested: a typical card minimum, 1% of the balance plus interest, at least $35. It follows the balance down each month. Type your own amount to pay a set figure.")
        : (typed ? "Your payment. The suggested estimate was " + fmtC(sug) + "."
                 : "Suggested: an estimate based on " + (TERM_PHRASE[d.type] || "a typical " + d.months + "-month term") + ". Replace it with the payment on your statement.");
      reset.hidden = !typed;
      var estimating = !typed && sug > 0;

      pay.input.setAttribute("aria-label", "Monthly payment for " + whoOf(d) + (estimating ? " (estimated)" : ""));
      fitInput(bal.input); fitInput(apr.input); fitInput(pay.input);
      var payNow = typed ? cents(d.minFixed) : sug, msgs = [], yc = yearCheck(d);
      if (cents(d.balance) <= 0) msgs.push("Enter a balance to include this debt.");
      else {
        if (yc && yc.short) msgs.push(yc.interest === 0 ? "With no payment, this debt never goes down unless extra goes here."
          : yc.paid >= yc.interest ? "This payment only covers the interest (" + fmtD(yc.interest) + " a year), so this debt never goes down unless extra goes here."
          : "This payment (" + fmtC(payNow) + ") doesn't keep up with the interest: over a year it pays " + fmtD(yc.paid) + " against " + fmtD(yc.interest) + " in interest, so this debt never goes down unless extra goes here.");
        else if (typed && t.minRule === "card" && payNow < sug) msgs.push("This is below a typical minimum for this card (about " + fmtC(sug) + "). If that's a special arrangement with your card company, that's fine.");
      }
      warn.textContent = msgs.join(" "); warn.hidden = !msgs.length;
      [bal.input, apr.input, pay.input].forEach(function (inp) {          // read the warning with the field
        if (msgs.length) inp.setAttribute("aria-describedby", warn.id); else inp.removeAttribute("aria-describedby");
      });
      printMeta.textContent = E.TYPES[d.type].label + ", " + E.METHODS[d.method].toLowerCase() + (d.minMode === "fixed" ? "" : ", suggested payment");
    };
    function setType(v) {
      d.type = v; type.value = v; typeMobile.value = v; var t = E.TYPES[d.type];
      if (!d.nameTouched) { d.name = uniqueName(t.label, d.id); name.value = d.name; }
      if (!d.methodTouched) { d.method = t.method; method.value = d.method; }     // a type only sets defaults you haven't changed
      if (t.months) d.months = t.months;
      labels(); recalc();
    }
    type.addEventListener("change", function () { setType(type.value); });
    typeMobile.addEventListener("change", function () { setType(typeMobile.value); });
    name.addEventListener("input", function () { d.name = name.value; d.nameTouched = true; labels(); recalc(); });
    remove.addEventListener("click", function () {
      var i = debts.indexOf(d); debts.splice(i, 1); buildList(); recalc();
      var btns = document.querySelectorAll(".remove-btn");
      (btns.length ? btns[Math.min(i, btns.length - 1)] : $("addDebt")).focus();
    });
    bal.input.addEventListener("input", function () { d.balance = Site.readNumber(bal.input, 0); recalc(); });
    apr.input.addEventListener("input", function () { d.apr = Site.readNumber(apr.input, 0); recalc(); });
    pay.input.addEventListener("input", function () {
      if (pay.input.value === "") { d.minMode = "auto"; } else { d.minMode = "fixed"; d.minFixed = Site.readNumber(pay.input, 0); }
      recalc();
    });
    pay.input.addEventListener("change", function () { if (d.minMode === "auto") card._refresh(); });
    method.addEventListener("change", function () { d.method = method.value; d.methodTouched = true; recalc(); });
    more.addEventListener("click", function () { d.open = !d.open; details.hidden = !d.open; more.setAttribute("aria-expanded", d.open ? "true" : "false"); });
    reset.addEventListener("click", function () { d.minMode = "auto"; pay.input.value = ""; recalc(); pay.input.focus(); });
    return card;
  }
  $("addDebt").addEventListener("click", function () {
    if (debts.length >= MAX_DEBTS) return;
    pendingColors = [];
    var d = makeDebt("card", {}); d.name = uniqueName("Credit card", d.id);
    debts.push(d); pendingColors = []; buildList("name-" + d.id); recalc();
  });

  // ---------------- strategy & inputs ----------------
  document.querySelectorAll("[data-strategy]").forEach(function (b) {
    b.addEventListener("click", function () {
      strategy = b.getAttribute("data-strategy");
      document.querySelectorAll("[data-strategy]").forEach(function (x) { x.setAttribute("aria-pressed", x === b ? "true" : "false"); });
      recalc();
    });
  });
  $("extra").addEventListener("input", recalc);
  $("rollover").addEventListener("change", recalc);
  $("startMonth").addEventListener("change", recalc);

  // ---------------- results ----------------
  function displayName(d) { return d.name || "Debt " + (debts.indexOf(d) + 1); }   // "Debt 2" when the name is empty
  function whoOf(d) { return d.name || "debt " + (debts.indexOf(d) + 1); }   // "debt 2" when the name is empty
  // Long amounts shrink to fit their box instead of being cut off.
  function fitInput(inp) {
    if (!inp || !inp.offsetParent) return;
    inp.style.fontSize = "";
    var size = parseFloat(getComputedStyle(inp).fontSize);
    while (inp.scrollWidth > inp.clientWidth && size > 9) { size -= 0.5; inp.style.fontSize = size + "px"; }
  }
  function fitAll() { document.querySelectorAll(".debt-main input[type=number], #extra").forEach(fitInput); if (typeof fitTable === "function") fitTable(); }
  window.addEventListener("resize", function () { clearTimeout(fitAll.t); fitAll.t = setTimeout(fitAll, 120); });
  $("extra").addEventListener("input", function () { fitInput($("extra")); });
  function listNames(ds) {
    var n = ds.map(function (d) { return displayName(d); });
    return n.length <= 1 ? (n[0] || "this debt") : n.slice(0, -1).join(", ") + " and " + n[n.length - 1];
  }
  // Debts whose monthly payment is less than their first month's interest (the rows that show a warning).
  // Does a debt's own payment keep up with its interest? One month can't tell: a long month's interest can beat a
  // payment that still pays the debt off over the year, and a short month can hide one that never does. So run the
  // debt alone on its own payment for 12 months (the plan's own year-over-year rule for "doesn't get paid off").
  function yearCheck(d) {
    var ed = engineDebts().find(function (x) { return x.id === d.id; });
    if (!ed || ed.balance <= 0) return null;
    var r = E.simulate([ed], { extra: 0, order: "avalanche", mode: "minimums", start: startCal(), limit: 12 });
    if (r.months.length < 12) return { short: false };             // paid off within the year
    var interest = 0, paid = 0;
    r.months.forEach(function (mo) { interest += mo.rows[0].interest; paid += mo.rows[0].payment; });
    return { short: r.months[11].owed >= ed.balance, interest: interest, paid: paid };
  }
  // The verdict's explanation for flagged debts, grouped by reason (no payment / only covers / doesn't cover).
  function stalledReason(flagged) {
    var none = [], only = [], short = [];
    flagged.forEach(function (d) { var y = yearCheck(d); (y.interest === 0 ? none : y.paid >= y.interest ? only : short).push(d); });
    var parts = [];
    if (none.length) parts.push(listNames(none) + (none.length > 1 ? " have" : " has") + " no monthly payment");
    if (only.length) parts.push("the monthly payment on " + listNames(only) + " only covers " + (only.length > 1 ? "their" : "its") + " interest");
    if (short.length) parts.push("the monthly payment on " + listNames(short) + " doesn't cover " + (short.length > 1 ? "their" : "its") + " interest");
    var s = parts.join(", and "); s = s.charAt(0).toUpperCase() + s.slice(1);
    var fix = none.length === flagged.length ? (flagged.length > 1 ? "Add them" : "Add one") : (flagged.length > 1 ? "Raise them" : "Raise it");
    return s + " (flagged above). " + fix + ", or add to the extra amount.";
  }
  function flaggedDebts() {
    return debts.filter(function (d) { var y = yearCheck(d); return y && y.short; });
  }
  function unpaidDebts() { return debts.filter(function (d) { return cents(d.balance) > 0 && !plan.payoff[d.id]; }); }
  function finishLabel(res) {
    if (!res.months.length) return "\u2014";
    if (!res.done) return res.stalled ? "Never paid off" : "Over 50 years";
    var last = res.months[res.months.length - 1]; return monthName(last.y, last.m0);
  }
  function renderResults() {
    var s = startCal(), any = plan.startOwed > 0;
    var verdict = $("verdict"), sub = $("verdictSub"), xc = cents(Site.readNumber("extra", 0));
    $("resultKicker").textContent = any ? (xc > 0 ? "With " + (xc % 100 ? fmtC(xc) : fmtD(xc)) + " extra a month, " : "With no extra, ") + ORDER_NAMES[strategy].toLowerCase() : "";
    verdict.classList.toggle("bad", any && !plan.done);
    if (!any) {
      verdict.textContent = "Add a debt with a balance to see your plan."; sub.textContent = "";
    } else if (plan.done) {
      var n = plan.months.length, last = plan.months[n - 1];
      verdict.textContent = "Debt-free in " + MONTH_FULL[last.m0] + " " + last.y + ".";
      sub.textContent = "That's " + duration(n) + " of payments, starting " + MONTH_FULL[s.m0] + " " + s.y + "." + ($("rollover").checked ? "" : " Your monthly total drops as each debt is paid off.");
    } else if (plan.stalled) {
      verdict.textContent = "At these payments, the debt doesn't get paid off.";
      var flagged = flaggedDebts(), stuck = unpaidDebts();
      sub.textContent = plan.budget <= 0 ? "Nothing is paid toward these debts each month. Enter a monthly payment or an extra amount."
        : flagged.length ? stalledReason(flagged)
        : listNames(stuck) + " never " + (stuck.length > 1 ? "get" : "gets") + " paid down at these payments. Raise a monthly payment, or add to the extra amount.";
    } else {
      var owedLeft = plan.months[plan.months.length - 1].owed;
      verdict.textContent = "Not paid off within 50 years.";
      sub.textContent = "The balance is going down, but slowly: about " + fmtD(owedLeft) + " is still owed after 50 years. Add to the extra amount to bring that in.";
    }
    // A plan that never finishes has no "interest you'll pay"; one that takes over 50 years shows the first 50 years.
    var over50 = any && !plan.done && !plan.stalled;
    $("statInterestLabel").textContent = over50 ? "Interest over 50 years" : "Interest you'll pay";
    $("statTotalLabel").textContent = over50 ? "Paid over 50 years" : "Total you'll pay";
    $("statInterest").textContent = any && (plan.done || over50) ? fmtD(plan.interest) : "\u2014";
    $("statTotal").textContent = any && (plan.done || over50) ? fmtD(plan.paid) : "\u2014";
    $("statMonthly").textContent = any ? fmtD(plan.budget) : "\u2014";
    var extraC = cents(Site.readNumber("extra", 0));
    var ro = $("rollover").checked;
    $("rolloverPrint").textContent = ro ? "(on)" : "(off)";                 // the switch's state, for printing
    // A card's payment follows its interest, so in some months it can rise above the monthly total (the plan pays it).
    var rises = any && plan.months.some(function (mo) { return mo.rows.reduce(function (t, r) { return t + r.payment; }, 0) > plan.budget; });
    $("budgetNote").textContent = !any ? "" : (ro ? "You'll pay " + fmtC(plan.budget) + (rises ? " most months: " : " every month: ") : "You'll start at " + fmtC(plan.budget) + " a month: ")
      + fmtC(plan.budget - extraC) + " in monthly payments plus " + fmtC(extraC) + " extra." + (ro ? "" : " It drops as each debt is paid off.")
      + (rises ? " In some months a card's payment rises above that, and the plan pays the higher amount." : "");
    $("statMonthlyLabel").textContent = ro ? "Paying each month" : "Paying the first month";
    $("strategyNote").textContent = strategy === "avalanche" ? "Usually saves the most interest: the extra goes to the highest rate first."
      : strategy === "snowball" ? "Quick wins: the extra goes to the smallest balance first, so debts disappear sooner."
      : "The extra is shared equally among the debts you still owe, every month.";
    // payoff order
    var ol = $("orderList"); ol.textContent = "";
    debts.filter(function (d) { return cents(d.balance) > 0; })
      .sort(function (a, b) { return (plan.payoff[a.id] || 1e9) - (plan.payoff[b.id] || 1e9) || plan.order.indexOf(a.id) - plan.order.indexOf(b.id); })
      .forEach(function (d) {
        var m = plan.payoff[d.id], li = el("li");
        li.style.setProperty("--swatch", d.color);
        var when = m ? (function () { var c = E.monthOf(s, m - 1); return "Paid off " + monthName(c.y, c.m0) + " (month " + m + ")"; })() : plan.stalled ? "Never paid off" : "Not paid off within 50 years";
        li.appendChild(el("span", { text: displayName(d) })); li.appendChild(el("span", { cls: "when", text: when }));
        ol.appendChild(li);
      });
    // compare
    var rows = ["avalanche", "snowball", "even"].map(function (o) { return { key: o, name: ORDER_NAMES[o], res: byOrder[o] }; })
      .concat([{ key: "mins", name: "Your payments only" + (ro && debts.filter(function (d) { return cents(d.balance) > 0; }).length > 1 ? " (" + ORDER_NAMES[strategy].toLowerCase() + ")" : ""), res: mins }]);
    var t = $("compareTable"); t.textContent = "";
    var thead = el("thead", {}, [el("tr", {}, [el("th", { scope: "col", text: "Approach" }), el("th", { scope: "col", text: "Debt-free" }), el("th", { scope: "col", text: "Interest" })])]);
    var tb = el("tbody");
    rows.forEach(function (r) {
      var tr = el("tr", { cls: r.key === strategy ? "mine" : "" }, [el("th", { scope: "row", text: r.name + (r.key === strategy ? " (your plan)" : "") }),
        el("td", { text: any ? finishLabel(r.res) : "\u2014" }), el("td", { text: any ? (r.res.done ? fmtD(r.res.interest) : "\u2014") : "\u2014" })]);
      tb.appendChild(tr);
    });
    t.appendChild(thead); t.appendChild(tb);
    var note = "";
    var withBal = debts.filter(function (d) { return cents(d.balance) > 0; }).length;
    function names(list) { return list.map(function (o, i) { return i ? ORDER_NAMES[o].toLowerCase() : ORDER_NAMES[o]; }).join(" and "); }
    if (any && withBal === 1) note = "With one debt, the order doesn't change anything.";
    else if (any && !ro && extraC === 0) note = "With no extra and the switch off, nothing moves between debts, so the order doesn't change anything.";
    else if (any && !plan.done) {
      // your plan doesn't finish: say whether another order does
      var fin = ["avalanche", "snowball", "even"].filter(function (o) { return o !== strategy && byOrder[o].done; })
                 .sort(function (a, b) { return byOrder[a].interest - byOrder[b].interest; });
      if (fin.length) {
        var best = fin.filter(function (o) { return byOrder[o].interest - byOrder[fin[0]].interest < 1000 && byOrder[o].count === byOrder[fin[0]].count; });
        var endM = E.monthOf(startCal(), byOrder[fin[0]].count - 1);
        note = names(best) + (best.length > 1 ? " pay" : " pays") + " everything off by " + MONTH_FULL[endM.m0] + " " + endM.y + ", with " + fmtD(byOrder[fin[0]].interest) + " in interest.";
      } else note = "None of the three approaches pays everything off at these payments.";
    }
    else if (any && plan.done) {
      // Compare your choice with the other two orders. A difference under $10 counts as "about the same".
      var SAME = 1000;   // cents
      var mine = plan.interest, others = ["avalanche", "snowball", "even"].filter(function (o) { return o !== strategy; });
      var cheaper = others.filter(function (o) { return byOrder[o].done && mine - byOrder[o].interest >= SAME; })
                          .sort(function (a, b) { return byOrder[a].interest - byOrder[b].interest; });
      var same = others.filter(function (o) { return byOrder[o].done && Math.abs(byOrder[o].interest - mine) < SAME; });
      var pricier = others.filter(function (o) { return !byOrder[o].done || byOrder[o].interest - mine >= SAME; });
      var together = Object.keys(plan.payoff).length > 1 && Object.keys(plan.payoff).every(function (k) { return plan.payoff[k] === plan.months.length; });
      // "finishes 1 month later" (or sooner) when an approach ends in a different month from yours
      function when(o) { var d = byOrder[o].count - plan.count; return d > 0 ? "finishes " + duration(d) + " later" : d < 0 ? "finishes " + duration(-d) + " sooner" : ""; }
      function lower(o) { return ORDER_NAMES[o].toLowerCase(); }
      if (cheaper.length) {
        var b = cheaper[0], group = cheaper.filter(function (o) { return byOrder[o].interest - byOrder[b].interest < SAME; });
        var sameTiming = group.every(function (o) { return when(o) === when(b); });
        note = names(group) + (group.length > 1 ? " would each save " : " would save ") + (group.length > 1 ? "about " : "") + fmtD(mine - byOrder[b].interest)
             + " in interest compared with your choice" + (sameTiming && when(b) ? " and " + (group.length > 1 ? when(b).replace("finishes", "finish") : when(b)) : "") + ".";
        var rest = others.filter(function (o) { return group.indexOf(o) < 0; });
        rest.forEach(function (o) {
          var d = byOrder[o].interest - mine;
          note += " " + ORDER_NAMES[o] + (!byOrder[o].done ? (byOrder[o].stalled ? " never pays it off." : " takes more than 50 years.")
                : (d <= -SAME ? " would save " + fmtD(-d) : d >= SAME ? " costs " + fmtD(d) + " more than your choice" : " costs about the same as your choice")
                  + (when(o) ? " and " + when(o) : "") + ".");
        });
      } else if (same.length === others.length) {
        var timed = others.filter(function (o) { return when(o); });
        note = extraC === 0 && together ? "The order makes no difference here: with no extra, and every debt finishing the same month, there's never money left over to move. Add an extra amount to see the approaches differ."
             : "All three approaches cost about the same in interest" + (timed.length ? "; " + timed.map(function (o) { return lower(o) + " " + when(o); }).join(", and ") : "") + ".";
      } else {
        note = "Your choice costs the least interest"
             + (same.length ? ", about the same as " + same.map(function (o) { return lower(o) + (when(o) ? " (which " + when(o) + ")" : ""); }).join(" and ") : "") + ". "
             + pricier.map(function (o, i) {
                 var nm = i ? lower(o) : ORDER_NAMES[o];
                 if (!byOrder[o].done) return nm + (byOrder[o].stalled ? " never pays it off" : " takes more than 50 years");
                 return nm + " costs " + fmtD(byOrder[o].interest - mine) + " more" + (when(o) ? " and " + when(o) : "");
               }).join("; ") + ".";
      }
      if (mins.done && mins.interest > plan.interest) note += " Compared with your monthly payments alone (no extra), your extra saves " + fmtD(mins.interest - plan.interest) + (mins.months.length > plan.months.length ? " and finishes " + duration(mins.months.length - plan.months.length) + " sooner." : ".");
      else if (!mins.done) note += mins.stalled ? " Your monthly payments alone would never clear it." : " Your monthly payments alone would take more than 50 years.";
    }
    $("compareNote").textContent = note;
    var warned = debts.filter(function (d) { var w = document.getElementById("warn-" + d.id); return w && !w.hidden; });
    $("orderPrint").textContent = ": " + ORDER_NAMES[strategy].toLowerCase();       // the chosen order, for printing
    if (!any) announce(verdict.textContent);
    else announce(verdict.textContent + " " + (plan.done ? fmtD(plan.interest) + " in interest." : "")
      + (warned.length ? " Check the note under " + listNames(warned) + "." : ""));
    drawBalances();
  }

  // ---------------- charts ----------------
  function svgEl(w, h, label) {
    var NS = "http://www.w3.org/2000/svg", s = document.createElementNS(NS, "svg");
    s.setAttribute("viewBox", "0 0 " + w + " " + h); s.setAttribute("role", "img"); s.setAttribute("aria-label", label);
    return s;
  }
  function add(svg, tag, attrs, text) {
    var e = document.createElementNS("http://www.w3.org/2000/svg", tag);
    Object.keys(attrs).forEach(function (k) { e.setAttribute(k, attrs[k]); }); if (text != null) e.textContent = text;
    svg.appendChild(e); return e;
  }
  function niceMax(v) { if (!(v > 0)) return 1; var mag = Math.pow(10, Math.floor(Math.log10(v))), n = v / mag; return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag; }
  function axes(svg, W, H, L, R, T, B, maxV, nMonths, start, bars) {
    for (var i = 0; i <= 4; i++) {
      var v = maxV * i / 4, y = T + (1 - i / 4) * (H - T - B);
      add(svg, "line", { x1: L, x2: W - R, y1: y, y2: y, stroke: "#EADFC9" });
      add(svg, "text", { x: L - 6, y: y + 4, "text-anchor": "end" }, Site.compactMoney(v / 100));
    }
    // Year labels sit on Januaries: the January bar (bars), or the point where January begins (balance line).
    // The spacing grows with the plan so labels stay at least 40 px apart, and none is cut off at an edge.
    var plotW = W - L - R, n = Math.max(1, nMonths), lastK = bars ? nMonths - 1 : nMonths;
    var xAt = function (k) { return bars ? L + (k + 0.5) * plotW / n : L + k / n * plotW; };
    var every = [1, 2, 5, 10, 20, 25, 50, 100].find(function (s) { return s * 12 * plotW / n >= 40; }) || 100, placed = 0;
    for (var k = 0; k <= lastK; k++) {
      var c = E.monthOf(start, k);
      if (c.m0 !== 0 || c.y % every !== 0) continue;
      var x = xAt(k);
      if (x - 14 < 0 || x + 14 > W) continue;
      add(svg, "text", { x: x.toFixed(1), y: H - B + 16, "text-anchor": "middle" }, String(c.y)); placed++;
    }
    if (!placed) { var c0 = E.monthOf(start, 0); add(svg, "text", { x: L, y: H - B + 16, "text-anchor": "start" }, MON[c0.m0] + " " + c0.y); }
  }
  function drawBalances() {
    var box = $("balanceChart"), legend = $("balanceLegend"); box.textContent = ""; legend.textContent = "";
    if (!plan.months.length) {                     // nothing to chart: not a slider, not focusable
      ["role", "aria-valuemin", "aria-valuemax", "aria-valuenow", "aria-valuetext", "aria-orientation", "tabindex"].forEach(function (a) { box.removeAttribute(a); });
      box._hideReadout = null; return;
    }
    box.setAttribute("tabindex", "0");
    var W = Math.max(200, Math.round(box.clientWidth || 600)), H = 220, L = 54, R = 10, T = 10, B = 26;   // drawn at real width, so labels stay 11px
    var ids = plan.order.slice().sort(function (a, b) { return (plan.payoff[a] || 1e9) - (plan.payoff[b] || 1e9); });
    var n = plan.months.length, svg = svgEl(W, H, "Balances over time: " + (plan.done ? "all paid off after " + n + " months" : "not paid off"));
    function owedAt(id, k) {   // k = 0 is the starting balance; k >= 1 is the end of month k
      if (k === 0) { var d = byId(id); return cents(d.balance); }
      var row = plan.months[k - 1].rows.find(function (r) { return r.id === id; }); return row ? row.end : 0;
    }
    var maxV = niceMax(Math.max.apply(null, [0].concat(plan.months.map(function (mo, k) { return ids.reduce(function (s, id) { return s + owedAt(id, k + 1); }, 0); }), [plan.startOwed])));
    axes(svg, W, H, L, R, T, B, maxV, n, startCal());
    var x = function (k) { return L + (k / n) * (W - L - R); }, y = function (v) { return T + (1 - v / maxV) * (H - T - B); };
    var below = new Array(n + 1).fill(0);
    ids.forEach(function (id) {
      var d = byId(id), top = [], bot = [];
      for (var k = 0; k <= n; k++) { var v = owedAt(id, k); top.push(x(k).toFixed(1) + "," + y(below[k] + v).toFixed(1)); bot.unshift(x(k).toFixed(1) + "," + y(below[k]).toFixed(1)); below[k] += v; }
      add(svg, "polygon", { points: top.concat(bot).join(" "), fill: d.color, "fill-opacity": "0.78" });
      var li = el("span", {}, [el("i", {}), document.createTextNode(displayName(d))]); li.firstChild.style.background = d.color; legend.appendChild(li);
    });
    // Hover (or tap, or arrow keys) to read any month: a guide line plus each debt's balance and the total.
    var guide = add(svg, "line", { x1: 0, x2: 0, y1: T, y2: H - B, stroke: "#16325C", "stroke-width": 1.2, "stroke-dasharray": "3 3", opacity: 0 });
    var dotsG = add(svg, "g", {});
    var zone = add(svg, "rect", { x: L, y: T, width: W - L - R, height: H - T - B, fill: "transparent", "class": "hover-zone" });
    box.appendChild(svg);
    // Screen readers get the chart as a slider whose value is the month and its balances, so the visible
    // readout box is hidden from them (no double announcements).
    var tip = el("div", { cls: "chart-tip", "aria-hidden": "true" }); tip.hidden = true; box.appendChild(tip);
    var cur = 0;
    box.setAttribute("role", "slider"); box.setAttribute("aria-orientation", "horizontal");
    box.setAttribute("aria-valuemin", "0"); box.setAttribute("aria-valuemax", String(n));
    function spoken(k) {
      var mo = k === 0 ? null : plan.months[k - 1], total = 0;
      var parts = ids.map(function (id) { var v = owedAt(id, k); total += v; return (displayName(byId(id))) + " " + (v > 0 ? fmtD(v) : "paid off"); });
      return (k === 0 ? "Starting balances" : "After " + MONTH_FULL[mo.m0] + " " + mo.y + ", month " + k) + ": total owed " + fmtD(total) + ". " + parts.join(", ") + ".";
    }
    box.setAttribute("aria-valuenow", "0"); box.setAttribute("aria-valuetext", spoken(0));
    function show(k) {
      cur = Math.max(0, Math.min(n, k));
      box.setAttribute("aria-valuenow", String(cur)); box.setAttribute("aria-valuetext", spoken(cur));
      var gx = x(cur); guide.setAttribute("x1", gx); guide.setAttribute("x2", gx); guide.setAttribute("opacity", "1");
      tip.textContent = ""; dotsG.textContent = "";
      var mo = cur === 0 ? null : plan.months[cur - 1], total = 0, stack = 0;
      tip.appendChild(el("div", { cls: "tip-title", text: cur === 0 ? "Starting balances" : "After " + MONTH_FULL[mo.m0] + " " + mo.y + " (month " + cur + ")" }));
      ids.forEach(function (id) {
        var d = byId(id), v = owedAt(id, cur); total += v; stack += v;
        if (v > 0) add(dotsG, "circle", { cx: gx, cy: y(stack), r: 3.2, fill: d.color, stroke: "#FBF2E3", "stroke-width": 1.5 });
        var row = el("div", { cls: "tip-row" }, [el("i", {}), el("span", { cls: "tip-name", text: displayName(d) }), el("span", { cls: "tip-v", text: v > 0 ? fmtD(v) : "Paid off" })]);
        row.firstChild.style.background = d.color; tip.appendChild(row);
      });
      tip.appendChild(el("div", { cls: "tip-row tip-total" }, [el("span", { cls: "tip-name", text: "Total owed" }), el("span", { cls: "tip-v", text: fmtD(total) })]));
      tip.hidden = false;
      var bw = box.clientWidth, px = gx / W * bw, tw = tip.offsetWidth;
      tip.style.left = Math.max(0, Math.min(bw - tw, px + 14 + tw > bw ? px - tw - 14 : px + 14)) + "px";
    }
    function hide() { tip.hidden = true; guide.setAttribute("opacity", "0"); dotsG.textContent = ""; }
    function fromPointer(e) { var r = svg.getBoundingClientRect(), px = (e.clientX - r.left) / r.width * W; return Math.round((px - L) / (W - L - R) * n); }
    zone.addEventListener("pointermove", function (e) { show(fromPointer(e)); });
    zone.addEventListener("pointerdown", function (e) { show(fromPointer(e)); });
    zone.addEventListener("pointerleave", function (e) { if (e.pointerType === "mouse") hide(); });
    box.onkeydown = function (e) {
      if (e.key === "ArrowRight" || e.key === "ArrowUp") show(cur + 1); else if (e.key === "ArrowLeft" || e.key === "ArrowDown") show(cur - 1);
      else if (e.key === "PageUp") show(cur + 12); else if (e.key === "PageDown") show(cur - 12);
      else if (e.key === "Home") show(0); else if (e.key === "End") show(n); else if (e.key === "Escape") hide(); else return;
      e.preventDefault();
    };
    box.onfocus = function () { if (box.matches(":focus-visible")) show(cur); };
    box.onblur = hide;
    box._hideReadout = hide;
  }
  // A tap or click anywhere outside the chart dismisses its readout (a touch drag never focuses the chart,
  // so blur alone couldn't hide it).
  document.addEventListener("pointerdown", function (e) {
    var box = $("balanceChart");
    if (box && box._hideReadout && !box.contains(e.target)) box._hideReadout();
  });

  // ---------------- the math ----------------
  function mathDebts() { return debts.filter(function (d) { return cents(d.balance) > 0; }); }
  // Buttons are only rebuilt when the list of debts changes; choosing one just updates which is pressed,
  // so keyboard focus stays on the button you chose.
  function buildPicker() {
    var box = $("mathDebts");
    var opts = mathDebts().map(function (d) { return { id: String(d.id), name: displayName(d) }; }).concat([{ id: "all", name: "All debts" }]);
    if (!opts.some(function (o) { return o.id === String(view.debt); })) view.debt = "all";
    var sig = JSON.stringify(opts);
    if (box.dataset.sig !== sig) {
      var focusedId = document.activeElement && box.contains(document.activeElement) ? document.activeElement.dataset.id : null;
      box.textContent = ""; box.dataset.sig = sig;
      opts.forEach(function (o) {
        var b = el("button", { type: "button", cls: "pill seg-btn", "data-id": o.id, text: o.name });
        b.addEventListener("click", function () { view.debt = o.id; markPicker(); renderMath(); });
        box.appendChild(b);
      });
      if (focusedId) { var f = box.querySelector('[data-id="' + focusedId + '"]'); if (f) f.focus(); }
    }
    markPicker();
  }
  function markPicker() {
    $("mathDebts").querySelectorAll(".seg-btn").forEach(function (b) { b.setAttribute("aria-pressed", String(b.dataset.id === String(view.debt))); });
  }
  function rowFor(mo) {
    if (view.debt === "all") {
      var r = { start: 0, interest: 0, payment: 0, end: 0, min: 0, extra: 0, toInterest: 0, toPrincipal: 0 };
      mo.rows.forEach(function (q) { ["start", "interest", "payment", "end", "min", "extra", "toInterest", "toPrincipal"].forEach(function (k) { r[k] += q[k]; }); });
      return r;
    }
    return mo.rows.find(function (q) { return String(q.id) === String(view.debt); }) || null;
  }
  function lastMonthFor() {
    if (view.debt === "all") return plan.months.length;
    return plan.payoff[view.debt] || plan.months.length;
  }
  function aprText(v) {   // shortest exact decimal form; plain digits even for tiny rates (no "1e-7")
    var t = String(v);
    return /e/i.test(t) ? v.toFixed(12).replace(/0+$/, "").replace(/\.$/, "") : t;
  }
  function interestHow(d, r, mo) {
    var apr = aprText(d.apr) + "%";                                   // exactly as entered (not rounded)
    var nb = function (t) { return t.replace(/ /g, "\u00a0"); };      // keep each bracketed formula on one line
    if (d.method === "compound-daily") return fmtC(r.base) + " \u00d7 " + nb("[(1 +") + " " + nb(apr + " \u00f7 365)^" + mo.days + " \u2212 1]") + ". Compounded daily for " + mo.days + " days, so interest is charged on interest.";
    if (d.method === "compound-monthly") return fmtC(r.base) + " \u00d7 " + apr + " \u00f7 12. Added to the balance, so next month's interest is charged on it.";
    var basis = r.unpaidBefore > 0 ? " Unpaid interest from before (" + fmtC(r.unpaidBefore) + ") isn't charged interest." : "";
    if (d.method === "simple-daily") return fmtC(r.base) + " principal \u00d7 " + apr + " \u00f7 365 \u00d7 " + mo.days + " days. Simple interest: charged on the principal only." + basis;
    return fmtC(r.base) + " principal \u00d7 " + apr + " \u00f7 12. Simple interest: charged on the principal only." + basis;
  }
  function tile(cls, t, v, how) { return el("div", { cls: "eq-tile " + cls }, [el("div", { cls: "t", text: t }), el("div", { cls: "v", text: v }), how ? el("div", { cls: "how", text: how }) : null]); }
  function renderMath() {
    if ($("mathPanel").hidden) return;
    var total = plan.months.length, last = Math.max(1, lastMonthFor());
    var slider = $("monthSlider"); slider.max = String(Math.max(1, last)); slider.disabled = !total;
    view.month = Math.min(Math.max(1, view.month), last); slider.value = String(view.month);
    var eq = $("equation"), note = $("eqNote"); eq.textContent = ""; note.textContent = "";
    if (!total) { $("monthLabel").textContent = "Add a debt with a balance to see the math."; setWaterfall(null); drawSplit(); fillTable(); return; }
    var mo = plan.months[view.month - 1], r = rowFor(mo), d = view.debt === "all" ? null : byId(parseInt(view.debt, 10));
    $("monthLabel").textContent = "Month " + view.month + ": " + monthName(mo.y, mo.m0);
    slider.setAttribute("aria-valuetext", "Month " + view.month + ", " + monthName(mo.y, mo.m0));
    if (!r) { setWaterfall(null); note.textContent = (d ? d.name : "This debt") + " is already paid off."; drawSplit(); fillTable(); return; }
    var how = d ? interestHow(d, r, mo) : "Every debt's interest this month, added together (" + mo.rows.length + (mo.rows.length === 1 ? " debt" : " debts") + " still open).";
    var payHow = "Monthly payment " + fmtC(r.min) + (r.extra > 0 ? " + extra " + fmtC(r.extra) : "") + ". " +
      (r.toInterest >= r.interest ? fmtC(r.toInterest) + " covers the interest; " + fmtC(r.toPrincipal) + " lowers the balance."
        : "That doesn't cover the interest: " + fmtC(r.interest - r.toInterest) + (d && E.isCompound(d.method) ? " is added to the balance." : " carries over."));
    eq.appendChild(tile("eq-start", "Owed at the start", fmtC(r.start), "")); eq.appendChild(el("div", { cls: "eq-op", text: "+", "aria-hidden": "true" }));
    eq.appendChild(tile("eq-int", "Interest added", fmtC(r.interest), how)); eq.appendChild(el("div", { cls: "eq-op", text: "\u2212", "aria-hidden": "true" }));
    eq.appendChild(tile("eq-pay", "Your payment", fmtC(r.payment), payHow)); eq.appendChild(el("div", { cls: "eq-op", text: "=", "aria-hidden": "true" }));
    eq.appendChild(tile("eq-end", "Owed at the end", fmtC(r.end), r.end === 0 ? "Paid off!" : ""));
    if (d && r.end === 0) {
      var nextId = plan.order.find(function (id) { return id !== d.id && (plan.payoff[id] || 1e9) > view.month; });
      var nextName = nextId ? displayName(byId(nextId)) : "", moving = $("rollover").checked;
      // Money this debt didn't need in its final month went to the debts after it in the order, this same month.
      var mo = plan.months[view.month - 1], pos = function (id) { return plan.order.indexOf(id); };
      var own = Math.max(0, (r.full || r.min) - r.min);                    // its own payment, beyond what it still owed
      var after = mo.rows.filter(function (q) { return q.id !== d.id && q.extra > 0 && pos(q.id) > pos(d.id); });
      var before = mo.rows.filter(function (q) { return q.id !== d.id && q.extra > 0 && pos(q.id) < pos(d.id); });
      var names_ = function (qs) { return listNames(qs.map(function (q) { return byId(q.id); })); };
      // Ordered: if the moving money reached this debt, what passed it (which includes its own surplus) went to the debts
      // after it. If it never reached it, its own surplus joined the money at the front of the order (switch on only).
      var reached = r.extra > 0 || after.length > 0, spare = 0, spareTo = nextName;
      if (reached) { spare = after.reduce(function (t, q) { return t + q.extra; }, 0); if (after.length) spareTo = names_(after); }
      else if (moving && own > 0 && before.length) { spare = own; spareTo = names_(before); }
      // Split evenly: its own surplus (switch on), plus any part of its share it didn't need, was shared among the others.
      var sharers = mo.rows.filter(function (q) { return q.id !== d.id && q.extra > 0; });
      var pool = mo.rows.reduce(function (t, q) { return t + q.extra; }, 0), openN = mo.rows.filter(function (q) { return q.owed - q.min > 0; }).length;
      var unusedShare = r.extra > 0 && openN ? Math.max(0, Math.floor(pool / openN) - r.extra) : 0;
      var evenSpare = (moving ? own : 0) + unusedShare;
      if (nextId) {
        if (strategy === "even") note.textContent = (moving
            ? "Paid off" + (evenSpare > 0 && sharers.length ? ", with " + fmtC(evenSpare) + " to spare: that was shared between " + names_(sharers) + " this month, and from next month" : ". From next month,") + " the money that went here is shared equally among the debts still owed."
            : "Paid off. Its monthly payment stops here, because the switch is off; the extra keeps being shared among the debts still owed." + (evenSpare > 0 && sharers.length ? " The " + fmtC(evenSpare) + " of its share it didn't need was shared between " + names_(sharers) + " this month." : ""));
        else if (moving) note.textContent = spare > 0
          ? "Paid off, with " + fmtC(spare) + " to spare: that went to " + spareTo + " this month, and from next month the money that went here goes " + (spareTo === nextName ? "there too." : "to " + nextName + ".")
          : "Paid off. From next month, the money that went here goes to " + nextName + ".";
        else note.textContent = "Paid off. Its monthly payment stops here, because the switch is off."
          + (spare > 0 ? " The " + fmtC(spare) + " of extra it didn't need went to " + spareTo + " this month, and from next month the extra goes " + (spareTo === nextName ? "there too." : "to " + nextName + ".")
             : r.extra > 0 ? " From next month, the extra goes to " + nextName + "." : "");
      }
    } else if (!d && r.end === 0) note.textContent = "Debt-free!";
    setWaterfall(r);
    drawSplit(); fillTable();
  }
  // Month waterfall: owed at start, + interest, − payment, = owed at end. Zoomed so the change is
  // visible; whenever the bars don't start at $0, the note says where they start.
  function setWaterfall(r) {
    var S = r ? r.start : 0, I = r ? r.interest : 0, P = r ? r.payment : 0, End = r ? r.end : 0;
    var hi = Math.max(S + I, 1), low = Math.min(S, End), change = Math.max(hi - low, 1);
    var lo = !r || End === 0 ? 0 : Math.max(0, low - change * 0.9);
    if (lo < hi * 0.25) lo = 0;                                   // only zoom when it removes a real chunk
    var rng = Math.max(1, hi - lo), y = function (v) { return (hi - v) / rng * 100; };
    function bar(n, a, b) { var top = y(Math.max(a, b)), bot = y(Math.min(a, b)), e = $("wfB" + n); e.style.top = top + "%"; e.style.height = Math.max(0, bot - top) + "%"; }
    function val(n, v, t) { var e = $("wfV" + n); e.style.top = y(v) + "%"; e.textContent = r ? t : ""; }
    // Narrow columns get compact labels ($4.71k); the tiles below always show the exact cents.
    var colW = $("wfB1").parentElement.clientWidth, longest = Math.max(fmtC(S).length, fmtC(P).length + 1);
    var fit = colW >= longest * 8.2;
    var lab = function (c) { return fit ? fmtC(c) : Site.compactMoney(c / 100); };
    bar(1, lo, S); bar(2, S, S + I); bar(3, S + I, End); bar(4, lo, End);
    val(1, S, lab(S)); val(2, S + I, "+" + lab(I)); val(3, S + I, "\u2212" + lab(P)); val(4, End, lab(End));
    $("wfC1").style.top = y(S) + "%"; $("wfC2").style.top = y(S + I) + "%"; $("wfC3").style.top = y(End) + "%";
    $("wfNote").textContent = r && lo > 0 ? "Zoomed in to show the change: the bars start at " + fmtD(lo) + ", not $0." : "";
  }
  function series() {
    var out = [], last = lastMonthFor();
    for (var k = 0; k < last; k++) { var r = rowFor(plan.months[k]); if (r) out.push(r); }
    return out;
  }
  // Where each payment goes: one bar per month, split into the part that covered interest (amber)
  // and the part that paid down the balance (green).
  function drawSplit() {
    var box = $("splitChart"); box.textContent = ""; var data = series(); if (!data.length) return;
    var W = Math.max(200, Math.round(box.clientWidth || 700)), H = 200, L = 54, R = 10, T = 10, B = 26, n = data.length;
    var maxV = niceMax(Math.max.apply(null, data.map(function (r) { return r.payment; })));
    var svg = svgEl(W, H, "Where each payment goes over " + n + " months: the interest part shrinks and the part paying down the balance grows");
    axes(svg, W, H, L, R, T, B, maxV, n, startCal(), true);
    var plotH = H - T - B, dx = (W - L - R) / n, bw = Math.max(1, dx * (n > 60 ? 0.92 : 0.72)), k0 = view.month - 1;
    data.forEach(function (r, k) {
      var x0 = L + k * dx + (dx - bw) / 2, hI = r.toInterest / maxV * plotH, hP = r.toPrincipal / maxV * plotH;
      if (hI > 0) add(svg, "rect", { x: x0.toFixed(2), y: (H - B - hI).toFixed(2), width: bw.toFixed(2), height: hI.toFixed(2), fill: "#B7791F" });
      if (hP > 0) add(svg, "rect", { x: x0.toFixed(2), y: (H - B - hI - hP).toFixed(2), width: bw.toFixed(2), height: hP.toFixed(2), fill: "#1A7F4B" });
    });
    svg.addEventListener("click", function (e) {
      var rect = svg.getBoundingClientRect(), px = (e.clientX - rect.left) / rect.width * W;
      stop(); view.month = Math.min(n, Math.max(1, Math.floor((px - L) / dx) + 1)); renderMath();
    });
    box.appendChild(svg);
  }
  function fillTable() {
    var t = $("ledgerTable"); t.textContent = "";
    if (!$("ledgerDetails").open) return;          // built only when opened
    var thead = el("thead", {}, [el("tr", {}, ["Month", "Owed at start", "+ Interest", "\u2212 Payment", "= Owed at end"].map(function (h) { return el("th", { scope: "col", text: h }); }))]);
    var tb = el("tbody"), data = series();
    data.forEach(function (r, k) {
      var mo = plan.months[k];
      tb.appendChild(el("tr", { cls: k + 1 === view.month ? "sel" : "" }, [el("td", { text: (k + 1) + ". " + monthName(mo.y, mo.m0) }), el("td", { text: fmtC(r.start) }),
        el("td", { cls: "int", text: fmtC(r.interest) }), el("td", { cls: "pay", text: fmtC(r.payment) }), el("td", { text: fmtC(r.end) })]));
    });
    t.appendChild(thead); t.appendChild(tb);
    fitTable();
  }
  function fitTable() {             // long amounts shrink so the table fits without sideways scrolling
    var t = $("ledgerTable"); if (!t || !t.offsetParent) return;
    t.style.fontSize = ""; t.classList.remove("tight"); var size = parseFloat(getComputedStyle(t).fontSize);
    while (t.scrollWidth > t.parentNode.clientWidth && size > 9) { size -= 0.5; t.style.fontSize = size + "px"; }
    if (t.scrollWidth > t.parentNode.clientWidth) t.classList.add("tight");      // still too wide: tighter cell padding
  }
  $("ledgerDetails").addEventListener("toggle", fillTable);
  $("monthSlider").addEventListener("input", function () { stop(); view.month = parseInt($("monthSlider").value, 10) || 1; renderMath(); });
  $("prevMonth").addEventListener("click", function () { stop(); view.month = Math.max(1, view.month - 1); renderMath(); });
  $("nextMonth").addEventListener("click", function () { stop(); view.month = Math.min(lastMonthFor(), view.month + 1); renderMath(); });
  function stop() { if (view.timer) { clearInterval(view.timer); view.timer = null; } var b = $("playBtn"); b.classList.remove("is-playing"); b.textContent = "Play"; b.setAttribute("aria-label", "Play through the months"); }
  $("playBtn").addEventListener("click", function () {
    if (view.timer) { stop(); return; }
    if (view.month >= lastMonthFor()) view.month = 1;
    var b = $("playBtn"); b.classList.add("is-playing"); b.textContent = "Pause"; b.setAttribute("aria-label", "Pause");   // label change only (no aria-pressed too)
    var slow = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    view.timer = setInterval(function () {
      if (view.month >= lastMonthFor()) { stop(); return; }
      view.month++; renderMath();
    }, slow ? 700 : Math.max(60, Math.min(420, 12000 / Math.max(1, lastMonthFor()))));
    renderMath();
  });
  $("mathToggle").addEventListener("click", function () {
    var p = $("mathPanel"), open = p.hidden; p.hidden = !open;
    $("mathToggle").setAttribute("aria-expanded", String(open)); $("mathToggle").textContent = open ? "Hide the math" : "Show me the math";
    if (open) { buildPicker(); renderMath(); } else stop();
  });

  // ---------------- recalc ----------------
  function recalc() {
    var s = startCal(), extra = cents(Site.readNumber("extra", 0)), list = engineDebts();
    var ro = $("rollover").checked;
    ["avalanche", "snowball", "even"].forEach(function (o) { byOrder[o] = E.simulate(list, { extra: extra, order: o, mode: "plan", start: s, rollover: ro }); });
    plan = byOrder[strategy];
    alt = byOrder[strategy === "avalanche" ? "snowball" : "avalanche"];
    mins = E.simulate(list, { extra: 0, order: strategy, mode: "plan", start: s, rollover: ro });   // your payments, no extra; follows the switch
    document.querySelectorAll(".debt").forEach(function (c) { if (c._refresh) c._refresh(); });
    renderResults(); fitAll();
    if (!$("mathPanel").hidden) { buildPicker(); renderMath(); }
  }
  var rz; window.addEventListener("resize", function () { clearTimeout(rz); rz = setTimeout(function () { drawBalances(); if (!$("mathPanel").hidden) drawSplit(); }, 150); });
  buildList(); Dial.render(); recalc();
})();
