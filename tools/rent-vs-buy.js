/* =========================
   RENT vs BUY — Unified ΔWealth
   Drop-in patch for tools/rent-vs-buy.js

   What it does:
   - Keeps Panel A + Panel B as-is
   - Adds ONE combined metric:
       ΔWealth = W_buy - W_rent
     where:
       W_buy  = net equity from selling the home at end of holding period
       W_rent = (invested initial cash outlay) + (invested monthly savings from renting vs owning)
   - Shows "Total wealth delta" UNDER the final decision badge.

   Minimal HTML changes required (see below).
   ========================= */

/* ---------- 1) ADD THESE TWO LINES IN YOUR HTML (right panel, under Final Dashboard block) ----------

In tools/rent-vs-buy.html, inside the Final Dashboard Recommendation block,
add a <div> for the wealth delta line (anywhere directly below the badge is fine), e.g.:

<div class="rvb-note" id="wealthDeltaLine">Total wealth delta: —</div>

(Keep the existing final block; this is just one new line.)
*/

/* ---------- 2) REPLACE your tools/rent-vs-buy.js with the full file below ---------- */

// Panel A: non-recoverable owning costs vs (rent + private school tuition)
// Panel B: simple buy IRR vs opportunity cost
// Unified: ΔWealth (terminal wealth buy - terminal wealth rent)

const byId = (id) => document.getElementById(id);
function $(id){
  const el = byId(id);
  if (!el) throw new Error(`Missing element id="${id}" in HTML`);
  return el;
}

function num(x){ x = Number(x); return isFinite(x) ? x : 0; }
function pctFromUI(x){ return num(x) / 100; }

function fmtMoney(x){
  if (!isFinite(x)) return "—";
  const sign = x < 0 ? "-" : "";
  x = Math.abs(x);
  return sign + "$" + x.toLocaleString(undefined, { maximumFractionDigits: 0 });
}
function fmtPct(x){
  if (!isFinite(x)) return "—";
  return (x * 100).toFixed(2) + "%";
}

// PMT(rate, nper, pv) with rate per period; returns negative for outflow
function PMT(rate, nper, pv){
  if (rate === 0) return -(pv / nper);
  return -(pv * rate) / (1 - Math.pow(1 + rate, -nper));
}

// Remaining balance after k payments
function remainingBalance(pv, rate, nper, k, pmt){
  if (rate === 0){
    const paidPrincipal = -pmt * k;
    return Math.max(0, pv - paidPrincipal);
  }
  const r = rate;
  return pv * Math.pow(1 + r, k) + pmt * (Math.pow(1 + r, k) - 1) / r;
}

// Two-point IRR for [-initial, +terminal] over years
function irrTwoPoint(initial, terminal, years){
  if (initial <= 0 || terminal <= 0 || years <= 0) return NaN;
  return Math.pow(terminal / initial, 1 / years) - 1;
}

// Convert annual opportunity cost to an effective monthly growth factor
function monthlyGrowthFactorFromAnnual(o){
  // (1+o)^(1/12) - 1 is monthly rate; return (1+monthlyRate)
  return Math.pow(1 + o, 1/12);
}

function setBadge(el, text, cls){
  el.textContent = text;
  el.classList.remove("rvb-good","rvb-bad","rvb-neutral");
  el.classList.add(cls);
}

function readInputs(){
  return {
    price: num($("price").value),
    downPct: pctFromUI($("downPct").value),
    rate: pctFromUI($("rate").value),
    term: Math.max(1, Math.round(num($("term").value))),
    closePct: pctFromUI($("closePct").value),
    taxPct: pctFromUI($("taxPct").value),
    hoa: num($("hoa").value),
    ins: num($("ins").value),
    maintPct: pctFromUI($("maintPct").value),
    car: num($("car").value),

    rent: num($("rent").value),

    app: pctFromUI($("app").value),
    opp: pctFromUI($("opp").value),
    salePct: pctFromUI($("salePct").value),
    hold: Math.max(1, Math.round(num($("hold").value))),

    tuition: num($("tuition").value),
    kids: Math.max(0, Math.round(num($("kids").value))),
  };
}

function compute(m){
  // Mortgage basics
  const down = m.price * m.downPct;
  const loan0 = Math.max(0, m.price - down);

  const r_m = m.rate / 12;
  const n = m.term * 12;
  const N = Math.min(n, m.hold * 12);

  const pmt = PMT(r_m, n, loan0);       // negative monthly payment
  const interestMonth1 = loan0 * r_m;   // approx for non-recoverable calc

  // Non-recoverable monthly owning (Panel A)
  const taxM = m.price * m.taxPct / 12;
  const insM = m.ins / 12;
  const maintM = m.price * m.maintPct / 12;
  const nonRecM = interestMonth1 + taxM + insM + maintM + m.hoa + m.car;

  // Tuition ONLY against renting in Panel A
  const schoolAnnual = m.tuition * m.kids;
  const schoolMonthly = schoolAnnual / 12;

  // Panel A annual comparison
  const ownNonRecY1 = nonRecM * 12;
  const rentPlusSchoolY1 = (m.rent + schoolMonthly) * 12;
  const deltaA = ownNonRecY1 - rentPlusSchoolY1;
  const deltaPctA = rentPlusSchoolY1 > 0 ? deltaA / rentPlusSchoolY1 : NaN;

  let verdictA = "NEUTRAL", clsA = "rvb-neutral";
  if (rentPlusSchoolY1 <= 0 && m.price > 0){
    verdictA = "ENTER RENT";
    clsA = "rvb-neutral";
  } else if (deltaA < 0){
    verdictA = "BUY";
    clsA = "rvb-good";
  } else if (isFinite(deltaPctA) && deltaPctA < 0.15){
    verdictA = "NEUTRAL";
    clsA = "rvb-neutral";
  } else {
    verdictA = "RENT";
    clsA = "rvb-bad";
  }

  // Panel B IRR (simple initial cash -> net sale proceeds)
  const initCash = down + (m.price * m.closePct);
  const homeExit = m.price * Math.pow(1 + m.app, m.hold);
  const loanExit = remainingBalance(loan0, r_m, n, N, pmt);
  const netSale = homeExit * (1 - m.salePct) - loanExit;

  const irr = (initCash > 0 && netSale > 0) ? irrTwoPoint(initCash, netSale, m.hold) : NaN;

  let verdictB = "—", clsB = "rvb-neutral";
  if (!isFinite(irr)){
    verdictB = "INSUFFICIENT INPUTS";
    clsB = "rvb-neutral";
  } else if (irr > m.opp){
    verdictB = "BUY";
    clsB = "rvb-good";
  } else {
    verdictB = "RENT";
    clsB = "rvb-bad";
  }

  /* =========================
     UNIFIED ΔWEALTH
     =========================
     W_buy  = netSale (equity after sale)
     W_rent = FV(initial cash outlay at opp) + FV(monthly savings from renting vs owning at opp)

     Monthly savings definition:
       OwnOut_m  = (-pmt) + taxM + insM + maintM + HOA + car
                  (pmt is negative so -pmt is positive cash outflow)
       RentOut_m = rent + schoolMonthly
       S_m = OwnOut_m - RentOut_m  (if >0, renting is cheaper; invest S_m)
  */

  const ownOutM = (-pmt) + taxM + insM + maintM + m.hoa + m.car;
  const rentOutM = m.rent + schoolMonthly;
  const S = ownOutM - rentOutM; // monthly savings from renting (positive) vs buying

  const gFactor = monthlyGrowthFactorFromAnnual(m.opp); // 1 + monthly rate
  // FV of level monthly series S invested at opp for N months:
  // FV = S * ((g^N - 1) / (g - 1))
  let fvSeries = 0;
  if (N > 0){
    if (Math.abs(gFactor - 1) < 1e-12){
      fvSeries = S * N;
    } else {
      fvSeries = S * ((Math.pow(gFactor, N) - 1) / (gFactor - 1));
    }
  }

  // FV of initial cash (down + closing) if renting
  const fvInitCash = initCash * Math.pow(1 + m.opp, m.hold);

  const W_buy = netSale;
  const W_rent = fvInitCash + fvSeries;

  const wealthDelta = W_buy - W_rent; // >0 means buying wins

  // Unified decision (based purely on wealth delta)
  // We'll still keep Panel A/B verdicts for explainability.
  let unified = "TIE", clsU = "rvb-neutral";
  if (isFinite(wealthDelta)){
    if (wealthDelta > 0){
      unified = "BUY";
      clsU = "rvb-good";
    } else if (wealthDelta < 0){
      unified = "RENT";
      clsU = "rvb-bad";
    } else {
      unified = "TIE";
      clsU = "rvb-neutral";
    }
  } else {
    unified = "NEED INPUTS";
    clsU = "rvb-neutral";
  }


// FINAL DASHBOARD — now driven purely by unified ΔWealth sign
let final = unified;
let clsF = clsU;


  return {
    // KPIs
    nonRecM,
    rentPlusSchoolM: rentOutM,

    // Panel A
    ownNonRecY1,
    rentPlusSchoolY1,
    deltaA,
    deltaPctA,
    verdictA,
    clsA,

    // Panel B
    initCash,
    homeExit,
    loanExit,
    netSale,
    irr,
    verdictB,
    clsB,

    // Unified
    ownOutM,
    rentOutM,
    monthlySavingsRenting: S,
    fvInitCash,
    fvSeries,
    W_buy,
    W_rent,
    wealthDelta,
    unified,
    clsU,

    // Final
    final,
    clsF
  };
}

function render(m, o){
  $("kNonRec").textContent = fmtMoney(o.nonRecM);
  $("kRentSchool").textContent = fmtMoney(o.rentPlusSchoolM);
  $("kIRR").textContent = isFinite(o.irr) ? fmtPct(o.irr) : "—";

  setBadge($("badgeA"), o.verdictA, o.clsA);
  $("aNonRec").textContent = fmtMoney(o.ownNonRecY1);
  $("aRentSchool").textContent = fmtMoney(o.rentPlusSchoolY1);
  $("aDelta").textContent = fmtMoney(o.deltaA);
  $("aDeltaPct").textContent = isFinite(o.deltaPctA) ? fmtPct(o.deltaPctA) : "—";

  setBadge($("badgeB"), o.verdictB, o.clsB);
  $("bInit").textContent = fmtMoney(o.initCash);
  $("bHomeExit").textContent = fmtMoney(o.homeExit);
  $("bLoanExit").textContent = fmtMoney(o.loanExit);
  $("bNet").textContent = fmtMoney(o.netSale);
  $("bOpp").textContent = fmtPct(m.opp);

  setBadge($("badgeFinal"), o.final, o.clsF);

  // NEW: show wealth delta below final decision
  // (Requires <div id="wealthDeltaLine"> in HTML)
  $("wealthDeltaLine").textContent = `Total wealth delta (Buy − Rent): ${fmtMoney(o.wealthDelta)}`;
}

function saveState(m){
  localStorage.setItem("rvb_andy_v3", JSON.stringify(m));
}

function loadState(){
  const raw = localStorage.getItem("rvb_andy_v3");
  if (!raw) return;
  try{
    const m = JSON.parse(raw);
    const percentKeys = new Set(["downPct","rate","closePct","taxPct","maintPct","app","opp","salePct"]);
    const map = {
      price:"price",
      downPct:"downPct",
      rate:"rate",
      term:"term",
      closePct:"closePct",
      taxPct:"taxPct",
      hoa:"hoa",
      ins:"ins",
      maintPct:"maintPct",
      car:"car",
      rent:"rent",
      app:"app",
      opp:"opp",
      salePct:"salePct",
      hold:"hold",
      tuition:"tuition",
      kids:"kids"
    };
    Object.entries(map).forEach(([k, id]) => {
      const el = byId(id);
      if (!el || m[k] === undefined) return;
      el.value = percentKeys.has(k) ? (m[k] * 100) : m[k];
    });
  } catch(e){ /* ignore */ }
}

function update(){
  const m = readInputs();
  const o = compute(m);
  render(m, o);
  saveState(m);
}

function init(){
  $("btnDemo").addEventListener("click", () => {
    $("price").value = 2000000;
    $("downPct").value = 25;
    $("rate").value = 6.25;
    $("term").value = 30;
    $("closePct").value = 3.0;
    $("taxPct").value = 2.3;
    $("hoa").value = 0;
    $("ins").value = 3000;
    $("maintPct").value = 1.0;
    $("car").value = 600;

    $("rent").value = 6500;

    $("app").value = 3.0;
    $("opp").value = 4.5;
    $("salePct").value = 7.0;
    $("hold").value = 7;

    $("tuition").value = 45000;
    $("kids").value = 2;

    update();
  });

  $("btnReset").addEventListener("click", () => {
    localStorage.removeItem("rvb_andy_v3");
    ["price","rent","tuition"].forEach(id => $(id).value = 0);
    update();
  });

  $("btnCopy").addEventListener("click", async () => {
    const m = readInputs();
    const txt = JSON.stringify(m, null, 2);
    try{
      await navigator.clipboard.writeText(txt);
      $("btnCopy").textContent = "Copied JSON ✓";
      setTimeout(() => $("btnCopy").textContent = "Copy shareable JSON", 1200);
    } catch(e){
      alert("Clipboard blocked. Here is the JSON:\n\n" + txt);
    }
  });

  document.querySelectorAll("input").forEach(el => {
    el.addEventListener("input", update);
    el.addEventListener("change", update);
  });

  loadState();
  update();
}

document.addEventListener("DOMContentLoaded", () => {
  try{
    init();
  }catch(err){
    console.error(err);
    alert("Rent-vs-buy tool error:\n\n" + err.message + "\n\nOpen DevTools Console for details.");
  }
});
