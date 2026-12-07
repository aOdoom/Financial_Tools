/* rent-vs-buy.js — Rent vs. Buy only. Requires site.js (and Chart.js, optional). */
const $ = id => document.getElementById(id);

const fmt$ = Site.money;
const announce = Site.makeAnnouncer("rvbStatus");


// Charts are optional and load in the background: every number calculates immediately from local
// code; the charts draw when Chart.js arrives, or show a note if it can't load.
const currentPalette = { accent: "#16325C", accent2: "#2F6FED" };
const CHART_JS_URL = "https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.js";
let chartState = typeof window.Chart !== "undefined" ? "ready" : "loading";   // loading | ready | failed
function configureCharts() {
  Chart.defaults.font.family = "'Inter', system-ui, sans-serif";
  Chart.defaults.font.size = 11;
  Chart.defaults.color = "#6B6358";
  Chart.defaults.borderColor = "#EADFC9";
}
if (chartState === "ready") {
  configureCharts();
} else {
  const tag = document.createElement("script");
  tag.src = CHART_JS_URL;
  tag.async = true;
  tag.onload = () => {
    chartState = typeof window.Chart !== "undefined" ? "ready" : "failed";
    if (chartState === "ready") configureCharts();
    recalc();
  };
  tag.onerror = () => { chartState = "failed"; recalc(); };
  document.head.appendChild(tag);
  setTimeout(() => { if (chartState === "loading") { chartState = "failed"; recalc(); } }, 15000);
}
// Note shown in a chart's area while it loads or if it can't; removed once the chart draws.
function chartNote(canvasId) {
  const wrap = $(canvasId).parentElement;
  let note = wrap.querySelector(".chart-fallback");
  if (chartState === "ready") { if (note) note.remove(); return false; }
  if (!note) { note = document.createElement("p"); note.className = "chart-fallback"; wrap.appendChild(note); }
  note.textContent = chartState === "loading" ? "Loading chart…" : "Chart couldn't load — the numbers above are unaffected.";
  return true;
}

// ---- Circular dial knob component ----
const knobValues = {};
const DIAL_START = 135, DIAL_END = 405; // degrees; 90° gap at the bottom, like a mixer knob

function polarToXY(cx, cy, r, angleDeg) {
  const a = angleDeg * Math.PI / 180;
  return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
}
function describeArc(cx, cy, r, startDeg, endDeg) {
  const start = polarToXY(cx, cy, r, startDeg);
  const end = polarToXY(cx, cy, r, endDeg);
  const largeArc = (endDeg - startDeg) <= 180 ? 0 : 1;
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 1 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

function createKnob(container) {
  const id = container.id.replace('knob-', '');
  const min = parseFloat(container.dataset.min);
  const max = parseFloat(container.dataset.max);
  const step = parseFloat(container.dataset.step);
  const suffix = container.dataset.suffix;
  const name = container.dataset.name;
  let value = parseFloat(container.dataset.value);
  knobValues[id] = value;

  const cx = 43, cy = 43, r = 32;

  container.innerHTML = `
    <div class="knob-name">${name}</div>
    <svg class="dial" viewBox="0 0 86 86">
      <path class="dial-track" d="${describeArc(cx, cy, r, DIAL_START, DIAL_END)}" />
      <path class="dial-fill" id="${id}-fill" d="" />
      <circle class="dial-handle" id="${id}-handle" cx="0" cy="0" r="6" />
    </svg>
    <div class="knob-input-row">
      <input type="number" class="knob-input" id="${id}-input" value="${value}" step="any" min="${min}" max="${max}" aria-label="${name} (${suffix === "yr" ? "years" : "percent"})" />
      <span class="knob-unit">${suffix}</span>
    </div>
  `;

  const fillEl = $(id + "-fill");
  const handleEl = $(id + "-handle");
  const inputEl = $(id + "-input");
  const svgEl = container.querySelector("svg");

  function angleForValue(v) {
    return DIAL_START + (v - min) / (max - min) * (DIAL_END - DIAL_START);
  }

  function render(updateInput) {
    const angle = angleForValue(value);
    fillEl.setAttribute("d", describeArc(cx, cy, r, DIAL_START, angle));
    const pos = polarToXY(cx, cy, r, angle);
    handleEl.setAttribute("cx", pos.x.toFixed(2));
    handleEl.setAttribute("cy", pos.y.toFixed(2));
    if (updateInput !== false) inputEl.value = (step < 1) ? value.toFixed(1) : Math.round(value);
  }

  // While someone is typing, never rewrite their text (that turned "2.5" into "2.0"); the box is
  // formatted when they leave it.
  function setValue(v, keepTypedText) {
    v = Math.min(max, Math.max(min, v));
    v = Number((Math.round(v / step) * step).toFixed(6));   // 4.1, not 4.1000000000000005
    value = v;
    knobValues[id] = value;
    render(!keepTypedText);
    recalc();
  }

  function angleFromPointer(clientX, clientY) {
    const rect = svgEl.getBoundingClientRect();
    const scale = 86 / rect.width;
    const px = (clientX - rect.left) * scale;
    const py = (clientY - rect.top) * scale;
    let a = Math.atan2(py - cy, px - cx) * 180 / Math.PI;
    if (a < 0) a += 360;
    let ext = a < (DIAL_START - 10) ? a + 360 : a; // small tolerance so values right at 135 don't flip
    if (ext > DIAL_END) {
      const gapMid = (DIAL_END + (DIAL_START + 360)) / 2;
      return (ext < gapMid) ? max : min; // in the dead zone — snap straight to the nearer end
    }
    return min + (ext - DIAL_START) / (DIAL_END - DIAL_START) * (max - min);
  }

  let dragging = false;
  svgEl.addEventListener("pointerdown", (e) => {
    dragging = true;
    svgEl.setPointerCapture(e.pointerId);
    setValue(angleFromPointer(e.clientX, e.clientY), false);   // dragging updates the number box
  });
  svgEl.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    setValue(angleFromPointer(e.clientX, e.clientY), false);   // dragging updates the number box
  });
  svgEl.addEventListener("pointerup", () => { dragging = false; });
  svgEl.addEventListener("pointercancel", () => { dragging = false; });

  inputEl.addEventListener("input", () => {
    const v = parseFloat(inputEl.value);
    if (isFinite(v)) setValue(v, true);
  });
  // On leaving the box: show the value actually in use (clamped and rounded); a blank box gets the
  // last accepted value back instead of staying blank while a different number is used.
  inputEl.addEventListener("change", () => render(true));
  // Arrow keys move by the dial's own step (the box accepts any typed value, so its spinner is hidden).
  inputEl.addEventListener("keydown", (e) => {
    if (e.key !== "ArrowUp" && e.key !== "ArrowDown") return;
    e.preventDefault();
    setValue(value + (e.key === "ArrowUp" ? step : -step), false);
  });
  inputEl.addEventListener("click", (e) => e.stopPropagation());

  render();
}

document.querySelectorAll(".knob[data-min]").forEach(createKnob);
let netWorthChart = null;

// ---- 2026 federal tax brackets, for properly bracketing rental income ----
const BRACKETS_SINGLE = [
  [0, 0.10], [12400, 0.12], [50400, 0.22], [105700, 0.24],
  [201775, 0.32], [256225, 0.35], [640600, 0.37]
];
const BRACKETS_MFJ = [
  [0, 0.10], [24800, 0.12], [100800, 0.22], [211400, 0.24],
  [403550, 0.32], [512450, 0.35], [768700, 0.37]
];
const STD_DEDUCTION = { single: 16100, mfj: 32200 };
const CAPITAL_GAINS_EXCLUSION = { single: 250000, mfj: 500000 };

function federalTax(taxableIncome, filingStatus) {
  const brackets = filingStatus === "mfj" ? BRACKETS_MFJ : BRACKETS_SINGLE;
  let tax = 0;
  for (let i = 0; i < brackets.length; i++) {
    const [threshold, rate] = brackets[i];
    const nextThreshold = i + 1 < brackets.length ? brackets[i + 1][0] : Infinity;
    if (taxableIncome > threshold) {
      tax += (Math.min(taxableIncome, nextThreshold) - threshold) * rate;
    } else break;
  }
  return Math.max(0, tax);
}

// Properly brackets rental income on TOP of existing income, rather than assuming a flat rate —
// this captures bracket-climbing correctly (the rental income is taxed at the rate(s) it actually
// falls into, given what's already earned).
function taxOnRentalIncome(grossIncome, annualRentalIncome, filingStatus) {
  const stdDeduction = STD_DEDUCTION[filingStatus] || STD_DEDUCTION.single;
  const baseTaxable = Math.max(0, grossIncome - stdDeduction);
  const withRentalTaxable = Math.max(0, grossIncome + annualRentalIncome - stdDeduction);
  const taxWithout = federalTax(baseTaxable, filingStatus);
  const taxWith = federalTax(withRentalTaxable, filingStatus);
  return taxWith - taxWithout; // the actual incremental tax caused by the rental income
}

// Payment per $1 borrowed. Uses log1p/expm1 so tiny positive rates stay accurate — the textbook
// form divides by (1+i)^n − 1, which rounds to 0 for rates near zero and blows up.
function amortizationFactor(i, n) {
  if (n <= 0) return 0;
  if (i <= 1e-12) return 1 / n;
  return i / -Math.expm1(-n * Math.log1p(i));
}

function monthlyMortgagePayment(loanAmount, annualRate, years) {
  return loanAmount * amortizationFactor(annualRate / 100 / 12, years * 12);
}

function recalc() {
  const downPct = Site.readNumber("downPct", 0);
  const mortgageRate = Site.readNumber("mortgageRate", 0);
  const mortgageTerm = Site.readNumber("mortgageTerm", 30);
  const propertyTaxRate = Site.readNumber("propertyTaxRate", 0);
  const costMode = $("costMode").value;
  $("insurancePctField").style.display = costMode === "dollar" ? "none" : "block";
  $("insuranceDollarField").style.display = costMode === "dollar" ? "block" : "none";
  $("maintenancePctField").style.display = costMode === "dollar" ? "none" : "block";
  $("maintenanceDollarField").style.display = costMode === "dollar" ? "block" : "none";
  const insuranceRate = Site.readNumber("insuranceRate", 0);
  const insuranceDollarMonthly = Site.readNumber("insuranceDollarMonthly", 0);
  const maintenanceRate = Site.readNumber("maintenanceRate", 0);
  const maintenanceDollarMonthly = Site.readNumber("maintenanceDollarMonthly", 0);
  const hoaMonthlyStart = Site.readNumber("hoaMonthly", 0);
  const closingCostPct = Site.readNumber("closingCostPct", 0);
  const pmiRate = Site.readNumber("pmiRate", 0);
  // PMI is only ever relevant under 20% down — grey it out otherwise so it's clear it's not in play.
  $("pmiRate").disabled = downPct >= 20;
  $("pmiRate").style.opacity = downPct >= 20 ? 0.45 : 1;
  const sellingCostPct = Site.readNumber("sellingCostPct", 0);
  const itemize = $("itemize").value === "yes";
  const marginalRate = 22; // fixed assumption — the most common federal bracket; not exposed as a field

  const grossIncome = Site.readNumber("grossIncome", 0);
  const filingStatus = $("filingStatus").value;

  const rentHouseOn = $("rentHouseToggle").value === "yes";
  $("rentHouseFields").style.display = rentHouseOn ? "grid" : "none";
  const rentalIncomeMonthlyBase = rentHouseOn ? (Site.readNumber("rentalIncomeMonthly", 0)) : 0;
  const vacancyRate = Site.readNumber("vacancyRate", 0);
  const rentalMaintenanceRate = Site.readNumber("rentalMaintenanceRate", 0);
  const rentalDurationYears = Site.readNumber("rentalDurationYears", 0);

  // Maintenance: while part of the home is rented out, the "total home maintenance (while
  // renting)" rate applies; outside those years the regular maintenance field does — so it
  // stays editable, labeled to say when it applies.
  const maintLabelText = rentHouseOn ? "Maintenance (when not renting out)" : "Maintenance";
  $("maintenanceRateLabel").textContent = maintLabelText;
  $("maintenanceDollarLabel").textContent = maintLabelText;

  // Snapshot the effective tax rate once (today's income), used as a stable approximation
  // throughout — re-bracketing every single month for a slowly-growing income isn't worth the cost.
  let rentalEffTaxRate = 0;
  if (rentHouseOn && rentalDurationYears <= 0) {
    $("rentalTaxNote").style.display = "block";
    $("rentalTaxNote").textContent = `"Rent out for" is 0 years, so no rental income is modeled — set it above 0 to include it.`;
  } else if (rentHouseOn && rentalIncomeMonthlyBase > 0) {
    const effAnnual0 = rentalIncomeMonthlyBase * 12 * (1 - vacancyRate / 100);
    const tax0 = taxOnRentalIncome(grossIncome, effAnnual0, filingStatus);
    rentalEffTaxRate = effAnnual0 > 0 ? tax0 / effAnnual0 : 0;
    $("rentalTaxNote").style.display = "block";
    $("rentalTaxNote").textContent = `After ${vacancyRate}% vacancy and real bracket-based federal tax (~${(rentalEffTaxRate*100).toFixed(0)}% effective), ` +
        `net rental income starts around ${fmt$(effAnnual0*(1-rentalEffTaxRate)/12)}/month, ` +
        `growing with the rent-growth knob below for ${rentalDurationYears} year${rentalDurationYears==1?"":"s"}, then stopping.`;
  } else {
    $("rentalTaxNote").style.display = "none";
  }

  const priceMode = $("priceMode").value;
  $("priceDirectRow").style.display = priceMode === "direct" ? "grid" : "none";
  $("priceIncomeRow").style.display = priceMode === "income" ? "grid" : "none";
  $("affordabilityNote").style.display = priceMode === "income" ? "block" : "none";

  // Income only shows when it changes a result: the income-based price estimate, or taxing rental income.
  const incomeUses = [
    priceMode === "income" ? "estimate the price you can afford" : null,
    rentHouseOn ? "tax the rental income" : null
  ].filter(Boolean);
  $("incomeField").style.display = incomeUses.length ? "" : "none";
  $("taxInputsNote").textContent =
    "Filing status sets how much profit is tax-free if you sell the home ($250K single, $500K married)." +
    (incomeUses.length ? " Income is used to " + incomeUses.join(" and to ") + "." : "");

  let homePrice;
  if (priceMode === "income") {
    const grossIncome = Site.readNumber("grossIncome", 0);
    const otherDebtMonthly = Site.readNumber("otherDebtMonthly", 0);
    const grossMonthly = grossIncome / 12;
    // 28% front-end rule: max PITI (not counting maintenance, which isn't a lender-required payment)
    const maxHousingPayment = grossMonthly * 0.28;
    const i = mortgageRate / 100 / 12;
    const n = mortgageTerm * 12;
    // Lenders count P&I, property tax, homeowners insurance, HOA, and PMI (under 20% down) toward
    // the 28% rule — not maintenance, which isn't a required payment. Fixed dollar amounts (HOA,
    // dollar-mode insurance) come off the budget; percentage costs scale with the price. Uses the
    // same cost mode as the simulation, never a hidden field.
    const loanShare = 1 - downPct / 100;
    const insuranceFixed = costMode === "dollar" ? insuranceDollarMonthly : 0;
    const insurancePct = costMode === "dollar" ? 0 : insuranceRate;
    const pmiPctOfPrice = downPct < 20 ? loanShare * pmiRate : 0;   // PMI is charged on the loan
    const perDollarOfPrice = loanShare * amortizationFactor(i, n) + (propertyTaxRate + insurancePct + pmiPctOfPrice) / 100 / 12;
    const fixedCharges = hoaMonthlyStart + insuranceFixed;
    const room = maxHousingPayment - fixedCharges;
    // Two cases where the 28% rule can't size a price: no price-dependent cost at all (e.g. all cash
    // with no % costs), or fixed charges that already use up the whole allowance. Rather than invent
    // a $0 home, fall back to the entered price and say why.
    let lead;
    if (grossMonthly <= 0) {
      homePrice = Site.readNumber("homePrice", 0);
      lead = `No income entered, so the 28% rule can't size a price. The comparison uses your entered price (${fmt$(homePrice)}). `;
    } else if (room < -0.005 || (perDollarOfPrice > 0 && (room < 0.005 || room / perDollarOfPrice < 1000))) {
      // Fixed costs use all — or so nearly all that only a sub-$1,000 "home" would fit — of the allowance.
      homePrice = Site.readNumber("homePrice", 0);
      // Blame fixed costs only when they're the cause; otherwise the income itself is too small
      // (often a yearly income typed in thousands, e.g. "85" for $85,000).
      const fixedAreTheCause = fixedCharges > 0 &&
        (room < 0.005 || perDollarOfPrice <= 0 || maxHousingPayment / perDollarOfPrice >= 1000);
      lead = fixedAreTheCause
        ? `28% rule: ${fmt$(grossMonthly)}/mo gross × 28% = ${fmt$(maxHousingPayment)}/mo for housing, but fixed costs (HOA${insuranceFixed > 0 ? " and insurance" : ""}, ${fmt$(fixedCharges)}/mo) already use all (or nearly all) of it, so no realistic price fits this rule. The comparison uses your entered price (${fmt$(homePrice)}). `
        : `28% rule: ${fmt$(grossMonthly)}/mo gross × 28% = ${fmt$(maxHousingPayment)}/mo for housing, which is too little for any realistic price (this is yearly household income, in dollars). The comparison uses your entered price (${fmt$(homePrice)}). `;
    } else if (perDollarOfPrice <= 0 || !isFinite(room / perDollarOfPrice) || room / perDollarOfPrice > 100000000) {
      // Nothing (meaningful) scales with price — e.g. all cash with no % costs, or a rate so tiny the
      // price would be astronomical — so income doesn't limit it. Use the entered price instead.
      homePrice = Site.readNumber("homePrice", 0);
      lead = `With these costs, income doesn't limit the price under the 28% rule. The comparison uses your entered price (${fmt$(homePrice)}). `;
    } else {
      homePrice = room / perDollarOfPrice;
      lead = `28% rule: ${fmt$(grossMonthly)}/mo gross × 28% = ${fmt$(maxHousingPayment)}/mo max housing payment → qualifies for about ${fmt$(homePrice)} home. `;
    }
    // 36% back-end check against the housing payment actually modeled at that price, plus other debt.
    const housingAtPrice = homePrice * perDollarOfPrice + fixedCharges;
    const maxTotalDebtPayment = grossMonthly * 0.36;
    const backEndOK = housingAtPrice + otherDebtMonthly <= maxTotalDebtPayment + 0.005;
    $("affordabilityNote").textContent = lead + (grossMonthly <= 0 ? "" : backEndOK
      ? `36% back-end check passes with your other debts.`
      : `⚠ Housing (${fmt$(housingAtPrice)}/mo) plus other debts (${fmt$(otherDebtMonthly)}/mo) exceed the 36% guideline (${fmt$(maxTotalDebtPayment)}/mo) — a lender may cap you below this price.`);
  } else {
    homePrice = Site.readNumber("homePrice", 0);
  }

  const rentMode = $("rentMode").value;
  $("rentRatioField").style.display = rentMode === "ratio" ? "block" : "none";
  $("rentDirectField").style.display = rentMode === "direct" ? "block" : "none";

  let startRent;
  if (rentMode === "ratio") {
    const priceToRentRatio = Site.readNumber("priceToRentRatio", 18);
    startRent = homePrice / (priceToRentRatio * 12);
    $("rentEstimateNote").textContent = `Estimated comparable rent: ${fmt$(startRent)}/month (home price ÷ (ratio × 12)).`;
  } else {
    startRent = Site.readNumber("startRent", 0);
    $("rentEstimateNote").textContent = "";
  }
  const rentersInsurance = Site.readNumber("rentersInsurance", 0);

  const appreciation = knobValues.appreciation;
  const rentGrowth = knobValues.rentGrowth;
  const investReturn = knobValues.investReturn;
  const horizonYears = Math.round(knobValues.horizon);

  const downPayment = homePrice * (downPct / 100);
  const loanAmount = homePrice - downPayment;
  const closingCosts = homePrice * (closingCostPct / 100);
  const monthlyPI = monthlyMortgagePayment(loanAmount, mortgageRate, mortgageTerm);

  const monthlyApprec = Math.pow(1 + appreciation / 100, 1/12) - 1;
  const monthlyRentGrowth = Math.pow(1 + rentGrowth / 100, 1/12) - 1;
  const monthlyInvestReturn = Math.pow(1 + investReturn / 100, 1/12) - 1;
  const monthlyMortgageRate = mortgageRate / 100 / 12;
  const totalMonths = horizonYears * 12; // charts and breakeven search stop exactly at the horizon, nothing beyond
  const horizonMonth = horizonYears * 12;

  let homeValue = homePrice;
  // PMI is required only when the loan starts above 80% of the price; once equity reaches 20% it's
  // canceled for good — a later drop in value doesn't bring it back.
  let pmiActive = downPct < 20;
  let mortgageBalance = loanAmount;
  let rent = startRent;
  let hoa = hoaMonthlyStart;
  let investPortfolio = downPayment + closingCosts; // what the renter invests immediately instead
  let cumPortfolioContributions = downPayment + closingCosts; // cost basis — only up through the horizon
  let cumIncomeShortfall = 0; // money that had to come directly from income once the portfolio hit $0

  const months = [], buyNW = [], rentNW = [], buyMonthlyCostSeries = [], rentMonthlyCostSeries = [];

  // Cumulative tracking for the "money never recovered" split — reset/accumulate through horizonMonth
  let cumInterest = 0, cumPrincipal = 0, cumTaxBenefit = 0, cumOwnershipCost = 0, cumHOA = 0, cumPMI = 0;
  let cumRentalIncome = 0;   // rent collected while house hacking, after vacancy and tax
  let cumRentPaid = 0, cumRentersInsurancePaid = 0;
  let sellingCostAtHorizon = 0;
  let homeValueAtHorizon = 0;
  const mortgageBalanceSeries = [];

  for (let m = 0; m <= totalMonths; m++) {
    const years = m / 12;
    months.push(years);

    // Buyer's monthly cash outlay this month (before this month's mortgage payment reduces balance)
    // Property tax always scales with the home's current value (it's assessment-based).
    const propertyTaxMonthly = homeValue * (propertyTaxRate / 100) / 12;

    // Insurance: either % of current value, or a $ amount that grows at the same appreciation
    // rate as the home — so a flat "$150/mo today" doesn't stay $150/mo for 30 years.
    const growthMultiplier = homePrice > 0 ? homeValue / homePrice : 1;
    const insuranceMonthlyAmt = costMode === "dollar"
      ? insuranceDollarMonthly * growthMultiplier
      : homeValue * (insuranceRate / 100) / 12;

    // Maintenance: house-hacking's dedicated rate always wins when active; otherwise follow the
    // same % vs $ choice as insurance.
    // Rental income and the while-renting maintenance rate both apply only during the rent-out years.
    const rentalActive = rentHouseOn && m < rentalDurationYears * 12;
    const maintenanceMonthlyAmt = rentalActive
      ? homeValue * (rentalMaintenanceRate / 100) / 12
      : (costMode === "dollar" ? maintenanceDollarMonthly * growthMultiplier : homeValue * (maintenanceRate / 100) / 12);

    const ownershipCostMonthly = propertyTaxMonthly + insuranceMonthlyAmt + maintenanceMonthlyAmt;

    // PMI protects the LENDER, not you — required only while equity is under 20%, and drops
    // off automatically the month it's crossed.
    const equityPct = homeValue > 0 ? (homeValue - mortgageBalance) / homeValue : 0;
    // Reached 20% equity, to the cent (float drift left balances like $80,000.00000000012 "short").
    if (pmiActive && (homeValue - mortgageBalance) >= 0.20 * homeValue - 0.005) pmiActive = false;
    const pmiMonthly = pmiActive ? mortgageBalance * (pmiRate / 100) / 12 : 0;

    const mortgagePIThisMonth = mortgageBalance > 0 ? Math.min(monthlyPI, mortgageBalance * (1 + monthlyMortgageRate)) : 0;
    const interestThisMonth = mortgageBalance * monthlyMortgageRate;
    // Itemizing deducts BOTH mortgage interest and property tax, at a flat marginal rate.
    // Simplification: it doesn't compare against the standard deduction — the field's tooltip
    // tells people to leave it off unless they actually itemize.
    const taxBenefit = itemize ? (interestThisMonth + propertyTaxMonthly) * (marginalRate / 100) : 0;

    // Rental income grows at the same rate as comparable rent (it's the same market), and stops
    // entirely once the stated rental duration ends.
    const rentalIncomeThisMonth = rentalActive
      ? rentalIncomeMonthlyBase * Math.pow(1 + monthlyRentGrowth, m) * (1 - vacancyRate / 100) * (1 - rentalEffTaxRate)
      : 0;

    const buyMonthlyCost = mortgagePIThisMonth + ownershipCostMonthly + hoa + pmiMonthly - taxBenefit - rentalIncomeThisMonth;
    const rentMonthlyCost = rent + rentersInsurance;

    buyMonthlyCostSeries.push(buyMonthlyCost);
    rentMonthlyCostSeries.push(rentMonthlyCost);

    // Cumulative total cash spent, both sides, every month (feeds the "money spent" chart)

    // Accumulate only up through the selected horizon — these feed the "never recovered" panel
    if (m < horizonMonth) {
      const principalThisMonth = mortgagePIThisMonth - interestThisMonth;
      cumInterest += interestThisMonth;
      cumPrincipal += Math.max(0, principalThisMonth);
      cumTaxBenefit += taxBenefit;
      cumOwnershipCost += ownershipCostMonthly;
      cumPMI += pmiMonthly;
      cumHOA += hoa;
      cumRentalIncome += rentalIncomeThisMonth;
      cumRentPaid += rent;
      cumRentersInsurancePaid += rentersInsurance;
    }

    // Net worth snapshot: pure equity, unrealized — no selling costs or tax baked in.
    // That value only applies in the separate "if you sold" calculation below.
    const buyEquity = homeValue - mortgageBalance;
    buyNW.push(buyEquity);
    mortgageBalanceSeries.push(mortgageBalance);
    rentNW.push(investPortfolio);
    if (m === horizonMonth) {
      sellingCostAtHorizon = homeValue * (sellingCostPct / 100);
      homeValueAtHorizon = homeValue;
    }

    // ---- advance one month ----
    // mortgage amortization
    if (mortgageBalance > 0) {
      mortgageBalance = mortgageBalance * (1 + monthlyMortgageRate) - monthlyPI;
      if (mortgageBalance < 0) mortgageBalance = 0;
    }
    homeValue = homeValue * (1 + monthlyApprec);
    rent = rent * (1 + monthlyRentGrowth);
    hoa = hoa * (1 + monthlyRentGrowth); // HOA inflates with the same general cost-growth assumption as rent

    // Renter invests whatever the buyer is paying MORE than them this month (negative = withdrawal).
    // A real brokerage account can't go below $0 — once it's empty, any further shortfall has to
    // come directly from income, not from an account that no longer has anything in it.
    const diff = buyMonthlyCost - rentMonthlyCost;
    const grown = investPortfolio * (1 + monthlyInvestReturn);
    const naiveBalance = grown + diff;
    if (naiveBalance >= 0) {
      if (m < horizonMonth) {
        if (diff >= 0) {
          cumPortfolioContributions += diff;                      // new money in: adds to cost basis
        } else if (grown > 0) {
          // Withdrawal: part of what comes out is gains, so the basis shrinks in proportion to the
          // share of the account withdrawn (average-cost method) — it can never go below zero.
          cumPortfolioContributions *= naiveBalance / grown;
        }
      }
      investPortfolio = naiveBalance;
    } else {
      // Everything left in the account gets withdrawn; the rest is covered from income directly.
      const shortfallFromIncome = -naiveBalance;
      investPortfolio = 0;
      if (m < horizonMonth) {
        cumPortfolioContributions = 0;                            // account emptied: no basis left
        cumIncomeShortfall += shortfallFromIncome;
      }
    }
  }

  // Month-0 total cost, for both the always-visible note and the collapsed-advanced summary
  const month0Total = buyMonthlyCostSeries[0];
  $("mortgageNote").textContent =
    `Loan amount: ${fmt$(loanAmount)}. Principal & interest: ${fmt$(monthlyPI)}/mo. ` +
    `Total monthly cost (incl. tax, insurance, maintenance, HOA): ${fmt$(month0Total)}/mo. ` +
    `Upfront cash needed: ${fmt$(downPayment + closingCosts)} (down payment + closing costs).`;

  // Always refresh the summary (even while the section is open) so it's current the moment it's closed.
  {
    $("advancedCollapsedNote").style.display = advancedOpen ? "none" : "block";
    $("advancedCollapsedNote").textContent =
      `Using typical assumptions: property tax ${propertyTaxRate}%/yr, insurance ${costMode === "dollar" ? fmt$(insuranceDollarMonthly)+"/mo" : insuranceRate+"%/yr"}, ` +
      `maintenance ${rentHouseOn ? rentalMaintenanceRate+"%/yr while renting out, otherwise " : ""}${costMode === "dollar" ? fmt$(maintenanceDollarMonthly)+"/mo" : maintenanceRate+"%/yr"}, ` +
      `HOA ${fmt$(hoaMonthlyStart)}/mo, ${closingCostPct}% closing costs, ${itemize ? "itemizing the interest deduction" : "standard deduction (not itemizing)"}. ` +
      `Total monthly cost comes to ${fmt$(month0Total)}.`;
  }

  const buyAtHorizon = buyNW[horizonMonth];
  const rentAtHorizon = rentNW[horizonMonth];
  const gap = buyAtHorizon - rentAtHorizon;


  $("buyNetWorth").textContent = fmt$(buyAtHorizon);
  $("rentNetWorth").textContent = fmt$(rentAtHorizon);
  if (cumIncomeShortfall > 0.5) {
    $("incomeShortfallNote").style.display = "block";
    // The amount is the part of the monthly difference the renter's savings couldn't cover — not
    // necessarily rent (with house hacking it can include the buyer's rental profit). Leaving it
    // out understates buying by at least this much; say what that means for whichever side leads.
    const X = fmt$(cumIncomeShortfall);
    const effect = gap >= 0.5 ? `, so buying's real advantage is at least ${X} larger than shown.`
      : gap > -0.5 ? `. Counting it, buying likely comes out ahead by at least ${X}.`
      : cumIncomeShortfall > -gap + 0.5 ? `. It's more than renting's lead, so buying likely comes out ahead instead.`
      : `, so renting's real lead is at least ${X} smaller than shown.`;
    $("incomeShortfallNote").textContent =
      `Once the renter's investments ran out, ${X} of the monthly difference had to come from income instead (a real account can't go below $0). ` +
      `That amount isn't in either figure above${effect}`;
  } else {
    $("incomeShortfallNote").style.display = "none";
  }
  $("winnerGap").textContent = fmt$(Math.abs(gap));
  announce(!isFinite(gap) ? "Can't compare with these inputs." : Math.abs(gap) < 0.5 ? "At your horizon it's a tie." :
    `At your horizon, ${gap > 0 ? "buying" : "renting"} comes out ahead by ${fmt$(Math.abs(gap))}.`);
  $("winnerLbl").textContent = !isFinite(gap) ? "can't compare with these inputs" : Math.abs(gap) < 0.5 ? "a tie — both come out even" : gap > 0 ? "buying comes out ahead by" : "renting comes out ahead by";

  // ---- If sold: home's own rates ----
  const capitalGainsRateHomePct = Site.readNumber("capitalGainsRate", 15);
  // Gain = sale price − selling costs − purchase price (IRS "amount realized"). The $250K/$500K
  // exclusion requires owning and living in the home at least 2 of the last 5 years.
  const gainOnSale = Math.max(0, homeValueAtHorizon - sellingCostAtHorizon - homePrice);
  const exclusion = horizonYears >= 2 ? (CAPITAL_GAINS_EXCLUSION[filingStatus] || CAPITAL_GAINS_EXCLUSION.single) : 0;
  const taxableGain = Math.max(0, gainOnSale - exclusion);
  const capitalGainsTax = taxableGain * (capitalGainsRateHomePct / 100);
  const ifSoldValue = buyAtHorizon - sellingCostAtHorizon - capitalGainsTax;

  // ---- If liquidated: same capital gains rate as the home (federal LTCG rates don't
  // distinguish between real estate and securities) — but still no $250K/$500K exclusion,
  // since that's a primary-residence-only provision. Trading costs are assumed negligible.
  const portfolioGain = Math.max(0, rentAtHorizon - cumPortfolioContributions);
  const portfolioCapGainsTax = portfolioGain * (capitalGainsRateHomePct / 100);
  const ifLiquidatedPortfolio = Math.max(0, rentAtHorizon - portfolioCapGainsTax);

  const ifSoldGap = ifSoldValue - ifLiquidatedPortfolio;

  $("ifSoldValue").textContent = fmt$(ifSoldValue);
  $("ifLiquidatedValue").textContent = fmt$(ifLiquidatedPortfolio);
  $("ifSoldGap").textContent = fmt$(Math.abs(ifSoldGap));
  $("shortHoldNote").style.display = horizonYears < 2 ? "block" : "none";
  $("ifSoldLbl").textContent = !isFinite(ifSoldGap) ? "can't compare with these inputs" : Math.abs(ifSoldGap) < 0.5 ? "a tie — both come out even" : ifSoldGap > 0 ? "buying comes out ahead by" : "renting comes out ahead by";

  // ---- Money never recovered ----
  // Selling costs & capital gains tax are NOT included here — they're conditional on actually
  // selling, covered separately in the "if sold" figure above, not guaranteed spend either way.
  // Tax savings (on interest AND property tax) come off the total. Netting them against interest
  // alone, floored at $0, threw away the property-tax savings once the loan was mostly paid down.
  // Rent collected while house hacking (after vacancy and tax) offsets the buyer's spending here
  // too, the same way it already lowers the buyer's monthly cost everywhere else.
  const buyUnrecoverable = closingCosts + cumInterest - cumTaxBenefit + cumOwnershipCost + cumHOA + cumPMI - cumRentalIncome;
  const rentUnrecoverable = cumRentPaid + cumRentersInsurancePaid;

  // If the rent collected covered every one of these costs, show $0 and the amount to spare,
  // rather than a confusing negative "spent" figure.
  $("buyUnrecoverable").textContent = fmt$(Math.max(0, buyUnrecoverable));
  $("buyUnrecoverableLbl").textContent = cumRentalIncome <= 0.5 ? "Buying: spent and gone forever"
    : buyUnrecoverable < 0 ? `Buying: rent collected covered all of it, with ${fmt$(-buyUnrecoverable)} to spare`
    : "Buying: spent and gone forever, net of rent collected";
  $("rentUnrecoverable").textContent = fmt$(rentUnrecoverable);


  drawNetWorthChart(months, buyNW, rentNW, horizonYears);
  drawCashOutlayChart(months, buyMonthlyCostSeries, rentMonthlyCostSeries, horizonYears);
}

function downsample(arr, step) {
  const out = [];
  for (let i = 0; i < arr.length; i += step) out.push(arr[i]);
  if ((arr.length - 1) % step !== 0) out.push(arr[arr.length - 1]);
  return out;
}

function drawNetWorthChart(months, buyNW, rentNW, horizonYears) {
  $("netWorthLegend").innerHTML =
    `<span><span class="dot" style="background:${currentPalette.accent}"></span>Buying</span>` +
    `<span><span class="dot" style="background:${currentPalette.accent2}"></span>Renting</span>`;
  if (chartNote("netWorthChart")) return;

  const step = 3; // one point per quarter keeps long horizons smooth and light
  const xs = downsample(months, step);
  const buyPts = downsample(buyNW, step).map((v, i) => ({ x: xs[i], y: Math.round(v) }));
  const rentPts = downsample(rentNW, step).map((v, i) => ({ x: xs[i], y: Math.round(v) }));
  const tickStep = horizonYears <= 12 ? 1 : horizonYears <= 24 ? 2 : 5;

  if (netWorthChart) netWorthChart.destroy();
  netWorthChart = new Chart($("netWorthChart"), {
    type: "line",
    data: {
      datasets: [
        { label: "Buying", data: buyPts, borderColor: currentPalette.accent, backgroundColor: currentPalette.accent,
          borderWidth: 2.5, pointRadius: 0, pointHoverRadius: 4, tension: 0.15 },
        { label: "Renting", data: rentPts, borderColor: currentPalette.accent2, backgroundColor: currentPalette.accent2,
          borderWidth: 2.5, pointRadius: 0, pointHoverRadius: 4, tension: 0.15 }
      ]
    },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: {
          title: items => "Year " + (+items[0].parsed.x.toFixed(1)),
          label: item => " " + item.dataset.label + ": " + fmt$(item.parsed.y)
        } }
      },
      scales: {
        x: { type: "linear", min: 0, max: horizonYears, grid: { display: false },
             title: { display: true, text: "years from now" },
             ticks: { stepSize: tickStep, maxRotation: 0, callback: v => Number.isInteger(v) ? v : "" } },
        y: { beginAtZero: true, ticks: { precision: 0, callback: v => Site.compactMoney(v) } }
      }
    }
  });
}

let cashOutlayChart = null;
function drawCashOutlayChart(months, buyCostSeries, rentCostSeries, horizonYears) {
  $("cashOutlayLegend").innerHTML =
    `<span><span class="dot" style="background:${currentPalette.accent}"></span>Buying</span>` +
    `<span><span class="dot" style="background:${currentPalette.accent2}"></span>Renting</span>`;
  if (chartNote("cashOutlayChart")) return;

  // One bar pair per year — monthly bars over a long horizon would be unreadable
  const yearIdxs = [];
  for (let y = 0; y < horizonYears; y++) yearIdxs.push(y * 12);   // first month of each simulated year
  const labels = yearIdxs.map(i => "Yr " + (i / 12 + 1));
  const dBuy = yearIdxs.map(i => Math.round(buyCostSeries[i] ?? buyCostSeries[buyCostSeries.length - 1]));
  const dRent = yearIdxs.map(i => Math.round(rentCostSeries[i] ?? rentCostSeries[rentCostSeries.length - 1]));

  if (cashOutlayChart) cashOutlayChart.destroy();
  cashOutlayChart = new Chart($("cashOutlayChart"), {
    type: "bar",
    data: {
      labels,
      datasets: [
        { label: "Buying", data: dBuy, backgroundColor: currentPalette.accent, borderRadius: 3, maxBarThickness: 18 },
        { label: "Renting", data: dRent, backgroundColor: currentPalette.accent2, borderRadius: 3, maxBarThickness: 18 }
      ]
    },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: { display: false },
        tooltip: { callbacks: { label: item => " " + item.dataset.label + ": " + fmt$(item.parsed.y) + "/mo" } }
      },
      scales: {
        x: { grid: { display: false }, ticks: { maxRotation: 0, autoSkip: true, maxTicksLimit: 8 } },
        y: { beginAtZero: true, ticks: { precision: 0, callback: v => Site.compactMoney(v) } }
      }
    }
  });
}

document.querySelectorAll("input:not(.knob-input), select").forEach(el => el.addEventListener("input", recalc));
let advancedOpen = false;
$("advancedToggle").addEventListener("click", () => {
  advancedOpen = !advancedOpen;
  $("advancedFields").style.display = advancedOpen ? "block" : "none";
  $("advancedArrow").textContent = advancedOpen ? "▾" : "▸";
  $("advancedToggle").setAttribute("aria-expanded", advancedOpen ? "true" : "false");
  $("advancedCollapsedNote").style.display = advancedOpen ? "none" : "block";
});

// Illustration: if the image file hasn't been added yet, hide it cleanly instead of showing a broken-image icon.
const art = document.querySelector(".renting-illustration");
if (art) {
  const hideArt = () => {
    art.hidden = true;
    const cap = document.querySelector(".illustration-caption");
    if (cap) cap.hidden = true;
  };
  if (art.complete && art.naturalWidth === 0) hideArt();
  art.addEventListener("error", hideArt);
}

recalc();
