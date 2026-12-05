/* ATLAS · Panel Garmin: datos, tarjetas y gráficos. Comparte el ámbito global con trainer.js. */
"use strict";
const $ = id => document.getElementById(id);
const esc = s => { const d = document.createElement("div"); d.textContent = String(s == null ? "" : s); return d.innerHTML; };
const pad = n => String(n).padStart(2, "0");
function ds(d){ return d.getFullYear() + "-" + pad(d.getMonth()+1) + "-" + pad(d.getDate()); }
function shift(s, n){ const [y,m,d] = s.split("-").map(Number); return ds(new Date(y, m-1, d+n)); }
const todayS = ds(new Date());
let date = (new URLSearchParams(location.search).get("d")) || todayS;
let data = null, seq = 0;

const fmtDay = s => {
  if(s === todayS) return "Hoy";
  if(s === shift(todayS,-1)) return "Ayer";
  const [y,m,d] = s.split("-").map(Number);
  return new Date(y,m-1,d).toLocaleDateString("es-CL",{weekday:"short", day:"numeric", month:"short"});
};
const short = s => { const [y,m,d] = s.split("-").map(Number); return d + "/" + m; };
const hm = sec => { const h = Math.floor(sec/3600), m = Math.round((sec%3600)/60); return h + "h " + pad(m) + "m"; };
const clock = ms => new Date(ms).toLocaleTimeString("es-CL",{hour:"2-digit", minute:"2-digit", hourCycle:"h23"});
const num = (v, d) => v == null ? "—" : (d ? (Math.round(v*10**d)/10**d).toFixed(d) : Math.round(v).toLocaleString("es-CL"));

/* de quién es el panel: Nico (por defecto) o Jaime (?u=p4) */
const WHO = (() => { const u = new URLSearchParams(location.search).get("u"); return u === "p4" ? "p4" : "p1"; })();
const WHO_NAME = WHO === "p4" ? "Jaime" : "Nico";
const hdr = () => ({"content-type":"application/json", "x-nt-pin": localStorage.getItem("nt_pin") || "", "x-nt-user": WHO});
document.querySelector(".nk").textContent = WHO_NAME.toUpperCase();
if(WHO !== "p1") document.title = "ATLAS · " + WHO_NAME;
const recColor = v => v == null ? "var(--muted)" : v >= 67 ? "var(--green)" : v >= 34 ? "var(--yellow)" : "var(--red)";

/* ---------- gráficos SVG ---------- */
function ring(value, max, color, big, small, cap){
  const R = 42, C = 2 * Math.PI * R;
  const pct = value == null ? 0 : Math.max(0, Math.min(1, value / max));
  return `<div class="ringbox"><div class="ringwrap">
    <svg viewBox="0 0 100 100"><circle class="track" cx="50" cy="50" r="${R}"/>
    <circle class="prog" cx="50" cy="50" r="${R}" stroke="${color}" style="--glow:${color}"
      stroke-dasharray="${C}" stroke-dashoffset="${quiet ? C * (1 - pct) : C}" data-off="${C * (1 - pct)}"/></svg>
    <div class="num"><b style="color:${color}">${big}</b><small>${small}</small></div></div>
    <div class="cap">${cap}</div></div>`;
}

function bars(vals, o){
  o = o || {};
  const W = 320, H = o.h || 90, pl = 4, pb = 16, n = vals.length;
  const mx = o.max || Math.max(1, ...vals.map(v => v || 0));
  const bw = (W - pl*2) / n;
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}"><g class="grid">`;
  [0.5, 1].forEach(f => { const y = (H-pb) - (H-pb-6)*f; s += `<line x1="0" x2="${W}" y1="${y}" y2="${y}"/>`; });
  s += "</g>";
  vals.forEach((v, i) => {
    const h = v == null ? 0 : Math.max(2, (H-pb-6) * Math.min(1, v/mx));
    const x = pl + i*bw + bw*0.16, w = bw*0.68, y = H-pb-h;
    const c = o.color ? (typeof o.color === "function" ? o.color(v, i) : o.color) : "var(--accent)";
    if(v != null) s += `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4" fill="${c}" opacity="${i === n-1 ? 1 : .75}"/>`;
    if(o.labels && (i === 0 || i === n-1 || i === Math.floor(n/2))) s += `<text x="${x + w/2}" y="${H-3}" text-anchor="middle">${o.labels[i]}</text>`;
  });
  return s + "</svg>";
}

function line(pts, o){
  o = o || {};
  // pts: [[x,y],...] con x numérico; null en y = hueco
  const W = 320, H = o.h || 110, pl = 24, pr = 6, pt = 8, pb = 16;
  const ok = pts.filter(p => p[1] != null);
  if(ok.length < 2) return '<div class="note">Sin datos suficientes.</div>';
  const xs = ok.map(p => p[0]), ys = ok.map(p => p[1]).concat(o.band ? o.band : []);
  const x0 = Math.min(...xs), x1 = Math.max(...xs);
  let y0 = o.min != null ? o.min : Math.min(...ys), y1 = o.max != null ? o.max : Math.max(...ys);
  if(y0 === y1){ y0 -= 1; y1 += 1; }
  const pad = (y1 - y0) * .1; if(o.min == null) y0 -= pad; if(o.max == null) y1 += pad;
  const X = x => pl + (W-pl-pr) * (x - x0) / Math.max(1, x1 - x0);
  const Y = y => pt + (H-pt-pb) * (1 - (y - y0) / (y1 - y0));
  let s = `<svg class="chart" viewBox="0 0 ${W} ${H}"><defs><linearGradient id="g${o.id||0}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${o.color}" stop-opacity=".35"/><stop offset="1" stop-color="${o.color}" stop-opacity="0"/></linearGradient></defs><g class="grid">`;
  for(let i = 0; i <= 3; i++){
    const v = y0 + (y1-y0) * i/3, y = Y(v);
    s += `<line x1="${pl}" x2="${W-pr}" y1="${y}" y2="${y}"/>`;
  }
  s += "</g>";
  for(let i = 0; i <= 3; i++){ const v = y0 + (y1-y0) * i/3; s += `<text x="0" y="${Y(v)+3}">${Math.round(v)}</text>`; }
  if(o.band) s += `<rect x="${pl}" y="${Y(o.band[1])}" width="${W-pl-pr}" height="${Math.max(2, Y(o.band[0]) - Y(o.band[1]))}" fill="${o.color}" opacity=".10" rx="4"/>`;
  // segmentos continuos
  let seg = [], segs = [];
  pts.forEach(p => { if(p[1] == null){ if(seg.length) segs.push(seg); seg = []; } else seg.push(p); });
  if(seg.length) segs.push(seg);
  segs.forEach(sg => {
    const d = sg.map((p, i) => (i ? "L" : "M") + X(p[0]).toFixed(1) + " " + Y(p[1]).toFixed(1)).join(" ");
    if(o.area && sg.length > 1) s += `<path d="${d} L${X(sg[sg.length-1][0]).toFixed(1)} ${H-pb} L${X(sg[0][0]).toFixed(1)} ${H-pb} Z" fill="url(#g${o.id||0})"/>`;
    s += `<path d="${d}" fill="none" stroke="${o.color}" stroke-width="2.2" stroke-linejoin="round" stroke-linecap="round"/>`;
  });
  if(o.dots) ok.forEach(p => s += `<circle cx="${X(p[0])}" cy="${Y(p[1])}" r="2.6" fill="${o.color}"/>`);
  (o.ticks || []).forEach(t => s += `<text x="${X(t[0])}" y="${H-3}" text-anchor="middle">${t[1]}</text>`);
  return s + "</svg>";
}

/* ---------- vistas ---------- */
const TYPE = {
  strength_training:["🏋️","Fuerza"], walking:["🚶","Caminata"], running:["🏃","Correr"], cycling:["🚴","Ciclismo"],
  indoor_cardio:["❤️‍🔥","Cardio"], hiking:["🥾","Senderismo"], tennis:["🎾","Tenis"], swimming:["🏊","Natación"],
  yoga:["🧘","Yoga"], elliptical:["🌀","Elíptica"], treadmill_running:["🏃","Cinta"], indoor_cycling:["🚴","Spinning"],
  lap_swimming:["🏊","Natación"], hiit:["🔥","HIIT"], stair_climbing:["🪜","Escaleras"], pilates:["🤸","Pilates"]
};
const ZCOL = ["#94a3b8","#5eead4","#fcd34d","#fb923c","#f87171"];

function verdict(d){
  const r = d.recovery.score, st = d.strain;
  if(r == null) return "Aún no hay suficientes datos de sueño y HRV para este día.";
  let txt, lo, hi;
  if(r >= 67){ txt = "Tu cuerpo está <b style='color:var(--green)'>bien recuperado</b>. Buen día para entrenar fuerte."; lo = 14; hi = 18; }
  else if(r >= 34){ txt = "Recuperación <b style='color:var(--yellow)'>moderada</b>. Entrena, pero controlando la intensidad."; lo = 10; hi = 14; }
  else { txt = "Recuperación <b style='color:var(--red)'>baja</b>. Prioriza descanso y movimiento suave."; lo = 4; hi = 10; }
  const mus = d.strainMuscle > 0
    ? `<br><span style="color:var(--muted)">Tu esfuerzo: cardio <b style="color:var(--strain)">${num(d.strainCardio||0,1)}</b> + pesas <b style="color:var(--sleep)">${num(d.strainMuscle,1)}</b></span>` : "";
  return txt + `<br><span style="color:var(--muted)">Esfuerzo sugerido: <b style="color:var(--text)">${lo}–${hi}</b> · llevas <b style="color:var(--text)">${num(st,1)}</b></span>` + mus;
}

function recoveryCard(d){
  const p = d.recovery.parts, rows = [];
  if(p.hrv) rows.push(`<div class="part"><div class="t"><span>HRV nocturna</span><b>${p.hrv.value} ms <small style="color:var(--muted)">(prom. ${p.hrv.weekly})</small></b></div>
    <div class="bar"><i style="width:${p.hrv.score}%;background:${recColor(p.hrv.score)}"></i></div>
    <div class="note" style="margin-top:4px">Rango normal tuyo: ${p.hrv.low}–${p.hrv.high} ms · ${esc(p.hrv.status||"")}</div></div>`);
  if(p.sleep) rows.push(`<div class="part"><div class="t"><span>Calidad de sueño</span><b>${p.sleep.value}</b></div>
    <div class="bar"><i style="width:${p.sleep.value}%;background:${recColor(p.sleep.value)}"></i></div></div>`);
  if(p.rhr) rows.push(`<div class="part"><div class="t"><span>FC en reposo</span><b>${p.rhr.value} lpm <small style="color:var(--muted)">(14 d: ${p.rhr.ref})</small></b></div>
    <div class="bar"><i style="width:${p.rhr.score}%;background:${recColor(p.rhr.score)}"></i></div></div>`);
  if(p.bodyBattery) rows.push(`<div class="part"><div class="t"><span>Body Battery al despertar</span><b>${p.bodyBattery.value}</b></div>
    <div class="bar"><i style="width:${p.bodyBattery.value}%;background:${recColor(p.bodyBattery.value)}"></i></div></div>`);
  return `<div class="card"><h2>Recuperación <b style="color:${recColor(d.recovery.score)}">${d.recovery.score == null ? "—" : d.recovery.score + "%"}</b></h2>${rows.join("") || '<div class="note">Sin datos.</div>'}
    <div class="note">Puntaje estimado por ATLAS: HRV 40 %, sueño 30 %, FC en reposo 15 %, Body Battery 15 %. Garmin no entrega un % de recuperación como Whoop.</div></div>`;
}

const PART_LBL = {totalDuration:"Duración", stress:"Estrés", awakeCount:"Despertares", restlessness:"Inquietud", remPercentage:"REM", lightPercentage:"Ligero", deepPercentage:"Profundo"};
const Q_LBL = {EXCELLENT:"Excelente", GOOD:"Bien", FAIR:"Regular", POOR:"Bajo"};
function sleepCard(d){
  const s = d.sleep;
  if(!s) return `<div class="card"><h2>Sueño</h2><div class="note">No hay un sueño registrado para esta fecha.</div></div>`;
  const tot = (s.deep||0) + (s.light||0) + (s.rem||0) + (s.awake||0) || 1;
  const pc = v => Math.round((v||0) / tot * 100);
  const need = s.needMinutes ? s.needMinutes * 60 : 8 * 3600;
  const ok = Math.min(100, s.seconds / need * 100);
  return `<div class="card sleepc"><h2>Sueño <b style="color:var(--sleep)">${s.score != null ? s.score + " pts" : ""}</b></h2>
    <div style="display:flex;align-items:baseline;gap:8px"><span style="font-size:32px;font-weight:800;letter-spacing:-1px">${hm(s.seconds)}</span>
    <span style="color:var(--muted);font-size:13px">de ${hm(need)} necesarias</span></div>
    <div class="bar"><i style="width:${ok}%;background:var(--sleep)"></i></div>
    <div class="note" style="margin:6px 0 12px">${clock(s.start)} → ${clock(s.end)}${s.napSeconds ? " · siesta " + hm(s.napSeconds) : ""}</div>
    <div class="stages">
      <div style="width:${pc(s.deep)}%;background:#6366f1"></div><div style="width:${pc(s.light)}%;background:#60a5fa"></div>
      <div style="width:${pc(s.rem)}%;background:#a78bfa"></div><div style="width:${pc(s.awake)}%;background:#f87171"></div></div>
    <div class="legend"><span><i style="background:#6366f1"></i>Profundo ${hm(s.deep)} · ${pc(s.deep)}%</span><span><i style="background:#60a5fa"></i>Ligero ${hm(s.light)} · ${pc(s.light)}%</span>
      <span><i style="background:#a78bfa"></i>REM ${hm(s.rem)} · ${pc(s.rem)}%</span><span><i style="background:#f87171"></i>Despierto ${hm(s.awake)}</span></div>
    <div class="tiles" style="margin-top:14px">
      <div class="tile"><div class="l">FC media</div><div class="n">${num(s.avgHr)}<small>lpm</small></div></div>
      <div class="tile"><div class="l">Respiración</div><div class="n">${num(s.resp)}<small>rpm</small></div></div>
      <div class="tile"><div class="l">Despertares</div><div class="n">${num(s.awakeCount)}</div></div></div>
    <div class="chips">${s.parts.map(p => `<span class="chip ${esc(p.q)}">${esc(PART_LBL[p.key]||p.key)}${p.value != null ? " " + p.value + "%" : ""} · ${esc(Q_LBL[p.q]||p.q)}</span>`).join("")}</div></div>`;
}

function bodyBatteryCard(d){
  const b = d.bodyBattery;
  const pts = (b.series||[]).map(p => [p[0], p[1]]);
  const t0 = pts.length ? pts[0][0] : 0, t1 = pts.length ? pts[pts.length-1][0] : 1;
  const ticks = pts.length > 1 ? [[t0, clock(t0)], [(t0+t1)/2, clock((t0+t1)/2)], [t1, clock(t1)]] : [];
  return `<div class="card bbc"><h2>Body Battery <b style="color:var(--accent)">${b.now != null ? b.now : "—"}</b></h2>
    ${line(pts, {color:"#5eead4", area:true, min:0, max:100, id:1, ticks, dots:true})}
    <div class="tiles four" style="margin-top:12px">
      <div class="tile"><div class="l">Despertar</div><div class="n">${num(b.wake)}</div></div>
      <div class="tile"><div class="l">Máx</div><div class="n">${num(b.high)}</div></div>
      <div class="tile"><div class="l">Mín</div><div class="n">${num(b.low)}</div></div>
      <div class="tile"><div class="l">Cargó/Gastó</div><div class="n" style="font-size:15px">+${num(b.charged)}/−${num(b.drained)}</div></div></div></div>`;
}

function hrCard(d){
  const h = d.heartRate, pts = (h.series||[]).map(p => [p[0], p[1]]);
  const t0 = pts.length ? pts[0][0] : 0, t1 = pts.length ? pts[pts.length-1][0] : 1;
  const ticks = pts.length > 1 ? [[t0, clock(t0)], [(t0+t1)/2, clock((t0+t1)/2)], [t1, clock(t1)]] : [];
  return `<div class="card heartc"><h2>Frecuencia cardíaca</h2>
    ${line(pts, {color:"#f87171", area:true, id:2, ticks})}
    <div class="tiles" style="margin-top:12px">
      <div class="tile"><div class="l">Reposo</div><div class="n">${num(h.resting)}<small>lpm</small></div></div>
      <div class="tile"><div class="l">Mínima</div><div class="n">${num(h.min)}<small>lpm</small></div></div>
      <div class="tile"><div class="l">Máxima</div><div class="n">${num(h.max)}<small>lpm</small></div></div></div></div>`;
}

function hrvCard(d){
  const h = d.hrv, pts = (h.readings||[]).map(p => [p[0], p[1]]);
  if(!pts.length && h.last == null) return "";
  const t0 = pts.length ? pts[0][0] : 0, t1 = pts.length ? pts[pts.length-1][0] : 1;
  const ticks = pts.length > 1 ? [[t0, clock(t0)], [t1, clock(t1)]] : [];
  return `<div class="card"><h2>HRV <b style="color:var(--hrv)">${num(h.last)} ms</b></h2>
    ${pts.length > 1 ? line(pts, {color:"#5eead4", id:3, band: h.low && h.high ? [h.low, h.high] : null, ticks}) : ""}
    <div class="tiles" style="margin-top:12px">
      <div class="tile"><div class="l">Anoche</div><div class="n">${num(h.last)}</div></div>
      <div class="tile"><div class="l">Semanal</div><div class="n">${num(h.weekly)}</div></div>
      <div class="tile"><div class="l">Normal</div><div class="n" style="font-size:15px">${h.low||"—"}–${h.high||"—"}</div></div></div>
    <div class="note">La banda sombreada es tu rango normal. Estado: ${esc(h.status||"—")}.</div></div>`;
}

function dayCard(d){
  const x = d.day, sp = x.stepGoal ? Math.min(100, (x.steps||0) / x.stepGoal * 100) : 0;
  const im = (x.moderate||0) + 2*(x.vigorous||0), ip = x.intensityGoal ? Math.min(100, im / x.intensityGoal * 100) : 0;
  const sp2 = x.stressPct || {};
  const QS = {calm:"Calmo", balanced:"Equilibrado", stressful:"Estresante", very_stressful:"Muy estresante", CALM:"Calmo", BALANCED:"Equilibrado", STRESSFUL:"Estresante"};
  return `<div class="card"><h2>Actividad del día</h2>
    <div class="part"><div class="t"><span>Pasos</span><b>${num(x.steps)} <small style="color:var(--muted)">/ ${num(x.stepGoal)}</small></b></div><div class="bar"><i style="width:${sp}%;background:var(--accent)"></i></div></div>
    <div class="part"><div class="t"><span>Minutos de intensidad</span><b>${im} <small style="color:var(--muted)">/ ${num(x.intensityGoal)}</small></b></div><div class="bar"><i style="width:${ip}%;background:var(--strain)"></i></div></div>
    <div class="tiles" style="margin-top:12px">
      <div class="tile"><div class="l">Calorías</div><div class="n">${num(x.kcalTotal)}</div></div>
      <div class="tile"><div class="l">Activas</div><div class="n">${num(x.kcalActive)}</div></div>
      <div class="tile"><div class="l">Distancia</div><div class="n">${x.distance != null ? (x.distance/1000).toFixed(1) : "—"}<small>km</small></div></div>
      <div class="tile"><div class="l">Pisos</div><div class="n">${num(x.floors)}</div></div>
      <div class="tile"><div class="l">Respiración</div><div class="n">${num(x.respiration)}<small>rpm</small></div></div>
      <div class="tile"><div class="l">Estrés prom.</div><div class="n">${num(x.stressAvg)}</div></div></div>
    <div class="note" style="margin-top:12px">Estrés: ${esc(QS[x.stressQualifier]||x.stressQualifier||"—")} · máx ${num(x.stressMax)} · reposo ${Math.round(sp2.rest||0)}% · bajo ${Math.round(sp2.low||0)}% · medio ${Math.round(sp2.medium||0)}% · alto ${Math.round(sp2.high||0)}%</div></div>`;
}

/* ---------- informe semanal: comido vs gastado, peso y hábitos → sueño ---------- */
function reportCard(d){
  const t = d.trend || [], wk = t.slice(-7), J = d.journal || {}, TL = Object.fromEntries((d.tags || []).map(x => [x.key, x.label]));
  const dn = s => ["D","L","M","M","J","V","S"][new Date(s + "T12:00:00").getDay()];
  // 1) balance energético
  const both = wk.filter(x => x.kcalIn != null && x.kcalTotal != null);
  const bal = both.reduce((s, x) => s + x.kcalIn - x.kcalTotal, 0);
  const hi = Math.max(1, ...wk.map(x => Math.max(x.kcalIn || 0, x.kcalTotal || 0)));
  const bars = wk.map(x => `<div class="rpd"><div class="rpb"><i class="in" style="height:${(x.kcalIn || 0) / hi * 100}%"></i><i class="out" style="height:${(x.kcalTotal || 0) / hi * 100}%"></i></div><small>${dn(x.date)}</small></div>`).join("");
  let h = `<div class="card reportc"><h2>Informe de la semana <b>${short(wk[0].date)} → ${short(wk[wk.length - 1].date)}</b></h2>
    <div class="rph"><span class="tcap">Comido vs. gastado</span><span class="rpl"><i class="in"></i>comido <i class="out"></i>gastado</span></div>
    <div class="rpbars">${bars}</div>
    <div class="rpsum">${both.length ? `<b style="color:${bal < 0 ? "#4ade80" : "#fb923c"}">${bal < 0 ? "−" : "+"}${num(Math.abs(Math.round(bal)))} kcal</b><span>${bal < 0 ? "de déficit" : "de superávit"} en ${both.length} ${both.length === 1 ? "día" : "días"} con comida registrada · ≈ ${(Math.abs(bal) / 7700).toFixed(2).replace(".", ",")} kg ${bal < 0 ? "menos" : "más"}</span>` : '<span>Registra tus comidas para ver el balance contra lo que gasta el reloj.</span>'}</div>`;
  // 2) peso
  const W = (d.weights || []).filter(w => w[0] >= t[0].date);
  if(W.length){
    const last = W[W.length - 1], m4 = W.find(w => w[0] >= t[Math.max(0, t.length - 28)].date) || W[0], dif = Math.round((last[1] - m4[1]) * 10) / 10;
    const lo = Math.min(...W.map(w => w[1])), sp = (Math.max(...W.map(w => w[1])) - lo) || 1;
    const pl = W.map((w, i) => (W.length === 1 ? 150 : i / (W.length - 1) * 300).toFixed(1) + "," + (6 + (1 - (w[1] - lo) / sp) * 38).toFixed(1)).join(" ");
    h += `<div class="rpw"><div><span class="tcap">Peso</span><b>${String(last[1]).replace(".", ",")} kg</b><small style="color:${dif < 0 ? "#4ade80" : dif > 0 ? "#fb923c" : "#9aa6bd"}">${dif > 0 ? "+" : ""}${String(dif).replace(".", ",")} kg en 4 semanas</small></div>
      <svg viewBox="0 0 300 50" preserveAspectRatio="none"><polyline points="${pl}" fill="none" stroke="#a78bfa" stroke-width="2.5" vector-effect="non-scaling-stroke" stroke-linejoin="round"/></svg></div>`;
  }
  // 3) hábitos del día → sueño de esa noche (8 semanas)
  const rows = [];
  Object.keys(TL).forEach(k => {
    const yes = [], no = [];
    t.forEach((x, i) => { const nx = t[i + 1]; if(!nx || nx.sleepScore == null) return; (J[x.date] && J[x.date][k] ? yes : no).push(nx.sleepScore); });
    if(yes.length >= 3 && no.length >= 3){
      const a = yes.reduce((s, v) => s + v, 0) / yes.length, b = no.reduce((s, v) => s + v, 0) / no.length;
      rows.push({k, d: Math.round(a - b), n: yes.length});
    }
  });
  rows.sort((a, b) => Math.abs(b.d) - Math.abs(a.d));
  h += `<div class="rph" style="margin-top:14px"><span class="tcap">Hábitos y sueño · 8 semanas</span></div>` + (rows.length
    ? rows.slice(0, 4).map(r => `<div class="rprow"><span>${esc(TL[r.k])}</span><b style="color:${r.d >= 0 ? "#4ade80" : "#f87171"}">${r.d > 0 ? "+" : ""}${r.d} pts</b><small>${r.n} noches</small></div>`).join("") +
      '<div class="note" style="margin-top:6px">Puntaje de sueño de la noche siguiente comparado con las noches sin ese hábito.</div>'
    : '<div class="note" style="margin-top:4px">Marca tu diario de hábitos unos días más (3+ veces cada uno) para ver qué te hace dormir mejor o peor.</div>');
  return h + "</div>";
}

function trendCard(d){
  const t = d.trend.slice(-14), lab = t.map(x => short(x.date));
  const last = k => { for(let i = t.length-1; i >= 0; i--) if(t[i][k] != null) return t[i][k]; return null; };
  const avg = k => { const v = t.map(x => x[k]).filter(v => v != null); return v.length ? v.reduce((a,b) => a+b, 0) / v.length : null; };
  const idx = i => i;
  return `<div class="card trend"><h2>Tendencia · ${t.length} días</h2>
    <h3>Recuperación <span>prom. ${num(avg("recovery"))}%</span></h3>${bars(t.map(x => x.recovery), {max:100, color:v => recColor(v), labels:lab})}
    <h3>HRV nocturna <span>prom. ${num(avg("hrv"))} ms</span></h3>${line(t.map((x,i) => [i, x.hrv]), {color:"#5eead4", dots:true, id:4, ticks:[[0,lab[0]],[Math.floor(t.length/2),lab[Math.floor(t.length/2)]],[t.length-1,lab[t.length-1]]]})}
    <h3>Sueño <span>prom. ${num(avg("sleepHours"),1)} h</span></h3>${bars(t.map(x => x.sleepHours), {max:10, color:"#a78bfa", labels:lab})}
    <h3>Esfuerzo estimado <span>prom. ${num(avg("strain"),1)}</span></h3>${bars(t.map(x => x.strain), {max:21, color:(v,i) => t[i].strainMuscle > 0 ? "#a78bfa" : "#60a5fa", labels:lab})}
    <div class="legend" style="margin-top:2px"><span><i style="background:#60a5fa"></i>solo cardio</span><span><i style="background:#a78bfa"></i>incluye pesas</span></div>
    <h3>FC en reposo <span>prom. ${num(avg("rhr"),1)} lpm</span></h3>${line(t.map((x,i) => [i, x.rhr]), {color:"#f87171", dots:true, id:5, ticks:[[0,lab[0]],[Math.floor(t.length/2),lab[Math.floor(t.length/2)]],[t.length-1,lab[t.length-1]]]})}
    <h3>Pasos <span>prom. ${num(avg("steps"))}</span></h3>${bars(t.map(x => x.steps), {color:(v,i) => t[i].stepGoal && v >= t[i].stepGoal ? "#4ade80" : "#5eead4", labels:lab})}
    <h3>Estrés <span>prom. ${num(avg("stress"))}</span></h3>${bars(t.map(x => x.stress), {max:100, color:"#fb923c", labels:lab})}
    <h3>Calorías: comiste vs gastaste <span>${num(avg("kcalIn"))} / ${num(avg("kcalTotal"))} kcal</span></h3>${bars(t.map(x => x.kcalIn), {max:Math.max(...t.map(x => x.kcalTotal||0), 1), color:(v,i) => t[i].kcalTotal && v > t[i].kcalTotal ? "#fb923c" : "#f9a8d4", labels:lab})}
    <div class="note">Rosa: comiste menos de lo que gastaste · naranja: más. Solo cuenta los días con comidas registradas.</div>
  </div>`;
}

const SRC_TXT = {rpe: "según lo duro que dijiste que fue", te: "según el efecto anaeróbico de Garmin", base: "intensidad típica (dime qué tan duro fue)"};
function muscleBox(a){
  const m = a.muscle;
  return `<div class="mus">
    <div class="mt"><span>💪 Carga muscular</span><b>${num(m.pts)} pts</b></div>
    <div class="note" style="margin-top:4px">${m.estSets ? "≈" : ""}${m.sets} series${m.estSets ? " (estimadas por la duración)" : ""} × intensidad ${num(m.factor,1).replace(".", ",")} · ${SRC_TXT[m.src]}</div>
    <div class="note" style="margin-top:10px;color:var(--text)">¿Qué tan dura fue la sesión?</div>
    <div class="rpe" data-id="${esc(a.id)}">${[1,2,3,4,5,6,7,8,9,10].map(v => `<button data-v="${v}" class="${m.rpe === v ? "on" : ""}">${v}</button>`).join("")}</div>
    <div class="rpeleg"><span>muy suave</span><span>7 = normal</span><span>al fallo</span></div></div>`;
}
function bindRpe(){
  document.querySelectorAll(".rpe button").forEach(b => b.onclick = async ev => {
    ev.stopPropagation();
    const box = b.parentElement, id = box.dataset.id, v = Number(b.dataset.v);
    const again = b.classList.contains("on"); // tocar el mismo número lo borra
    box.querySelectorAll("button").forEach(x => { x.disabled = true; x.classList.toggle("on", !again && x === b); });
    try{
      const resp = await fetch("/api/sync", {method:"POST", headers: hdr(), body: JSON.stringify({ops:[{t:"rpe", pid:"p1", id, v: again ? null : v}]})});
      if(!resp.ok) throw new Error();
      load(true); // recalcula el esfuerzo con la nueva intensidad
    }catch(e){ box.querySelectorAll("button").forEach(x => { x.disabled = false; }); }
  });
}
function actCard(d){
  if(!d.activities.length) return "";
  const zones = d.hrZones;
  const items = d.activities.slice(0, 15).map((a, i) => {
    const [ic, nm] = TYPE[a.type] || ["🏅", (a.type||"Actividad").replace(/_/g," ")];
    const when = a.start ? a.start.slice(0,10) : "", tm = a.start ? a.start.slice(11,16) : "";
    const zt = a.zones.reduce((s,v) => s+v, 0) || 1;
    return `<div class="act" data-i="${i}">
      <div class="h"><div class="ic">${ic}</div>
        <div><div class="nm">${esc(a.name || nm)}</div><div class="sub">${esc(fmtDay(when))} · ${tm} · ${hm(a.duration||0)}${a.distance > 50 ? " · " + (a.distance/1000).toFixed(2) + " km" : ""}</div></div>
        <div class="kc">${num(a.calories)}<small>kcal</small></div></div>
      <div class="more">
        <div class="tiles four">
          <div class="tile"><div class="l">FC prom.</div><div class="n">${num(a.avgHr)}</div></div>
          <div class="tile"><div class="l">FC máx.</div><div class="n">${num(a.maxHr)}</div></div>
          <div class="tile"><div class="l">Carga</div><div class="n">${num(a.load,1)}</div></div>
          <div class="tile"><div class="l">BB</div><div class="n">${a.bbImpact != null ? a.bbImpact : "—"}</div></div></div>
        ${a.aerobicTE != null ? `<div class="note">Efecto de entrenamiento: aeróbico ${num(a.aerobicTE,1)} · anaeróbico ${num(a.anaerobicTE,1)}${a.teLabel ? " · " + esc(a.teLabel.replace(/_/g," ").toLowerCase()) : ""}</div>` : ""}
        ${a.sets ? `<div class="note">${a.sets} series · ${a.reps||0} repeticiones</div>` : ""}
        ${a.muscle ? muscleBox(a) : ""}
        <div class="zbar">${a.zones.map((z,k) => `<div style="width:${z/zt*100}%;background:${ZCOL[k]}"></div>`).join("")}</div>
        <div class="legend" style="margin-top:8px">${a.zones.map((z,k) => z > 0 ? `<span><i style="background:${ZCOL[k]}"></i>Z${k+1} ${hm(z)}</span>` : "").join("")}</div>
      </div></div>`;
  }).join("");
  return `<div class="card"><h2>Entrenamientos <b>${Math.min(15, d.activities.length)} recientes</b></h2>${items}
    ${zones ? `<div class="note">Tus zonas de FC: Z1 ${zones[0]}+ · Z2 ${zones[1]}+ · Z3 ${zones[2]}+ · Z4 ${zones[3]}+ · Z5 ${zones[4]}+ (máx ${zones[5]})</div>` : ""}</div>`;
}

/* ---------- alertas, plan y coach ---------- */
function alertsCard(d){
  if(!d.alerts || !d.alerts.length) return "";
  return d.alerts.map(a => `<div class="alert ${esc(a.level)}"><b>${a.level === "danger" ? "🚨" : "⚠️"} ${esc(a.title)}</b><div>${esc(a.text)}</div></div>`).join("");
}

function planCard(d){
  const p = d.plan;
  if(!p) return "";
  const g = p.gym, ic = g ? ({push: "💪", pull: "🧗", legs: "🦵"})[g.day] || "🏋️" : "🏃";
  const badge = g ? `<span class="mode ${g.mode}">${esc(g.mode.toUpperCase())}</span>` : `<span class="mode moderado">ESFUERZO ${p.target[0]}–${p.target[1]}</span>`;
  return `<div class="card plan"><div class="phead"><span>Plan de hoy</span>${badge}</div>
    <div class="pmain"><div class="pic">${ic}</div><div class="ptitle">${esc(p.title)}</div></div><div class="pdetail">${esc(p.detail)}</div>
    <ul class="reasons">${p.reasons.map(r => `<li>${esc(r)}</li>`).join("")}</ul>${g && date === todayS && g.mode !== "hecho" && g.mode !== "descanso" ? `<button class="btn" data-tr="${g.day}">⌚ Armar ${esc(g.name)} y enviarlo al reloj</button>` : ""}</div>`;
}

/* ---------- comida del día (lo registrado en NuTracker) ---------- */
function foodCard(d){
  const n = d.nutrition;
  if(!n) return "";
  const today = date === todayS, left = n.goal - n.kcal;
  const pct = Math.min(100, n.kcal / Math.max(1, n.goal) * 100);
  const burned = d.day && d.day.kcalTotal;
  return `<div class="card foodc"><h2>🍽️ Comida ${today ? "de hoy" : "del día"} <b>${n.n} ${n.n === 1 ? "registro" : "registros"}</b></h2>
    <div style="display:flex;align-items:baseline;gap:8px;flex-wrap:wrap"><span class="big">${num(n.kcal)}</span>
    <span class="sub">de ${num(n.goal)} kcal · ${left >= 0 ? "quedan " + num(left) : num(-left) + " de más"}</span></div>
    <div class="bar"><i style="width:${pct}%;background:${left < 0 ? "var(--orange)" : "var(--pink)"}"></i></div>
    <div class="tiles" style="margin-top:14px">
      <div class="tile"><div class="l">Proteína</div><div class="n">${num(n.prot)}<small>${n.gprot ? "/ " + num(n.gprot) + " g" : "g"}</small></div></div>
      <div class="tile"><div class="l">Carbos</div><div class="n">${num(n.carb)}<small>g</small></div></div>
      <div class="tile"><div class="l">Grasas</div><div class="n">${num(n.fat)}<small>g</small></div></div></div>
    ${burned ? `<div class="note">Garmin: ${num(burned)} kcal gastadas ${today ? "hasta ahora" : "ese día"}.</div>` : ""}
    <a class="btn${n.n ? " soft" : ""}" href="/?home=1">${today ? "＋ Registrar comida" : "Abrir la comida"}</a></div>`;
}

let coachMsgs = [], coachBusy = false;
const COACH_Q = ["¿Qué entreno hoy?", "¿Cómo dormí y por qué?", "¿Qué como hoy para recuperarme?", "¿Estoy sobreentrenando?"];
function coachCard(){
  return `<div class="card coachc"><h2>🧠 Pregúntale a tu coach</h2>
    <div id="coachLog" class="coachlog"></div>
    <div class="qchips" id="qchips">${COACH_Q.map(q => `<button class="qchip" data-q="${esc(q)}">${esc(q)}</button>`).join("")}</div>
    <div class="askbar"><input id="coachIn" placeholder="Pregunta sobre tu entrenamiento, sueño o comida…"><button class="iconbtn" id="coachSend">➤</button></div></div>`;
}
function drawCoach(){
  const log = $("coachLog"); if(!log) return;
  log.innerHTML = coachMsgs.map(m => `<div class="bub ${m.role === "user" ? "u" : "a"}">${esc(m.text)}</div>`).join("") + (coachBusy ? '<div class="note">pensando…</div>' : "");
  log.style.display = coachMsgs.length || coachBusy ? "flex" : "none";
  log.scrollTop = log.scrollHeight;
}
async function askCoach(text){
  text = (text || "").trim(); if(!text || coachBusy) return;
  coachMsgs.push({role:"user", text}); coachBusy = true; drawCoach();
  try{
    const resp = await fetch("/api/coach-ask", {method:"POST", headers: hdr(), signal: AbortSignal.timeout(70000),
      body: JSON.stringify({messages: coachMsgs.map(m => ({role: m.role, text: m.text})), date})});
    const j = await resp.json().catch(() => ({}));
    if(!resp.ok) throw new Error(j.error || ("Error " + resp.status));
    coachMsgs.push({role:"ai", text: j.text || "No tengo respuesta, intenta de nuevo."});
  }catch(e){ coachMsgs.push({role:"ai", text:"⚠️ " + (e.name === "TimeoutError" ? "La IA tardó demasiado, intenta de nuevo." : (e.message || e))}); }
  coachBusy = false; drawCoach();
}
function bindCoach(){
  drawCoach();
  document.querySelectorAll(".qchip").forEach(b => b.onclick = () => askCoach(b.dataset.q));
  const inp = $("coachIn"); if(!inp) return;
  const go = () => { const v = inp.value; inp.value = ""; askCoach(v); };
  $("coachSend").onclick = go;
  inp.addEventListener("keydown", e => { if(e.key === "Enter") go(); });
}

/* ---------- diario de hábitos ---------- */
function journalCard(d){
  const on = (d.journal && d.journal[date]) || {};
  return `<div class="card"><h2>Diario · ${esc(fmtDay(date))}</h2>
    <div class="note" style="margin:-6px 0 12px">Marca lo que hiciste este día. Con el tiempo verás cuánto afecta tu recuperación del día siguiente.</div>
    <div class="tagrow" id="tagrow">${d.tags.map(t => `<button class="tag${on[t.key] ? " on" : ""}" data-k="${esc(t.key)}">${esc(t.label)}</button>`).join("")}</div></div>`;
}
function bindJournal(d){
  document.querySelectorAll("#tagrow .tag").forEach(b => b.onclick = async () => {
    const key = b.dataset.k, on = !b.classList.contains("on");
    b.classList.toggle("on", on);
    try{
      const resp = await fetch("/api/sync", {method:"POST", headers: hdr(), body: JSON.stringify({ops:[{t:"journal", pid:"p1", date, key, on}]})});
      if(!resp.ok) throw new Error();
      d.journal = d.journal || {}; d.journal[date] = d.journal[date] || {};
      if(on) d.journal[date][key] = true; else delete d.journal[date][key];
    }catch(e){ b.classList.toggle("on", !on); }
  });
}

/* ---------- patrones (comida + hábitos → recuperación) ---------- */
function insightsCard(d){
  const ins = d.insights;
  const body = ins.items.length
    ? ins.items.map(i => `<div class="ins ${i.good ? "good" : "bad"}"><span class="ic">${esc(i.icon)}</span><div>${esc(i.text)}<small>${i.n} días analizados</small></div></div>`).join("")
    : `<div class="note">Todavía no hay patrones claros. Para encontrarlos hacen falta ~10 días con comidas registradas (llevas ${ins.pairedDays}) y 3+ días con y sin cada hábito del diario (llevas ${ins.journalDays} días con diario).</div>`;
  return `<div class="card"><h2>Qué afecta tu recuperación</h2>${body}
    <div class="note">Compara lo que haces cada día con tu recuperación, sueño y HRV del día siguiente. Son correlaciones, no pruebas de causa.</div></div>`;
}

/* ---------- rachas, medallas y mapa de calor ---------- */
let heatMetric = "recovery";
function streak(trend, ok){ let n = 0; for(let i = trend.length-1; i >= 0; i--){ if(ok(trend[i])) n++; else break; } return n; }
function achievementsCard(d){
  const t = d.trend;
  const ss = streak(t, x => x.sleepHours != null && x.sleepHours >= 7);
  const st = streak(t, x => x.steps != null && x.stepGoal && x.steps >= x.stepGoal);
  const sr = streak(t, x => x.recovery != null && x.recovery >= 67);
  const week = t.slice(-7);
  const trainDays = new Set((d.activities||[]).filter(a => a.start && a.start.slice(0,10) >= week[0].date).map(a => a.start.slice(0,10))).size;
  const stepDays = week.filter(x => x.steps != null && x.stepGoal && x.steps >= x.stepGoal).length;
  const hrvs = t.map(x => x.hrv).filter(v => v != null), todayHrv = t[t.length-1].hrv;
  const hrvRecord = todayHrv != null && hrvs.length >= 14 && todayHrv >= Math.max(...hrvs);
  const B = [
    ["🌙","Dormilón", ss, 3, `${ss} noches seguidas ≥ 7 h`],
    ["😴","Maratón de sueño", ss, 7, `${ss}/7 noches ≥ 7 h`],
    ["👟","Caminante", st, 3, `${st} días seguidos con meta de pasos`],
    ["🚀","Imparable", st, 7, `${st}/7 días con meta de pasos`],
    ["🟢","Cuerpo listo", sr, 3, `${sr} recuperaciones verdes seguidas`],
    ["💪","Constante", trainDays, 3, `${trainDays}/3 días de entreno esta semana`],
    ["🎯","Semana redonda", stepDays, 5, `${stepDays}/5 días con meta de pasos esta semana`],
    ["🏆","Récord de HRV", hrvRecord ? 1 : 0, 1, "tu HRV más alta en 8 semanas"]
  ];
  const badges = B.map(([ic, nm, v, goal, desc]) => `<div class="badge${v >= goal ? " got" : ""}" title="${esc(desc)}"><div class="bi">${ic}</div><b>${nm}</b><small>${v >= goal ? "¡Logrado!" : Math.min(v, goal) + "/" + goal}</small></div>`).join("");
  return `<div class="card achc"><h2>Logros <b>racha de sueño ${ss} · pasos ${st}</b></h2>
    <div class="badges">${badges}</div>
    <div class="hm-head"><span>Últimas 8 semanas</span><span class="seg">${[["recovery","Recuperación"],["sleepScore","Sueño"],["steps","Pasos"]].map(([k,l]) => `<button class="${heatMetric === k ? "on" : ""}" data-hm="${k}">${l}</button>`).join("")}</span></div>
    <div id="heat"></div></div>`;
}
function drawHeat(d){
  const el = $("heat"); if(!el) return;
  const t = d.trend, k = heatMetric;
  const col = (x) => {
    const v = x[k]; if(v == null) return "rgba(255,255,255,.05)";
    if(k === "recovery") return recColor(v);
    if(k === "sleepScore") return v >= 80 ? "var(--green)" : v >= 60 ? "var(--yellow)" : "var(--red)";
    const g = x.stepGoal || 10000; return v >= g ? "var(--green)" : v >= g*.7 ? "var(--yellow)" : "var(--red)";
  };
  const first = new Date(t[0].date + "T12:00:00");
  const pad = (first.getDay() + 6) % 7; // lunes = 0
  const cells = Array(pad).fill(null).concat(t);
  const weeks = Math.ceil(cells.length / 7);
  let html = '<div class="heat" style="grid-template-columns:repeat(' + weeks + ',1fr)">';
  for(let w = 0; w < weeks; w++) for(let r = 0; r < 7; r++){
    const x = cells[w*7 + r];
    html += x ? `<i style="background:${col(x)};opacity:${x[k] == null ? 1 : .88}" title="${x.date}: ${x[k] == null ? "sin datos" : Math.round(x[k])}"></i>` : "<i style='visibility:hidden'></i>";
  }
  el.innerHTML = html + "</div>";
  document.querySelectorAll("[data-hm]").forEach(b => b.onclick = () => { heatMetric = b.dataset.hm; document.querySelectorAll("[data-hm]").forEach(x => x.classList.toggle("on", x === b)); drawHeat(d); });
}

/* ---------- resumen semanal con IA ---------- */
let weeklyText = null;
function weeklyCard(){
  return `<div class="card weeklyc"><h2>📅 Resumen de la semana</h2>
    <div id="weeklyBody">${weeklyText ? `<div class="weekly">${esc(weeklyText)}</div>` : '<div class="note" style="margin-top:0">Un informe escrito por la IA con lo mejor de la semana, lo que cuidar y un plan para la próxima, comparado con la semana anterior.</div>'}</div>
    <button class="btn" id="btnWeekly">${weeklyText ? "Volver a generar" : "Generar resumen"}</button></div>`;
}
function bindWeekly(){
  const b = $("btnWeekly"); if(!b) return;
  b.onclick = async () => {
    b.disabled = true; b.textContent = "Escribiendo…";
    try{
      const resp = await fetch("/api/weekly?date=" + date + (weeklyText ? "&refresh=1" : ""), {headers: hdr(), signal: AbortSignal.timeout(70000)});
      const j = await resp.json().catch(() => ({}));
      if(!resp.ok) throw new Error(j.error || ("Error " + resp.status));
      weeklyText = j.text;
      $("weeklyBody").innerHTML = `<div class="weekly">${esc(weeklyText)}</div>`;
      b.textContent = "Volver a generar";
    }catch(e){ $("weeklyBody").innerHTML = '<div class="err">⚠️ ' + esc(e.name === "TimeoutError" ? "La IA tardó demasiado, intenta de nuevo." : (e.message || e)) + '</div>'; b.textContent = "Reintentar"; }
    b.disabled = false;
  };
}

/* ---------- clima de hoy ---------- */
let wx = null, wxAt = 0, wxErr = null;
const wxClass = icon => /☀|🌤|🌙/.test(icon) ? "clear" : /🌧|⛈|🌦|🌨/.test(icon) ? "rain" : "cloud";
const uvTxt = v => v >= 11 ? "extremo" : v >= 8 ? "muy alto" : v >= 6 ? "alto" : v >= 3 ? "moderado" : "bajo";
async function loadWeather(){
  if(!(wx && Date.now() - wxAt < 600000)){
    try{
      const r = await fetch("/api/weather", {headers: hdr()});
      if(r.ok){ wx = await r.json(); wxAt = Date.now(); wxErr = null; }
      else wxErr = r.status === 401 ? "Ingresa el PIN en la pantalla de comida y vuelve." : ((await r.json().catch(() => ({}))).error || ("Error " + r.status));
    }catch(e){ wxErr = "Sin conexión."; }
  }
  drawWeather();
}
function drawWeather(){
  const chip = $("wchip"), slot = $("wxslot");
  const show = wx && date === todayS;
  if(chip){ if(show){ chip.textContent = wx.now.icon + " " + Math.round(wx.now.temp) + "°"; chip.style.display = "flex"; } else chip.style.display = "none"; }
  if(!slot) return;
  if(!wx && date === todayS && wxErr){ slot.innerHTML = `<div class="card"><h2>Clima</h2><div class="note" style="margin:0">No se pudo cargar el clima: ${esc(wxErr)}</div></div>`; return; }
  if(!show){ slot.innerHTML = ""; return; }
  const n = wx.now, t = wx.today, b = wx.best;
  const hrs = wx.hours.filter(h => h.h >= wx.nowHour).slice(0, 16);
  slot.innerHTML = `<div class="card wx ${wxClass(n.icon)}"><h2>Clima · ${esc(wx.place)} <b>${esc(n.text)}</b></h2>
    <div class="wx-main"><div class="wx-ic">${n.icon}</div>
      <div><div class="wx-t">${Math.round(n.temp)}°</div><div class="wx-d">Sensación ${Math.round(n.feels)}° · humedad ${n.humidity}%</div></div>
      <div class="wx-hl">↑ ${Math.round(t.max)}° <span>máxima</span>↓ ${Math.round(t.min)}° <span>mínima</span></div></div>
    <div class="hours">${hrs.map(h => `<div><small>${h.h}h</small><span>${h.icon}</span><b>${Math.round(h.temp)}°</b><i>${h.rain >= 20 ? "💧" + h.rain + "%" : ""}</i></div>`).join("")}</div>
    <div class="wxchips"><span>💧 Lluvia ${t.rain}%</span><span>☀️ UV ${num(t.uv,1)} · ${uvTxt(t.uv)}</span><span>💨 ${Math.round(n.wind)} km/h</span>
      <span>🌅 ${esc(t.sunrise)}</span><span>🌇 ${esc(t.sunset)}</span>${wx.aqi != null ? `<span>🌬️ Aire ${esc((wx.aqiLabel||"").toLowerCase())} (${wx.aqi})</span>` : ""}</div>
    ${b ? `<div class="wxbest">🏃 Mejor ventana para entrenar afuera: <b>${b.from}:00–${b.to}:00</b> · ${b.temp}°${b.rain > 30 ? " · posible lluvia" : " · sin lluvia"}${b.uv >= 6 ? " · usa bloqueador" : ""}</div>` : `<div class="wxbest">🏠 Ya pasó la mejor hora para salir hoy: mejor entrena bajo techo.</div>`}</div>`;
}

/* ---------- saludo, resumen rápido y navegación ---------- */
function greetCard(d){
  const hr = new Date().getHours();
  const hello = hr < 6 ? "Buenas noches" : hr < 12 ? "Buenos días" : hr < 20 ? "Buenas tardes" : "Buenas noches";
  const [y,m,dd] = date.split("-").map(Number);
  const long = new Date(y, m-1, dd).toLocaleDateString("es-CL", {weekday:"long", day:"numeric", month:"long"});
  return `<div class="greet"><div><small>${esc(long.charAt(0).toUpperCase() + long.slice(1))}</small><b>${date === todayS ? hello + ", " + WHO_NAME + "." + (d.plan && d.plan.gym ? "<em>" + ({fuerte: "Hoy toca darle.", moderado: "Hoy, con control.", ligero: "Hoy, día técnico.", descanso: "Hoy toca recuperar.", hecho: "Entreno listo ✓"})[d.plan.gym.mode] + "</em>" : "") : "Resumen del día"}</b></div><div class="wchip" id="wchip"></div></div>`;
}
function stripHtml(d){
  const x = d.day, h = d.hrv, b = d.bodyBattery;
  const it = (v, l) => `<div><b>${v}</b><small>${l}</small></div>`;
  return `<div class="strip">${it(h.last != null ? h.last : "—", "HRV ms")}${it(d.heartRate.resting != null ? d.heartRate.resting : "—", "FC reposo")}${it(b.now != null ? b.now : "—", "Battery")}${it(x.steps != null ? (x.steps >= 1000 ? (x.steps/1000).toFixed(1) + "k" : x.steps) : "—", "Pasos")}</div>`;
}

/* ---------- Tu día: entreno + metas de comida, y el aviso de cada mañana ---------- */
function todayRow(d){
  if(date !== todayS) return "";
  const n = d.nutrition, g = d.plan && d.plan.gym;
  const chip = (ic, t, s) => `<div class="tdc"><span>${ic}</span><div><b>${t}</b><small>${s}</small></div></div>`;
  const kLeft = n ? n.goal - n.kcal : null, pLeft = n && n.gprot ? n.gprot - n.prot : null;
  return `<div class="tday"><div class="tdh"><span class="tcap">Tu día</span>${"PushManager" in window ? '<button class="tbell" id="pushBtn">🔔 Aviso diario</button>' : ""}</div><div class="tdrow">
    ${chip(g ? ({push: "💪", pull: "🧗", legs: "🦵"})[g.day] || "🏋️" : "🏃", esc(g ? g.name : d.plan ? d.plan.title : "Moverte"), g ? (g.mode === "hecho" ? "entreno listo ✓" : "día " + esc(g.mode)) : "según cómo amaneciste")}
    ${n ? chip("🍽️", num(Math.abs(kLeft)) + " kcal", kLeft >= 0 ? "por comer de " + num(n.goal) : "sobre la meta") : ""}
    ${pLeft != null ? chip("🥩", (pLeft > 0 ? pLeft : 0) + " g", pLeft > 0 ? "proteína por sumar" : "proteína lista ✓") : ""}</div></div>`;
}
const b64key = s => { const p = "=".repeat((4 - s.length % 4) % 4), r = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(r, c => c.charCodeAt(0)); };
async function pushSub(){
  const reg = await navigator.serviceWorker.register("/sw.js");
  await navigator.serviceWorker.ready;
  return {reg, sub: await reg.pushManager.getSubscription()};
}
async function bindPush(){
  const b = $("pushBtn"); if(!b) return;
  try{
    const {sub} = await pushSub();
    const at = localStorage.getItem("nt_push_at");
    if(sub && at){ b.textContent = "🔔 " + at; b.classList.add("on"); }
  }catch(e){}
  b.onclick = async () => {
    try{
      const {reg, sub} = await pushSub();
      if(sub && localStorage.getItem("nt_push_at")){
        const act = prompt("Aviso de la mañana activo a las " + localStorage.getItem("nt_push_at") + ".\nEscribe una hora nueva (HH:MM), «probar» para recibir uno ahora, o «no» para desactivarlo.", "probar");
        if(act == null) return;
        if(/^no$/i.test(act.trim())){
          await fetch("/api/push/unsubscribe", {method: "POST", headers: hdr(), body: JSON.stringify({sub})});
          await sub.unsubscribe(); localStorage.removeItem("nt_push_at"); b.textContent = "🔔 Aviso diario"; b.classList.remove("on"); return;
        }
        if(/^probar$/i.test(act.trim())){ await fetch("/api/push/test", {method: "POST", headers: hdr(), body: JSON.stringify({sub})}); return; }
        if(!/^\d{1,2}:\d{2}$/.test(act.trim())) return alert("Usa el formato HH:MM, por ejemplo 07:30.");
        await fetch("/api/push/subscribe", {method: "POST", headers: hdr(), body: JSON.stringify({sub, hour: act.trim()})});
        localStorage.setItem("nt_push_at", act.trim()); b.textContent = "🔔 " + act.trim(); return;
      }
      const hour = prompt("¿A qué hora quieres el resumen de la mañana? (recuperación, sueño, el entreno del día y tus metas de comida)", "07:30");
      if(hour == null) return;
      if(!/^\d{1,2}:\d{2}$/.test(hour.trim())) return alert("Usa el formato HH:MM, por ejemplo 07:30.");
      if(await Notification.requestPermission() !== "granted") return alert("Sin permiso de notificaciones no puedo avisarte. En iPhone, primero agrega ATLAS a la pantalla de inicio.");
      const k = await (await fetch("/api/push/key", {headers: hdr()})).json();
      const s = sub || await reg.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: b64key(k.key)});
      const r = await fetch("/api/push/subscribe", {method: "POST", headers: hdr(), body: JSON.stringify({sub: s.toJSON(), hour: hour.trim()})});
      if(!r.ok) throw new Error((await r.json()).error || "No se pudo activar.");
      localStorage.setItem("nt_push_at", hour.trim()); b.textContent = "🔔 " + hour.trim(); b.classList.add("on");
      fetch("/api/push/test", {method: "POST", headers: hdr(), body: JSON.stringify({sub: s.toJSON()})});
    }catch(e){ alert("No pude activar el aviso: " + (e.message || e)); }
  };
}
const SECS = [["s-hoy","☀️","Hoy"],["s-cuerpo","❤️","Cuerpo"],["s-habitos","🧠","Hábitos"],["s-tend","📈","Tendencias"],["s-entreno","🏋️","Entrenos"]];
const sec = (id, ic, nm) => `<div class="sec" id="${id}"><span>${ic}</span>${nm}<i></i></div>`;
function buildNav(){
  $("nav").innerHTML = SECS.map(([id,ic,nm], i) => `<button data-s="${id}" class="${i === 0 ? "on" : ""}">${ic} ${nm}</button>`).join("");
  $("nav").querySelectorAll("button").forEach(b => b.onclick = () => { const el = $(b.dataset.s); if(el) el.scrollIntoView({behavior:"smooth", block:"start"}); });
}
let spyBound = false;
function bindSpy(){
  if(spyBound) return; spyBound = true;
  window.addEventListener("scroll", () => {
    let cur = SECS[0][0];
    SECS.forEach(([id]) => { const el = $(id); if(el && el.getBoundingClientRect().top < 160) cur = id; });
    document.querySelectorAll("#nav button").forEach(b => {
      const on = b.dataset.s === cur;
      if(on && !b.classList.contains("on")) b.scrollIntoView({inline:"center", block:"nearest", behavior:"smooth"});
      b.classList.toggle("on", on);
    });
  }, {passive:true});
}

const H_IC = [[/^Recuperación/, "🔋", "rgba(34,197,94,.18)"], [/^Sueño/, "😴", "rgba(99,102,241,.2)"], [/^HRV/, "💓", "rgba(94,234,212,.15)"], [/^Body Battery/, "⚡", "rgba(251,191,36,.16)"],
  [/^Frecuencia/, "❤️", "rgba(244,63,94,.16)"], [/^Actividad/, "👟", "rgba(167,139,250,.18)"], [/^Diario/, "📓", "rgba(94,234,212,.15)"], [/^Qué afecta/, "🧪", "rgba(94,234,212,.15)"],
  [/^Tendencia/, "📈", "rgba(96,165,250,.16)"], [/^Informe/, "📊", "rgba(167,139,250,.18)"], [/^(Rachas|Logros|Medallas)/, "🏅", "rgba(251,191,36,.16)"], [/^Resumen/, "🗓️", "rgba(167,139,250,.18)"], [/^(Entrenamientos|Actividades)/, "🏋️", "rgba(244,63,94,.16)"],
  [/^Comida/, "🍽️", "rgba(94,234,212,.15)"], [/^(Clima|Tiempo)/, "☀️", "rgba(251,191,36,.16)"], [/^Calendario|^Mapa/, "🗓️", "rgba(34,197,94,.16)"]];

/* ---------- progreso de fuerza (kilos de las rutinas enviadas al reloj) ---------- */
let strength = null, strengthSel = null, strengthAt = 0;
async function loadStrength(){
  if(strength && Date.now() - strengthAt < 10 * 60e3){ drawStrength(); return; }
  try{
    const r = await fetch("/api/strength", {headers: hdr()});
    if(!r.ok) return;
    strength = await r.json(); strengthAt = Date.now(); drawStrength();
  }catch(e){}
}
function drawStrength(){
  const box = $("strengthBox"); if(!box || !strength) return;
  const L = strength.lifts || [];
  if(!L.length){ box.innerHTML = ""; return; }
  const main = ["banca", "remo_barra", "sentadilla", "peso_muerto", "militar", "dominadas"];
  const opts = L.slice().sort((a, b) => (a.src === b.src ? 0 : a.src === "real" ? -1 : 1) || (main.indexOf(a.id) + 1 || 99) - (main.indexOf(b.id) + 1 || 99)).slice(0, 10);
  if(!strengthSel || !opts.some(o => o.id === strengthSel)) strengthSel = opts[0].id;
  const s = opts.find(o => o.id === strengthSel), p = s.pts, last = p[p.length - 1], first = p[0], diff = last[1] - first[1];
  const W = 600, H = 110, lo = Math.min(...p.map(x => x[1])), hi = Math.max(...p.map(x => x[1])), sp = (hi - lo) || 1;
  const X = i => p.length === 1 ? W / 2 : 12 + i / (p.length - 1) * (W - 24), Y = v => 14 + (1 - (v - lo) / sp) * (H - 28);
  const pl = p.map((x, i) => X(i).toFixed(1) + "," + Y(x[1]).toFixed(1)).join(" ");
  const wk = Math.max(1, Math.round((new Date(last[0]) - new Date(first[0])) / 6048e5));
  box.innerHTML = `<div class="card"><h2><span class="hic" style="--hb:rgba(244,63,94,.16)">🏋️</span>Progreso de fuerza</h2>
    <div class="stseg">${opts.map(o => `<button data-st="${esc(o.id)}" class="${o.id === strengthSel ? "on" : ""}">${esc(o.label)}</button>`).join("")}</div>
    <div class="stbig"><b>${String(last[1]).replace(".", ",")} kg${last[2] ? `<small style="font-size:15px;color:#9aa6bd"> × ${last[2]}</small>` : ""}</b>${s.isPR ? '<span class="stpr">🏆 Récord</span>' : ""}${p.length > 1 ? `<span style="color:${diff > 0 ? "#4ade80" : diff < 0 ? "#f87171" : "#9aa6bd"}">${diff > 0 ? "+" : ""}${String(diff).replace(".", ",")} kg en ${wk} ${wk === 1 ? "semana" : "semanas"}</span>` : '<span style="color:#9aa6bd">primera sesión registrada</span>'}</div>
    <svg class="stsvg" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none"><path d="M0 ${H/3}H${W}M0 ${2*H/3}H${W}" stroke="rgba(255,255,255,.06)"/>
      <polyline points="${pl}" fill="none" stroke="#fb7185" stroke-width="2.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg>
    ${s.next ? `<div class="stnext"><span>🎯</span><div><b>Próxima: ${String(s.next.kg).replace(".", ",")} kg × ${s.next.reps}</b><small>${esc(s.next.why)}</small></div></div>` : ""}
    ${s.pr && !s.isPR ? `<div class="note" style="margin-top:8px">🏆 Récord: ${String(s.pr.kg).replace(".", ",")} kg${s.pr.reps ? " × " + s.pr.reps : ""} (${short(s.pr.date)}) · 1RM estimado ${String(s.pr.e1rm).replace(".", ",")} kg</div>` : ""}
    <div class="note" style="margin-top:6px">${p.length} ${p.length === 1 ? "sesión" : "sesiones"} · ${short(first[0])} → ${short(last[0])} · ${s.src === "real" ? "series que hiciste, leídas de Garmin" : "kilos de las rutinas que enviaste al reloj"}</div></div>`;
  box.querySelectorAll("[data-st]").forEach(b => b.onclick = () => { strengthSel = b.dataset.st; drawStrength(); });
}

function setDateBar(){
  $("dateLbl").textContent = fmtDay(date);
  $("dateLbl").classList.toggle("past", date !== todayS);
  $("next").style.visibility = date >= todayS ? "hidden" : "visible";
}
/* quiet = refresco en segundo plano: sin animaciones de entrada y conservando
 * lo que el usuario tenía a medias (pregunta al coach, entrenos abiertos, scroll) */
let quiet = false;
function render(isQuiet){
  quiet = !!isQuiet;
  setDateBar();
  const d = data;
  const r = d.recovery.score, s = d.sleep;
  const keep = quiet ? {
    y: window.scrollY, ask: $("coachIn") ? $("coachIn").value : "", focus: document.activeElement === $("coachIn"),
    open: Array.from(document.querySelectorAll(".act.open")).map(a => a.dataset.i)
  } : null;
  $("root").classList.toggle("quiet", quiet);
  $("root").innerHTML = `
    <div id="s-hoy" style="scroll-margin-top:120px"></div>
    <div class="card hero" style="--tint:${r == null ? "rgba(94,234,212,.16)" : r >= 67 ? "rgba(74,222,128,.2)" : r >= 34 ? "rgba(252,211,77,.18)" : "rgba(248,113,113,.2)"}">${greetCard(d)}<div class="rings">
      ${ring(r, 100, recColor(r), r == null ? "—" : r, "%", "Recuperación")}
      ${ring(s && s.score, 100, "var(--sleep)", s && s.score != null ? s.score : "—", s ? hm(s.seconds) : "", "Sueño")}
      ${ring(d.strain, 21, "var(--strain)", num(d.strain,1), "de 21", "Esfuerzo")}
    </div>${stripHtml(d)}${todayRow(d)}<div class="verdict">${verdict(d)}</div></div>
    ${planCard(d)}${alertsCard(d)}<div id="wxslot"></div>${trainerCard()}${foodCard(d)}${coachCard()}
    ${sec("s-cuerpo","❤️","Cuerpo")}${recoveryCard(d)}${sleepCard(d)}${hrvCard(d)}${bodyBatteryCard(d)}${hrCard(d)}${dayCard(d)}
    ${sec("s-habitos","🧠","Hábitos y logros")}${journalCard(d)}${insightsCard(d)}${achievementsCard(d)}${weeklyCard()}
    ${sec("s-tend","📈","Tendencias")}${reportCard(d)}<div id="strengthBox"></div>${trendCard(d)}
    ${sec("s-entreno","🏋️","Entrenamientos")}<div id="golfBox"></div>${actCard(d)}
    <div class="note foot" style="text-align:center">Datos de Garmin Connect · el esfuerzo y la recuperación son estimaciones propias</div>`;
  document.querySelectorAll(".act").forEach(a => a.onclick = e => { if(!e.target.closest(".mus")) a.classList.toggle("open"); });
  document.querySelectorAll("#root .card > h2").forEach(h => {
    const t = h.textContent, m = H_IC.find(([re]) => re.test(t));
    if(m && !h.querySelector(".hic")) h.insertAdjacentHTML("afterbegin", `<span class="hic" style="--hb:${m[2]}">${m[1]}</span>`);
  });
  loadStrength(); loadGolf();
  bindCoach(); bindJournal(d); drawHeat(d); bindWeekly(); drawWeather(); bindSpy(); bindRpe(); bindTrainer(); bindPush();
  if(keep){
    const inp = $("coachIn");
    if(inp){ inp.value = keep.ask; if(keep.focus) inp.focus(); }
    keep.open.forEach(i => { const a = document.querySelector('.act[data-i="' + i + '"]'); if(a) a.classList.add("open"); });
    window.scrollTo(0, keep.y);
  }else{
    // los anillos se llenan con animación al aparecer
    requestAnimationFrame(() => requestAnimationFrame(() => document.querySelectorAll(".ringbox .prog").forEach(c => c.setAttribute("stroke-dashoffset", c.dataset.off))));
  }
}

/* ---------- conectar el Garmin de otra persona (Jaime) ---------- */
function setupHtml(){
  return `<div class="card setupc"><h2>Conectar el Garmin de ${esc(WHO_NAME)}</h2>
    <p>Para ver tus datos (sueño, recuperación, actividades, golf) y mandar rutinas y senderos al reloj, ATLAS necesita dos permisos de tu cuenta de Garmin. Se pegan <b>una sola vez</b> y quedan guardados en el servidor (no se muestran de nuevo).</p>
    <div class="stp"><b>1</b><div><h3>Clave para ver tus datos</h3>
      <ol><li>En el computador, entra a <b>connect.garmin.com</b> con tu cuenta.</li><li>Abre tu foto → <b>Configuración</b> → <b>Clave API personal</b> (Personal API key) → <b>Generar</b>.</li><li>Cópiala y pégala aquí:</li></ol>
      <input class="trin" id="gkIn" placeholder="Pega aquí la clave API personal" autocomplete="off" spellcheck="false">
      <button class="btn" id="gkSave">Guardar clave</button></div></div>
    <div class="stp"><b>2</b><div><h3>Permiso para enviar al reloj</h3>
      <p>En un PC con Python, junto a Nico: <code>pip install garth</code> y luego <code>python tools/garmin_token.py</code>. Pide tu correo, contraseña y el código de verificación de Garmin (no se guardan ni se mandan a ATLAS). Pega el texto que muestra al final:</p>
      <textarea class="trin" id="gtIn" rows="3" placeholder='{"oauth_token": "…", "oauth_token_secret": "…"}' style="font-size:12px"></textarea>
      <button class="btn" id="gtSave">Guardar permiso</button></div></div>
    <div id="gkMsg"></div>
    <div class="note">Mientras tanto ya puedes usar el <b>Entrenador</b> (Mis rutinas y Senderos): el envío al reloj funciona apenas pegues el paso 2.</div>
    <button class="btn soft" id="gkTrainer">🏋️ Abrir el Entrenador</button></div>`;
}
function bindSetup(){
  const say = (ok, t) => { $("gkMsg").innerHTML = `<div class="${ok ? "trok" : "trerr"}">${t}</div>`; };
  const send = async op => {
    const r = await fetch("/api/sync", {method: "POST", headers: hdr(), body: JSON.stringify({ops: [op]})});
    if(r.status === 401) throw new Error("Necesitas el PIN: ábrelo primero desde la pantalla de comida.");
    if(!r.ok) throw new Error("Error " + r.status);
  };
  $("gkSave").onclick = async () => {
    const k = $("gkIn").value.trim();
    if(k.length < 20) return say(false, "Esa clave parece incompleta: cópiala entera desde Garmin Connect.");
    try{ await send({t: "gkey", pid: WHO, key: k}); say(true, "Clave guardada ✓ Cargando tus datos…"); setTimeout(() => load(), 600); }
    catch(e){ say(false, "⚠️ " + esc(e.message)); }
  };
  $("gtSave").onclick = async () => {
    const v = $("gtIn").value.trim();
    try{ let j = JSON.parse(v.startsWith("{") ? v : atob(v)); if(j.oauth1) j = j.oauth1; if(!j.oauth_token || !j.oauth_token_secret) throw 0; }
    catch(e){ return say(false, "Ese texto no parece el permiso: debe traer oauth_token y oauth_token_secret."); }
    try{ await send({t: "gtoken", pid: WHO, token: v}); $("gtIn").value = ""; say(true, "Permiso guardado ✓ Ya puedes enviar rutinas y senderos al reloj."); }
    catch(e){ say(false, "⚠️ " + esc(e.message)); }
  };
  $("gkTrainer").onclick = () => trOpen();
}

/* ---------- golf ---------- */
let golfData = null, golfAt = 0;
async function loadGolf(){
  if(!(golfData && Date.now() - golfAt < 15 * 60e3)){
    try{ const r = await fetch("/api/golf", {headers: hdr()}); if(r.ok){ golfData = await r.json(); golfAt = Date.now(); } }catch(e){}
  }
  drawGolf();
}
function drawGolf(){
  const box = $("golfBox"); if(!box || !golfData) return;
  const C = golfData.cards || [], R = golfData.rounds || [];
  if(!C.length && !R.length){ box.innerHTML = WHO === "p1" ? "" : `<div class="card golfc"><h2>⛳ Golf</h2><div class="note" style="margin:0">Cuando juegues con el reloj (actividad Golf) aquí verás tus rondas${golfData.note ? ". " + esc(golfData.note) : "."}</div></div>`; return; }
  const last = C[0], best = C.length ? C.reduce((a, b) => (b.holes === a.holes && b.strokes < a.strokes) ? b : a, C[0]) : null;
  const avg18 = (() => { const L = C.filter(c => (c.holes || 18) >= 18).slice(0, 5); return L.length ? Math.round(L.reduce((s, c) => s + c.strokes, 0) / L.length * 10) / 10 : null; })();
  const vs = c => c.par ? (c.strokes - c.par > 0 ? "+" : "") + (c.strokes - c.par) : "";
  box.innerHTML = `<div class="card golfc"><h2>⛳ Golf <b>${C.length || R.length} rondas</b></h2>
    ${last ? `<div class="gtop"><div><span class="tcap">Última ronda</span><b>${last.strokes}<small> golpes ${vs(last)}</small></b><small>${esc(last.course)} · ${short(last.date)}${last.holes && last.holes < 18 ? " · " + last.holes + " hoyos" : ""}</small></div>
      ${avg18 != null ? `<div><span class="tcap">Promedio 18 hoyos</span><b>${String(avg18).replace(".", ",")}</b><small>últimas 5 rondas</small></div>` : ""}
      ${best && best !== last ? `<div><span class="tcap">Mejor</span><b>${best.strokes}</b><small>${esc(best.course)}</small></div>` : ""}</div>` : ""}
    ${C.length > 1 ? `<div class="glist">${C.slice(0, 8).map(c => `<div><span>${short(c.date)}</span><span>${esc(c.course)}</span><b>${c.strokes}${c.par ? ` <small>${vs(c)}</small>` : ""}</b>${c.putts != null ? `<small>${c.putts} putts</small>` : "<small></small>"}</div>`).join("")}</div>` : ""}
    ${!C.length && R.length ? `<div class="glist">${R.slice(0, 8).map(r => `<div><span>${short(r.date)}</span><span>${esc(r.name || "Golf")}</span><b>${r.km != null ? String(r.km).replace(".", ",") + " km" : ""}</b><small>${r.min ? Math.floor(r.min / 60) + "h " + String(r.min % 60).padStart(2, "0") + "m" : ""}${r.steps ? " · " + num(r.steps) + " pasos" : ""}</small></div>`).join("")}</div>` : ""}
    ${golfData.note ? `<div class="note" style="margin-top:8px">${esc(golfData.note)}</div>` : ""}</div>`;
}

/* Copia local del último panel de hoy: al abrir la app se muestra al instante
 * (Garmin + el servidor dormido pueden tardar varios segundos) y se refresca por detrás. */
const CK = "nt_garmin_cache" + (WHO === "p1" ? "" : "_" + WHO);
function readCache(dt){ try{ const c = JSON.parse(localStorage.getItem(CK)); return c && c.date === dt && c.data ? c : null; }catch(e){ return null; } }
function writeCache(dt, j){ try{ localStorage.setItem(CK, JSON.stringify({date: dt, t: Date.now(), data: j})); }catch(e){} }
function stamp(t, stale){ $("who").textContent = "Panel Garmin · " + (stale ? "datos de las " : "actualizado ") + clock(t); }

let shownDate = null, loadedAt = 0, lastTxt = "";
/* silent = refrescar sin borrar lo que ya está en pantalla */
async function load(silent){
  const my = ++seq;
  silent = !!silent && shownDate === date;
  setDateBar();
  if(!silent){
    weeklyText = null; lastTxt = ""; shownDate = null;
    const c = readCache(date);
    if(c){ data = c.data; shownDate = date; render(); stamp(c.t, true); }
    else{ $("who").textContent = "Panel Garmin"; $("root").innerHTML = '<div class="skel"><div class="card"><i style="width:55%"></i><b></b><i></i><i style="width:70%"></i></div><div class="card"><i style="width:40%"></i><i></i><i style="width:85%"></i></div><div class="card"><i style="width:35%"></i><i></i></div><div class="note" style="text-align:center">Trayendo tus datos de Garmin…</div></div>'; }
  }
  $("btnReload").classList.add("spin");
  try{
    const resp = await fetch("/api/garmin?date=" + date, {headers: hdr()});
    if(my !== seq) return;
    if(resp.status === 401) throw new Error("Necesitas el PIN de acceso: ábrelo primero desde la pantalla de comida y vuelve.");
    const j = await resp.json().catch(() => ({}));
    if(my !== seq) return;
    if(!resp.ok && j.code === "NOKEY"){ $("root").innerHTML = setupHtml(); bindSetup(); return; }
    if(!resp.ok) throw new Error(j.error || ("Error " + resp.status));
    const txt = JSON.stringify(j), had = shownDate === date;
    if(date === todayS) writeCache(date, j);
    if(!had || txt !== lastTxt){ data = j; render(had); }
    lastTxt = txt; shownDate = date; loadedAt = Date.now();
    stamp(loadedAt, false);
  }catch(e){
    if(my !== seq) return;
    // con datos en pantalla, un fallo de red no los borra: solo queda la hora de la copia
    if(shownDate !== date) $("root").innerHTML = '<div class="err">⚠️ ' + esc(e.message || e) + '</div><div class="state"><a class="iconbtn" style="width:auto;padding:0 18px;display:inline-flex" href="/?home=1">Volver</a></div>';
  }finally{
    if(my === seq) $("btnReload").classList.remove("spin");
  }
}
