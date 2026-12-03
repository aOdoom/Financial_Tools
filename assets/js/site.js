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
    const trim = (n, d) => String(Number(n.toFixed(d)));   // 1.50 -> "1.5", 2.0 -> "2"
    if (a >= 1e6) return sign + "$" + trim(a / 1e6, a >= 1e7 ? 0 : 2) + "M";
    if (a >= 1e5) return sign + "$" + Math.round(a / 1e3) + "k";
    if (a >= 1e3) return sign + "$" + trim(a / 1e3, 1) + "k";
    return sign + "$" + Math.round(a);
  }

  window.Site = { money: money, compactMoney: compactMoney };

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
    const cut = text.search(/\S+$/);
    if (cut < 0) return;
    const unit = document.createElement("span");
    unit.className = "info-anchor";
    unit.textContent = text.slice(cut) + "\u00A0";
    prev.textContent = text.slice(0, cut);
    info.parentNode.insertBefore(unit, info);
    unit.appendChild(info);
  }

  function initTooltips() {
    document.querySelectorAll(".info[data-tip]").forEach(function (info, i) {
      const tip = document.createElement("span");
      tip.className = "info-tip";
      tip.id = "info-tip-" + i;
      tip.setAttribute("role", "tooltip");
      tip.textContent = info.getAttribute("data-tip");

      info.innerHTML = ICON;
      info.appendChild(tip);
      glueToLastWord(info);
      info.setAttribute("tabindex", "0");
      info.setAttribute("role", "button");
      info.setAttribute("aria-label", "More info");
      info.setAttribute("aria-describedby", tip.id);
      info.setAttribute("aria-expanded", "false");

      info.addEventListener("mouseenter", function () { open(info); });
      info.addEventListener("mouseleave", function () { if (pinned !== info) close(info); });
      info.addEventListener("focus", function () { open(info); });
      info.addEventListener("blur", function () { close(info); });

      // Icons sit inside <label>s — stop a tap from also focusing the input.
      info.addEventListener("click", function (e) {
        e.preventDefault();
        e.stopPropagation();
        if (pinned && pinned !== info) close(pinned);
        if (pinned === info) { close(info); return; }
        pinned = info;
        open(info);
      });
      info.addEventListener("keydown", function (e) {
        if (e.key === "Escape") { close(info); info.blur(); }
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); info.click(); }
      });
    });

    document.addEventListener("click", function () { if (pinned) close(pinned); });
    window.addEventListener("resize", function () {
      document.querySelectorAll(".info.is-open").forEach(function (info) {
        place(info, info.querySelector(".info-tip"));
      });
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", initTooltips);
  } else {
    initTooltips();
  }
})();
