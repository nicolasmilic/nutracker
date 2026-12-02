/*
 * Senderos: busca la ruta en OpenStreetMap (gratis, sin key) y le agrega la
 * altimetría con Open-Meteo. Todo corre en el servidor (Render), así que no
 * depende de tener el PC prendido.
 *   1. Nominatim encuentra el lugar ("Cerro La Campana", "Salto de Apoquindo").
 *   2. Overpass trae los senderos de los alrededores:
 *      - rutas de senderismo con nombre (relaciones route=hiking), y
 *      - "ruta a la cumbre": camino más corto por senderos desde cada acceso
 *        (donde un sendero toca un camino) hasta el lugar.
 *   3. Open-Meteo da la altura de hasta 100 puntos por consulta.
 */
"use strict";
const https = require("https");
const { haversine } = require("./garminwrite");

const UA = "NuTracker/1.0 (uso personal)";
// servidores públicos de Overpass (a veces alguno está caído o lento: se prueban en carrera)
const OVERPASS = [["overpass-api.de", "/api/interpreter"], ["maps.mail.ru", "/osm/tools/overpass/api/interpreter"],
  ["overpass.private.coffee", "/api/interpreter"], ["overpass.kumi.systems", "/api/interpreter"]];

function get(host, path, opts) {
  return new Promise((resolve, reject) => {
    const r = https.request({ method: opts && opts.body ? "POST" : "GET", hostname: host, path,
      headers: Object.assign({ "User-Agent": UA, Accept: "application/json" },
        opts && opts.body ? { "Content-Type": "application/x-www-form-urlencoded", "Content-Length": Buffer.byteLength(opts.body) } : {}) }, resp => {
      let d = "";
      resp.on("data", c => d += c);
      resp.on("end", () => {
        if (resp.statusCode !== 200) return reject(new Error(host + " respondió " + resp.statusCode));
        try { resolve(JSON.parse(d)); } catch (e) { reject(new Error("Respuesta inválida de " + host)); }
      });
    });
    r.on("error", reject);
    r.setTimeout((opts && opts.timeout) || 30000, () => r.destroy(new Error(host + " tardó demasiado")));
    if (opts && opts.body) r.write(opts.body);
    r.end();
  });
}

async function overpass(q) {
  const body = "data=" + encodeURIComponent(q);
  // servidor lleno (429/502/504): reintentar con espera creciente
  const one = async ([h, p]) => {
    for (let i = 0, wait = 2000; ; i++, wait *= 2) {
      try {
        const j = await get(h, p, { body, timeout: 70000 });
        if (!j || !Array.isArray(j.elements)) throw new Error("Overpass sin datos");
        return j;
      } catch (e) {
        if (i >= 3 || !/ (429|502|503|504)$/.test(e.message)) throw e;
        await new Promise(r => setTimeout(r, wait));
      }
    }
  };
  const race = list => new Promise((resolve, reject) => {
    let fails = 0;
    list.forEach(s => one(s).then(resolve, e => { if (++fails === list.length) reject(e); }));
  });
  try { return await race(OVERPASS.slice(0, 2)); }
  catch (e) {
    return race(OVERPASS.slice(2)).catch(() => {
      throw Object.assign(new Error("OpenStreetMap (Overpass) no responde ahora; prueba en un rato o sube un GPX."), { status: 503 });
    });
  }
}

/* une tramos sueltos en una sola línea (encadenando por el extremo más cercano) */
function stitch(segs) {
  segs = segs.filter(s => s.length > 1).map(s => s.slice());
  if (!segs.length) return [];
  segs.sort((a, b) => b.length - a.length);
  let line = segs.shift();
  while (segs.length) {
    let best = -1, bestD = Infinity, mode = 0;
    const head = line[0], tail = line[line.length - 1];
    segs.forEach((s, i) => {
      const a = s[0], b = s[s.length - 1];
      [[haversine(tail, a), 0], [haversine(tail, b), 1], [haversine(head, b), 2], [haversine(head, a), 3]]
        .forEach(([d, m]) => { if (d < bestD) { bestD = d; best = i; mode = m; } });
    });
    if (bestD > 3000) break; // tramo lejano: probablemente otro sendero
    const s = segs.splice(best, 1)[0];
    if (mode === 0) line = line.concat(s.slice(1));
    else if (mode === 1) line = line.concat(s.reverse().slice(1));
    else if (mode === 2) line = s.concat(line.slice(1));
    else line = s.reverse().concat(line.slice(1));
  }
  return line;
}

function length(pts) { let d = 0; for (let i = 1; i < pts.length; i++) d += haversine(pts[i - 1], pts[i]); return d; }

/* reduce puntos manteniendo la forma (distancia mínima entre puntos) */
function thin(pts, max) {
  if (pts.length <= max) return pts;
  const step = length(pts) / max, out = [pts[0]];
  let acc = 0;
  for (let i = 1; i < pts.length - 1; i++) {
    acc += haversine(pts[i - 1], pts[i]);
    if (acc >= step) { out.push(pts[i]); acc = 0; }
  }
  out.push(pts[pts.length - 1]);
  return out;
}

const r5 = v => Math.round(v * 1e5) / 1e5;
function summarize(t) {
  const line = t.line, lats = line.map(p => p[0]), lons = line.map(p => p[1]);
  return {
    id: t.id, name: t.name, kind: t.kind, dist: Math.round(length(line)),
    loop: line.length > 2 && haversine(line[0], line[line.length - 1]) < 200,
    start: [r5(line[0][0]), r5(line[0][1])],
    bbox: [Math.min(...lats), Math.min(...lons), Math.max(...lats), Math.max(...lons)].map(r5),
    preview: thin(line, 80).map(p => [r5(p[0]), r5(p[1])]),
    info: t.info || null, sac: t.sac || null
  };
}

const cache = new Map(); // id → sendero con la línea completa
function remember(t) { cache.set(t.id, t); if (cache.size > 120) cache.delete(cache.keys().next().value); }

/* lugares candidatos (cerros, parques, cascadas, rutas…) — sin calles ni paraderos */
const SKIP_HW = /^(residential|living_street|primary|secondary|tertiary|unclassified|service|bus_stop|motorway|trunk|road|crossing|traffic_signals)$/;
async function places(q) {
  const nm = await get("nominatim.openstreetmap.org", "/search?format=json&limit=8&countrycodes=cl&q=" + encodeURIComponent(q), { timeout: 15000 });
  return (Array.isArray(nm) ? nm : [])
    .filter(r => !(r.class === "highway" && SKIP_HW.test(r.type)) && !["amenity", "shop", "building", "office"].includes(r.class))
    .slice(0, 6).map(r => ({
      name: r.display_name.split(",")[0].trim(),
      region: r.display_name.split(",").slice(1, 3).join(",").trim(),
      lat: r5(Number(r.lat)), lon: r5(Number(r.lon)), type: r.type,
      osm: r.osm_type === "relation" && r.class === "route" ? "r" + r.osm_id : null
    }));
}

const SAC = { hiking: "T1 senderismo", mountain_hiking: "T2 montaña", demanding_mountain_hiking: "T3 montaña exigente",
  alpine_hiking: "T4 alpino", demanding_alpine_hiking: "T5 alpino exigente", difficult_alpine_hiking: "T6 alpino difícil" };
const PATHS = "^(path|footway|track|steps|bridleway)$";
const ROADS = "^(residential|unclassified|tertiary|secondary|primary|service|living_street|road|trunk)$";

/* rutas de senderismo con nombre + rutas calculadas desde cada acceso hasta el lugar */
async function around(place) {
  const { lat, lon } = place, A = (r) => `(around:${r},${lat},${lon})`;
  const j = await overpass(`[out:json][timeout:40];
relation["route"~"^(hiking|foot)$"]${A(8000)}->.r; .r out geom 12;
way["highway"~"${PATHS}"]${A(5000)}->.p; .p out body; .p >; out skel qt;
way["highway"~"${ROADS}"]${A(5000)}; out skel;`);
  const els = j.elements || [];
  const out = [];

  // 1) relaciones con nombre
  els.filter(e => e.type === "relation" && e.members && e.members.some(m => m.geometry)).forEach(el => {
    const line = stitch(el.members.filter(m => m.type === "way" && m.geometry).map(m => m.geometry.map(g => [g.lat, g.lon])));
    const tg = el.tags || {};
    if (line.length > 1 && length(line) >= 300) out.push({
      id: "r" + el.id, name: tg.name || "Ruta de senderismo", kind: "ruta", line,
      sac: tg.sac_scale || null,
      info: [SAC[tg.sac_scale] && "escala SAC: " + SAC[tg.sac_scale], tg.from && tg.to && tg.from + " → " + tg.to].filter(Boolean).join(" · ") || null
    });
  });

  // 2) grafo de senderos: camino más corto desde cada acceso hasta el lugar
  const nodes = new Map(), adj = new Map(), roadNodes = new Set(), names = new Map();
  const ways = els.filter(e => e.type === "way");
  els.filter(e => e.type === "node").forEach(n => nodes.set(n.id, [n.lat, n.lon]));
  ways.forEach(w => {
    const isPath = w.tags && new RegExp(PATHS).test(w.tags.highway || "");
    if (!isPath) { (w.nodes || []).forEach(id => roadNodes.add(id)); return; }
    const ns = w.nodes || [];
    for (let i = 1; i < ns.length; i++) {
      const a = ns[i - 1], b = ns[i];
      if (!nodes.has(a) || !nodes.has(b)) continue;
      const d = haversine(nodes.get(a), nodes.get(b));
      (adj.get(a) || adj.set(a, []).get(a)).push([b, d, w]);
      (adj.get(b) || adj.set(b, []).get(b)).push([a, d, w]);
    }
    if (w.tags.name) ns.forEach(id => names.set(id, w.tags.name));
  });
  // nodo del sendero más cercano al lugar (si está a más de 600 m no hay ruta clara)
  let goal = null, gd = Infinity;
  adj.forEach((_, id) => { const d = haversine([lat, lon], nodes.get(id)); if (d < gd) { gd = d; goal = id; } });
  if (goal != null && gd < 600) {
    // Dijkstra simple (grafos de unos miles de nodos)
    const dist = new Map([[goal, 0]]), prev = new Map(), done = new Set(), open = [[0, goal]];
    while (open.length) {
      let bi = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[bi][0]) bi = i;
      const [d, u] = open.splice(bi, 1)[0];
      if (done.has(u)) continue; done.add(u);
      (adj.get(u) || []).forEach(([v, w]) => {
        const nd = d + w;
        if (nd < (dist.has(v) ? dist.get(v) : Infinity)) { dist.set(v, nd); prev.set(v, u); open.push([nd, v]); }
      });
    }
    // accesos: nodos de sendero que tocan un camino; elegir hasta 3 bien separados
    const heads = [...done].filter(id => roadNodes.has(id) && dist.get(id) >= 400).sort((a, b) => dist.get(a) - dist.get(b));
    const picked = [];
    heads.forEach(h => {
      if (picked.length >= 3) return;
      if (picked.some(p => haversine(nodes.get(p), nodes.get(h)) < 700)) return;
      picked.push(h);
    });
    picked.forEach((h, i) => {
      const line = [];
      for (let u = h; u != null; u = prev.get(u)) line.push(nodes.get(u));
      if (gd > 30) line.push([lat, lon]);
      const named = [];
      for (let u = h; u != null; u = prev.get(u)) { const n = names.get(u); if (n && !named.includes(n)) named.push(n); }
      out.push({
        id: "a" + lat + "_" + lon + "_" + h, name: place.name + (picked.length > 1 ? " · acceso " + (i + 1) : ""), kind: "cumbre", line,
        info: (named.length ? "por " + named.slice(0, 2).join(" y ") + " · " : "") + "solo ida (vuelve por el mismo camino)"
      });
    });
  }
  out.forEach(remember);
  return out.sort((a, b) => (a.kind === "cumbre" ? 0 : 1) - (b.kind === "cumbre" ? 0 : 1));
}

/* búsqueda: q = texto; o lat/lon de un lugar ya elegido */
async function search(q, at) {
  q = String(q || "").trim().slice(0, 80);
  let list = [], chosen = null;
  if (at && isFinite(at.lat) && isFinite(at.lon)) chosen = { name: q || "Destino", lat: Number(at.lat), lon: Number(at.lon) };
  else {
    if (q.length < 3) throw Object.assign(new Error("Escribe el nombre del sendero o cerro (mín. 3 letras)."), { status: 400 });
    list = await places(q);
    if (!list.length) return { places: [], results: [], msg: "No encontré ese lugar en OpenStreetMap. Prueba con el nombre del cerro o parque (ej: \"Cerro La Campana\")." };
    chosen = list[0];
  }
  const results = (await around(chosen)).slice(0, 8).map(summarize);
  return { place: chosen, places: list, results,
    msg: results.length ? null : "Encontré el lugar pero OpenStreetMap no tiene senderos dibujados cerca. Puedes subir un GPX (de Wikiloc, AllTrails…)." };
}

/* senderos cerca de una ubicación: rutas con nombre, senderos con nombre y cerros para subir */
async function nearby(lat, lon) {
  lat = Number(lat); lon = Number(lon);
  if (!isFinite(lat) || !isFinite(lon)) throw Object.assign(new Error("Ubicación inválida."), { status: 400 });
  const A = r => `(around:${r},${lat},${lon})`;
  const j = await overpass(`[out:json][timeout:40];
relation["route"~"^(hiking|foot)$"]${A(20000)}; out geom 15;
way["highway"~"^(path|track|bridleway)$"]["name"]${A(10000)}; out geom 80;
node["natural"="peak"]["name"]${A(20000)}; out 25;`);
  const els = j.elements || [], me = [lat, lon], out = [];
  els.filter(e => e.type === "relation" && e.members).forEach(el => {
    const line = stitch(el.members.filter(m => m.type === "way" && m.geometry).map(m => m.geometry.map(g => [g.lat, g.lon])));
    const tg = el.tags || {};
    if (line.length > 1 && length(line) >= 500) out.push({ id: "r" + el.id, name: tg.name || "Ruta de senderismo", kind: "ruta", line, sac: tg.sac_scale || null,
      info: [SAC[tg.sac_scale] && "escala SAC: " + SAC[tg.sac_scale], tg.from && tg.to && tg.from + " → " + tg.to].filter(Boolean).join(" · ") || null });
  });
  // senderos con nombre: los tramos con el mismo nombre se unen en uno
  const groups = {};
  els.filter(e => e.type === "way" && e.geometry && e.tags && e.tags.name).forEach(w => (groups[w.tags.name] = groups[w.tags.name] || []).push(w));
  Object.keys(groups).forEach(name => {
    const ws = groups[name].slice(0, 40), line = stitch(ws.map(w => w.geometry.map(g => [g.lat, g.lon])));
    if (line.length > 1 && length(line) >= 800 && !out.some(o => o.name === name))
      out.push({ id: "w" + ws.map(w => w.id).join("_"), name, kind: "sendero", line, sac: ws[0].tags.sac_scale || null,
        info: SAC[ws[0].tags.sac_scale] ? "escala SAC: " + SAC[ws[0].tags.sac_scale] : null });
  });
  out.forEach(t => { t.away = Math.round(Math.min(...thin(t.line, 60).map(p => haversine(me, p)))); remember(t); });
  out.sort((a, b) => a.away - b.away);
  const peaks = els.filter(e => e.type === "node").map(n => ({
    name: n.tags.name, region: n.tags.ele ? Math.round(Number(n.tags.ele)) + " m" : "", lat: r5(n.lat), lon: r5(n.lon), type: "peak",
    away: Math.round(haversine(me, [n.lat, n.lon]))
  })).sort((a, b) => a.away - b.away).slice(0, 8);
  return { near: true, results: out.slice(0, 12).map(t => Object.assign(summarize(t), { away: t.away })), peaks,
    msg: out.length || peaks.length ? null : "No encontré senderos dibujados en OpenStreetMap a menos de 20 km." };
}

async function byId(id) {
  if (cache.has(id)) return cache.get(id);
  let m;
  if ((m = /^a(-?[\d.]+)_(-?[\d.]+)_(\d+)$/.exec(id))) {
    await around({ name: "Ruta", lat: Number(m[1]), lon: Number(m[2]) });
  } else if (/^w\d+(_\d+)*$/.test(id)) {
    const j = await overpass(`[out:json][timeout:30];way(id:${id.slice(1).split("_").join(",")});out geom;`);
    const ws = (j.elements || []).filter(e => e.geometry);
    if (ws.length) remember({ id, name: (ws[0].tags && ws[0].tags.name) || "Sendero", kind: "sendero", line: stitch(ws.map(w => w.geometry.map(g => [g.lat, g.lon]))) });
  } else if (/^r\d+$/.test(id)) {
    const j = await overpass(`[out:json][timeout:30];relation(${id.slice(1)});out geom;`);
    const el = (j.elements || [])[0];
    if (el) remember({ id, name: (el.tags && el.tags.name) || "Ruta", kind: "ruta",
      line: stitch((el.members || []).filter(x => x.type === "way" && x.geometry).map(x => x.geometry.map(g => [g.lat, g.lon]))) });
  } else throw Object.assign(new Error("Sendero inválido."), { status: 400 });
  if (!cache.has(id)) throw Object.assign(new Error("No se encontró el sendero (vuelve a buscarlo)."), { status: 404 });
  return cache.get(id);
}

/* altura de cada punto: Open-Meteo con ≤100 muestras e interpolación entre ellas */
async function elevations(line) {
  const n = Math.min(100, line.length), idx = [];
  for (let i = 0; i < n; i++) idx.push(Math.round(i * (line.length - 1) / Math.max(1, n - 1)));
  const lat = idx.map(i => line[i][0].toFixed(5)).join(","), lon = idx.map(i => line[i][1].toFixed(5)).join(",");
  const j = await get("api.open-meteo.com", "/v1/elevation?latitude=" + lat + "&longitude=" + lon, { timeout: 15000 });
  const el = j && j.elevation;
  if (!Array.isArray(el) || el.length !== idx.length) return null;
  const out = new Array(line.length);
  for (let k = 0; k < idx.length - 1; k++) {
    const a = idx[k], b = idx[k + 1];
    for (let i = a; i <= b; i++) out[i] = b === a ? el[k] : el[k] + (el[k + 1] - el[k]) * (i - a) / (b - a);
  }
  out[line.length - 1] = el[el.length - 1];
  return out.map(v => Math.round(v));
}

function climb(ele) {
  let up = 0, down = 0, ref = ele[0];
  ele.forEach(v => { // umbral de 3 m para no sumar ruido
    if (v - ref >= 3) { up += v - ref; ref = v; } else if (ref - v >= 3) { down += ref - v; ref = v; }
  });
  return { up: Math.round(up), down: Math.round(down), max: Math.max(...ele), min: Math.min(...ele) };
}

/* detalle con altimetría: lo que se dibuja, se descarga como GPX y se manda al reloj */
async function detail(id) {
  const t = await byId(id);
  const line = thin(t.line, 1500);
  let ele = null;
  try { ele = await elevations(line); } catch (e) {}
  const pts = line.map((p, i) => [r5(p[0]), r5(p[1]), ele ? ele[i] : null]);
  const st = ele ? climb(ele) : {};
  // tiempo estimado de ida (Naismith: 4,5 km/h + 1 h cada 600 m de subida)
  const hrs = length(line) / 4500 + (st.up || 0) / 600;
  return Object.assign(summarize(t), st, { pts, hours: Math.round(hrs * 10) / 10 });
}

/* puntos que manda el cliente (GPX subido a mano) */
function cleanPts(pts) {
  return (Array.isArray(pts) ? pts : []).slice(0, 5000).map(p => [Number(p[0]), Number(p[1]), p[2] == null ? null : Number(p[2])])
    .filter(p => Math.abs(p[0]) <= 90 && Math.abs(p[1]) <= 180 && !isNaN(p[0]) && !isNaN(p[1]));
}

module.exports = { nearby, search, detail, cleanPts, climb, thin, length };
