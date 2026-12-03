/* 529-calculator.js — 529 Calculator only. Requires site.js. */
// ---- Calculator logic ----
const $ = id => document.getElementById(id);
const num = id => Math.max(0, parseFloat($(id).value) || 0);
const usd = Site.money;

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

function needed(p){
  if(sim(p,0).short < 0.5) return 0;
  let lo=0, hi=1e6;
  for(let i=0;i<60;i++){ const mid=(lo+hi)/2; sim(p,mid).short>0.5 ? lo=mid : hi=mid; }
  return hi;
}

let lastResult = null;
function draw(r){
  lastResult = r;
  // Draw at the container's real width so labels stay readable (a fixed 700px drawing
  // scaled down to a phone shrinks 11px text to ~5px).
  const W = Math.round(Math.min(700, Math.max(300, $("chart").clientWidth || 700)));
  const H = W < 480 ? 230 : 270, L = W < 480 ? 46 : 58, R = 14, T = 14, B = 30;
  // Marker labels: small tags centered on their line, kept inside the chart, each on its own row,
  // drawn last with a solid background — so they can't run off the edge or collide on any timeline.
  let markerLabels = "";
  const phaseLabel = (px, py, text) => {
    const tw = text.length * 6.1;
    const cx = Math.min(Math.max(px, L + tw / 2 + 6), W - R - tw / 2 - 6);
    markerLabels += `<rect x="${(cx - tw/2 - 5).toFixed(1)}" y="${py - 10}" width="${(tw + 10).toFixed(1)}" height="14" rx="3" fill="var(--surface)"/>` +
                    `<text x="${cx.toFixed(1)}" y="${py}" text-anchor="middle" style="fill:var(--amber)">${text}</text>`;
    return "";
  };
  const maxT = r.pts[r.pts.length-1].t || 1;
  // Round tick steps (1, 2, 2.5, 5 × 10ⁿ) so the axis reads $25k, $50k… instead of odd values
  const rawStep = Math.max(...r.pts.map(p=>p.b), 1) * 1.05 / 4;
  const mag = Math.pow(10, Math.floor(Math.log10(rawStep)));
  const n = rawStep / mag;
  const maxB = (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * mag * 4;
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
    coverU:Math.min(100,Math.max(1,num("coverU")||100)),
    gon:gradOpen, gy:Math.max(1,Math.min(8,num("gy"))), gap:Math.min(15,num("gap")), gcost:num("gcost"),
    coverG:Math.min(100,Math.max(1,num("coverG")||100))};
  const r = sim(p, p.mc);
  const funded = r.totalCost ? Math.min(100, (r.totalCost - r.short)/r.totalCost*100) : 100;
  const gap = r.short>0.5 ? -r.short : (r.atStart - r.totalCost);
  const need = needed(p);
  const delta = Math.max(0, need - p.mc);

  $("pct").textContent = Math.round(funded) + "% funded";
  $("pct").style.color = funded>=100 ? "var(--good)" : funded>=60 ? "var(--amber)" : "var(--danger)";
  $("msg").textContent = r.short>0.5
    ? `This plan is projected to cover ${usd(r.totalCost - r.short)} of the ${usd(r.totalCost)} total. A total contribution of ${usd(need)}/month would close the remaining ${usd(r.short)}.`
    : `This plan is projected to fully cover the cost, with about ${usd(Math.max(0,sim(p,p.mc).rows.slice(-1)[0].end))} remaining afterward.`;
  $("barfill").style.width = funded + "%";
  $("barfill").style.background = funded>=100 ? "var(--good)" : funded>=60 ? "var(--amber)" : "var(--danger)";
  $("barlbl").textContent = `${usd(r.totalCost - r.short)} of ${usd(r.totalCost)} covered`;
  $("s1").textContent = usd(r.atStart);
  $("s2").textContent = usd(r.totalCost);
  $("s7").textContent = usd(r.gradCost);
  $("gradSub").hidden = !p.gon;
  $("s3").textContent = (gap>0?"+":"") + usd(gap);
  $("s3").className = "rval " + (gap>=0 ? "pos":"neg");
  $("s4").textContent = need===0 ? "Already on track" : usd(need) + "/mo";
  $("s4b").textContent = need===0 ? "—" : (delta===0 ? "You're already there" : "+" + usd(delta) + "/mo");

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
  $("stateTaxNote").innerHTML =
    `On ${usd(deductible)} deductible/yr (capped at ${usd(STATE_CAP)}): ${estimates}.`;

  draw(r);

  let h = "<tr><th>Period</th><th>Start</th><th>Contribution / cost</th><th>End</th></tr>";
  r.rows.forEach(w => h += `<tr><td>${w.label}</td><td>${usd(w.start)}</td><td class="${w.flow<0?"neg":"pos"}">${w.flow===0?"—":(w.flow<0?"–":"+")+usd(Math.abs(w.flow))}</td><td>${usd(w.end)}</td></tr>`);
  $("tbl").innerHTML = h;
}

document.querySelectorAll("input").forEach(i => i.addEventListener("input", calc));

// ---- Grad school: a collapsible disclosure, not a dropdown — opening it IS "on" ----
let gradOpen = false;
$("gradToggle").addEventListener("click", () => {
  gradOpen = !gradOpen;
  $("gfields").style.display = gradOpen ? "block" : "none";
  $("gradArrow").textContent = gradOpen ? "▾" : "▸";
  $("gradToggle").setAttribute("aria-expanded", gradOpen ? "true" : "false");
  calc();
});
$("gprog").addEventListener("change", () => {
  const [y, c] = $("gprog").value.split(",");
  $("gy").value = y; $("gcost").value = c;
  calc();
});

// ---- College type: one-tap preset buttons, cost field stays editable underneath ----
document.querySelectorAll(".preset-btn").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".preset-btn").forEach(b => b.classList.remove("active"));
    btn.classList.add("active");
    $("cost").value = btn.dataset.cost;
    calc();
  });
});
// Editing the cost field directly no longer matches a preset — clear the active state.
$("cost").addEventListener("input", () => {
  const match = Array.from(document.querySelectorAll(".preset-btn")).find(b => b.dataset.cost === $("cost").value);
  document.querySelectorAll(".preset-btn").forEach(b => b.classList.toggle("active", b === match));
});

// ---- Live contribution slider, synced both ways with the main field ----
$("mcLive").addEventListener("input", () => {
  $("mc").value = $("mcLive").value;
  $("mcLiveVal").textContent = usd(+$("mcLive").value) + "/mo";
  calc();
});
$("mc").addEventListener("input", () => {
  const v = Math.max(0, +$("mc").value || 0);
  $("mcLive").value = Math.min(2000, v);
  $("mcLiveVal").textContent = usd(v) + "/mo";
});

$("printBtn").onclick = () => window.print();

// Include the year-by-year table in printouts / PDFs, then put it back the way it was.
let detailsWasOpen = false;
window.addEventListener("beforeprint", () => {
  const d = document.querySelector("details");
  detailsWasOpen = d.open; d.open = true;
});
window.addEventListener("afterprint", () => { document.querySelector("details").open = detailsWasOpen; });

let resizeTimer = null;
window.addEventListener("resize", () => {
  clearTimeout(resizeTimer);
  resizeTimer = setTimeout(() => { if (lastResult) draw(lastResult); }, 120);
});

calc();
