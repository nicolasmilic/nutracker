"use strict";
/* ================= Entrenador: rutina PPL → reloj, y senderos → reloj =================
 * Vive en una hoja aparte (#trov) fuera de #root: los refrescos del panel no borran
 * lo que se está editando. La rutina del día se guarda en localStorage. */
const TR_DAYS = WHO === "p1"
  ? [["push","💪","Push"],["pull","🧗","Pull"],["legs","🦵","Pierna"],["custom","✍️","Libre"],["trail","🥾","Sendero"]]
  : [["mine","📋","Mis rutinas"],["custom","✍️","Libre"],["trail","🥾","Sendero"]];
const TRK = "nt_trainer" + (WHO === "p1" ? "" : "_" + WHO);
const tr = { tab: TR_DAYS[0][0], plans: {}, catalog: null, ped: "", busy: false, sending: false, msg: null, write: null, trail: { q: "", res: null, det: null, busy: false } };
try{
  const sv = JSON.parse(localStorage.getItem(TRK) || "null");
  if(sv){ tr.catalog = sv.catalog || null; tr.me = sv.me || null; if(sv.date === todayS) tr.plans = sv.plans || {}; }
}catch(e){}
let trMeT = null;
function trMeSave(){
  clearTimeout(trMeT);
  trMeT = setTimeout(() => fetch("/api/sync", {method: "POST", headers: hdr(), body: JSON.stringify({ops: [{t: "trainer", pid: WHO, me: tr.me}]})}).catch(() => {}), 700);
}
const trSave = () => { try{ localStorage.setItem(TRK, JSON.stringify({date: todayS, plans: tr.plans, catalog: tr.catalog, me: tr.me})); }catch(e){} };
const trHav = (a, b) => { const R = 6371000, t = x => x*Math.PI/180, dl = t(b[0]-a[0]), dn = t(b[1]-a[1]);
  const h = Math.sin(dl/2)**2 + Math.cos(t(a[0]))*Math.cos(t(b[0]))*Math.sin(dn/2)**2; return 2*R*Math.asin(Math.sqrt(h)); };
const trErr = e => e && e.name === "TimeoutError" ? "Tardó demasiado; inténtalo de nuevo." : (e && e.message) || String(e);

function trainerCard(){
  return `<div class="card trc"><h2>Entrenador <small style="text-transform:none;letter-spacing:0;font-weight:600">rutina o sendero → reloj</small></h2>
    <div class="tbtns">${TR_DAYS.map(([k,ic,nm]) => `<button data-tr="${k}"><span>${ic}</span>${nm}</button>`).join("")}</div></div>`;
}
function bindTrainer(){ document.querySelectorAll("[data-tr]").forEach(b => b.onclick = () => trOpen(b.dataset.tr)); }

function trOpen(tab){
  tr.tab = tab || tr.tab; tr.msg = null;
  $("trov").classList.add("on"); document.body.style.overflow = "hidden";
  trRender(); trStatus();
}
function trHide(){ $("trov").classList.remove("on"); document.body.style.overflow = ""; }
$("trClose").onclick = trHide;
$("trov").addEventListener("click", e => { if(e.target === $("trov")) trHide(); });
document.addEventListener("keydown", e => { if(e.key === "Escape" && $("trov").classList.contains("on")) trHide(); });

async function trFetch(url, opts, ms){
  const r = await fetch(url, Object.assign({headers: hdr(), signal: AbortSignal.timeout(ms || 90000)}, opts || {}));
  const j = await r.json().catch(() => ({}));
  if(r.status === 401 && j.pin) throw new Error("Necesitas el PIN: ábrelo primero desde la pantalla de comida.");
  if(!r.ok) throw Object.assign(new Error(j.error || ("Error " + r.status)), {code: j.code});
  return j;
}
const trMsgHtml = () => tr.msg ? `<div class="${tr.msg.ok ? "trok" : "trerr"}">${tr.msg.html}</div>` : "";

function trRender(){
  $("trTabs").innerHTML = TR_DAYS.map(([k,ic,nm]) => `<button data-k="${k}" class="${k === tr.tab ? "on" : ""}">${ic} ${nm}</button>`).join("");
  $("trTabs").querySelectorAll("button").forEach(b => b.onclick = () => { if(tr.busy || tr.sending) return; tr.tab = b.dataset.k; tr.msg = null; trRender(); });
  if(tr.tab === "trail"){ $("trBody").innerHTML = trTrailHtml(); trBindTrail(); trMapInit(); }
  else if(tr.tab === "mine"){ $("trBody").innerHTML = trMineHtml(); trBindMine(); }
  else{ $("trBody").innerHTML = trGymHtml(); trBindGym(); }
}

/* ---------- gimnasio ---------- */
const trSummary = p => {
  const mins = Math.round(p.ejercicios.reduce((s,e) => s + e.series*(40 + e.descanso), 0) / 60);
  return `${p.ejercicios.length} ejercicios · ${p.ejercicios.reduce((s,e) => s + e.series, 0)} series · ~${mins} min`;
};
function trGymHtml(){
  const p = tr.plans[tr.tab], nm = TR_DAYS.find(x => x[0] === tr.tab)[2];
  const cu = tr.tab === "custom", ped = (tr.peds || {})[tr.tab] || "";
  const me = tr.me || {bw: 75, lifts: {banca: 80, remo_barra: 60, sentadilla: 80}}, L = me.lifts || {};
  const mi = (k, l, v) => `<label>${l}<input type="number" inputmode="decimal" data-me="${k}" value="${v != null ? v : ""}"></label>`;
  let h = `<details class="mepes"><summary>⚖️ Mis pesos: ${me.bw} kg · banca ${L.banca || "—"} · remo ${L.remo_barra || "—"} · sentadilla ${L.sentadilla || "—"}</summary>
    <div class="note" style="margin:6px 0 0">Tu peso corporal y tus pesos de trabajo actuales: con ellos se calculan los kilos de referencia de cada ejercicio.</div>
    <div class="exr" style="margin-top:8px"><div class="nums">${mi("bw", "Peso kg", me.bw)}${mi("banca", "Banca", L.banca)}${mi("remo_barra", "Remo barra", L.remo_barra)}${mi("sentadilla", "Sentadilla", L.sentadilla)}</div></div></details>`;
  h += cu
    ? `<div class="note" style="margin:0 0 8px">Cuéntale a la IA qué quieres entrenar hoy y te arma la sesión con los mismos principios (volumen, cercanía al fallo, descansos) y tus últimos kilos.</div>
      <textarea class="trin" id="trPed" rows="3" placeholder="Ej: brazos y abdomen, 45 min · full body con mancuernas en casa · espalda y hombro posterior">${esc(ped)}</textarea>`
    : `<input class="trin" id="trPed" placeholder="¿Algo para hoy? (ej: tengo 45 min, me molesta el hombro)" value="${esc(ped)}">`;
  h += `<button class="btn" id="trGen" ${tr.busy ? "disabled" : ""}>${tr.busy ? (cu ? "Armando tu sesión…" : "Armando tu " + nm + "…") : p ? "↻ Volver a armar" : cu ? "✨ Armar mi sesión" : "✨ Armar rutina de " + nm}</button>`;
  if(p){
    if(p.nota || p.why) h += `<div class="trwhy">${p.ai ? "🤖 " : ""}${esc(p.nota || "")}${p.why ? (p.nota ? "<br>" : "") + "<i>" + esc(p.why) + "</i>" : ""}</div>`;
    h += `<input class="trin" id="trTit" style="margin-top:10px;font-weight:700" value="${esc(p.titulo)}" aria-label="Nombre de la rutina">`;
    h += p.ejercicios.map(trExRow).join("");
    h += `<button class="ghost" id="trAdd">+ Añadir ejercicio</button><div class="note" id="trSum">${trSummary(p)}</div>`;
    h += `<button class="btn" id="trSend" ${tr.sending ? "disabled" : ""}>${tr.sending ? "Enviando al reloj…" : p.sent ? "⌚ Enviar de nuevo" : "⌚ Enviar al reloj (hoy)"}</button>`;
  }
  return h + trMsgHtml();
}
function trExRow(e, i){
  const cat = tr.catalog || [];
  const opts = [["push","Push"],["pull","Pull"],["legs","Pierna"],["core","Core"]].map(([g,gn]) =>
    `<optgroup label="${gn}">${cat.filter(c => c.group === g).map(c => `<option value="${c.id}"${c.id === e.id ? " selected" : ""}>${esc(c.label)}</option>`).join("")}</optgroup>`).join("");
  const f = (k, l, step) => `<div><label>${l}<input type="number" inputmode="decimal" min="0" step="${step || 1}" data-i="${i}" data-f="${k}" value="${e[k]}"${k === "kg" && e.ref ? ' class="ref"' : ""}></label></div>`;
  return `<div class="exr"><div class="top1"><span class="exn">${i + 1}</span><select data-i="${i}" data-f="id" aria-label="Ejercicio">${opts}</select>
    <button class="mini" data-mv="${i}" data-d="-1" aria-label="Subir">↑</button><button class="mini" data-mv="${i}" data-d="1" aria-label="Bajar">↓</button><button class="mini" data-rm="${i}" aria-label="Quitar">✕</button></div>
    <div class="nums">${f("series","Series")}${f("reps","Reps")}${f("kg", e.ref ? "Kg ref." : "Kg", 0.5)}${f("descanso","Desc. s",15)}</div>
    ${e.nota ? `<div class="tip">💡 ${esc(e.nota)}</div>` : ""}</div>`;
}
function trBindGym(){
  const p = tr.plans[tr.tab];
  $("trBody").querySelectorAll("[data-me]").forEach(el => el.oninput = () => {
    tr.me = tr.me || {bw: 75, lifts: {banca: 80, remo_barra: 60, sentadilla: 80}};
    const v = Number(el.value) || null, k = el.dataset.me;
    if(k === "bw") tr.me.bw = v; else { tr.me.lifts = tr.me.lifts || {}; tr.me.lifts[k] = v; }
    trSave(); trMeSave();
  });
  if($("trPed")) $("trPed").oninput = e => { tr.peds = tr.peds || {}; tr.peds[tr.tab] = e.target.value; };
  if($("trGen")) $("trGen").onclick = trGenerate;
  if(!p) return;
  $("trTit").oninput = e => { p.titulo = e.target.value; trSave(); };
  $("trBody").querySelectorAll("[data-f]").forEach(el => {
    const e = p.ejercicios[+el.dataset.i], f = el.dataset.f;
    if(f === "id") el.onchange = () => { e.id = el.value; e.nota = ""; trSave(); trRender(); };
    else el.oninput = () => { e[f] = Math.max(0, Number(el.value) || 0); if(f === "kg") e.ref = false; trSave(); $("trSum").textContent = trSummary(p); };
  });
  $("trBody").querySelectorAll("[data-mv]").forEach(b => b.onclick = () => {
    const i = +b.dataset.mv, j = i + (+b.dataset.d), L = p.ejercicios;
    if(j < 0 || j >= L.length) return;
    [L[i], L[j]] = [L[j], L[i]]; trSave(); trRender();
  });
  $("trBody").querySelectorAll("[data-rm]").forEach(b => b.onclick = () => { p.ejercicios.splice(+b.dataset.rm, 1); trSave(); trRender(); });
  $("trAdd").onclick = () => {
    const used = new Set(p.ejercicios.map(e => e.id));
    const grp = tr.tab === "custom" || tr.tab === "mine" ? ((tr.catalog || []).find(c => c.id === (p.ejercicios[p.ejercicios.length - 1] || {}).id) || {}).group : tr.tab;
    const c = (tr.catalog || []).find(c => c.group === grp && !used.has(c.id)) || (tr.catalog || [])[0];
    if(!c) return;
    p.ejercicios.push({id: c.id, series: 3, reps: 10, kg: 0, descanso: 90, nota: ""}); trSave(); trRender();
  };
  if($("trSend")) $("trSend").onclick = trSend;
}
async function trGenerate(){
  if(tr.tab === "custom" && !((tr.peds || {}).custom || "").trim()){ tr.msg = {ok: false, html: "Escribe qué quieres entrenar hoy."}; trRender(); return $("trPed").focus(); }
  tr.busy = true; tr.msg = null; trRender();
  const tab = tr.tab;
  try{
    const j = await trFetch("/api/workout/plan", {method:"POST", body: JSON.stringify({day: tab, pedido: (tr.peds || {})[tab] || "", date: todayS})}, 90000);
    tr.catalog = j.catalog;
    if(j.me) tr.me = j.me;
    if(j.hasGarminWrite != null){ tr.write = j.hasGarminWrite; trConRender(); }
    tr.plans[tab] = Object.assign(j.plan, {ai: j.ai, why: j.why});
    trSave();
  }catch(e){ tr.msg = {ok: false, html: "⚠️ " + esc(trErr(e))}; }
  tr.busy = false;
  if(tr.tab === tab) trRender();
}
const trNeedsCon = e => {
  if(e.code !== "NOTOKEN" && e.code !== "BADTOKEN") return "";
  $("trCon").open = true; tr.write = false; trConRender();
  return "<br>Conéctalo en «Conexión con el reloj», abajo.";
};
async function trSend(){
  const p = tr.plans[tr.tab];
  if(!p.ejercicios.length) return;
  tr.sending = true; tr.msg = null; trRender();
  try{
    const j = await trFetch("/api/workout/send", {method:"POST", body: JSON.stringify({day: tr.tab, titulo: p.titulo, ejercicios: p.ejercicios, date: todayS})}, 60000);
    p.sent = j.workoutId; trSave();
    tr.msg = {ok: true, html: `✅ <b>${esc(j.name)}</b> quedó en tu Garmin Connect` + (j.scheduled
      ? " y agendada para hoy: se sincroniza sola al reloj (abre Garmin Connect en el celular si quieres forzarlo). En el reloj: <b>Fuerza → Entrenamientos</b> o el calendario de hoy."
      : ". No se pudo agendar: ábrela en Garmin Connect y toca «Enviar al dispositivo».") +
      (j.plain ? "<br><small>Algunos ejercicios quedaron solo con su categoría (Garmin no reconoció la variante).</small>" : "")};
  }catch(e){ tr.msg = {ok: false, html: "⚠️ " + esc(trErr(e)) + trNeedsCon(e)}; }
  tr.sending = false; trRender();
}

/* ---------- Mis rutinas: la persona arma y guarda sus propias rutinas ---------- */
async function trMineLoad(){
  if(tr.mineBusy) return; tr.mineBusy = true;
  try{
    const j = await trFetch("/api/workout/catalog", null, 30000);
    tr.catalog = j.catalog; tr.routines = j.routines || []; if(!tr.me) tr.me = j.me;
    if(j.hasGarminWrite != null){ tr.write = j.hasGarminWrite; trConRender(); }
    if(!tr.plans.mine && tr.routines.length) tr.plans.mine = JSON.parse(JSON.stringify(tr.routines[0]));
    trSave();
  }catch(e){ tr.msg = {ok: false, html: "⚠️ " + esc(trErr(e))}; tr.routines = tr.routines || []; }
  tr.mineBusy = false;
  if(tr.tab === "mine") trRender();
}
function trMineHtml(){
  if(!tr.routines || !tr.catalog){ trMineLoad(); return '<div class="state"><div class="spinner"></div>Cargando tus rutinas…</div>'; }
  const R = tr.routines, p = tr.plans.mine;
  let h = `<div class="tfilt" style="margin-top:0">${R.map(r => `<button class="tf${p && p.id === r.id ? " on" : ""}" data-rt="${esc(r.id)}">${esc(r.titulo)}</button>`).join("")}<button class="tf" id="trNew">+ Nueva rutina</button></div>`;
  if(!p) return h + `<div class="note">Arma tus rutinas una vez (por ejemplo «Día A · piernas y espalda») y después las mandas al reloj con un toque. Toca <b>+ Nueva rutina</b>.</div>` + trMsgHtml();
  const saved = R.find(r => r.id === p.id), dirty = !saved || JSON.stringify(saved.ejercicios) !== JSON.stringify(p.ejercicios.map(e => Object.assign({}, e, {nota: ""}))) || saved.titulo !== p.titulo;
  h += `<input class="trin" id="trTit" value="${esc(p.titulo || "")}" placeholder="Nombre de la rutina (ej: Día A · pierna)">`;
  h += p.ejercicios.map(trExRow).join("");
  h += `<button class="ghost" id="trAdd">+ Añadir ejercicio</button><div class="note" id="trSum">${p.ejercicios.length ? trSummary(p) : "Sin ejercicios todavía."}</div>`;
  h += `<div class="row2"><button class="btn soft" id="trRSave">${dirty ? "💾 Guardar rutina" : "✓ Guardada"}</button><button class="btn soft" id="trRDel" style="width:auto;padding:0 16px" aria-label="Borrar rutina">🗑</button></div>`;
  if(p.ejercicios.length) h += `<button class="btn" id="trSend" ${tr.sending ? "disabled" : ""}>${tr.sending ? "Enviando al reloj…" : "⌚ Enviar al reloj (hoy)"}</button>`;
  return h + trMsgHtml();
}
function trMineSync(){
  return trFetch("/api/sync", {method: "POST", body: JSON.stringify({ops: [{t: "routines", pid: WHO, routines: tr.routines}]})}, 30000);
}
function trBindMine(){
  if(!$("trNew")) return;
  $("trBody").querySelectorAll("[data-rt]").forEach(b => b.onclick = () => { tr.plans.mine = JSON.parse(JSON.stringify(tr.routines.find(r => r.id === b.dataset.rt))); tr.msg = null; trSave(); trRender(); });
  $("trNew").onclick = () => { tr.plans.mine = {id: "r" + Date.now(), titulo: "Rutina " + (tr.routines.length + 1), ejercicios: []}; tr.msg = null; trSave(); trRender(); $("trTit").select(); };
  if(!tr.plans.mine) return;
  trBindGym();
  $("trTit").oninput = e => { tr.plans.mine.titulo = e.target.value; trSave(); $("trRSave").textContent = "💾 Guardar rutina"; };
  $("trRSave").onclick = async () => {
    const p = tr.plans.mine, i = tr.routines.findIndex(r => r.id === p.id), copy = JSON.parse(JSON.stringify(p));
    if(i >= 0) tr.routines[i] = copy; else tr.routines.push(copy);
    try{ await trMineSync(); tr.msg = {ok: true, html: "Rutina guardada ✓"}; }catch(e){ tr.msg = {ok: false, html: "⚠️ " + esc(trErr(e))}; }
    trSave(); trRender();
  };
  $("trRDel").onclick = async () => {
    const p = tr.plans.mine;
    if(!confirm("¿Borrar la rutina «" + (p.titulo || "") + "»?")) return;
    tr.routines = tr.routines.filter(r => r.id !== p.id); tr.plans.mine = tr.routines[0] ? JSON.parse(JSON.stringify(tr.routines[0])) : null;
    try{ await trMineSync(); }catch(e){}
    trSave(); trRender();
  };
}

/* ---------- senderismo ---------- */
function trSvg(pts, w, h, big){
  if(!pts || pts.length < 2) return "";
  const lat0 = pts.reduce((s,p) => s + p[0], 0) / pts.length, k = Math.cos(lat0 * Math.PI / 180);
  const xs = pts.map(p => p[1] * k), ys = pts.map(p => -p[0]);
  const minx = Math.min(...xs), maxx = Math.max(...xs), miny = Math.min(...ys), maxy = Math.max(...ys);
  const pad = big ? 22 : 8, sc = Math.min((w - 2*pad) / ((maxx - minx) || 1e-9), (h - 2*pad) / ((maxy - miny) || 1e-9));
  const ox = (w - (maxx - minx) * sc) / 2, oy = (h - (maxy - miny) * sc) / 2;
  const P = i => (ox + (xs[i] - minx) * sc).toFixed(1) + "," + (oy + (ys[i] - miny) * sc).toFixed(1);
  const d = pts.map((_, i) => (i ? "L" : "M") + P(i)).join("");
  const [ax, ay] = P(0).split(","), [bx, by] = P(pts.length - 1).split(","), r = big ? 7 : 3.5;
  // barra de escala (metros por píxel → 500 m / 1 km / 2 km)
  let scale = "";
  if(big){
    const mpp = 111320 / sc, m = [200, 500, 1000, 2000, 5000].find(v => v / mpp > 60) || 5000, px = m / mpp;
    scale = `<line x1="14" y1="${h - 14}" x2="${(14 + px).toFixed(1)}" y2="${h - 14}" stroke="var(--muted)" stroke-width="2"/><text x="14" y="${h - 20}" fill="var(--muted)" font-size="11">${m >= 1000 ? m/1000 + " km" : m + " m"}</text>`;
  }
  return `<svg ${big ? 'class="trmap"' : `width="${w}" height="${h}"`} viewBox="0 0 ${w} ${h}" role="img" aria-label="Mapa del recorrido">
    <path d="${d}" fill="none" stroke="var(--accent)" stroke-width="${big ? 3.2 : 2}" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${bx}" cy="${by}" r="${r}" fill="var(--red)" stroke="#0b0f1a" stroke-width="2"/><circle cx="${ax}" cy="${ay}" r="${r}" fill="var(--green)" stroke="#0b0f1a" stroke-width="2"/>${scale}</svg>`;
}
/* mapa topográfico real (teselas de OpenTopoMap, gratis) con la ruta encima, en Web Mercator */
function trTopo(pts){
  const W = 600, H = 380, T = 256;
  const mx = (lon, z) => (lon + 180) / 360 * T * 2**z;
  const my = (lat, z) => { const r = lat * Math.PI / 180; return (1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * T * 2**z; };
  const lats = pts.map(p => p[0]), lons = pts.map(p => p[1]);
  const [s0, n0, w0, e0] = [Math.min(...lats), Math.max(...lats), Math.min(...lons), Math.max(...lons)];
  let z = 17;
  while(z > 3 && (mx(e0, z) - mx(w0, z) > W - 60 || my(s0, z) - my(n0, z) > H - 60)) z--;
  const cx = (mx(w0, z) + mx(e0, z)) / 2, cy = (my(n0, z) + my(s0, z)) / 2, x0 = cx - W / 2, y0 = cy - H / 2;
  let tiles = "";
  const sub = ["a", "b", "c"];
  for(let tx = Math.floor(x0 / T); tx <= Math.floor((x0 + W) / T); tx++)
    for(let ty = Math.floor(y0 / T); ty <= Math.floor((y0 + H) / T); ty++)
      tiles += `<image href="https://${sub[(tx + ty) % 3]}.tile.opentopomap.org/${z}/${tx}/${ty}.png" x="${(tx * T - x0).toFixed(1)}" y="${(ty * T - y0).toFixed(1)}" width="${T}" height="${T}"/>`;
  const P = p => (mx(p[1], z) - x0).toFixed(1) + "," + (my(p[0], z) - y0).toFixed(1);
  const d = pts.map((p, i) => (i ? "L" : "M") + P(p)).join("");
  const [ax, ay] = P(pts[0]).split(","), [bx, by] = P(pts[pts.length - 1]).split(",");
  return `<svg class="trmap" viewBox="0 0 ${W} ${H}" role="img" aria-label="Mapa topográfico del recorrido" style="background:#e8e4d8">${tiles}
    <path d="${d}" fill="none" stroke="#fff" stroke-width="7" stroke-linejoin="round" stroke-linecap="round" opacity=".85"/>
    <path d="${d}" fill="none" stroke="#e11d48" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"/>
    <circle cx="${bx}" cy="${by}" r="7" fill="#dc2626" stroke="#fff" stroke-width="2.5"/><circle cx="${ax}" cy="${ay}" r="7" fill="#16a34a" stroke="#fff" stroke-width="2.5"/>
    <rect x="${W - 196}" y="${H - 16}" width="196" height="16" fill="rgba(255,255,255,.75)"/><text x="${W - 4}" y="${H - 4}" font-size="10" fill="#333" text-anchor="end">© OpenStreetMap · OpenTopoMap (CC-BY-SA)</text></svg>`;
}
/* dificultad estimada: km-esfuerzo (km + cada 100 m de subida cuenta como 1 km) del recorrido completo */
/* ===== Senderos v2 (diseño de Claude Design): mapa grande, capas, pines numerados y tarjetas ===== */
function trLevel(d){
  // ida y vuelta: a la vuelta se sube lo que se bajó a la ida
  const back = d.kind === "cumbre" ? 2 : 1, up = (d.up || 0) + (back === 2 ? d.down || 0 : 0), km = d.dist / 1000 * back, ke = km + up / 100;
  let lv = ke < 10 ? 0 : ke < 20 ? 1 : ke < 30 ? 2 : 3;
  if(/alpine/.test(d.sac || "")) lv = 3;
  else if(d.sac === "demanding_mountain_hiking") lv = Math.max(lv, 2);
  const L = [["Fácil", "#4ade80"], ["Moderada", "#fbbf24"], ["Difícil", "#fb923c"], ["Muy difícil", "#f87171"]][lv];
  return {lv, label: L[0], color: L[1], back, km, up, h: km / 4.5 + up / 600};
}
function trDiff(d){
  const v = trLevel(d);
  return `<div class="trwhy" style="margin-top:0">${v.back === 2 ? `Ida y vuelta: ~${v.km.toFixed(1)} km, +${Math.round(v.up)} m, ` : ""}~${v.h.toFixed(1)} h en total. <span style="opacity:.8">Estimación por distancia y desnivel; revisa el estado del sendero y el clima antes de ir.</span></div>`;
}
function trLinks(d){
  const q = encodeURIComponent(d.name.replace(/ · acceso \d+$/, ""));
  const osm = /^r\d+$/.test(d.id || "") ? "https://www.openstreetmap.org/relation/" + d.id.slice(1) : `https://www.openstreetmap.org/?mlat=${d.start[0]}&mlon=${d.start[1]}#map=14/${d.start[0]}/${d.start[1]}`;
  const a = (u, t) => `<a class="tchip" href="${u}" target="_blank" rel="noopener">${t}</a>`;
  return `<div class="tchips">${a("https://www.google.com/search?q=" + q + "+wikiloc", "Wikiloc ↗")}${a("https://www.alltrails.com/search?q=" + q, "AllTrails ↗")}${a(osm, "OpenStreetMap ↗")}</div>`;
}
/* perfil interactivo: al deslizar el dedo muestra km, altura y pendiente, y mueve un punto en el mapa */
let trProf = null;
function trProfile(pts){
  const W = 600, H = 150, B = 6, ds = [0];
  for(let i = 1; i < pts.length; i++) ds.push(ds[i-1] + trHav(pts[i-1], pts[i]));
  const el = pts.map(p => p[2]), lo = Math.min(...el), hi = Math.max(...el), tot = ds[ds.length - 1] || 1, span = (hi - lo) || 1;
  const X = v => +(v / tot * W).toFixed(1), Y = v => +(8 + (1 - (v - lo) / span) * (H - B - 8)).toFixed(1);
  const line = pts.map((p, i) => (i ? "L" : "M") + X(ds[i]) + "," + Y(p[2])).join("");
  trProf = {pts, ds, tot, X, Y};
  return `<div class="tcard"><div class="thead"><span class="tcap">Perfil de altura</span><span id="trPInfo" class="tpinfo">desliza sobre el gráfico</span></div>
    <svg id="trPSvg" class="tprof" viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Altimetría">
      <defs><linearGradient id="trPG" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fbbf24" stop-opacity=".5"/><stop offset="1" stop-color="#22c55e" stop-opacity=".04"/></linearGradient></defs>
      <path d="M0 ${H*.33}H${W}M0 ${H*.66}H${W}" stroke="rgba(255,255,255,.06)"/>
      <path d="${line}L${W},${H}L0,${H}Z" fill="url(#trPG)"/><path d="${line}" fill="none" stroke="#fbbf24" stroke-width="2.5" vector-effect="non-scaling-stroke"/>
      <g id="trPCur" style="display:none"><path id="trPLine" d="" stroke="#5eead4" stroke-width="1.5" stroke-dasharray="4 4" vector-effect="non-scaling-stroke"/></g>
    </svg><div id="trPDot" class="tpdot" style="display:none"></div>
    <div class="tpax"><span>0 km · ${lo} m</span><span>${hi} m máx · ${(tot / 1000).toFixed(1)} km</span></div></div>`;
}
function trBindProfile(){
  const svg = $("trPSvg"); if(!svg || !trProf) return;
  const P = trProf, dot = $("trPDot"), wrap = svg.parentNode;
  const at = ev => {
    const r = svg.getBoundingClientRect(), x = Math.max(0, Math.min(1, ((ev.touches ? ev.touches[0].clientX : ev.clientX) - r.left) / r.width));
    const target = x * P.tot; let i = 1; while(i < P.ds.length - 1 && P.ds[i] < target) i++;
    const p = P.pts[i], prev = P.pts[Math.max(0, i - 3)], dd = P.ds[i] - P.ds[Math.max(0, i - 3)];
    const slope = dd > 0 ? Math.round((p[2] - prev[2]) / dd * 100) : 0;
    $("trPCur").style.display = ""; $("trPLine").setAttribute("d", `M${P.X(P.ds[i])} 0V150`);
    const wr = wrap.getBoundingClientRect();
    dot.style.display = ""; dot.style.left = (r.left - wr.left + P.X(P.ds[i]) / 600 * r.width) + "px"; dot.style.top = (r.top - wr.top + P.Y(p[2]) / 150 * r.height) + "px";
    $("trPInfo").textContent = `km ${(P.ds[i] / 1000).toFixed(1)} · ${p[2]} m · ${slope > 0 ? "+" : ""}${slope} %`;
    if(trHoverMk){ trHoverMk.setLatLng([p[0], p[1]]); if(!trHoverMk._map && trMapObj) trHoverMk.addTo(trMapObj); }
  };
  ["pointermove", "pointerdown", "touchmove"].forEach(k => svg.addEventListener(k, at, {passive: true}));
}
/* ---------- favoritos, hechos y clima en la cumbre ---------- */
let trMarks = null, trMarksBusy = false;
async function trLoadMarks(){
  if(trMarksBusy) return; trMarksBusy = true;
  try{ trMarks = await trFetch("/api/trailmarks"); }catch(e){ trMarks = {fav: [], done: []}; }
  trRender();
}
const trIsFav = id => !!(trMarks && trMarks.fav.some(f => f.id === id));
function trFavRow(){
  if(!trMarks){ trLoadMarks(); return ""; }
  if(!trMarks.fav.length) return "";
  return `<div class="tfavs"><span class="tcap">★ Guardados</span>${trMarks.fav.slice(0, 12).map(f => `<button class="tchip" data-trgo="${esc(f.id)}">${esc(f.name)}${f.dist ? " · " + (f.dist / 1000).toFixed(1).replace(".", ",") + " km" : ""}</button>`).join("")}</div>`;
}
function trDone(d){
  if(!trMarks || !trMarks.done.length || !d.pts || !d.pts.length) return [];
  const step = Math.max(1, Math.floor(d.pts.length / 60)), pts = d.pts.filter((p, i) => i % step === 0);
  return trMarks.done.filter(a => pts.some(p => trHav([a.lat, a.lon], p) < 500));
}
function trDoneBadge(d){
  const h = trDone(d);
  if(!h.length) return "";
  const last = h[0];
  return `<span class="tdone" title="${esc(last.name || "")}">✓ HECHO ${h.length > 1 ? h.length + " VECES · " : ""}${short(last.date).toUpperCase()}</span>`;
}
const trWxCache = {};
async function trFillWx(d){
  const box = $("trWx"); if(!box || !d.pts || !d.pts.length) return;
  let top = d.pts[0]; d.pts.forEach(p => { if(p[2] != null && (top[2] == null || p[2] > top[2])) top = p; });
  const key = d.id || d.name;
  try{
    const w = trWxCache[key] || (trWxCache[key] = await trFetch("/api/summit?lat=" + top[0] + "&lon=" + top[1] + "&ele=" + (top[2] || 0)));
    if(!$("trWx")) return;
    const dn = s => { const x = new Date(s + "T12:00:00"), i = x.getDay(); return i === 6 ? "Sáb" : i === 0 ? "Dom" : ["Dom","Lun","Mar","Mié","Jue","Vie","Sáb"][i]; };
    const wk = w.days.filter(x => { const i = new Date(x.date + "T12:00:00").getDay(); return i === 0 || i === 6; }).slice(0, 2);
    const best = wk.slice().sort((a, b) => (a.rain + a.wind) - (b.rain + b.wind))[0];
    $("trWx").innerHTML = `<div class="tcard"><div class="thead"><span class="tcap">Clima en la cumbre · ${w.ele} m</span>${best ? (best.rain < 50 && best.wind < 40 ? `<span class="tpinfo">Mejor día del finde: ${dn(best.date)}</span>` : `<span class="tpinfo" style="color:#f87171">Finde con mal tiempo</span>`) : ""}</div>
      <div class="twx">${w.days.map(x => { const i = new Date(x.date + "T12:00:00").getDay(), we = i === 0 || i === 6;
        return `<div class="twd${we ? " we" : ""}${x.wind >= 40 || x.rain >= 60 ? " bad" : ""}"><small>${dn(x.date)}</small><span>${x.ic}</span><b>${x.max}°</b><i>${x.min}°</i><em>💨 ${x.wind}</em>${x.rain ? `<em>💧 ${x.rain}%</em>` : ""}</div>`; }).join("")}</div>
      <div class="note" style="margin-top:8px">Temperatura corregida por la altura (Open-Meteo). Viento en km/h; sobre 40 km/h en la cumbre se siente fuerte.</div></div>`;
  }catch(e){ box.innerHTML = ""; }
}
document.addEventListener("click", async e => {
  const go = e.target.closest("[data-trgo]");
  if(go){ trDetail({id: go.dataset.trgo}); return; }
  const fav = e.target.closest("[data-trfav]");
  if(fav && tr.trail && tr.trail.det){
    const d = tr.trail.det, on = !trIsFav(d.id);
    try{ trMarks = Object.assign(trMarks || {done: []}, await trFetch("/api/trailmarks", {method: "POST", body: JSON.stringify({id: d.id, name: d.name, dist: d.dist, start: d.start, on})})); }catch(err){}
    trRender();
  }
});

function trDetHtml(d){
  setTimeout(() => trFillWx(d), 0);
  const v = trLevel(d), st = (val, l, u) => `<div class="tstat"><small>${l}</small><b>${val}</b><span>${u}</span></div>`;
  const hasEle = d.pts.every(p => p[2] != null);
  return `<div class="tdmap">${trMapHtml()}<button class="tglass tback" id="trBack" aria-label="Volver">‹</button></div>
    <div class="tdbody">
      <div class="tbadges"><span style="background:${v.color}22;color:${v.color}">● ${v.label.toUpperCase()}</span><span>${d.kind === "cumbre" ? "IDA Y VUELTA" : d.loop ? "CIRCULAR" : "SENDERO"}</span>${d.sac && TR_SAC[d.sac] ? `<span>${esc(TR_SAC[d.sac])}</span>` : ""}${trDoneBadge(d)}${d.local ? "" : `<button class="tstar${trIsFav(d.id) ? " on" : ""}" data-trfav="1" aria-label="Favorito">${trIsFav(d.id) ? "★ Favorito" : "☆ Guardar"}</button>`}</div>
      <h3 class="ttitle">${esc(d.name)}</h3>${d.info ? `<div class="tsub">${esc(d.info)}</div>` : ""}
      <div class="tstats">${st((d.dist / 1000).toFixed(1), "Dist.", d.kind === "cumbre" ? "km ida" : "km")}${st(d.up != null ? "+" + d.up : "—", "Subida", "m")}${st(d.hours != null ? d.hours : v.h.toFixed(1), "Tiempo", "horas")}${st(d.max != null ? d.max : "—", "Máx.", "m s.n.m.")}</div>
      ${trDiff(d)}
      ${hasEle ? trProfile(d.pts) : ""}
      <div class="tcap" style="margin:16px 0 8px">Cómo llegar al inicio</div><div class="navrow">${trGlink(d.start[0], d.start[1], d.name)}</div>
      <div id="trWx"></div>${trLinks(d)}
      <div class="tsend"><button class="btn" id="trSendC" ${tr.sending ? "disabled" : ""}>${tr.sending ? "Enviando…" : "⌚ Enviar ruta al reloj"}</button><button class="btn sec2" id="trDl" aria-label="Descargar GPX">⬇ GPX</button></div>
      <div class="note">${d.local ? "" : "Rutas © colaboradores de OpenStreetMap"}</div>
    </div>`;
}
const TR_SAC = {hiking: "T1 · caminata", mountain_hiking: "T2 · montaña", demanding_mountain_hiking: "T3 · exigente", alpine_hiking: "T4 · alpino", demanding_alpine_hiking: "T5 · alpino exigente", difficult_alpine_hiking: "T6 · alpino difícil"};
const TR_FILT = [["easy", "🟢 Fácil", x => x.dist < 8000 && x.kind !== "cumbre"], ["k10", "≤ 10 km", x => x.dist <= 10000], ["peak", "⛰️ Cumbres", x => x.kind === "cumbre"], ["loop", "🔁 Circular", x => !!x.loop]];
function trVisible(){
  const r = tr.trail.res; if(!r) return [];
  const f = TR_FILT.filter(([k]) => (tr.trail.filt || {})[k]);
  return (r.results || []).map((x, i) => ({x, i})).filter(({x}) => f.every(([, , fn]) => fn(x)));
}
function trTrailHtml(){
  const t = tr.trail;
  if(t.det && !t.busy) return trDetHtml(t.det) + trMsgHtml();
  const vis = trVisible(), filt = t.filt || {};
  let h = `<div class="tsearch"><input class="trin" id="trQ" placeholder="🔎 Buscar cerro, parque o lugar…" value="${esc(t.q)}" enterkeyhint="search"><button class="btn" id="trGo" ${t.busy ? "disabled" : ""}>Buscar</button></div>
    <div class="tfilt"><button class="tf${t.res && t.res.near ? " on" : ""}" id="trNear" ${t.busy ? "disabled" : ""}>📍 Cerca de mí</button>${TR_FILT.map(([k, l]) => `<button class="tf${filt[k] ? " on" : ""}" data-tf="${k}">${l}</button>`).join("")}</div>${trFavRow()}`;
  h += t.busy ? `<div class="lmap"><div class="state" style="padding:120px 10px"><div class="spinner"></div>${esc(t.busy)}</div></div>` : trMapHtml();
  if(!t.busy && t.res){
    const r = t.res;
    h += `<div class="thead" style="margin-top:14px"><b style="font-size:16px">${vis.length} ${vis.length === 1 ? "sendero" : "senderos"}${r.near ? (r.near === "zona" ? " en esta zona" : " cerca") : r.place ? " · " + esc(r.place.name) : ""}</b>${r.places && r.places.length > 1 ? "" : ""}</div>`;
    if(r.places && r.places.length > 1) h += `<div class="tchips">${r.places.map((p, i) => p.lat === (r.place && r.place.lat) && p.lon === r.place.lon ? "" : `<button class="tchip" data-pl="${i}">${esc(p.name)} · ${esc(p.region)}</button>`).join("")}</div>`;
    h += `<div class="tcards" id="trCards">${vis.map(({x, i}) => { const col = TR_COLS[i % TR_COLS.length]; return `<div class="tcardx${t.sel === i ? " sel" : ""}" data-ri="${i}" role="button" tabindex="0" style="--c:${col}">
      <div class="tch"><span class="tnum">${i + 1}</span><div class="tcn"><b>${esc(x.name)}</b><small>${x.away != null ? "a " + (x.away / 1000).toFixed(1) + " km de ti" : x.kind === "cumbre" ? "ruta a la cumbre" : "sendero"}${x.loop ? " · circular" : ""}</small></div></div>
      ${trSvg(x.preview, 250, 64)}
      <div class="tcs"><span>📏 <b>${(x.dist / 1000).toFixed(1)} km</b></span><span>${x.kind === "cumbre" ? "⛰️ cumbre" : x.kind === "sendero" ? "🥾 sendero" : "🗺️ ruta"}</span><span class="tgo">Ver ›</span></div></div>`; }).join("") || '<div class="note" style="padding:10px">Ningún sendero cumple esos filtros.</div>'}</div>`;
    if(r.peaks && r.peaks.length) h += `<div class="tcap" style="margin:14px 0 6px">⛰️ Cerros para subir</div><div class="tchips">${r.peaks.map((p, i) => `<button class="tchip" data-pk="${i}">${esc(p.name)}${p.away != null ? " · " + (p.away / 1000).toFixed(1) + " km" : ""}</button>`).join("")}</div>`;
    if(r.msg) h += `<div class="trerr">${esc(r.msg)}</div>`;
  }else if(!t.busy) h += `<div class="note" style="margin-top:12px">Gratis con OpenStreetMap. Toca 📍 para ver los senderos cerca de ti o mueve el mapa y busca en esa zona.</div>`;
  if(!t.busy) h += `<label class="ghost" style="display:block;text-align:center">📂 Subir un GPX (Wikiloc, AllTrails…)<input type="file" id="trGpx" accept=".gpx,application/gpx+xml" hidden></label>`;
  return h + trMsgHtml();
}
function trBindTrail(){
  const t = tr.trail, body = $("trBody");
  if($("trQ")){ $("trQ").oninput = e => t.q = e.target.value; $("trQ").onkeydown = e => { if(e.key === "Enter") trSearch(); }; }
  if($("trGo")) $("trGo").onclick = () => trSearch();
  if($("trNear")) $("trNear").onclick = trNearby;
  body.querySelectorAll("[data-tf]").forEach(b => b.onclick = () => { t.filt = t.filt || {}; t.filt[b.dataset.tf] = !t.filt[b.dataset.tf]; trRender(); });
  body.querySelectorAll("[data-pk]").forEach(b => b.onclick = () => trSearch(t.res.peaks[+b.dataset.pk]));
  body.querySelectorAll("[data-pl]").forEach(b => b.onclick = () => trSearch(t.res.places[+b.dataset.pl]));
  body.querySelectorAll("[data-ri]").forEach(b => {
    // primer toque: resalta la ruta en el mapa; segundo toque (o "Ver"): abre el detalle
    b.onclick = e => { const i = +b.dataset.ri; if(t.sel === i || e.target.closest(".tgo")) trDetail(t.res.results[i]); else trSelect(i, false); };
    b.onkeydown = e => { if(e.key === "Enter") trDetail(t.res.results[+b.dataset.ri]); };
  });
  if($("trBack")) $("trBack").onclick = () => { t.det = null; tr.msg = null; trRender(); };
  if($("trSendC")) $("trSendC").onclick = trSendCourse;
  if($("trDl")) $("trDl").onclick = () => trGpxDownload(t.det);
  if($("trGpx")) $("trGpx").onchange = e => trGpxUpload(e.target.files[0]);
  trBindProfile();
}

async function trNearby(){
  const t = tr.trail;
  if(!navigator.geolocation){ tr.msg = {ok: false, html: "Este navegador no permite ver tu ubicación."}; return trRender(); }
  t.busy = "Buscando tu ubicación…"; t.det = null; tr.msg = null; trRender();
  let pos;
  try{ pos = await new Promise((ok, ko) => navigator.geolocation.getCurrentPosition(ok, ko, {enableHighAccuracy: false, timeout: 15000, maximumAge: 300000})); }
  catch(e){
    t.busy = false;
    tr.msg = {ok: false, html: "⚠️ " + (e.code === 1 ? "No diste permiso de ubicación. Actívalo para este sitio en el navegador y vuelve a intentar." : "No pude obtener tu ubicación; intenta de nuevo.")};
    return trRender();
  }
  t.me = {lat: pos.coords.latitude, lon: pos.coords.longitude};
  return trNearbyAt(t.me.lat, t.me.lon, true);
}
async function trSearch(place){
  const t = tr.trail;
  if(!place && (t.q || "").trim().length < 3) return $("trQ").focus();
  const prevPlaces = place && t.res && !t.res.near ? t.res.places : null;
  t.busy = "Buscando en OpenStreetMap…"; t.det = null; tr.msg = null; trRender();
  try{
    const qs = "q=" + encodeURIComponent(place ? place.name : t.q.trim()) + (place ? "&lat=" + place.lat + "&lon=" + place.lon : "");
    const j = await trFetch("/api/trails?" + qs, null, 200000);
    if(place){ j.places = prevPlaces || []; j.place = place; }
    t.res = j;
  }catch(e){ tr.msg = {ok: false, html: "⚠️ " + esc(trErr(e))}; }
  t.busy = false; trRender();
}
async function trDetail(x){
  const t = tr.trail;
  t.busy = "Calculando la altimetría…"; tr.msg = null; trRender();
  try{ t.det = await trFetch("/api/trail?id=" + encodeURIComponent(x.id), null, 200000); }
  catch(e){ tr.msg = {ok: false, html: "⚠️ " + esc(trErr(e))}; }
  t.busy = false; trRender();
}
async function trSendCourse(){
  const d = tr.trail.det;
  tr.sending = true; tr.msg = null; trRender();
  try{
    const j = await trFetch("/api/trail/send", {method:"POST", body: JSON.stringify(d.local ? {name: d.name, pts: d.pts} : {id: d.id})}, 200000);
    tr.msg = {ok: true, html: `✅ Recorrido <b>${esc(j.name)}</b> creado en Garmin Connect. Para llevarlo al reloj: app Garmin Connect → Entrenamiento y planificación → Recorridos → <b>${esc(j.name)}</b> → «Enviar al dispositivo». En el reloj: <b>Senderismo → Navegación → Recorridos</b>.`};
  }catch(e){ tr.msg = {ok: false, html: "⚠️ " + esc(trErr(e)) + trNeedsCon(e) + "<br>Mientras tanto puedes descargar el GPX e importarlo en Garmin Connect (web → Recorridos → Importar)."}; }
  tr.sending = false; trRender();
}
function trGpxDownload(d){
  const x = s => String(s).replace(/[<&>"]/g, c => ({"<":"&lt;","&":"&amp;",">":"&gt;",'"':"&quot;"}[c]));
  const g = '<?xml version="1.0" encoding="UTF-8"?>\n<gpx version="1.1" creator="ATLAS" xmlns="http://www.topografix.com/GPX/1/1">' +
    `<metadata><name>${x(d.name)}</name></metadata><trk><name>${x(d.name)}</name><trkseg>` +
    d.pts.map(p => `<trkpt lat="${p[0]}" lon="${p[1]}">${p[2] != null ? "<ele>" + p[2] + "</ele>" : ""}</trkpt>`).join("") + "</trkseg></trk></gpx>";
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([g], {type: "application/gpx+xml"}));
  a.download = (d.name.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "_") || "sendero") + ".gpx";
  document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
}
function trLocal(name, pts){
  if(pts.length > 1500){ const st = pts.length / 1500; pts = Array.from({length: 1500}, (_, i) => pts[Math.floor(i * st)]).concat([pts[pts.length - 1]]); }
  const hasE = pts.every(p => p[2] != null);
  let dist = 0, up = 0, ref = hasE ? pts[0][2] : 0;
  pts.forEach((p, i) => {
    if(i) dist += trHav(pts[i-1], p);
    if(hasE){ if(p[2] - ref >= 3){ up += p[2] - ref; ref = p[2]; } else if(ref - p[2] >= 3) ref = p[2]; }
  });
  return { local: true, name: name.slice(0, 60), kind: "gpx", dist: Math.round(dist), up: hasE ? Math.round(up) : null,
    max: hasE ? Math.max(...pts.map(p => p[2])) : null, hours: Math.round((dist / 4500 + (hasE ? up : 0) / 600) * 10) / 10,
    pts, start: [pts[0][0], pts[0][1]], info: "GPX subido desde tu teléfono o PC" };
}
function trGpxUpload(f){
  if(!f) return;
  const rd = new FileReader();
  rd.onload = () => {
    try{
      const doc = new DOMParser().parseFromString(rd.result, "application/xml");
      let ns = Array.from(doc.getElementsByTagName("trkpt"));
      if(!ns.length) ns = Array.from(doc.getElementsByTagName("rtept"));
      const pts = ns.map(n => { const e = n.getElementsByTagName("ele")[0]; return [+n.getAttribute("lat"), +n.getAttribute("lon"), e ? Math.round(+e.textContent) : null]; })
        .filter(p => !isNaN(p[0]) && !isNaN(p[1]));
      if(pts.length < 2) throw new Error("Ese GPX no trae una ruta (sin puntos trkpt).");
      const nm = doc.getElementsByTagName("name")[0];
      tr.trail.det = trLocal((nm && nm.textContent.trim()) || f.name.replace(/\.gpx$/i, ""), pts);
      tr.msg = null;
    }catch(e){ tr.msg = {ok: false, html: "⚠️ " + esc(e.message)}; }
    trRender();
  };
  rd.readAsText(f);
}

/* ---------- conexión con el reloj (token de un solo uso) ---------- */
async function trStatus(){
  if(tr.write == null){ try{ tr.write = (await trFetch("/api/garmin-write", null, 30000)).enabled; }catch(e){} }
  trConRender();
}
function trConRender(){
  $("trConSum").textContent = tr.write ? "⌚ Reloj conectado ✓" : "⌚ Conectar el reloj (una sola vez)";
  $("trConBody").innerHTML = `<p style="margin-top:8px">${tr.write
      ? "Tu cuenta de Garmin está conectada: las rutinas y recorridos se envían desde el servidor, sin tu PC."
      : "Para enviar al reloj hace falta un permiso de tu cuenta Garmin que dura ~1 año."}</p>
    <p style="margin-top:8px">Cómo obtenerlo (una vez, en tu PC): corre <code>python tools/garmin_token.py</code>. Te pide correo, contraseña y el código de verificación de Garmin; no se guardan ni se mandan a ATLAS. Copia el texto que muestra al final y pégalo aquí:</p>
    <textarea class="trin" id="trTok" rows="3" placeholder='{"oauth_token": "…", "oauth_token_secret": "…"}' style="margin-top:8px;font-size:12px;resize:vertical"></textarea>
    <div class="row2"><button class="btn" id="trTokSave">Guardar</button>${tr.write ? '<button class="btn sec2" id="trTokDel" style="width:auto;padding:13px 16px">Desconectar</button>' : ""}</div><div id="trTokMsg"></div>`;
  $("trTokSave").onclick = () => trTokSet($("trTok").value.trim());
  if($("trTokDel")) $("trTokDel").onclick = () => { if(confirm("¿Desconectar Garmin? No se podrá enviar al reloj hasta pegar otro token.")) trTokSet(""); };
}
async function trTokSet(v){
  const say = (ok, t) => { if($("trTokMsg")) $("trTokMsg").innerHTML = `<div class="${ok ? "trok" : "trerr"}">${t}</div>`; };
  if(v){
    try{ let j = JSON.parse(v.startsWith("{") ? v : atob(v)); if(j.oauth1) j = j.oauth1; if(!j.oauth_token || !j.oauth_token_secret) throw 0; }
    catch(e){ return say(false, "Ese texto no parece el token: debe traer oauth_token y oauth_token_secret."); }
  }
  try{
    await trFetch("/api/sync", {method: "POST", body: JSON.stringify({ops: [{t: "gtoken", pid: WHO, token: v}]})}, 30000);
    tr.write = null; await trStatus();
    say(true, v ? "Guardado ✓ Ya puedes enviar rutinas y senderos al reloj." : "Desconectado.");
  }catch(e){ say(false, "⚠️ " + esc(trErr(e))); }
}

/* ---------- mapa interactivo (Leaflet + OpenTopoMap, gratis) ---------- */
let trLP = null, trMapObj = null;
function trLeaflet(){
  if(window.L) return Promise.resolve(window.L);
  if(trLP) return trLP;
  trLP = new Promise((ok, ko) => {
    const c = document.createElement("link");
    c.rel = "stylesheet"; c.href = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.css";
    document.head.appendChild(c);
    const s = document.createElement("script");
    s.src = "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js";
    s.onload = () => ok(window.L);
    s.onerror = () => { trLP = null; ko(new Error("No se pudo cargar el mapa")); };
    document.head.appendChild(s);
  });
  return trLP;
}
/* cómo llegar: Google Maps, Waze y Amap (高德, la que se usa en China); en China va primero Amap */
const trInChina = (lat, lon) => lat > 18 && lat < 54 && lon > 73 && lon < 135;
const trNav = (lat, lon, name) => {
  const g = ["Google Maps", "https://www.google.com/maps/dir/?api=1&destination=" + lat + "," + lon + "&travelmode=driving"];
  const w = ["Waze", "https://waze.com/ul?ll=" + lat + "," + lon + "&navigate=yes"];
  const a = ["高德 Amap", "https://uri.amap.com/navigation?to=" + lon + "," + lat + "," + encodeURIComponent(name || "Sendero") + "&mode=car&coordinate=wgs84&callnative=1"];
  return trInChina(lat, lon) ? [a, g, w] : [g, w, a];
};
const trGlink = (lat, lon, name) => trNav(lat, lon, name).map(([t, u], i) => `<a class="pbtn" href="${u}" target="_blank" rel="noopener">${i ? "" : "🚗 "}${t}</a>`).join(" ");
const TR_COLS = ["#e11d48", "#7c3aed", "#0891b2", "#ea580c", "#16a34a", "#db2777", "#2563eb", "#ca8a04"];
/* ---------- mapa (Leaflet): capas Topo / Satélite / Oscuro, gratis y sin clave ---------- */
const TR_LAYERS = {
  topo: ["Topo", "https://{s}.tile.opentopomap.org/{z}/{x}/{y}.png", {maxZoom: 17, subdomains: "abc", attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank">OSM</a> · OpenTopoMap'}],
  sat: ["Satélite", "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}", {maxZoom: 18, attribution: "© Esri, Maxar"}],
  dark: ["Oscuro", "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", {maxZoom: 19, subdomains: "abcd", attribution: '© <a href="https://www.openstreetmap.org/copyright" target="_blank">OSM</a> · CARTO'}]
};
let trHoverMk = null, trLines = [];
function trPop(x, i){
  return `<b>${esc(x.name)}</b><br><span style="color:#9aa6bd">${(x.dist / 1000).toFixed(1)} km${x.away != null ? " · a " + (x.away / 1000).toFixed(1) + " km de ti" : ""}</span>
    <div style="margin-top:8px"><button class="pbtn" data-rim="${i}">Ver detalle</button></div>`;
}
function trMapHtml(){
  const lay = localStorage.getItem("nt_maplayer") || "topo", det = tr.trail.det;
  return `<div class="lmap${det ? " det" : ""}"><div id="trLMap"></div>
    <div class="tlayers">${Object.keys(TR_LAYERS).map(k => `<button data-lay="${k}" class="${k === lay ? "on" : ""}">${TR_LAYERS[k][0]}</button>`).join("")}</div>
    ${det ? "" : '<button class="tglass tarea" id="trArea">↻ Buscar en esta zona</button><button class="tglass tloc" id="trLoc" title="Senderos cerca de mí" aria-label="Senderos cerca de mí">◎</button>'}</div>`;
}
const trPin = (L, n, col, big) => L.divIcon({className: "tpin", iconSize: [big ? 34 : 28, big ? 34 : 28], iconAnchor: [big ? 17 : 14, big ? 34 : 28], popupAnchor: [0, -30],
  html: `<div class="tpinb${big ? " big" : ""}" style="--c:${col}"><b>${n}</b></div>`});
function trSelect(i, fromMap){
  const t = tr.trail; t.sel = i;
  trLines.forEach(o => { const on = o.i === i; o.line.setStyle({opacity: t.sel == null || on ? 1 : .35, weight: on ? 6 : 4}); o.casing.setStyle({opacity: t.sel == null || on ? .8 : .25}); if(on){ o.line.bringToFront(); } o.mk.setIcon(trPin(window.L, o.i + 1, o.col, on)); });
  const o = trLines.find(o => o.i === i);
  if(o && trMapObj && !fromMap) trMapObj.flyToBounds(o.line.getBounds(), {padding: [40, 40], maxZoom: 15, duration: .6});
  document.querySelectorAll("#trCards .tcardx").forEach(c => c.classList.toggle("sel", +c.dataset.ri === i));
  const card = document.querySelector(`#trCards [data-ri="${i}"]`);
  if(card && fromMap) card.scrollIntoView({behavior: "smooth", inline: "center", block: "nearest"});
}
async function trMapInit(){
  const el = $("trLMap");
  if(!el) return;
  const t = tr.trail, det = t.det;
  let L;
  try{ L = await trLeaflet(); }
  catch(e){
    if(document.body.contains(el)) el.outerHTML = det ? trTopo(det.pts) : '<div class="note" style="padding:20px">No se pudo cargar el mapa interactivo (¿sin internet?).</div>';
    return;
  }
  if(!document.body.contains(el)) return;
  if(trMapObj){ trMapObj.remove(); trMapObj = null; }
  const map = L.map(el, {zoomControl: false, tap: true, attributionControl: true});
  trMapObj = map; trLines = []; trHoverMk = null;
  L.control.zoom({position: "bottomright"}).addTo(map);
  let lay = localStorage.getItem("nt_maplayer") || "topo"; if(!TR_LAYERS[lay]) lay = "topo";
  let tile = L.tileLayer(TR_LAYERS[lay][1], TR_LAYERS[lay][2]).addTo(map);
  el.parentNode.querySelectorAll("[data-lay]").forEach(b => b.onclick = () => {
    lay = b.dataset.lay; localStorage.setItem("nt_maplayer", lay);
    map.removeLayer(tile); tile = L.tileLayer(TR_LAYERS[lay][1], TR_LAYERS[lay][2]).addTo(map);
    el.parentNode.querySelectorAll("[data-lay]").forEach(x => x.classList.toggle("on", x === b));
  });
  const pts = [];
  if(t.me){
    L.marker([t.me.lat, t.me.lon], {icon: L.divIcon({className: "tme", iconSize: [18, 18], html: "<i></i>"}), interactive: false}).addTo(map);
    if(!det) pts.push([t.me.lat, t.me.lon]);
  }
  if(det){
    const line = det.pts.map(p => [p[0], p[1]]), ele = det.pts.map(p => p[2]);
    L.polyline(line, {color: "#fff", weight: 10, opacity: .85}).addTo(map);
    if(ele.every(v => v != null)){
      // la ruta se pinta de verde (abajo) a rojo (arriba)
      const lo = Math.min(...ele), hi = Math.max(...ele), sp = (hi - lo) || 1;
      const col = f => f < .5 ? `hsl(${142 - f * 2 * 97},76%,52%)` : `hsl(${45 - (f - .5) * 2 * 45},90%,56%)`;
      for(let i = 1; i < line.length; i++) L.polyline([line[i-1], line[i]], {color: col(((ele[i-1] + ele[i]) / 2 - lo) / sp), weight: 6, lineCap: "round"}).addTo(map);
    }else L.polyline(line, {color: "#5eead4", weight: 6}).addTo(map);
    const a = line[0], b = line[line.length - 1];
    L.marker(b, {icon: L.divIcon({className: "tend", iconSize: [18, 18], html: "<i></i>"})}).addTo(map).bindTooltip(det.kind === "cumbre" ? "Cumbre" : "Fin");
    L.marker(a, {icon: L.divIcon({className: "tstart", iconSize: [18, 18], html: "<i></i>"})}).addTo(map).bindTooltip("Inicio");
    trHoverMk = L.marker(a, {icon: L.divIcon({className: "thov", iconSize: [16, 16], html: "<i></i>"}), interactive: false});
    map.fitBounds(line, {padding: [30, 30]});
  }else{
    const r = t.res;
    if(r){
      const vis = new Set(trVisible().map(v => v.i));
      (r.results || []).forEach((x, i) => {
        if(!vis.has(i)) return;
        const col = TR_COLS[i % TR_COLS.length];
        const casing = L.polyline(x.preview, {color: "#fff", weight: 8, opacity: .8}).addTo(map);
        const line = L.polyline(x.preview, {color: col, weight: 4, lineCap: "round"}).addTo(map).bindPopup(trPop(x, i));
        const mk = L.marker(x.start, {icon: trPin(L, i + 1, col, false)}).addTo(map).bindPopup(trPop(x, i));
        [line, mk].forEach(o => o.on("click", () => trSelect(i, true)));
        trLines.push({i, col, line, casing, mk});
        pts.push(...x.preview);
      });
      (r.peaks || []).forEach((p, i) => {
        L.marker([p.lat, p.lon], {icon: L.divIcon({className: "pkic", html: `⛰️<span>${esc(p.name)}</span>`, iconSize: [24, 24], iconAnchor: [12, 12]})}).addTo(map)
          .bindPopup(`<b>${esc(p.name)}</b>${p.region ? "<br>" + esc(p.region) : ""}<div style="margin-top:8px"><button class="pbtn" data-pkm="${i}">Ruta a la cumbre</button></div><div class="navrow">${trGlink(p.lat, p.lon, p.name)}</div>`);
        pts.push([p.lat, p.lon]);
      });
      if(r.place) pts.push([r.place.lat, r.place.lon]);
    }
    if(t.view && t.fitted === r) map.setView(t.view, t.zoom);
    else if(pts.length > 1) map.fitBounds(pts, {padding: [30, 30], maxZoom: 15});
    else map.setView(pts[0] || t.view || [-33.45, -70.6], pts.length ? 13 : (t.zoom || 10));
    t.fitted = r;
    if(t.sel != null && trLines.some(o => o.i === t.sel)) trSelect(t.sel, true);
    map.on("moveend", () => { const c = map.getCenter(); t.view = [c.lat, c.lng]; t.zoom = map.getZoom(); });
    // nombres de cerros solo al acercarse (lejos se amontonan)
    const zf = () => el.classList.toggle("zfar", map.getZoom() < 13); map.on("zoomend", zf); zf();
  }
  map.on("popupopen", e => {
    const n = e.popup.getElement();
    n.querySelectorAll("[data-rim]").forEach(x => x.onclick = () => trDetail(t.res.results[+x.dataset.rim]));
    n.querySelectorAll("[data-pkm]").forEach(x => x.onclick = () => trSearch(t.res.peaks[+x.dataset.pkm]));
  });
  if($("trArea")) $("trArea").onclick = () => { const c = map.getCenter(); trNearbyAt(c.lat, c.lng, false); };
  if($("trLoc")) $("trLoc").onclick = trNearby;
  setTimeout(() => map.invalidateSize(), 60);
}
async function trNearbyAt(lat, lon, isMe){
  const t = tr.trail;
  t.busy = isMe ? "Buscando senderos cerca de ti…" : "Buscando senderos en esta zona…"; t.det = null; tr.msg = null; trRender();
  try{
    t.res = await trFetch("/api/trails?near=1&lat=" + Number(lat).toFixed(4) + "&lon=" + Number(lon).toFixed(4), null, 200000);
    if(!isMe) t.res.near = "zona";
  }catch(e){ tr.msg = {ok: false, html: "⚠️ " + esc(trErr(e))}; }
  t.busy = false; trRender();
}

buildNav();
$("prev").onclick = () => { date = shift(date, -1); load(); };
$("next").onclick = () => { if(date < todayS){ date = shift(date, 1); load(); } };
$("dateLbl").onclick = () => { if(date !== todayS){ date = todayS; load(); } };
$("dateLbl").addEventListener("keydown", e => { if(e.key === "Enter") $("dateLbl").click(); });
$("btnReload").onclick = () => load(true);
// al volver a la app después de un rato, los datos se refrescan solos
document.addEventListener("visibilitychange", () => {
  if(!document.hidden && shownDate === date && Date.now() - loadedAt > 5 * 60e3){ load(true); loadWeather(); }
});
// si el service worker bajó una versión nueva de la página, recargar (salvo en medio de una conversación)
if("serviceWorker" in navigator){
  navigator.serviceWorker.addEventListener("message", e => {
    const typing = $("coachIn") && $("coachIn").value;
    if(e.data && e.data.type === "nt-update" && !coachMsgs.length && !coachBusy && !typing) location.reload();
  });
}
$("btnTrainer").onclick = () => trOpen();
$("tbHome").onclick = () => window.scrollTo({top: 0, behavior: "smooth"});
$("tbTrend").onclick = () => { const el = $("s-tend"); if(el) el.scrollIntoView({behavior: "smooth", block: "start"}); };
$("tbGym").onclick = () => trOpen((data && data.plan && data.plan.gym && data.plan.gym.day) || TR_DAYS[0][0]);
if(/^#(entrenador|sendero)$/.test(location.hash)) trOpen(location.hash === "#sendero" ? "trail" : TR_DAYS[0][0]);
load();
loadWeather();
