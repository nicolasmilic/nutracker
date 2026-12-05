/*
 * Viaje: lee las planillas del itinerario (.xlsx, sin dependencias) y arma el viaje día a día:
 * dónde duermes, plan, cómo moverte, tips, hotel, recordatorios de reservas, imprescindibles y tips por país.
 * El itinerario es AJUSTABLE: se puede volver a importar (la planilla manda) o editar días sueltos en la app.
 */
"use strict";
const zlib = require("zlib");
const https = require("https");

/* ---------- xlsx mínimo: zip → XML → filas ---------- */
function unzip(buf) {
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 70000); i--) if (buf.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("El archivo no parece un .xlsx");
  const n = buf.readUInt16LE(eocd + 10);
  let p = buf.readUInt32LE(eocd + 16);
  const files = {};
  for (let k = 0; k < n; k++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) break;
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20);
    const nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nlen);
    const lnlen = buf.readUInt16LE(off + 26), lxlen = buf.readUInt16LE(off + 28);
    const data = buf.subarray(off + 30 + lnlen + lxlen, off + 30 + lnlen + lxlen + csize);
    files[name] = () => method === 8 ? zlib.inflateRawSync(data) : data;
    p += 46 + nlen + xlen + clen;
  }
  return files;
}
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const unxml = s => s.replace(/&(#x?[0-9a-f]+|\w+);/gi, (m, e) => e[0] === "#" ? String.fromCodePoint(e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : (ENT[e] || m));
const textOf = xml => unxml((xml.match(/<t[^>]*>[\s\S]*?<\/t>/g) || []).map(t => t.replace(/^<t[^>]*>|<\/t>$/g, "")).join(""));
function colIdx(ref) { let n = 0; for (const ch of ref.replace(/\d+/g, "")) n = n * 26 + ch.charCodeAt(0) - 64; return n - 1; }

function readXlsx(buf) {
  const z = unzip(buf), get = n => z[n] ? z[n]().toString("utf8") : "";
  const shared = (get("xl/sharedStrings.xml").match(/<si>[\s\S]*?<\/si>/g) || []).map(textOf);
  const rels = {};
  (get("xl/_rels/workbook.xml.rels").match(/<Relationship [^>]*>/g) || []).forEach(r => {
    const id = (/Id="([^"]+)"/.exec(r) || [])[1], t = (/Target="([^"]+)"/.exec(r) || [])[1];
    if (id && t) rels[id] = t.replace(/^\/?(xl\/)?/, "xl/");
  });
  const sheets = {};
  (get("xl/workbook.xml").match(/<sheet [^>]*>/g) || []).forEach(s => {
    const name = unxml((/name="([^"]+)"/.exec(s) || [])[1] || ""), rid = (/r:id="([^"]+)"/.exec(s) || [])[1];
    const xml = get(rels[rid] || ""); if (!xml) return;
    const rows = [];
    (xml.match(/<row[\s>][\s\S]*?<\/row>/g) || []).forEach(rx => {
      const row = [];
      (rx.match(/<c [^>]*?(\/>|>[\s\S]*?<\/c>)/g) || []).forEach(cx => {
        const ref = (/ r="([A-Z]+\d+)"/.exec(cx) || [])[1]; if (!ref) return;
        const t = (/ t="(\w+)"/.exec(cx) || [])[1], v = (/<v>([\s\S]*?)<\/v>/.exec(cx) || [])[1];
        let val = null;
        if (t === "s") val = shared[Number(v)];
        else if (t === "inlineStr") val = textOf(cx);
        else if (t === "str" || t === "e") val = v != null ? unxml(v) : null;
        else if (t === "b") val = v === "1";
        else if (v != null) val = Number(v);
        if (val !== null && val !== "") row[colIdx(ref)] = val;
      });
      rows.push(row);
    });
    sheets[name] = rows;
  });
  return sheets;
}

/* ---------- utilidades ---------- */
const norm = s => String(s == null ? "" : s).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/\s+/g, " ").trim();
const str = v => v == null ? "" : String(v).replace(/\s+\n/g, "\n").trim();
const clean = v => { const s = str(v); return s === "—" || s === "-" ? "" : s; };
const isoOf = d => d.toISOString().slice(0, 10);
const MES = { ene: 0, jan: 0, feb: 1, mar: 2, abr: 3, apr: 3, may: 4, jun: 5, jul: 6, ago: 7, aug: 7, sep: 8, set: 8, oct: 9, nov: 10, dic: 11, dec: 11 };
/* serial de Excel, "2027-03-14", "14-mar", "2-dic 16:00" → YYYY-MM-DD (el año se deduce del viaje) */
function toDate(v, yearHint) {
  if (typeof v === "number" && v > 20000 && v < 80000) return isoOf(new Date(Math.round((v - 25569) * 864e5)));
  const s = norm(v);
  let m = /(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (m) return m[1] + "-" + m[2] + "-" + m[3];
  m = /\b(\d{1,2})[-\s/](?:de\s)?([a-z]{3})[a-z]*\.?(?:[-/](\d{4}|\d{2})(?![\d:]))?/.exec(s);
  if (m && MES[m[2]] != null) {
    let y = m[3] ? Number(m[3].length === 2 ? "20" + m[3] : m[3]) : null;
    if (!y && yearHint) { y = Number(yearHint.slice(0, 4)); if (MES[m[2]] < 6 && Number(yearHint.slice(5, 7)) > 9) y++; }
    if (!y) return "";
    return y + "-" + String(MES[m[2]] + 1).padStart(2, "0") + "-" + String(Number(m[1])).padStart(2, "0");
  }
  return "";
}
const addDays = (iso, n) => { const d = new Date(iso + "T12:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return isoOf(d); };

/* busca la fila de encabezados que tenga las columnas pedidas; devuelve {i, col:{campo:índice}} */
function table(rows, spec, need) {
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const h = (rows[i] || []).map(norm), col = {};
    for (const [field, names] of Object.entries(spec)) {
      const j = h.findIndex(x => x && names.some(n => x === n || x.startsWith(n)));
      if (j >= 0) col[field] = j;
    }
    if (need.every(f => col[f] != null)) return { i, col };
  }
  return null;
}
const pick = (row, col, f) => col[f] == null ? "" : clean(row[col[f]]);

/* ---------- planillas → viaje ---------- */
function parseBooks(buffers) {
  const days = {}, hotels = [], rem = [], musts = [], tips = [];
  for (const buf of buffers) {
    const sheets = readXlsx(buf);
    for (const [name, rows] of Object.entries(sheets)) {
      // itinerario día a día
      let t = table(rows, { date: ["fecha"], city: ["duerme en", "noche en"], plan: ["plan del dia", "actividad"], move: ["como moverse", "transporte"], book: ["reservar antes"], tips: ["tips", "notas"], country: ["pais"], n: ["dia"] }, ["date", "city"]);
      if (t) {
        let last = "";
        rows.slice(t.i + 1).forEach(r => {
          const date = toDate(r[t.col.date], last);
          if (!date) return;
          last = date;
          days[date] = { date, country: pick(r, t.col, "country"), city: pick(r, t.col, "city"), plan: pick(r, t.col, "plan"), move: pick(r, t.col, "move"), book: pick(r, t.col, "book"), tips: pick(r, t.col, "tips") };
          // "IRCTC 60 dias antes", "tkt.ge (abre 10 dias antes)", "Reserva con 30 dias de antelacion"
          const txt = [days[date].tips, days[date].book].join(" ");
          const m = /(\d{1,3})\s*d[ií]as\s*(antes|de antelaci)/i.exec(txt);
          if (m) {
            const clause = (txt.split(/(?<=[.;])\s+/).find(c => c.includes(m[0])) || txt).trim();
            rem.push({ date: addDays(date, -Number(m[1])), what: "Reservar: " + clause.slice(0, 110), for: date, note: days[date].plan.slice(0, 160), src: "itinerario" });
          }
        });
        continue;
      }
      // hoteles reservados (check-in / check-out)
      t = table(rows, { city: ["ciudad"], in: ["check-in"], out: ["check-out"], hotel: ["hotel"], near: ["cerca de"], cancel: ["cancelacion"] }, ["in", "out", "hotel"]);
      if (t) {
        rows.slice(t.i + 1).forEach(r => {
          const a = toDate(r[t.col.in]), b = toDate(r[t.col.out]), h = pick(r, t.col, "hotel");
          if (a && b && h) hotels.push({ in: a, out: b, hotel: h, near: pick(r, t.col, "near"), cancel: pick(r, t.col, "cancel") });
        });
        continue;
      }
      // trenes: "Abre venta" = recordatorio
      t = table(rows, { date: ["fecha"], leg: ["tramo"], svc: ["tren", "servicio"], opens: ["abre venta"], note: ["nota"], pay: ["pago"], status: ["estado"] }, ["date", "leg", "opens"]);
      if (t) {
        let last = "";
        rows.slice(t.i + 1).forEach(r => {
          const d = toDate(r[t.col.date], last); if (d) last = d;
          const o = toDate(r[t.col.opens], d || last);
          if (d && o) rem.push({ date: o, what: "Abre la venta: " + pick(r, t.col, "leg") + (pick(r, t.col, "svc") ? " (" + pick(r, t.col, "svc") + ")" : ""), for: d, note: [pick(r, t.col, "pay"), pick(r, t.col, "note")].filter(Boolean).join(" · ").slice(0, 220), status: pick(r, t.col, "status"), src: "trenes" });
        });
        continue;
      }
      // reservas y compras
      t = table(rows, { when: ["cuando"], what: ["que reservar"], for: ["para el"], where: ["donde"], prio: ["prioridad"], note: ["nota"], status: ["estado"] }, ["when", "what"]);
      if (t) {
        rows.slice(t.i + 1).forEach(r => {
          const what = pick(r, t.col, "what"); if (!what) return;
          const when = pick(r, t.col, "when");
          rem.push({ date: toDate(when, "2026-12-01"), when, what, for: toDate(pick(r, t.col, "for"), "2026-12-01"), note: [pick(r, t.col, "where"), pick(r, t.col, "note")].filter(Boolean).join(" · ").slice(0, 220), prio: pick(r, t.col, "prio"), status: pick(r, t.col, "status"), src: "reservas" });
        });
        continue;
      }
      t = table(rows, { zone: ["zona"], what: ["imprescindible"], day: ["dia"], plan: ["en el plan"], seen: ["visto"] }, ["zone", "what"]);
      if (t) { rows.slice(t.i + 1).forEach(r => { const w = pick(r, t.col, "what"); if (w) musts.push({ zone: pick(r, t.col, "zone"), what: w, day: pick(r, t.col, "day"), plan: pick(r, t.col, "plan"), seen: /hecho|si|visto/i.test(pick(r, t.col, "seen")) }); }); continue; }
      t = table(rows, { topic: ["tema"], where: ["donde"], tip: ["tip"] }, ["topic", "tip"]);
      if (t) { rows.slice(t.i + 1).forEach(r => { const tip = pick(r, t.col, "tip"); if (tip) tips.push({ topic: pick(r, t.col, "topic"), where: pick(r, t.col, "where"), tip }); }); continue; }
    }
  }
  const list = Object.values(days).sort((a, b) => a.date < b.date ? -1 : 1);
  if (!list.length) throw new Error("No encontré el itinerario: la planilla necesita columnas «Fecha» y «Duerme en» (o «Noche en»).");
  // el país vacío hereda el anterior; el hotel reservado se asigna a cada noche
  let prevC = "";
  list.forEach((d, i) => {
    d.n = i + 1;
    if (!d.country) d.country = prevC; prevC = d.country.split("/").pop().trim() || prevC;
    const h = hotels.find(h => d.date >= h.in && d.date < h.out);
    if (h) d.hotel = h.hotel + (h.near ? " · " + h.near : "");
  });
  rem.forEach((r, i) => { r.id = "r" + i + "-" + (r.date || "x"); r.done = /hecho|confirmad|comprad/i.test(r.status || ""); });
  return { days: list, reminders: rem.filter(r => r.what), musts, tips };
}

/* ---------- ubicación de cada ciudad (Open-Meteo, gratis): coordenadas + zona horaria ---------- */
function getJson(url) {
  return new Promise((resolve, reject) => {
    const req = https.get(url, { headers: { "user-agent": "ATLAS/1.0" } }, r => {
      let d = ""; r.on("data", c => d += c);
      r.on("end", () => { try { resolve(JSON.parse(d)); } catch (e) { reject(new Error("respuesta inválida")); } });
    });
    req.on("error", reject); req.setTimeout(10000, () => req.destroy(new Error("tiempo agotado")));
  });
}
const COUNTRY_EN = { brasil: "BR", chile: "CL", japon: "JP", corea: "KR", china: "CN", "hong kong": "HK", macao: "MO", vietnam: "VN", indonesia: "ID", "sri lanka": "LK", india: "IN", nepal: "NP", uzbekistan: "UZ", georgia: "GE", armenia: "AM", turquia: "TR", alemania: "DE" };
const ccOf = country => { const c = norm(country); const k = Object.keys(COUNTRY_EN).find(k => c.includes(k)); return k ? COUNTRY_EN[k] : ""; };
/* "Tokio (Okubo)" → "Tokio"; "Goreme - Istambul - Munich - Erlangen" → "Erlangen"; "Crucero Ha Long (Venezia)" → "Ha Long" */
function placeName(city) {
  let s = str(city).replace(/\(.*?\)/g, "").split(/\s+-\s+|->|→|\//).pop().trim();
  s = s.replace(/^(crucero|barco|tren|vuelo)\s+/i, "").trim();
  return /^(barco|tren|vuelo|avion)$/i.test(s) ? "" : s;
}
/* nombres que el buscador no entiende en español o que se repiten en otros lugares: [búsqueda, región] */
const ALIAS = { samarcanda: ["Samarkand"], bujara: ["Bukhara"], jiva: ["Khiva"], katmandu: ["Kathmandu"], erevan: ["Yerevan"], pingyao: ["Pingyao", "Shanxi"], "ha long": ["Ha Long"], goreme: ["Göreme"] };
/* lugares que el buscador no tiene */
const FIXED = { "kuta lombok": { lat: -8.8955, lon: 116.2834, tz: "Asia/Makassar", cc: "ID", name: "Kuta (Lombok)" },
  pipa: { lat: -6.2289, lon: -35.0471, tz: "America/Fortaleza", cc: "BR", name: "Praia da Pipa" } };
async function geocode(days, cache) {
  cache = cache || {};
  let prev = null;
  for (const d of days) {
    const name = placeName(d.city), cc = ccOf(d.country.split("/").pop());
    const key = "v2|" + norm(name) + "|" + cc;
    if (name && !(key in cache) && FIXED[norm(name)]) cache[key] = FIXED[norm(name)];
    if (name && !(key in cache)) {
      try {
        const al = ALIAS[norm(name)] || [name];
        const j = await getJson("https://geocoding-api.open-meteo.com/v1/search?count=10&language=es&name=" + encodeURIComponent(al[0]));
        let R = j.results || [];
        // el país del día puede ser el de salida (día de viaje): si no hay coincidencia, se acepta otro país
        const inCc = R.filter(x => x.country_code === cc);
        if (inCc.length) R = inCc;
        if (al[1]) R = R.filter(x => norm(x.admin1).includes(norm(al[1]))).concat(R);
        const g = al[1] ? R[0] : R.slice().sort((x, y) => (y.population || 0) - (x.population || 0))[0];
        cache[key] = g ? { lat: +g.latitude.toFixed(4), lon: +g.longitude.toFixed(4), tz: g.timezone, cc: g.country_code, name: g.name } : null;
      } catch (e) { cache[key] = null; }
    }
    const g = (name && cache[key]) || prev;
    if (g) { d.lat = g.lat; d.lon = g.lon; d.tz = g.tz; d.cc = g.cc; prev = g; }
  }
  return cache;
}

/* fecha local (YYYY-MM-DD) y minutos en una zona horaria */
function localNow(tz) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: tz || "America/Santiago", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .formatToParts(new Date()).map(x => [x.type, x.value]));
  return { date: parts.year + "-" + parts.month + "-" + parts.day, min: Number(parts.hour) * 60 + Number(parts.minute), hm: parts.hour + ":" + parts.minute };
}
/* el día del viaje "de hoy": prueba la zona horaria de cada día cercano */
function todayOf(trip) {
  if (!trip || !trip.days || !trip.days.length) return null;
  const ch = localNow().date;
  const near = trip.days.filter(d => Math.abs((Date.parse(d.date) - Date.parse(ch)) / 864e5) <= 1);
  for (const d of near) if (localNow(d.tz).date === d.date) return d;
  return null;
}

module.exports = { readXlsx, parseBooks, geocode, placeName, localNow, todayOf, addDays, norm };
