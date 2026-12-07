/* budget-planner.js — Budget Planner only. Requires site.js. */
(function () {
  "use strict";

  const money = Site.money;
  const DOT_COLORS = ["#16325C", "#2F6FED", "#C9A227", "#6B6358", "#A14B35"];
  const DEFAULTS = [
    { name: "Housing", value: 1400 },
    { name: "Food", value: 500 },
    { name: "Transportation", value: 250 },
    { name: "Savings", value: 400 },
    { name: "Everything else", value: 300 }
  ];

  let nextId = 0;
  let categories = DEFAULTS.map(function (c) { return makeCategory(c.name, c.value); });

  const listEl = document.getElementById("catList");
  const incomeEl = document.getElementById("income");

  function makeCategory(name, value) {
    const id = nextId++;
    return { id: id, name: name, value: value, color: DOT_COLORS[id % DOT_COLORS.length] };
  }

  // Size the amount box to its digits so the "$" sits right next to the number
  function fitAmount(input) { input.style.width = Math.max(3.5, String(input.value).length + 2) + "ch"; }

  const announce = Site.makeAnnouncer("budgetStatus");
  // Whole dollars, plus cents when a figure has them (income can; so a 40¢ overspend reads −$0.40, not a red "$0").
  function moneyC(v) {
    if (Math.abs(v - Math.round(v)) < 0.005) return money(v);
    return (v < 0 ? "\u2212$" : "$") + Math.abs(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  function income() { return Math.max(0, Site.readNumber(incomeEl, 0)); }   // respects the field's max while typing
  // Same ceiling as income ($100M): keeps every total a safe whole-dollar number (two 1e308
  // entries used to overflow the sum to Infinity).
  const MAX_AMOUNT = 100000000;
  function clampAmount(v) { return Math.min(MAX_AMOUNT, Math.max(0, Math.round(Number(v) || 0))); }

  // Slider range: at least the income, and never smaller than the amount already set,
  // so a category can't be silently clipped when income is lowered.
  function sliderMax(cat) { return Math.max(income(), cat.value, 1); }

  // Builds the list from scratch — only on add / remove / reset, never while dragging.
  function renderList() {
    listEl.innerHTML = "";
    if (categories.length === 0) {
      const empty = document.createElement("p");
      empty.className = "empty-note";
      empty.textContent = "No categories yet — add one below.";
      listEl.appendChild(empty);
    }

    categories.forEach(function (cat) {
      const labelName = cat.name || "this category";
      const row = document.createElement("div");
      row.className = "cat-row";

      const top = document.createElement("div");
      top.className = "cat-top";

      const dot = document.createElement("span");
      dot.className = "cat-dot";
      dot.style.background = cat.color;

      const name = document.createElement("input");
      name.className = "cat-name-input";
      name.type = "text";
      name.maxLength = 40;
      name.value = cat.name;
      name.setAttribute("aria-label", cat.name ? "Category name for " + cat.name : "Category name");

      const amountWrap = document.createElement("span");
      amountWrap.className = "cat-amount";
      const dollar = document.createElement("span");
      dollar.textContent = "$";
      dollar.setAttribute("aria-hidden", "true");
      const amount = document.createElement("input");
      amount.className = "cat-val-input";
      amount.type = "number";
      amount.min = "0";
      amount.max = String(MAX_AMOUNT);
      amount.step = "any";   // rounds to whole dollars on leaving the box; never browser-"invalid" while typing
      amount.inputMode = "decimal";
      amount.value = cat.value;
      amount.setAttribute("aria-label", "Amount for " + labelName);
      amountWrap.appendChild(dollar);
      amountWrap.appendChild(amount);
      fitAmount(amount);

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "remove-btn";
      remove.textContent = "×";
      remove.setAttribute("aria-label", "Remove " + labelName);
      remove.addEventListener("click", function () {
        const index = categories.findIndex(function (c) { return c.id === cat.id; });
        categories = categories.filter(function (c) { return c.id !== cat.id; });
        renderList();
        // Rebuilding the list destroyed the focused button — move focus to the next row's Remove
        // button (or the previous one at the end), or to "Add a category" when the list is empty.
        const buttons = listEl.querySelectorAll(".remove-btn");
        (buttons.length ? buttons[Math.min(index, buttons.length - 1)] : document.querySelector(".add-btn")).focus();   // a button, so phones don't pop up the keyboard
      });

      const slider = document.createElement("input");
      slider.type = "range";
      slider.min = "0";
      slider.step = "1";      // can show the exact typed dollar amount; arrow keys move $10 (below)
      slider.max = sliderMax(cat);
      slider.value = cat.value;
      slider.setAttribute("aria-label", "Adjust " + labelName);

      // Update in place: the slider being dragged is never replaced.
      slider.addEventListener("input", function () {
        cat.value = clampAmount(slider.value);
        amount.value = cat.value;
        fitAmount(amount);
        updateSummary();
      });
      // When the amount box is left, show the whole-dollar value actually being used.
      amount.addEventListener("change", function () { amount.value = cat.value; fitAmount(amount); });
      slider.addEventListener("keydown", function (e) {
        const steps = { ArrowLeft: -10, ArrowDown: -10, ArrowRight: 10, ArrowUp: 10, PageDown: -100, PageUp: 100 };
        if (!(e.key in steps)) return;
        e.preventDefault();
        cat.value = clampAmount(cat.value + steps[e.key]);
        slider.max = sliderMax(cat);
        slider.value = cat.value;
        amount.value = cat.value;
        fitAmount(amount);
        updateSummary();
      });
      amount.addEventListener("input", function () {
        cat.value = clampAmount(amount.value);
        fitAmount(amount);
        slider.max = sliderMax(cat);
        slider.value = cat.value;
        updateSummary();
      });

      name.addEventListener("input", function () {
        cat.name = name.value;
        const label = cat.name || "this category";
        amount.setAttribute("aria-label", "Amount for " + label);
        remove.setAttribute("aria-label", "Remove " + label);
        slider.setAttribute("aria-label", "Adjust " + label);
        name.setAttribute("aria-label", cat.name ? "Category name for " + cat.name : "Category name");
      });

      cat.slider = slider;
      top.append(dot, name, amountWrap, remove);
      row.append(top, slider);
      listEl.appendChild(row);
    });

    updateSummary();
  }

  function updateSummary() {
    const inc = income();
    const alloc = categories.reduce(function (s, c) { return s + c.value; }, 0);
    const remain = inc - alloc;
    const pct = inc > 0 ? Math.min(100, (alloc / inc) * 100) : (alloc > 0 ? 100 : 0);

    document.getElementById("sIncome").textContent = moneyC(inc);
    document.getElementById("sAlloc").textContent = money(alloc);
    const remEl = document.getElementById("sRemain");
    remEl.textContent = moneyC(remain);
    remEl.className = "mval " + (remain >= 0 ? "pos" : "neg");

    // With no income, a percentage is meaningless — say what's actually going on. "No income" means
    // exactly what Income displays as $0 (it shows cents now, so $0.40 isn't "no income").
    const noIncome = inc < 0.005;
    document.getElementById("barPct").textContent =
      !noIncome ? Math.round((alloc / inc) * 100) + "% allocated"
      : "No income entered" + (alloc > 0 ? " — " + money(alloc) + " allocated" : "");
    announce(noIncome ? "No income entered." : inc - alloc >= 0
      ? "Remaining: " + moneyC(inc - alloc) + "." : "Over budget by " + moneyC(alloc - inc) + ".");

    const fill = document.getElementById("barFill");
    fill.style.width = pct + "%";
    fill.style.background = remain < 0 ? "var(--danger)" : pct > 90 ? "var(--gold)" : "var(--accent)";
  }

  incomeEl.addEventListener("input", function () {
    categories.forEach(function (cat) {
      if (cat.slider) { cat.slider.max = sliderMax(cat); cat.slider.value = cat.value; }
    });
    updateSummary();
  });

  document.getElementById("addForm").addEventListener("submit", function (e) {
    e.preventDefault();
    const input = document.getElementById("newCatName");
    const name = input.value.trim();
    if (!name) { input.focus(); return; }
    categories.push(makeCategory(name, 0));
    input.value = "";
    renderList();
  });

  document.getElementById("resetBtn").addEventListener("click", function () {
    categories.forEach(function (c) { c.value = 0; });
    renderList();
  });

  document.getElementById("printBtn").addEventListener("click", function () { window.print(); });

  renderList();
})();
