/* ATLAS · Viaje: el itinerario día a día (ajustable), guía con IA, recordatorios, documentos y QR offline.
 * Todo se guarda también en el teléfono: sin internet se ve la última copia (documentos incluidos). */
const $ = id => document.getElementById(id);
const esc = s => String(s == null ? "" : s).replace(/[&<>"']/g, c => ({"&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"}[c]));
const PID = localStorage.getItem("nt_pid") || "p1";
const hdr = () => ({"content-type": "application/json", "x-nt-pin": localStorage.getItem("nt_pin") || "", "x-nt-user": PID});
const CK = "nt_trip";
const norm = s => String(s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
const localISO = () => new Date().toLocaleDateString("en-CA");
const addD = (iso, n) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10); };
const longDate = iso => new Date(iso + "T12:00:00Z").toLocaleDateString("es-CL", {weekday: "long", day: "numeric", month: "long", timeZone: "UTC"});
const shortDate = iso => new Date(iso + "T12:00:00Z").toLocaleDateString("es-CL", {day: "numeric", month: "short", timeZone: "UTC"}).replace(".", "");
const place = c => String(c || "").replace(/\(.*?\)/g, "").split(/\s+-\s+|->|→|\//).pop().trim() || c;
const ctry = d => String(d.country || "").split("/").pop().trim();
const ICON = {
  home: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M3 21V8l9-5 9 5v13"/><path d="M9 21v-7h6v7"/></svg>',
  doc: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/></svg>',
  qr: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/><path d="M14 14h3v3M21 14v7h-4M17 21h-3v-3"/></svg>',
  chev: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>'
};
const KINDS = [["id", "Identidad"], ["visa", "Visas y permisos"], ["qr", "Códigos QR"], ["res", "Reservas y pasajes"], ["salud", "Seguro y salud"], ["otro", "Otros"]];
const KSHORT = {id: "ID", visa: "VISA", qr: "QR", res: "RES", salud: "+", otro: "DOC"};

let fresh = false, T = null, sel = null, view = "day", pos = null, editing = false, guide = {kind: null}, docF = "all";
const wx = {};
if(PID === "p4") $("tbPanel").href = "/garmin.html?u=p4";
else if(PID !== "p1") $("tbPanel").style.display = "none";

async function api(path, body){
  const r = await fetch(path, body ? {method: "POST", headers: hdr(), body: JSON.stringify(body)} : {headers: hdr()});
  const j = await r.json().catch(() => ({}));
  if(r.status === 401) throw new Error("Falta el PIN: abre ATLAS desde la pantalla de comida y vuelve.");
  if(!r.ok) throw new Error(j.error || "Error " + r.status);
  return j;
}

/* ---------- documentos guardados en el teléfono (IndexedDB) ---------- */
const idb = (() => {
  let dbp = null;
  const open = () => dbp = dbp || new Promise((ok, ko) => { const r = indexedDB.open("atlas-docs", 1); r.onupgradeneeded = () => r.result.createObjectStore("f"); r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });
  const tx = (mode, fn) => open().then(db => new Promise((ok, ko) => { const t = db.transaction("f", mode), st = t.objectStore("f"), q = fn(st); t.oncomplete = () => ok(q && q.result); t.onerror = () => ko(t.error); }));
  return { get: k => tx("readonly", s => s.get(k)), put: (k, v) => tx("readwrite", s => s.put(v, k)), del: k => tx("readwrite", s => s.delete(k)), keys: () => tx("readonly", s => s.getAllKeys()) };
})();
async function syncDocs(){
  const D = (T && T.docs) || [];
  try{
    const have = new Set(await idb.keys());
    for(const d of D) if(!have.has(d.id)){ try{ await idb.put(d.id, await api("/api/doc?id=" + d.id)); }catch(e){} }
    for(const k of have) if(!D.some(d => d.id === k)) await idb.del(k);
  }catch(e){}
  if(view === "docs") drawDocList();
}
async function docBlobUrl(d){
  let f = await idb.get(d.id).catch(() => null);
  if(!f){ f = await api("/api/doc?id=" + d.id); idb.put(d.id, f).catch(() => {}); }
  const bin = atob(f.data), u = new Uint8Array(bin.length);
  for(let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return URL.createObjectURL(new Blob([u], {type: f.mime}));
}
/* qué documentos sirven en un día: por fechas, por país, y la identidad en días de vuelo o frontera */
function docsFor(d){
  const txt = norm(d.plan + " " + d.move), travel = /vuelo|aeropuerto|frontera|ferry|fast boat/.test(txt), c = norm(ctry(d));
  return ((T && T.docs) || []).filter(x => {
    if(x.from || x.to){ const a = x.from || x.to, b = x.to || x.from; return d.date >= a && d.date <= b; }
    if(x.country) return c && (c.includes(norm(x.country)) || norm(x.country).includes(c)) && (x.kind !== "id" || travel);
    return travel && (x.kind === "id" || x.kind === "salud");
  });
}

/* ---------- carga: primero la copia del teléfono (offline), luego el servidor ---------- */
async function load(){
  try{ const c = JSON.parse(localStorage.getItem(CK) || "null"); if(c && c.days && !T){ T = c; if(T.days.length) pickToday(); render(); } }catch(e){}
  try{
    const j = await api("/api/trip");
    T = j; localStorage.setItem(CK, JSON.stringify(j));
    if(T.days.length && (!fresh || !sel || !T.days.some(d => d.date === sel))) pickToday();
    fresh = true;
    render(); syncDocs();
  }catch(e){
    if(!T) $("root").innerHTML = `<div class="card"><div class="trerr">⚠️ ${esc(e.message)}</div><a class="btn" href="/?home=1" style="display:block;text-align:center;text-decoration:none">Ir a ATLAS</a></div>`;
    else { const n = $("offline"); if(n) n.textContent = "Sin conexión: mostrando la última copia guardada."; }
  }
}
function pickToday(){
  const D = T.days, t = localISO();
  sel = (D.find(d => d.date === t) || {}).date || (t < D[0].date ? D[0].date : t > D[D.length - 1].date ? D[D.length - 1].date : (T.today || D[0].date));
}
const day = () => T.days.find(d => d.date === sel) || T.days[0];

/* ---------- pantalla ---------- */
function render(){
  ["day", "plan", "docs"].forEach(v => $("tb_" + v).classList.toggle("on", view === v));
  if(view === "docs") return renderDocs();
  if(!T || !T.days || !T.days.length) return renderImport();
  if(view === "plan") return renderPlan();
  const d = day(), t = localISO(), D = T.days;
  const before = t < D[0].date ? Math.round((Date.parse(D[0].date) - Date.parse(t)) / 864e5) : 0;
  $("who").textContent = d.extra ? place(d.city) + " · viaje propio" : "Día " + d.n + " de " + D.filter(x => !x.extra).length;
  const need = docsFor(d);
  $("root").innerHTML = `<div class="note" id="offline" style="margin:0 4px 8px"></div>
    ${before ? `<div class="card tripc count"><b>${before}</b> ${before === 1 ? "día" : "días"} para salir <small>${shortDate(D[0].date)} → ${shortDate(D[D.length - 1].date)} · ${D.length} días</small></div>` : ""}
    ${dayCard(d)}
    ${need.length ? needCard(need, d) : ""}
    ${guideCard(d)}
    ${remCard()}
    ${mustCard(d)}
    ${tipCard(d)}
    ${setCard()}`;
  bind(d);
  loadWx(d);
}

function stops(plan){
  return String(plan || "").split(/\s*(?:→|->)\s*|\s+\+\s+/).map(s => s.trim()).filter(Boolean).map(s => {
    const m = /\(([^)]*\d[^)]*)\)/.exec(s);
    return {name: s.replace(/\s*\([^)]*\)/g, "").replace(/^[A-ZÁÉÍÓÚa-záéíóú ]{3,14}:\s+/, x => x) || s, sub: m ? m[1] : ""};
  });
}
function dayCard(d){
  const D = T.days, i = D.indexOf(d), today = d.date === localISO();
  if(editing) return `<div class="card tripc dayc"><h2>Ajustar ${d.extra ? "el día" : "día " + d.n} <b>${shortDate(d.date)}</b></h2>
    ${[["city", "Dónde duermes"], ["plan", "Plan del día (separa con → o +)", 4], ["move", "Cómo moverte", 2], ["hotel", "Hotel"], ["tips", "Ojo / tips", 3], ["note", "Mis notas", 3]].map(([k, l, rows]) =>
      `<label class="tlab" for="f_${k}">${l}</label>${rows ? `<textarea class="trin" id="f_${k}" data-f="${k}" rows="${rows}">${esc(d[k])}</textarea>` : `<input class="trin" id="f_${k}" data-f="${k}" value="${esc(d[k])}">`}`).join("")}
    <div class="row2"><button class="btn" id="edSave">Guardar</button><button class="btn soft" id="edCancel">Cancelar</button></div>
    <div class="note">El itinerario es ajustable: lo que cambies queda para todos. Si vuelves a subir la planilla, la planilla manda.</div></div>`;
  const S = stops(d.plan);
  return `<section class="card tripc dayc">
    <div class="dnav"><button class="iconbtn" id="dPrev" ${i ? "" : "disabled"} aria-label="Día anterior">‹</button>
      <div><span class="dkick">${today ? "HOY · " : ""}${esc(ctry(d).toUpperCase())}</span><small>${longDate(d.date)}</small></div>
      <button class="iconbtn" id="dNext" ${i < D.length - 1 ? "" : "disabled"} aria-label="Día siguiente">›</button></div>
    <h1 class="dcity">${esc(place(d.city))}</h1>
    <div class="chips"><span class="chip wxc" id="wxLine" hidden></span>${place(d.city) !== d.city ? `<span class="chip">${esc(d.city)}</span>` : ""}</div>
    ${d.hotel ? `<div class="hotel">${ICON.home}<div>${esc(d.hotel).replace(/ · /, "<br>")}</div></div>` : ""}
    <div class="lbl">EL PLAN</div>
    <ol class="stops">${S.map((s, k) => `<li class="${k ? "" : "first"}"><i></i><div><b>${esc(s.name)}</b>${s.sub ? `<small>${esc(s.sub)}</small>` : ""}</div></li>`).join("")}</ol>
    ${d.move || d.tips ? `<div class="g2">${d.move ? `<div class="dbox"><b>Cómo moverte</b>${esc(d.move)}</div>` : ""}${d.tips ? `<div class="dbox warn"><b>Ojo</b>${esc(d.tips)}</div>` : ""}</div>` : ""}
    ${d.book ? `<div class="dbox warn"><b>Reservar antes</b>${esc(d.book)}</div>` : ""}
    ${d.note ? `<div class="dbox mine"><b>Mis notas</b>${esc(d.note)}</div>` : ""}
    <div class="row2">${today ? "" : `<button class="btn soft" id="dToday">Ir a hoy</button>`}<button class="btn soft" id="dEdit">Ajustar este día</button></div></section>`;
}
function needCard(L, d){
  return `<section class="card needc"><div class="lbl" style="color:#fcd34d;margin-top:0">${d.date === localISO() ? "HOY LOS VAS A NECESITAR" : "ESE DÍA VAS A NECESITAR"}</div>
    ${L.map(x => `<button class="needr" data-doc="${esc(x.id)}"><span class="nic k_${x.kind}">${x.kind === "qr" ? ICON.qr : ICON.doc}</span><span class="ntx"><b>${esc(x.title)}</b><small>${esc([KSHORT[x.kind], x.who].filter(Boolean).join(" · "))}</small></span><span class="nmo">Mostrar</span></button>`).join("")}</section>`;
}

/* ---------- guía: restaurantes / eventos / cerca / preguntar ---------- */
const PREF_JP = {tokio: "tokyo", sendai: "miyagi", hakodate: "hokkaido", sapporo: "hokkaido", nagoya: "aichi", takayama: "gifu", kanazawa: "ishikawa", kioto: "kyoto", kyoto: "kyoto", osaka: "osaka", okayama: "okayama", hiroshima: "hiroshima", fukuoka: "fukuoka", nara: "nara", kobe: "hyogo", nagasaki: "nagasaki", kumamoto: "kumamoto"};
const KO = {seul: "서울", busan: "부산", jeonju: "전주", gyeongju: "경주", suwon: "수원"};
function foodLinks(d){
  const p = norm(place(d.city)), lat = pos ? pos.lat : d.lat, lon = pos ? pos.lon : d.lon, L = [];
  const gm = lat != null ? `https://www.google.com/maps/search/restaurantes/@${lat},${lon},15z` : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent("restaurantes " + place(d.city))}`;
  if(d.cc === "JP") L.push(["Tabelog", `https://tabelog.com/en/${PREF_JP[p] ? PREF_JP[p] + "/" : ""}rstLst/?SrtT=rt`]);
  if(d.cc === "KR") L.push(["Naver Map", `https://map.naver.com/p/search/${encodeURIComponent((KO[p] || place(d.city)) + " 맛집")}`]);
  if(d.cc === "CN"){ L.push(["Amap", `https://uri.amap.com/search?keyword=${encodeURIComponent("美食")}${lon != null ? `&center=${lon},${lat}` : ""}&radius=3000`]); L.push(["Dianping", "https://m.dianping.com/"]); }
  else L.push(["Google Maps", gm]);
  return L.map(([n, u], i) => `<a class="pill${i ? "" : " on"}" href="${esc(u)}" target="_blank" rel="noopener">${n} ↗</a>`).join("");
}
function guideCard(d){
  const g = guide, K = [["food", "Dónde comer", d.cc === "JP" ? "Tabelog, cerca del plan" : "lo mejor evaluado"], ["events", "Eventos hoy", "ferias, festivales"], ["near", "Qué hay cerca", "según dónde estás"], ["ask", "Preguntar", "lo que necesites"]];
  let body = "";
  if(g.kind === "ask" && !g.busy && !g.data) body = `<label class="tlab" for="gQ">Tu pregunta</label><textarea class="trin" id="gQ" rows="2" placeholder="Ej: ¿dónde cambio plata cerca del hotel?"></textarea><button class="btn" id="gAsk">Preguntar</button>`;
  if(g.busy) body = `<div class="state" style="padding:18px"><div class="spinner"></div>Buscando en internet…</div>`;
  else if(g.err) body += `<div class="trerr">⚠️ ${esc(g.err)}</div>`;
  else if(g.data){
    body += (g.data.items || []).map(x => `<article class="gres"><div class="gh"><h3>${esc(x.name)}</h3>${x.rating ? `<span class="grat">${esc(x.rating)}</span>` : ""}${x.price ? `<span class="gpr">${esc(x.price)}</span>` : ""}</div>
      <p>${esc(x.why)}</p><div class="gf"><span>${[x.where, x.when].filter(Boolean).map(esc).join(" · ")}</span>
      ${x.url ? `<a href="${esc(x.url)}" target="_blank" rel="noopener">Fuente ↗</a>` : ""}${g.kind !== "events" && g.kind !== "ask" ? `<a href="https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(x.name + " " + (x.where || "") + " " + (g.data.place || ""))}" target="_blank" rel="noopener">Cómo llegar ↗</a>` : ""}</div></article>`).join("");
    if(g.data.note) body += `<div class="note">${esc(g.data.note)}</div>`;
    body += `<div class="note">${g.data.cached ? "Búsqueda guardada · " : ""}<a href="#" id="gFresh">Buscar de nuevo</a></div>`;
  }
  return `<section class="card tripc guidec"><h2>GUÍA DE ${esc(place(d.city).toUpperCase())} <span class="hint">busca en internet</span></h2>
    <div class="gtiles">${K.map(([k, l, s]) => `<button class="gtile${g.kind === k ? " on" : ""}" data-g="${k}"><b>${l}</b><small>${s}</small></button>`).join("")}</div>
    ${!g.kind || g.kind === "food" ? `<div class="pills">${foodLinks(d)}</div>` : ""}
    ${body}</section>`;
}
async function runGuide(kind, fresh, q){
  const d = day();
  guide = {kind, busy: true}; render();
  if((kind === "near" || kind === "food") && !pos) pos = await getPos();
  try{ guide.data = await api("/api/trip/ai", {kind, date: d.date, lat: pos ? pos.lat : "", lon: pos ? pos.lon : "", fresh: !!fresh, q: q || ""}); }
  catch(e){ guide.err = e.message; }
  guide.busy = false; render();
}
function getPos(){
  return new Promise(res => {
    if(!navigator.geolocation) return res(null);
    navigator.geolocation.getCurrentPosition(p => res({lat: +p.coords.latitude.toFixed(4), lon: +p.coords.longitude.toFixed(4)}), () => res(null), {timeout: 12000, maximumAge: 300000});
  });
}

/* ---------- recordatorios de reservas ---------- */
function remCard(){
  const t = localISO(), R = (T.reminders || []).filter(r => !r.done);
  const late = R.filter(r => r.date && r.date < t).sort((a, b) => a.date < b.date ? -1 : 1);
  const soon = R.filter(r => r.date && r.date >= t && r.date <= addD(t, 21)).sort((a, b) => a.date < b.date ? -1 : 1);
  const undated = R.filter(r => !r.date && /alta|ya/i.test((r.prio || "") + (r.when || "")));
  const row = r => `<label class="rem${r.date && r.date < t ? " late" : ""}"><input type="checkbox" data-rem="${esc(r.id)}"><span><b>${esc(r.what.replace(/^Abre la venta: /, "Tren: "))}</b>
    <small>${r.date ? (r.date === t ? "HOY" : shortDate(r.date)) : esc(r.when || "Sin fecha")}${/^Abre la venta/.test(r.what) ? " · abre la venta" : ""}${r.for ? " · para el " + shortDate(r.for) : ""}${r.note ? " · " + esc(r.note) : ""}</small></span></label>`;
  return `<section class="card tripc remc"><h2>RESERVAS QUE VIENEN ${late.length ? `<span class="bad">${late.length} ${late.length === 1 ? "atrasada" : "atrasadas"}</span>` : ""}</h2>
    ${late.map(row).join("")}${soon.map(row).join("")}
    ${undated.length ? `<details><summary class="rgrp">Pendientes sin fecha (${undated.length})</summary>${undated.map(row).join("")}</details>` : ""}
    ${!late.length && !soon.length && !undated.length ? `<div class="note" style="margin:0">Nada pendiente por ahora ✓</div>` : ""}
    <details class="radd"><summary>+ Agregar recordatorio</summary><label class="tlab" for="rWhat">Qué hay que hacer</label><input class="trin" id="rWhat" placeholder="Ej: comprar tren a Kandy"><label class="tlab" for="rDate">Cuándo</label><input class="trin" id="rDate" type="date" value="${t}"><button class="btn soft" id="rAdd">Agregar</button></details></section>`;
}

/* ---------- imprescindibles y tips ---------- */
function mustCard(d){
  if(d.extra) return "";
  const M = (T.musts || []).filter(m => { const r = /(\d+)(?:\s*-\s*(\d+))?/.exec(m.day || ""); return r && d.n >= Number(r[1]) - 2 && d.n <= Number(r[2] || r[1]) + 2; });
  if(!M.length) return "";
  return `<section class="card tripc mustc"><h2>IMPRESCINDIBLES DE ESTOS DÍAS</h2>${M.map(m => `<label class="must${m.seen ? " seen" : ""}"><input type="checkbox" data-must="${esc(m.what)}" ${m.seen ? "checked" : ""}><span>${esc(m.what)}<small>${esc(m.zone)} · día ${esc(m.day)}</small></span></label>`).join("")}
    <div class="note">Viajeros Callejeros · Mochileando por el Mundo</div></section>`;
}
function tipCard(d){
  const c = norm(ctry(d));
  const L = (T.tips || []).filter(x => { const w = norm(x.where); return !w || /todos|general/.test(w) || (c && (w.includes(c.slice(0, 5)) || c.includes(w.slice(0, 5)))); });
  if(!L.length) return "";
  return `<details class="card tripc"><summary><h2 style="margin:0">TIPS DE ${esc(ctry(d).toUpperCase())} <b>${L.length}</b></h2></summary>${L.map(x => `<div class="tipr"><b>${esc(x.topic)}</b> ${esc(x.tip)}</div>`).join("")}</details>`;
}
function setCard(){
  return `<details class="card tripc"><summary><h2 style="margin:0">AVISO DE LA MAÑANA</h2></summary>
    <p class="note" style="margin-top:8px">Llega a la hora del país donde estés: el plan del día y lo que abre venta ese día.</p>
    <button class="btn soft" id="pushBtn">Activar aviso diario</button></details>`;
}

/* ---------- importar / ajustar el itinerario ---------- */
function renderImport(){
  $("root").innerHTML = `<div class="card tripc"><h2>TU VIAJE</h2><p class="note" style="font-size:13.5px">Sube la planilla del itinerario (.xlsx) y ATLAS lo arma día a día: dónde duermes, plan, cómo moverte, hoteles, trenes que abren venta, imprescindibles y tips. Puedes subir varias juntas (viaje + extensión).</p>
    <label class="tlab" for="xIn">Planillas</label><input type="file" id="xIn" accept=".xlsx" multiple class="trin"><div id="setMsg"></div></div>`;
  $("xIn").onchange = importFiles;
}
async function importFiles(e){
  const files = [...e.target.files]; if(!files.length) return;
  const msg = $("setMsg"); msg.innerHTML = `<div class="state" style="padding:14px"><div class="spinner"></div>Leyendo la planilla y ubicando cada ciudad…</div>`;
  try{
    const enc = await Promise.all(files.map(f => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok({name: f.name, data: String(r.result).split(",")[1]}); r.onerror = ko; r.readAsDataURL(f); })));
    T = await api("/api/trip/import", {files: enc}); localStorage.setItem(CK, JSON.stringify(T)); pickToday(); view = "day"; render();
    window.scrollTo(0, 0);
  }catch(err){ msg.innerHTML = `<div class="trerr">⚠️ ${esc(err.message)}</div>`; }
}
async function op(o){
  try{ T = await api("/api/trip/op", o); localStorage.setItem(CK, JSON.stringify(T)); }
  catch(e){ alert(e.message); }
  render();
}

/* ---------- itinerario completo ---------- */
const CCOL = ["#5eead4", "#38bdf8", "#a78bfa", "#f472b6", "#fbbf24", "#4ade80", "#fb923c", "#60a5fa"];
function renderPlan(){
  const t = localISO(), D = T.days, seg = [];
  D.forEach(d => { const c = ctry(d); if(!seg.length || seg[seg.length - 1].c !== c) seg.push({c, n: 0, from: d.date}); seg[seg.length - 1].n++; seg[seg.length - 1].to = d.date; });
  const d = day();
  $("who").textContent = D.length + " días";
  $("root").innerHTML = `<section class="card tripc"><h2>ITINERARIO <b>${shortDate(D[0].date)} → ${shortDate(D[D.length - 1].date)}</b></h2>
    <div class="cbar" aria-hidden="true">${seg.map((s, i) => `<span style="flex:${s.n};background:${CCOL[i % CCOL.length]}"></span>`).join("")}</div>
    <div class="note" style="margin-top:6px">${seg.length} tramos · ${new Set(seg.map(s => s.c)).size} países</div>
    ${seg.map((s, i) => `<div class="pgrp"><b style="color:${CCOL[i % CCOL.length]}">${esc(s.c.toUpperCase())}</b><span>${shortDate(s.from)} – ${shortDate(s.to)} · ${s.n} ${s.n === 1 ? "día" : "días"}</span></div>` +
      D.filter(x => x.date >= s.from && x.date <= s.to).map(x => `<button class="prow${x.date === t ? " today" : ""}" data-go="${x.date}"><span>${shortDate(x.date)}</span><b>${esc(place(x.city))}${x.extra ? ` <em>solo tú</em>` : x.edited ? ` <em>editado</em>` : ""}</b><small>${esc(String(x.plan).slice(0, 90))}</small></button>`).join("")).join("")}</section>
    <section class="card tripc shiftc"><h2>¿CAMBIÓ EL PLAN?</h2>
      <p class="note" style="margin-top:0">Corre todo desde el ${shortDate(d.date)} (${esc(place(d.city))}) con sus recordatorios de trenes, o sube la versión nueva de la planilla (la planilla manda; lo marcado como hecho o visto se conserva).</p>
      <div class="pills"><button class="pill" data-shift="-1">− 1 día</button><button class="pill" data-shift="1">+ 1 día</button><button class="pill" data-shift="2">+ 2 días</button><button class="pill" data-shift="3">+ 3 días</button></div>
      <label class="tlab" for="xIn">Subir planilla (.xlsx)</label><input type="file" id="xIn" accept=".xlsx" multiple class="trin">
      <div class="note">${T.updated ? "Última importación: " + new Date(T.updated).toLocaleString("es-CL") + (T.files ? " · " + T.files.map(esc).join(", ") : "") : ""}</div><div id="setMsg"></div></section>`;
  document.querySelectorAll("[data-go]").forEach(b => b.onclick = () => { sel = b.dataset.go; view = "day"; editing = false; guide = {kind: null}; render(); window.scrollTo(0, 0); });
  bindShift(d);
  $("xIn").onchange = importFiles;
  const tr = document.querySelector(".prow.today") || document.querySelector(`[data-go="${sel}"]`); if(tr) tr.scrollIntoView({block: "center"});
}
function bindShift(d){
  document.querySelectorAll("[data-shift]").forEach(b => b.onclick = () => {
    const n = Number(b.dataset.shift);
    if(confirm(`¿Correr ${n > 0 ? "+" : ""}${n} ${Math.abs(n) === 1 ? "día" : "días"} todo el itinerario desde el ${shortDate(d.date)}?` + (n < 0 ? "\nSe pierde el día anterior a este." : "\nSe agregan días libres en " + place(d.city) + ".") + "\nEsto cambia el viaje para todos.")) op({t: "shift", from: d.date, by: n});
  });
}

/* ---------- documentos ---------- */
function renderDocs(){
  const D = (T && T.docs) || [];
  $("who").textContent = D.length + " documentos";
  const d = T && T.days && T.days.length ? T.days.find(x => x.date === localISO()) || day() : null;
  const need = d ? docsFor(d) : [];
  $("root").innerHTML = `<div class="dochead"><div><h1>Documentos</h1><small>${D.length} guardados · disponibles sin internet</small></div><button class="btn addbtn" id="docAdd">+ Agregar</button></div>
    ${need.length ? needCard(need, d) : ""}
    <div class="pills">${[["all", "Todos"]].concat(KINDS).filter(([k]) => k === "all" || D.some(x => x.kind === k)).map(([k, l]) => `<button class="pill${docF === k ? " on" : ""}" data-df="${k}">${l}</button>`).join("")}</div>
    <div id="docList"></div>
    <div class="note" style="padding:0 4px">Se comparten con todos los perfiles y quedan guardados en este teléfono. En iPhone, instala ATLAS en la pantalla de inicio (Compartir → Agregar a inicio) para que no se borren.</div>`;
  drawDocList();
  $("docAdd").onclick = () => docForm();
  document.querySelectorAll("[data-df]").forEach(b => b.onclick = () => { docF = b.dataset.df; renderDocs(); });
  bindDocBtns();
}
async function drawDocList(){
  const box = $("docList"); if(!box) return;
  const D = ((T && T.docs) || []).filter(x => docF === "all" || x.kind === docF);
  let have = new Set(); try{ have = new Set(await idb.keys()); }catch(e){}
  box.innerHTML = D.length ? KINDS.map(([k, l]) => { const L = D.filter(x => x.kind === k); return L.length ? `<div class="lbl">${l.toUpperCase()}</div>` + L.map(x =>
    `<button class="docr" data-doc="${esc(x.id)}"><span class="dk">${KSHORT[x.kind]}</span><span class="ntx"><b>${esc(x.title)}${x.who ? " · " + esc(x.who) : ""}</b><small>${esc(docWhen(x))}${have.has(x.id) ? " · offline ✓" : ""}</small></span>${ICON.chev}</button>`).join("") : ""; }).join("")
    : `<div class="card tripc"><p class="note" style="margin:0;font-size:13.5px">Agrega pasaportes, visas (e-Visa India, ETA Sri Lanka, e-VOA Indonesia, K-ETA), seguro, pasajes y los QR de trenes, museos o vuelos. Aparecen solos el día que los necesitas.</p></div>`;
  bindDocBtns();
}
const docWhen = x => x.from || x.to ? "Se muestra " + (x.from && x.to && x.from !== x.to ? "del " + shortDate(x.from) + " al " + shortDate(x.to) : "el " + shortDate(x.from || x.to)) : x.country ? "Se muestra en " + x.country : x.kind === "id" || x.kind === "salud" ? "Se muestra en días de vuelo" : "Siempre a mano";
function bindDocBtns(){ document.querySelectorAll("[data-doc]").forEach(b => b.onclick = () => showDoc(b.dataset.doc)); }

/* visor a pantalla completa, fondo blanco (para que lean el QR) */
async function showDoc(id){
  const x = ((T && T.docs) || []).find(d => d.id === id); if(!x) return;
  const ov = $("docov");
  ov.innerHTML = `<div class="dvh"><button class="dvx" id="dvClose" aria-label="Cerrar">✕</button><div><h2>${esc(x.title)}</h2><small>${esc([x.who, docWhen(x)].filter(Boolean).join(" · "))}</small></div></div>
    <div class="dvbody" id="dvBody"><div class="state"><div class="spinner"></div></div></div>
    ${x.kind === "qr" ? `<p class="dvtip">Sube el brillo al máximo para que lo lean bien. Funciona sin internet.</p>` : ""}
    <div class="dvact"><button id="dvOpen">Abrir original</button><button id="dvShare" class="dark">${x.kind === "qr" ? "Guardar para Wallet" : "Compartir"}</button></div>
    <details class="dvmore"><summary>Editar o borrar</summary>${docFields(x)}<div class="dvact"><button id="dvSave" class="dark">Guardar cambios</button><button id="dvDel">Borrar</button></div></details>`;
  ov.hidden = false; document.body.style.overflow = "hidden";
  const close = () => { ov.hidden = true; ov.innerHTML = ""; document.body.style.overflow = ""; };
  $("dvClose").onclick = close;
  let url = null;
  try{
    url = await docBlobUrl(x);
    $("dvBody").innerHTML = x.mime === "application/pdf" ? `<iframe src="${url}" title="${esc(x.title)}"></iframe>` : `<img src="${url}" alt="${esc(x.title)}">`;
  }catch(e){ $("dvBody").innerHTML = `<div class="trerr">⚠️ No está guardado en este teléfono y no hay conexión.</div>`; }
  $("dvOpen").onclick = () => url && window.open(url, "_blank");
  $("dvShare").onclick = async () => {
    if(!url) return;
    const blob = await (await fetch(url)).blob(), file = new File([blob], x.title.replace(/[^\w\- ]+/g, "") + (x.mime === "application/pdf" ? ".pdf" : ".jpg"), {type: x.mime});
    if(navigator.canShare && navigator.canShare({files: [file]})) navigator.share({files: [file], title: x.title}).catch(() => {});
    else window.open(url, "_blank");
    if(x.kind === "qr") alert("Para tenerlo en Apple Wallet: guarda la imagen en Fotos y ábrela con la app gratuita Pass2U Wallet («Crear pase» → escanear desde foto).");
  };
  $("dvSave").onclick = async () => { try{ const r = await api("/api/doc/edit", Object.assign({id: x.id}, readDocFields())); T.docs = r.docs; localStorage.setItem(CK, JSON.stringify(T)); close(); render(); }catch(e){ alert(e.message); } };
  $("dvDel").onclick = async () => {
    if(!confirm("¿Borrar «" + x.title + "» para todos? No se puede deshacer.")) return;
    try{ const r = await api("/api/doc/del", {id: x.id}); T.docs = r.docs; idb.del(x.id).catch(() => {}); localStorage.setItem(CK, JSON.stringify(T)); close(); render(); }catch(e){ alert(e.message); }
  };
}
function docFields(x){
  x = x || {};
  const countries = [...new Set(((T && T.days) || []).map(ctry))].filter(Boolean);
  return `<label class="tlab" for="dTitle">Nombre</label><input class="trin" id="dTitle" value="${esc(x.title || "")}" placeholder="Ej: e-Visa India">
    <label class="tlab" for="dKind">Tipo</label><select class="trin" id="dKind">${KINDS.map(([k, l]) => `<option value="${k}" ${x.kind === k ? "selected" : ""}>${l}</option>`).join("")}</select>
    <label class="tlab" for="dWho">De quién</label><input class="trin" id="dWho" list="dWhoL" value="${esc(x.who || "")}" placeholder="Ej: Nico, Jaime o Todos"><datalist id="dWhoL"><option value="Todos"><option value="Nico"><option value="Jaime"><option value="Chris"></datalist>
    <div class="g2"><div><label class="tlab" for="dFrom">Mostrar desde</label><input class="trin" type="date" id="dFrom" value="${esc(x.from || "")}"></div><div><label class="tlab" for="dTo">hasta</label><input class="trin" type="date" id="dTo" value="${esc(x.to || "")}"></div></div>
    <label class="tlab" for="dCountry">o en todo un país</label><select class="trin" id="dCountry"><option value="">—</option>${countries.map(c => `<option ${x.country === c ? "selected" : ""}>${esc(c)}</option>`).join("")}</select>`;
}
const readDocFields = () => ({title: $("dTitle").value, kind: $("dKind").value, who: $("dWho").value, from: $("dFrom").value, to: $("dTo").value, country: $("dCountry").value});
function docForm(){
  const ov = $("docov");
  ov.innerHTML = `<div class="dvh"><button class="dvx" id="dvClose" aria-label="Cerrar">✕</button><div><h2>Agregar documento</h2><small>Foto, captura del QR o PDF</small></div></div>
    <div class="dvform"><label class="tlab" for="dFile">Archivo</label><input class="trin" type="file" id="dFile" accept="image/*,application/pdf">${docFields({kind: "id"})}
    <div class="dvact"><button id="dvAddGo" class="dark">Guardar</button></div><div id="dvMsg"></div>
    <p class="dvtip" style="text-align:left">Tip: el PDF de una visa suele ser liviano. Si un PDF pesa más de 700 KB, sube una captura de la página importante.</p></div>`;
  ov.hidden = false; document.body.style.overflow = "hidden";
  $("dvClose").onclick = () => { ov.hidden = true; ov.innerHTML = ""; document.body.style.overflow = ""; };
  $("dFile").onchange = () => { const f = $("dFile").files[0]; if(f && !$("dTitle").value) $("dTitle").value = f.name.replace(/\.[^.]+$/, "").slice(0, 60); };
  $("dvAddGo").onclick = async () => {
    const f = $("dFile").files[0], msg = $("dvMsg");
    if(!f) return msg.innerHTML = `<div class="trerr">Elige un archivo.</div>`;
    msg.innerHTML = `<div class="state" style="padding:12px"><div class="spinner"></div>Guardando…</div>`;
    try{
      const {mime, data} = f.type === "application/pdf" ? {mime: f.type, data: await b64(f)} : await shrink(f, $("dKind").value === "qr");
      const r = await api("/api/doc/add", Object.assign({mime, data}, readDocFields()));
      T.docs = r.docs; localStorage.setItem(CK, JSON.stringify(T));
      const nd = r.docs[r.docs.length - 1]; if(nd) idb.put(nd.id, {mime, data}).catch(() => {});
      ov.hidden = true; ov.innerHTML = ""; document.body.style.overflow = ""; view = "docs"; render();
    }catch(e){ msg.innerHTML = `<div class="trerr">⚠️ ${esc(e.message)}</div>`; }
  };
}
const b64 = f => new Promise((ok, ko) => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(",")[1]); r.onerror = ko; r.readAsDataURL(f); });
/* fotos: se achican a ~1800 px (los QR se mantienen nítidos) para que viajen livianas */
async function shrink(f, sharp){
  const img = await new Promise((ok, ko) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => ko(new Error("No pude leer la imagen.")); i.src = URL.createObjectURL(f); });
  const max = 1800, k = Math.min(1, max / Math.max(img.width, img.height)), c = document.createElement("canvas");
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  const g = c.getContext("2d"); g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
  for(const q of sharp ? [.92, .85, .75] : [.85, .75, .6, .5]){
    const data = c.toDataURL("image/jpeg", q).split(",")[1];
    if(data.length * .75 < 700 * 1024) return {mime: "image/jpeg", data};
  }
  throw new Error("La imagen es demasiado grande incluso comprimida.");
}

/* ---------- clima del lugar ---------- */
async function loadWx(d){
  if(d.lat == null) return;
  const show = w => { const x = (w.days || []).find(z => z.date === d.date), el = $("wxLine"); if(x && el){ el.textContent = `${x.txt} · ${x.min}°–${x.max}° · lluvia ${x.rain}%`; el.hidden = false; } };
  if(wx[d.date]) return show(wx[d.date]);
  if(Math.abs((Date.parse(d.date) - Date.now()) / 864e5) > 6.5) return;
  try{ wx[d.date] = await api("/api/trip/weather?date=" + d.date); show(wx[d.date]); }catch(e){}
}

/* ---------- eventos ---------- */
function bind(d){
  const go = n => { const D = T.days, i = D.indexOf(d) + n; if(D[i]){ sel = D[i].date; guide = {kind: null}; render(); } };
  if($("dPrev")){ $("dPrev").onclick = () => go(-1); $("dNext").onclick = () => go(1); }
  if($("dToday")) $("dToday").onclick = () => { pickToday(); guide = {kind: null}; render(); };
  if($("dEdit")) $("dEdit").onclick = () => { editing = true; render(); };
  if($("edCancel")) $("edCancel").onclick = () => { editing = false; render(); };
  if($("edSave")) $("edSave").onclick = () => { const f = {}; document.querySelectorAll("[data-f]").forEach(x => { if(x.value !== (d[x.dataset.f] || "")) f[x.dataset.f] = x.value; }); editing = false; op({t: "day", date: d.date, fields: f}); };
  document.querySelectorAll("[data-g]").forEach(b => b.onclick = () => {
    const k = b.dataset.g;
    if(k === "ask"){ guide = {kind: "ask"}; render(); return; }
    if(guide.kind === k && !guide.busy){ guide = {kind: null}; render(); return; }
    runGuide(k);
  });
  if($("gAsk")) $("gAsk").onclick = () => { const q = $("gQ").value.trim(); if(q) runGuide("ask", true, q); };
  if($("gFresh")) $("gFresh").onclick = e => { e.preventDefault(); if(guide.kind === "ask"){ guide = {kind: "ask"}; render(); } else runGuide(guide.kind, true); };
  document.querySelectorAll("[data-rem]").forEach(c => c.onchange = () => op({t: "rem", id: c.dataset.rem, done: c.checked}));
  document.querySelectorAll("[data-must]").forEach(c => c.onchange = () => op({t: "must", what: c.dataset.must, seen: c.checked}));
  if($("rAdd")) $("rAdd").onclick = () => { const w = $("rWhat").value.trim(), dt = $("rDate").value; if(w && dt) op({t: "rem_add", what: w, date: dt}); };
  bindDocBtns();
  bindPush();
}

/* ---------- aviso de la mañana (mismo sistema del panel, para cualquier perfil) ---------- */
const b64key = s => { const p = "=".repeat((4 - s.length % 4) % 4), r = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(r, c => c.charCodeAt(0)); };
async function bindPush(){
  const b = $("pushBtn"); if(!b) return;
  if(!("serviceWorker" in navigator) || !("PushManager" in window)){ b.disabled = true; b.textContent = "En iPhone: primero agrega ATLAS a la pantalla de inicio"; return; }
  const at = localStorage.getItem("nt_push_at"); if(at) b.textContent = "Activo a las " + at + " · cambiar";
  b.onclick = async () => {
    try{
      const reg = await navigator.serviceWorker.register("/sw.js"); await navigator.serviceWorker.ready;
      const hour = prompt("¿A qué hora quieres el aviso de la mañana? (hora del país donde estés)", localStorage.getItem("nt_push_at") || "07:30");
      if(hour == null) return;
      if(!/^\d{1,2}:\d{2}$/.test(hour.trim())) return alert("Usa el formato HH:MM, por ejemplo 07:30.");
      if(await Notification.requestPermission() !== "granted") return alert("Sin permiso de notificaciones no puedo avisarte.");
      const k = await api("/api/push/key");
      const s = (await reg.pushManager.getSubscription()) || await reg.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: b64key(k.key)});
      await api("/api/push/subscribe", {sub: s.toJSON(), hour: hour.trim()});
      localStorage.setItem("nt_push_at", hour.trim()); b.textContent = "Activo a las " + hour.trim() + " · cambiar";
      api("/api/push/test", {sub: s.toJSON()}).catch(() => {});
    }catch(e){ alert("No pude activar el aviso: " + (e.message || e)); }
  };
}

$("btnReload").onclick = () => { guide = {kind: null}; load(); };
$("tb_day").onclick = () => { view = "day"; editing = false; render(); window.scrollTo(0, 0); };
$("tb_plan").onclick = () => { view = "plan"; render(); };
$("tb_docs").onclick = () => { view = "docs"; render(); window.scrollTo(0, 0); };
if(location.hash === "#docs") view = "docs";
if("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
load();
