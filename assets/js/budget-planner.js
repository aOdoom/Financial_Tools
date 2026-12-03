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

  function income() { return Math.max(0, parseFloat(incomeEl.value) || 0); }
  function clampAmount(v) { return Math.max(0, Math.round(Number(v) || 0)); }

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
      name.setAttribute("aria-label", "Category name");

      const amountWrap = document.createElement("span");
      amountWrap.className = "cat-amount";
      const dollar = document.createElement("span");
      dollar.textContent = "$";
      dollar.setAttribute("aria-hidden", "true");
      const amount = document.createElement("input");
      amount.className = "cat-val-input";
      amount.type = "number";
      amount.min = "0";
      amount.step = "10";
      amount.inputMode = "decimal";
      amount.value = cat.value;
      amount.setAttribute("aria-label", "Amount for " + cat.name);
      amountWrap.appendChild(dollar);
      amountWrap.appendChild(amount);
      fitAmount(amount);

      const remove = document.createElement("button");
      remove.type = "button";
      remove.className = "remove-btn";
      remove.textContent = "×";
      remove.setAttribute("aria-label", "Remove " + cat.name);
      remove.addEventListener("click", function () {
        categories = categories.filter(function (c) { return c.id !== cat.id; });
        renderList();
      });

      const slider = document.createElement("input");
      slider.type = "range";
      slider.min = "0";
      slider.step = "10";
      slider.max = sliderMax(cat);
      slider.value = cat.value;
      slider.setAttribute("aria-label", "Adjust " + cat.name);

      // Update in place: the slider being dragged is never replaced.
      slider.addEventListener("input", function () {
        cat.value = clampAmount(slider.value);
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

    document.getElementById("sIncome").textContent = money(inc);
    document.getElementById("sAlloc").textContent = money(alloc);
    const remEl = document.getElementById("sRemain");
    remEl.textContent = money(remain);
    remEl.className = "mval " + (remain >= 0 ? "pos" : "neg");

    const shownPct = inc > 0 ? Math.round((alloc / inc) * 100) : 0;
    document.getElementById("barPct").textContent = shownPct + "% allocated";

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
