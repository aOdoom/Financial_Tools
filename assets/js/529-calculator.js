/* 529-calculator.js — 529 Calculator only. Requires site.js. */
// ---- Calculator logic ----
const $ = id => document.getElementById(id);
const num = id => Math.max(0, Site.readNumber(id, 0));  // clamped to each field's min/max
const usd = Site.money;
const announce = Site.makeAnnouncer("c529Status");
const moneyCents = v => (v !== 0 && Math.abs(v) < 1) ? (v < 0 ? "−$" : "$") + Math.abs(v).toFixed(2) : usd(v);

function sim(p, contrib){
  const mr = p.ret/100/12, years = Math.round(p.yrs);
  let bal = p.bal, c = contrib, paid = 0, contributed = p.bal;
  const rows = [], pts = [{t:0, b:bal, c:contributed}];
  for(let y=0; y<years; y++){
    const start = bal;
    let yc = 0;
    for(let m=0; m<12; m++){ bal = bal*(1+mr) + c; yc += c; }
    paid += yc; contributed += yc;
    rows.push({label:"Year "+(y+1), phase:"save", start, flow:yc, end:bal});
    pts.push({t:y+1, b:bal, c:contributed});
    c *= 1 + p.cg/100;
  }
  const atStart = bal;
  let totalCost = 0, short = 0, gradCost = 0;
  const nU = Math.round(p.n), gap = p.gon ? Math.round(p.gap) : 0, nG = p.gon ? Math.round(p.gy) : 0;
  for(let k=0; k<nU+gap+nG; k++){
    const j = years + k;
    let cost = 0, label;
    if(k < nU){ cost = p.cost*Math.pow(1+p.infl/100, j)*p.coverU/100; label = "College yr "+(k+1); }
    else if(k < nU+gap){ label = "Break yr "+(k-nU+1); }
    else { cost = p.gcost*Math.pow(1+p.infl/100, j)*p.coverG/100; gradCost += cost; label = "Grad yr "+(k-nU-gap+1); }
    totalCost += cost;
    const start = bal, w = Math.min(bal, cost);
    bal -= w; short += cost - w;
    pts.push({t:j, b:bal, c:contributed, drop:true});
    bal *= Math.pow(1+mr, 12);
    rows.push({label, phase:"spend", start, flow:-cost, end:bal});
    pts.push({t:j+1, b:bal, c:contributed});
  }
  return {atStart, totalCost, gradCost, short, paid, rows, pts, years, gradStart: p.gon ? years+nU+gap : null};
}

// Any shortfall above half a cent is real money (a $0.25 unpaid bill is not "fully funded").
const FUNDED_TOL = 0.005;
// One shortfall test for the search and every display. The tiny extra margin absorbs binary
// floating-point error, so a shortfall of exactly $0.005 counts as funded (as specified).
const isShort = shortfall => shortfall > FUNDED_TOL + 1e-9;
// The contribution field's own maximum — never recommend an amount the field won't accept.
const MC_MAX = 1000000;

// Smallest starting monthly contribution that fully funds the plan.
// status: "ontrack" (nothing more needed), "ok" (amount found), "notime" (college starts now,
// so monthly saving can't help), or "overlimit" (more than the field allows).
function needed(p){
  if(!isShort(sim(p,0).short)) return { status: "ontrack", amount: 0 };
  if(Math.round(p.yrs) === 0) return { status: "notime", amount: Infinity };
  if(isShort(sim(p,MC_MAX).short)) return { status: "overlimit", amount: Infinity };
  let lo=0, hi=MC_MAX;
  for(let i=0;i<60;i++){ const mid=(lo+hi)/2; isShort(sim(p,mid).short) ? lo=mid : hi=mid; }
  return { status: "ok", amount: hi };
}

let lastResult = null;
function draw(r){
  lastResult = r;
  // Draw at the container's real width so labels stay readable (a fixed 700px drawing
  // scaled down to a phone shrinks 11px text to ~5px).
  const W = Math.round(Math.min(700, Math.max(300, $("chart").clientWidth || 700)));
  const H = W < 480 ? 230 : 270, R = 14, T = 14, B = 30, L0 = W < 480 ? 46 : 58;
  // Marker labels: small tags centered on their line, kept inside the chart, each on its own row,
  // drawn last with a solid background — so they can't run off the edge or collide on any timeline.
  let markerLabels = "";
  const phaseLabel = (px, py, text) => {
    const tw = text.length * 6.1;
    const cx = Math.min(Math.max(px, L + tw / 2 + 6), W - R - tw / 2 - 6);
    markerLabels += `<rect x="${(cx - tw/2 - 5).toFixed(1)}" y="${py - 10}" width="${(tw + 10).toFixed(1)}" height="14" rx="3" fill="var(--surface)"/>` +
                    `<text x="${cx.toFixed(1)}" y="${py}" text-anchor="middle" style="fill:var(--amber-text)">${text}</text>`;
    return "";
  };
  const maxT = r.pts[r.pts.length-1].t || 1;
  // Round tick steps (1, 2, 2.5, 5 × 10ⁿ) so the axis reads $25k, $50k… instead of odd values
  const rawStep = Math.max(1, Math.max(...r.pts.map(p=>p.b), 1) * 1.05 / 4);   // ≥ $1 apart: no duplicate labels
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const n = rawStep / mag;
  const maxB = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag * 4;
  // Left margin fits the widest axis label (very large plans used to push labels off the card).
  const L = Math.max(L0, 14 + Math.max(...[0,1,2,3,4].map(i => Site.compactMoney(maxB*i/4).length)) * 6.6);
  const x = t => L + (t/maxT)*(W-L-R), y = b => T + (1-b/maxB)*(H-T-B);
  let g = "";
  for(let i=0;i<=4;i++){
    const v = maxB*i/4, yy = y(v);
    g += `<line x1="${L}" x2="${W-R}" y1="${yy}" y2="${yy}" stroke="var(--border)"/>`;
    g += `<text x="${L-6}" y="${yy+4}" text-anchor="end">${Site.compactMoney(v)}</text>`;
  }
  const step = Math.max(1, Math.ceil(maxT / (W < 480 ? 5 : 8)));
  for(let t=0;t<=maxT;t+=step) g += `<text x="${x(t)}" y="${H-10}" text-anchor="middle">${t}</text>`;
  g += `<text x="${(L+W-R)/2}" y="${H}" text-anchor="middle" style="font-size:10px">years from now</text>`;
  const line = r.pts.map((p,i)=>(i?"L":"M")+x(p.t).toFixed(1)+" "+y(p.b).toFixed(1)).join(" ");
  // Contributions vs. growth only apply while saving. Once withdrawals start, the balance
  // drops below what was put in, so a "growth" band there would be misleading.
  const savePts = r.pts.slice(0, r.years + 1);
  if (savePts.length > 1) {
    const fwd = savePts.map((p,i)=>(i?"L":"M")+x(p.t).toFixed(1)+" "+y(p.b).toFixed(1)).join(" ");
    const back = [...savePts].reverse().map(p=>"L"+x(p.t).toFixed(1)+" "+y(p.c).toFixed(1)).join(" ");
    const cline = savePts.map((p,i)=>(i?"L":"M")+x(p.t).toFixed(1)+" "+y(p.c).toFixed(1)).join(" ");
    g += `<path d="${fwd} ${back} Z" fill="var(--accent)" opacity=".12"/>`;
    g += `<path d="${cline}" fill="none" stroke="var(--accent2)" stroke-width="2" stroke-dasharray="5 3" stroke-linejoin="round"/>`;
  }
  g += `<path d="${line}" fill="none" stroke="var(--accent)" stroke-width="2.5" stroke-linejoin="round"/>`;
  if(r.years>0 && r.years<maxT){
    g += `<line x1="${x(r.years)}" x2="${x(r.years)}" y1="${T}" y2="${H-B}" stroke="var(--amber)" stroke-dasharray="4 3"/>`;
    g += phaseLabel(x(r.years), T+10, "College starts");
  }
  if(r.gradStart!=null && r.gradStart<maxT){
    g += `<line x1="${x(r.gradStart)}" x2="${x(r.gradStart)}" y1="${T}" y2="${H-B}" stroke="var(--amber)" stroke-dasharray="4 3"/>`;
    g += phaseLabel(x(r.gradStart), T+26, "Grad school starts");
  }
  g += markerLabels;
  $("chart").innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="Projected 529 balance over time">${g}</svg>`;
}

// Coverage %: blank means "all of it" (100%), but a typed 0 really means 0% — not 100%.
function coverPct(id){ return Site.readNumber(id, 100); }   // field is limited to 0–100

function calc(){
  const yrsRaw = num("yrs");
  const yrsNoteEl = $("yrsNote");
  if (Math.abs(yrsRaw - Math.round(yrsRaw)) > 0.001) {
    yrsNoteEl.style.display = "block";
    yrsNoteEl.textContent = `Using ${Math.round(yrsRaw)} whole years for the projection.`;
  } else {
    yrsNoteEl.style.display = "none";
  }

  const p = {bal:num("bal"), mc:num("mc"), cg:num("cg"), ret:num("ret"), yrs:Math.min(25,yrsRaw),
    n:Math.max(1,Math.min(8,num("n"))), cost:num("cost"), infl:num("infl"),
    coverU:coverPct("coverU"),
    gon:gradOpen, gy:Math.max(1,Math.min(8,num("gy"))), gap:Math.min(15,num("gap")), gcost:num("gcost"),
    coverG:coverPct("coverG")};
  const r = sim(p, p.mc);
  const funded = r.totalCost ? Math.min(100, (r.totalCost - r.short)/r.totalCost*100) : 100;
  // Surplus = what's actually left after the last bill (growth during college included).
  // Subtracting total cost from the starting balance ignored that growth and could show a
  // "shortfall" on a fully funded plan.
  const finalBalance = r.rows.length ? r.rows[r.rows.length - 1].end : r.atStart;
  const fundedNow = !isShort(r.short);
  // Whole dollars — unless rounding would make a real shortfall look fully covered ($125,979 of $125,979).
  const centsNeeded = !fundedNow && usd(r.totalCost - r.short) === usd(r.totalCost);
  const fmtCover = v => centsNeeded ? v.toLocaleString("en-US", { style: "currency", currency: "USD" }) : usd(v);
  const gap = fundedNow ? finalBalance : -r.short;
  const need = needed(p);
  const reachable = need.status === "ok";
  // Smallest whole-dollar amounts that actually fund the plan, checked with the same simulation and
  // shortfall test (rounding a computed threshold could land a fraction of a cent short).
  const fundsAt = c => !isShort(sim(p, c).short);
  let needShown = 0;
  if (reachable) { needShown = Math.max(0, Math.ceil(need.amount) - 1); while (!fundsAt(needShown)) needShown++; }
  // Top-up: none if today's contribution already funds the plan; otherwise the smallest whole dollar
  // that, added to today's contribution, really funds it.
  let delta = 0;
  if (reachable && !fundedNow) { delta = Math.max(1, Math.ceil(need.amount - p.mc) - 1); while (!fundsAt(p.mc + delta)) delta++; }

  // Never round up to "100% funded" while a real shortfall remains (99.9% shows as 99%).
  // Snap away floating-point fuzz before rounding down (57.99999999 is really 58%).
  const shownPct = fundedNow ? 100 : Math.min(99, Math.floor(funded + 1e-9));
  $("pct").textContent = shownPct + "% funded";
  $("pct").style.color = fundedNow ? "var(--good)" : shownPct>=60 ? "var(--amber-text)" : "var(--danger)";
  $("msg").textContent = !fundedNow
    ? `This plan is projected to cover ${fmtCover(r.totalCost - r.short)} of the ${fmtCover(r.totalCost)} total. ${need.status === "ok" ? `A total contribution of ${usd(needShown)}/month would close the remaining ${moneyCents(r.short)}.` : need.status === "notime" ? `With college starting now, monthly saving can't close the remaining ${moneyCents(r.short)} — a lump sum or other funding would.` : `Even $1,000,000/month — this calculator's maximum — wouldn't close the remaining ${moneyCents(r.short)}.`}`
    : `This plan is projected to fully cover the cost, with about ${usd(Math.max(0,sim(p,p.mc).rows.slice(-1)[0].end))} remaining afterward.`;
  $("barfill").style.width = funded + "%";
  $("barfill").style.background = fundedNow ? "var(--good)" : shownPct>=60 ? "var(--amber)" : "var(--danger)";
  const coveredTxt = fmtCover(r.totalCost - r.short), totalTxt = fmtCover(r.totalCost);
  // Even cents can match when the shortfall is a fraction of a cent — say so rather than look covered.
  $("barlbl").textContent = `${coveredTxt} of ${totalTxt} covered` + (!fundedNow && coveredTxt === totalTxt ? " — short by " + moneyCents(r.short) : "");
  $("s1").textContent = usd(r.atStart);
  $("s2").textContent = usd(r.totalCost);
  $("s7").textContent = usd(r.gradCost);
  $("gradSub").hidden = !p.gon;
  $("s3").textContent = (gap>0?"+":"") + moneyCents(gap);
  $("s3").className = "rval " + (gap>=0 ? "pos":"neg");
  $("s4").textContent = need.status === "ontrack" ? "Already on track" : need.status === "notime" ? "No time to save"
    : need.status === "overlimit" ? "Over $1,000,000/mo" : usd(needShown) + "/mo";
  announce(`${shownPct}% funded. ` + (need.status === "ok" ? `Total monthly to fully fund: ${usd(needShown)}.`
    : need.status === "ontrack" ? "Already on track." : need.status === "notime" ? "No time to save before college."
    : "Needs more than $1,000,000 a month."));
  $("s4b").textContent = need.status === "ontrack" ? "You're already there"
    : !reachable ? "—" : (delta===0 ? "You're already there" : "+" + usd(delta) + "/mo");

  $("chartLegend").innerHTML =
    `<span><span class="dot" style="background:var(--accent)"></span>Balance</span>` +
    `<span><span class="dot" style="background:var(--accent2)"></span>Amount contributed (while saving)</span>` +
    `<span><span class="dot dot-band"></span>Growth</span>`;

  // State tax deduction doesn't feed the 529 balance itself — it's a separate tax-return
  // benefit, so this stays an informational note (illustrative rates, one fixed cap),
  // not an input that implies it's part of the core savings model.
  const STATE_CAP = 10000;
  const annualContribution = p.mc * 12;
  const deductible = Math.min(annualContribution, STATE_CAP);
  const rates = [3, 5, 8];
  const estimates = rates.map(rt => `<span class="nowrap">${rt}% → ${usd(deductible * rt/100)}</span>`).join(" · ");
  $("stateTaxNote").innerHTML = Math.round(p.yrs) === 0
    ? "This plan has no saving years before college, so there's no contribution deduction to estimate."
    :
    `On ${usd(deductible)} deductible/yr (capped at ${usd(STATE_CAP)}): ${estimates}.`;

  draw(r);

  // A real header group, so printed pages of a long table each repeat the column headings.
  let h = "<thead><tr><th>Period</th><th>Start</th><th>Contribution / cost</th><th>End</th></tr></thead><tbody>";
  r.rows.forEach(w => h += `<tr><td>${w.label}</td><td>${usd(w.start)}</td><td class="${w.flow<0?"neg":"pos"}">${w.flow===0?"—":(w.flow<0?"–":"+")+usd(Math.abs(w.flow))}</td><td>${usd(w.end)}</td></tr>`);
  $("tbl").innerHTML = h + "</tbody>";
}

document.querySelectorAll("input").forEach(i => i.addEventListener("input", calc));

// ---- Grad school: a collapsible disclosure, not a dropdown — opening it IS "on" ----
let gradOpen = false;
$("gradToggle").addEventListener("click", () => {
  gradOpen = !gradOpen;
  $("gfields").style.display = gradOpen ? "block" : "none";
  $("gradArrow").textContent = gradOpen ? "▾" : "▸";
  // Opening the section is what adds grad school to the plan — say so, so closing it isn't a surprise.
  $("gradState").textContent = gradOpen ? "(included)" : "(not included)";
  $("gradToggle").setAttribute("aria-expanded", gradOpen ? "true" : "false");
  calc();
});
$("gprog").addEventListener("change", () => {
  if ($("gprog").value !== "custom") {              // "Custom program" keeps whatever is typed
    const [y, c] = $("gprog").value.split(",");
    $("gy").value = y; $("gcost").value = c;
  }
  calc();
});
// Editing the grad fields by hand shows the preset they match, or "Custom program".
["gy", "gcost"].forEach(id => $(id).addEventListener("input", () => {
  const key = parseFloat($("gy").value) + "," + parseFloat($("gcost").value);
  const match = Array.from($("gprog").options).find(o => o.value === key);
  $("gprog").value = match ? match.value : "custom";
}));
// #4 these fields are whole years: snap decimals when leaving the box (calc already rounds them)
["yrs", "n", "gy", "gap"].forEach(id => $(id).addEventListener("change", () => {
  const v = parseFloat($(id).value);
  // Fire "input" so the preset matcher and the calculation both see the snapped value.
  if (isFinite(v) && v !== Math.round(v)) { $(id).value = Math.round(v); $(id).dispatchEvent(new Event("input", { bubbles: true })); }
}));

// ---- College type: one-tap preset buttons, cost field stays editable underneath ----
// The highlighted preset is the one matching the cost field — shown by color AND aria-pressed.
function syncPresets() {
  const cost = parseFloat($("cost").value);
  document.querySelectorAll(".preset-btn").forEach(b => {
    const on = parseFloat(b.dataset.cost) === cost;
    b.classList.toggle("active", on);
    b.setAttribute("aria-pressed", on ? "true" : "false");
  });
}
document.querySelectorAll(".preset-btn").forEach(btn => {
  btn.addEventListener("click", () => { $("cost").value = btn.dataset.cost; syncPresets(); calc(); });
});
$("cost").addEventListener("input", syncPresets);
syncPresets();

// ---- Live contribution slider, synced both ways with the main field ----
// The slider's range grows to fit whatever is typed, so it always represents the real amount and
// moving it never silently drops the contribution to its old cap.
// The scale only grows when an amount is TYPED beyond it (never mid-drag, which made the thumb
// jump), and never past the contribution field's own maximum, so the right end is reachable.
function syncSlider(mode) {   // mode: "typing" | "keys" | "drag"
  const v = Math.max(0, Site.readNumber("mc", 0));
  const slider = $("mcLive");
  const fit = Math.min(MC_MAX, Math.max(2000, Math.ceil(v * 1.5 / 1000) * 1000));
  // Typing re-fits the scale both ways (so one big typo doesn't leave it huge); arrow keys may
  // grow it when they step past the end; dragging never rescales mid-gesture.
  if (mode === "typing" || (mode === "keys" && v > +slider.max)) slider.max = fit;
  slider.value = v;              // step="any", so the thumb shows exact amounts like $313
  $("mcLiveVal").textContent = usd(v) + "/mo";
}
function setContribution(v, mode) {
  $("mc").value = Math.round(Math.min(MC_MAX, Math.max(0, v)) * 100) / 100;
  syncSlider(mode || "drag");
  calc();
}
// Dragging moves in $25 steps (and lands exactly on the top of the scale).
$("mcLive").addEventListener("input", () => {
  const slider = $("mcLive"), raw = +slider.value;
  setContribution(raw >= +slider.max ? +slider.max : Math.round(raw / 25) * 25);
});
// Arrow keys step $25 from the actual typed amount (not from where an off-step value snapped to).
$("mcLive").addEventListener("keydown", (e) => {
  const steps = { ArrowLeft: -25, ArrowDown: -25, ArrowRight: 25, ArrowUp: 25, PageDown: -250, PageUp: 250 };
  if (!(e.key in steps)) return;
  e.preventDefault();
  setContribution(Site.readNumber("mc", 0) + steps[e.key], "keys");
});
$("mc").addEventListener("input", () => syncSlider("typing"));

$("printBtn").onclick = () => window.print();

// Include the year-by-year table in printouts / PDFs, then put it back the way it was.
let yoyOpenedForPrint = false;   // only undo what printing opened (safe if "beforeprint" fires twice)
window.addEventListener("beforeprint", () => {
  const d = $("yoyDetails");
  if (!d.open) { d.open = true; yoyOpenedForPrint = true; }
});
window.addEventListener("afterprint", () => { if (yoyOpenedForPrint) { $("yoyDetails").open = false; yoyOpenedForPrint = false; } });

let resizeTimer = null;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { if (lastResult) draw(lastResult); }, 120);
});

calc();
