/* =========================================================================
   site.js — shared by every page. Load this before the page's own script.
   Exposes a small `Site` object; everything else stays private.
   ========================================================================= */
(function () {
  "use strict";

  // ---------- Money formatting ----------
  // $1,234   −$1,234   — for non-numbers
  function money(v) {
    if (!isFinite(v)) return "—";
    const r = Math.round(v);
    return (r < 0 ? "−$" : "$") + Math.abs(r).toLocaleString("en-US");
  }

  // Short form for chart axes: $500, $2.5k, $12k, $345k, $1.2M.
  // Keeps one decimal below $100k so neighboring ticks ($2,500 vs $3,000) never print the same label.
  function compactMoney(v) {
    if (!isFinite(v)) return "";
    const sign = v < 0 ? "−" : "";
    const a = Math.abs(v);
    // Up to 2 decimals at every scale (trailing zeros trimmed), so distinct round ticks like
    // $10M and $10.25M never print the same label.
    const trim = n => String(Number(n.toFixed(2)));   // 1.50 -> "1.5", 2.00 -> "2"
    if (a >= 1e12) return sign + "$" + trim(a / 1e12) + "T";
    if (a >= 1e9) return sign + "$" + trim(a / 1e9) + "B";
    if (a >= 1e6) return sign + "$" + trim(a / 1e6) + "M";
    if (a >= 1e3) return sign + "$" + trim(a / 1e3) + "k";
    return sign + "$" + trim(a);
  }

  // ---------- Reading number fields safely ----------
  // Blank or invalid -> fallback. Otherwise clamped to the field's own min/max attributes, so an
  // out-of-range entry (a 150% down payment, a negative rate) can never reach the math.
  // A typed 0 stays 0 — unlike `value || fallback`, which would silently replace it.
  function readNumber(idOrEl, fallback) {
    const el = typeof idOrEl === "string" ? document.getElementById(idOrEl) : idOrEl;
    let v = parseFloat(el.value);
    if (!isFinite(v)) return fallback;
    const min = parseFloat(el.min), max = parseFloat(el.max);
    if (isFinite(min) && v < min) v = min;
    if (isFinite(max) && v > max) v = max;
    return v;
  }

  // When someone leaves a field with an out-of-range number, snap the box itself into range
  // so what's on screen always matches what was calculated.
  document.addEventListener("change", function (e) {
    const el = e.target;
    if (!el.matches || !el.matches("input[type=number]") || el.value === "") return;
    const clamped = readNumber(el, NaN);
    if (isFinite(clamped) && String(clamped) !== el.value && clamped !== parseFloat(el.value)) {
      el.value = clamped;
      el.dispatchEvent(new Event("input", { bubbles: true }));
    }
  });

  // Polite screen-reader announcement of a result summary, sent after edits pause (so dragging a
  // slider doesn't produce a stream of announcements). The first call fills it silently at load.
  function makeAnnouncer(id, delay) {
    let timer = null, first = true;
    return function (text) {
      const el = document.getElementById(id);
      if (!el) return;
      if (first) { first = false; el.textContent = text; return; }
      clearTimeout(timer);
      timer = setTimeout(function () { if (el.textContent !== text) el.textContent = text; }, delay || 800);
    };
  }

  window.Site = { money: money, compactMoney: compactMoney, readNumber: readNumber, makeAnnouncer: makeAnnouncer, initTooltips: initTooltips };

  // ---------- Info tooltips ----------
  const ICON =
    '<svg class="info-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">' +
    '<circle cx="8" cy="8" r="6.5" class="ic"/>' +
    '<circle cx="8" cy="5.1" r="0.9" class="dot"/>' +
    '<line x1="8" y1="7.3" x2="8" y2="11.3" class="ic"/>' +
    "</svg>";

  let pinned = null; // tooltip opened by a click/tap stays open until dismissed

  // Keep the popup fully on screen: centered over the icon when there's room,
  // nudged sideways near the edges, flipped below when there's no room above.
  function place(info, tip) {
    tip.classList.remove("below");
    tip.style.left = "0px";
    const edge = 10;
    const iconBox = info.getBoundingClientRect();
    const tipWidth = tip.offsetWidth;
    const viewport = document.documentElement.clientWidth;
    let left = iconBox.width / 2 - tipWidth / 2;
    const absLeft = iconBox.left + left;
    if (absLeft < edge) left += edge - absLeft;
    if (absLeft + tipWidth > viewport - edge) left -= absLeft + tipWidth - (viewport - edge);
    tip.style.left = Math.round(left) + "px";
    if (iconBox.top - tip.offsetHeight - 12 < 0) tip.classList.add("below");
  }

  function open(info) {
    info.classList.add("is-open");
    info.setAttribute("aria-expanded", "true");
    place(info, info.querySelector(".info-tip"));
  }

  function close(info) {
    info.classList.remove("is-open");
    info.setAttribute("aria-expanded", "false");
    if (pinned === info) pinned = null;
  }

  // A non-breaking space alone doesn't stop browsers from wrapping right before an
  // inline icon, so wrap the label's last word and the icon in one unbreakable unit.
  function glueToLastWord(info) {
    const prev = info.previousSibling;
    if (!prev || prev.nodeType !== Node.TEXT_NODE) return;
    const text = prev.textContent.replace(/\s+$/, "");
    let cut = text.search(/\S+$/);
    if (cut < 0) return;
    // A tiny last word ("%") would wrap alone with the icon — keep the word before it too ("rate %").
    if (text.length - cut <= 2) {
      const earlier = text.slice(0, cut).replace(/\s+$/, "").search(/\S+$/);
      if (earlier >= 0) cut = earlier;
    }
    const unit = document.createElement("span");
    unit.className = "info-anchor";
    unit.textContent = text.slice(cut) + "\u00A0";
    prev.textContent = text.slice(0, cut);
    info.parentNode.insertBefore(unit, info);
    unit.appendChild(info);
  }

  // Safe to call again after adding content: icons already set up are skipped, and the page-wide
  // listeners are only attached once.
  let tipSeq = 0, tipGlobalsBound = false;
  function initTooltips() {
    document.querySelectorAll(".info[data-tip]:not([data-tip-ready])").forEach(function (info) {
      info.setAttribute("data-tip-ready", "");
      const tip = document.createElement("span");
      tip.className = "info-tip";
      tip.id = "info-tip-" + (tipSeq++);
      tip.setAttribute("role", "tooltip");
      tip.textContent = info.getAttribute("data-tip");

      info.innerHTML = ICON;
      info.appendChild(tip);
      glueToLastWord(info);

      // The icon is a button inside a <label>, so browsers fold "More info" into the input's name
      // ("Expected annual return More info"). Name the input from the label text alone, and give
      // the icon a name that says what it explains.
      const label = info.closest("label");
      if (label) {
        const clone = label.cloneNode(true);
        clone.querySelectorAll(".info").forEach(function (n) { n.remove(); });
        const text = clone.textContent.replace(/\s+/g, " ").trim();
        if (label.control) label.control.setAttribute("aria-label", text);
        info.dataset.labelText = text;
      }
      info.setAttribute("tabindex", "0");
      info.setAttribute("role", "button");
      // An icon outside a <label> (a column header, say) can name itself with data-label="Monthly payment".
      if (!info.dataset.labelText && info.dataset.label) info.dataset.labelText = info.dataset.label;
      info.setAttribute("aria-label", info.dataset.labelText ? "More info: " + info.dataset.labelText : "More info");
      info.setAttribute("aria-describedby", tip.id);
      info.setAttribute("aria-expanded", "false");

      // A short delay before closing lets the pointer travel from the icon onto the popup
      // (WCAG 1.4.13: content shown on hover must itself be hoverable).
      let closeTimer = null;
      info.addEventListener("mouseenter", function () { clearTimeout(closeTimer); open(info); });
      info.addEventListener("mouseleave", function () {
        clearTimeout(closeTimer);
        closeTimer = setTimeout(function () { if (pinned !== info && document.activeElement !== info) close(info); }, 200);
      });
      info.addEventListener("focus", function () { open(info); });
      info.addEventListener("blur", function () { close(info); });

      // Icons sit inside <label>s — stop a tap from also focusing the input.
      info.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        if (e.target.closest(".info-tip")) return;   // clicking/selecting popup text doesn't toggle it
        if (pinned && pinned !== info) close(pinned);
        if (pinned === info) { close(info); return; }
        pinned = info;
        open(info);
      });
      info.addEventListener("keydown", function (e) {
        if (e.key === "Escape") close(info);   // keep focus so Enter can reopen it
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); info.click(); }
      });
    });

    if (tipGlobalsBound) return;
    tipGlobalsBound = true;
    document.addEventListener("click", function () { if (pinned) close(pinned); });
    // Escape dismisses any open popup — hover-opened ones included, not just focused ones.
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape") return;
      document.querySelectorAll(".info.is-open").forEach(close);
    });
    // Keep open popups on screen while scrolling or resizing.
    function replaceOpen() {
      document.querySelectorAll(".info.is-open").forEach(function (info) {
        place(info, info.querySelector(".info-tip"));
      });
    }
    window.addEventListener("resize", replaceOpen);
    window.addEventListener("scroll", replaceOpen, { passive: true, capture: true });
  }

  // ---------- Arrow-key stepping for free-form number fields ----------
  // step="any" keeps every typed value valid, but browsers then step by 1 (mortgage rate 6.4 -> 7.4,
  // home price +$1). data-step restores each field's natural increment for ArrowUp/ArrowDown. As with
  // the browser's own stepping, an off-grid value moves to the next grid value, clamped to min/max.
  function stepField(el, dir) {
    const step = parseFloat(el.dataset.step);
    if (!(step > 0)) return;
    const min = parseFloat(el.min), max = parseFloat(el.max), base = isFinite(min) ? min : 0;
    let v = parseFloat(el.value);
    if (!isFinite(v)) v = 0;                  // a blank box steps from 0, then clamps to min (as browsers do)
    const k = (v - base) / step;
    let next = base + step * (dir > 0 ? Math.floor(k + 1e-9) + 1 : Math.ceil(k - 1e-9) - 1);
    if (isFinite(min)) next = Math.max(min, next);
    if (isFinite(max)) next = Math.min(max, next);
    next = Number(next.toFixed(10));          // 6.5, not 6.499999999999999
    if (String(next) === el.value) return;
    el.value = next;
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  }

  // One listener on the document, so fields added after the page loads step too, and no field can end up
  // with two handlers (which made one press step twice).
  let steppersBound = false;
  function initSteppers() {
    if (steppersBound) return;
    steppersBound = true;
    document.addEventListener("keydown", function (e) {
      const el = e.target;
      if (!el || !el.matches || !el.matches("input[type=number][data-step]")) return;
      if ((e.key !== "ArrowUp" && e.key !== "ArrowDown") || e.altKey || e.ctrlKey || e.metaKey) return;
      e.preventDefault();
      stepField(el, e.key === "ArrowUp" ? 1 : -1);
    });
  }

  // Pasting a figure copied from a statement ("$1,234.56"): Chrome cleans it, but other browsers may not,
  // which would leave the field reading as empty. Only pastes that need cleaning are handled here.
  document.addEventListener("paste", function (e) {
    const el = e.target;
    if (!el || !el.matches || !el.matches("input[type=number]")) return;
    const raw = ((e.clipboardData || window.clipboardData) && (e.clipboardData || window.clipboardData).getData("text")) || "";
    // Take the one number in the text ("APR 19.99%", "USD 1,234.56", "$1,234.56"); text with several numbers
    // (or none) is left to the browser. The value is kept within the field's range, as typing is on leaving the field.
    // currency symbols and spaces go first, so a sign stays attached: "-$500" -> "-500" (then clamped to the range)
    // A plain number pastes normally, at the cursor or over the selection (its range is enforced on leaving the field).
    if (/^-?(\d+\.?\d*|\.\d+)$/.test(raw)) return;
    const tokens = raw.replace(/\u2212/g, "-").replace(/[\s$\u20ac\u00a3\u00a5]/g, "").match(/-?(\d[\d,]*\.?\d*|\.\d+)/g) || [];
    // No number, or several ("12/15/2026", "$1,234.56 due 12/15"): refuse the paste rather than guess (the browser
    // would otherwise run the digits together or empty the field). The field keeps its value.
    if (tokens.length !== 1) { e.preventDefault(); return; }
    let v = parseFloat(tokens[0].replace(/,/g, ""));
    if (!isFinite(v)) return;
    const min = parseFloat(el.min), max = parseFloat(el.max);
    if (isFinite(min)) v = Math.max(min, v);
    if (isFinite(max)) v = Math.min(max, v);
    e.preventDefault();
    el.value = String(v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  });

  // The mouse wheel never changes a number field: Chrome steps a focused one (by 1 for step="any"
  // fields, e.g. mortgage rate 6.4 -> 7.4), which silently edits a value when someone scrolls the page
  // with the pointer over the field they just typed in. Releasing focus lets the wheel scroll the page,
  // as it already does in browsers that don't step on wheel. Passive, so scrolling stays smooth.
  document.addEventListener("wheel", function (e) {
    const el = e.target;
    if (el && el.matches && el.matches("input[type=number]") && document.activeElement === el) el.blur();
  }, { passive: true, capture: true });

  // Printing / save as PDF: open "How this works" so the assumptions are on paper, then restore.
  // Only remembers what it opened itself, so a repeated "beforeprint" can't make it forget.
  let printOpened = [];
  window.addEventListener("beforeprint", function () {
    document.querySelectorAll("details.how-it-works").forEach(function (d) { if (!d.open) { d.open = true; printOpened.push(d); } });
  });
  window.addEventListener("afterprint", function () { printOpened.forEach(function (d) { d.open = false; }); printOpened = []; });

  function init() { initTooltips(); initSteppers(); }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
