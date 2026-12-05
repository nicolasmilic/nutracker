/*
 * Escritura en Garmin Connect (rutinas y recorridos que se sincronizan al reloj).
 *
 * La API personal oficial (garmin.js) solo permite LEER. Para crear rutinas y
 * recorridos se usa el mismo acceso que la app móvil de Garmin: un token OAuth1
 * de larga duración (~1 año) que se obtiene UNA vez iniciando sesión en un PC
 * con tools/garmin_token.py. Ese token se cambia aquí por un token OAuth2 de
 * corta duración. La contraseña nunca llega al servidor.
 *
 * El token se lee de la variable GARMIN_OAUTH1 o del que se pegó en el panel
 * (guardado solo en el servidor). Acceso NO oficial: Garmin podría cambiarlo.
 */
"use strict";
const https = require("https");
const crypto = require("crypto");

const API = "connectapi.garmin.com";
const UA = "com.garmin.android.apps.connectmobile";
const CONSUMER_URL = "https://thegarth.s3.amazonaws.com/oauth_consumer.json";

let tokenSource = () => "";           // server.js define de dónde sale el token
function setTokenSource(fn) { tokenSource = fn; }

function parseToken(raw) {
  raw = String(raw || "").trim();
  if (!raw) return null;
  let j = null;
  try { j = JSON.parse(raw); } catch (e) {
    try { j = JSON.parse(Buffer.from(raw, "base64").toString("utf8")); } catch (e2) { return null; }
  }
  if (j && j.oauth1) j = j.oauth1; // formato del script: {"oauth1": {...}}
  return j && j.oauth_token && j.oauth_token_secret ? j : null;
}
const enabled = () => !!parseToken(tokenSource());

function req(method, host, path, headers, body) {
  return new Promise((resolve, reject) => {
    const r = https.request({ method, hostname: host, path, headers }, resp => {
      let d = "";
      resp.on("data", c => d += c);
      resp.on("end", () => resolve({ status: resp.statusCode, body: d }));
    });
    r.on("error", reject);
    r.setTimeout(25000, () => r.destroy(new Error("Garmin tardó demasiado")));
    if (body) r.write(body);
    r.end();
  });
}

let consumer = null;
async function getConsumer() {
  if (consumer) return consumer;
  const u = new URL(CONSUMER_URL);
  const r = await req("GET", u.hostname, u.pathname, {});
  if (r.status !== 200) throw new Error("No se pudo obtener la configuración OAuth de Garmin.");
  consumer = JSON.parse(r.body);
  return consumer;
}

/* firma OAuth 1.0a HMAC-SHA1 (sin dependencias) */
const enc = s => encodeURIComponent(s).replace(/[!'()*]/g, c => "%" + c.charCodeAt(0).toString(16).toUpperCase());
function oauthParams(method, url, cons, tok, extra) {
  const p = Object.assign({
    oauth_consumer_key: cons.consumer_key,
    oauth_nonce: crypto.randomBytes(16).toString("hex"),
    oauth_signature_method: "HMAC-SHA1",
    oauth_timestamp: String(Math.floor(Date.now() / 1000)),
    oauth_token: tok.oauth_token,
    oauth_version: "1.0"
  });
  const all = Object.assign({}, p, extra || {});
  const base = [method.toUpperCase(), enc(url), enc(Object.keys(all).sort().map(k => enc(k) + "=" + enc(all[k])).join("&"))].join("&");
  p.oauth_signature = crypto.createHmac("sha1", enc(cons.consumer_secret) + "&" + enc(tok.oauth_token_secret)).update(base).digest("base64");
  return p;
}

const bearers = new Map(); // token → {bearer, exp}
async function getBearer(force) {
  const raw = tokenSource(), tok = parseToken(raw);
  if (!tok) throw Object.assign(new Error("Falta conectar tu cuenta de Garmin para enviar al reloj."), { code: "NOTOKEN" });
  const hit = bearers.get(raw);
  if (!force && hit && Date.now() < hit.exp) return hit.bearer;
  const cons = await getConsumer();
  const url = "https://" + API + "/oauth-service/oauth/exchange/user/2.0";
  const form = tok.mfa_token ? { mfa_token: tok.mfa_token } : {};
  const qs = new URLSearchParams(oauthParams("POST", url, cons, tok, form)).toString();
  const body = new URLSearchParams(form).toString();
  const r = await req("POST", API, "/oauth-service/oauth/exchange/user/2.0?" + qs,
    { "User-Agent": UA, "Content-Type": "application/x-www-form-urlencoded", "Content-Length": Buffer.byteLength(body) }, body);
  if (r.status === 401 || r.status === 403) throw Object.assign(new Error("El token de Garmin ya no sirve: vuelve a generarlo con tools/garmin_token.py y pégalo en el panel."), { code: "BADTOKEN" });
  if (r.status !== 200) throw new Error("Garmin respondió " + r.status + " al validar el token.");
  const j = JSON.parse(r.body);
  bearers.set(raw, { bearer: j.access_token, exp: Date.now() + Math.max(60, (j.expires_in || 3600) - 120) * 1000 });
  return j.access_token;
}

async function call(method, path, payload) {
  const body = payload == null ? null : JSON.stringify(payload);
  const send = async force => req(method, API, path, Object.assign({
    Authorization: "Bearer " + await getBearer(force), "User-Agent": UA, "NK": "NT", "DI-Backend": API
  }, body ? { "Content-Type": "application/json", "Content-Length": Buffer.byteLength(body) } : {}), body);
  let r = await send(false);
  if (r.status === 401) r = await send(true);
  let data = null; try { data = r.body ? JSON.parse(r.body) : null; } catch (e) { data = r.body; }
  if (r.status < 200 || r.status >= 300) {
    const msg = (data && (data.message || data.error)) || (typeof data === "string" ? data.slice(0, 160) : "");
    throw Object.assign(new Error("Garmin respondió " + r.status + (msg ? ": " + msg : "")), { status: r.status });
  }
  return data;
}

/* ---------- rutinas de fuerza ---------- */
const NO_TARGET = { workoutTargetTypeId: 1, workoutTargetTypeKey: "no.target", displayOrder: 1 };
/* items: [{label, category, exercise, sets, reps, rest, kg, note}] */
function strengthPayload(name, items, opts) {
  const plain = opts && opts.plain; // sin variante (solo categoría) si Garmin rechazó algún nombre
  let order = 1, total = 0;
  const steps = items.map(it => {
    const ex = {
      type: "ExecutableStepDTO", stepOrder: order + 1,
      stepType: { stepTypeId: 3, stepTypeKey: "interval", displayOrder: 3 },
      endCondition: { conditionTypeId: 10, conditionTypeKey: "reps", displayOrder: 10, displayable: true },
      endConditionValue: Number(it.reps) || 10,
      targetType: NO_TARGET,
      category: it.category,
      description: (it.label + (it.note ? ". " + it.note : "")).slice(0, 500)
    };
    if (!plain && it.exercise) ex.exerciseName = it.exercise;
    if (it.kg > 0) { ex.weightValue = Number(it.kg) * 1000; ex.weightUnit = { unitId: 8, unitKey: "kilogram", factor: 1000.0 }; }
    const rest = {
      type: "ExecutableStepDTO", stepOrder: order + 2,
      stepType: { stepTypeId: 5, stepTypeKey: "rest", displayOrder: 5 },
      endCondition: { conditionTypeId: 2, conditionTypeKey: "time", displayOrder: 2, displayable: true },
      endConditionValue: Number(it.rest) || 90, targetType: NO_TARGET
    };
    const sets = Math.max(1, Math.min(10, Number(it.sets) || 3));
    const grp = {
      type: "RepeatGroupDTO", stepOrder: order,
      stepType: { stepTypeId: 6, stepTypeKey: "repeat", displayOrder: 6 },
      numberOfIterations: sets, workoutSteps: [ex, rest],
      endCondition: { conditionTypeId: 7, conditionTypeKey: "iterations", displayOrder: 7, displayable: false },
      endConditionValue: sets, smartRepeat: false, skipLastRestStep: false
    };
    order += 3;
    total += sets * (40 + (Number(it.rest) || 90));
    return grp;
  });
  const sport = { sportTypeId: 5, sportTypeKey: "strength_training", displayOrder: 5 };
  return {
    workoutName: String(name).slice(0, 80), sportType: sport, estimatedDurationInSecs: total,
    description: "Creada desde NuTracker",
    workoutSegments: [{ segmentOrder: 1, sportType: sport, workoutSteps: steps }]
  };
}

/* sube la rutina y la agenda para `date` (así se sincroniza sola al reloj) */
async function sendWorkout(name, items, date) {
  let w, plain = false;
  try { w = await call("POST", "/workout-service/workout", strengthPayload(name, items)); }
  catch (e) {
    if (e.status !== 400) throw e;
    // algún nombre de ejercicio no está en el catálogo de Garmin: reintentar solo con la categoría
    w = await call("POST", "/workout-service/workout", strengthPayload(name, items, { plain: true }));
    plain = true;
  }
  const id = w && w.workoutId;
  if (!id) throw new Error("Garmin no devolvió el id de la rutina.");
  let scheduled = false;
  if (date) { try { await call("POST", "/workout-service/schedule/" + id, { date }); scheduled = true; } catch (e) {} }
  return { workoutId: id, scheduled, plain };
}

/* ---------- recorridos (senderismo) ---------- */
/* pts: [[lat, lon, ele|null], ...] ; activityTypePk 3 = senderismo */
async function sendCourse(name, pts, stats) {
  let dist = 0;
  const geo = pts.map((p, i) => {
    if (i) dist += haversine(pts[i - 1], p);
    return { latitude: p[0], longitude: p[1], elevation: p[2] != null ? p[2] : null, distance: Math.round(dist * 10) / 10, timestamp: null };
  });
  const lats = pts.map(p => p[0]), lons = pts.map(p => p[1]);
  const payload = {
    activityTypePk: 3, hasTurnDetectionDisabled: false, geoPoints: geo,
    courseLines: [{ courseId: null, sortOrder: 1, numberOfPoints: geo.length, bearing: 0, points: null }],
    boundingBox: {
      lowerLeft: { latitude: Math.min(...lats), longitude: Math.min(...lons) },
      upperRight: { latitude: Math.max(...lats), longitude: Math.max(...lons) },
      lowerLeftLatIsSet: true, lowerLeftLongIsSet: true, upperRightLatIsSet: true, upperRightLongIsSet: true
    },
    coursePoints: [], distanceMeter: Math.round(dist),
    elevationGainMeter: stats && stats.up != null ? stats.up : null,
    elevationLossMeter: stats && stats.down != null ? stats.down : null,
    startPoint: geo[0], elapsedSeconds: null, openStreetMap: true,
    courseName: String(name).slice(0, 80), description: "Creado desde NuTracker (OpenStreetMap)",
    rulePK: 2, sourceTypeId: 3, virtualPartnerId: null
  };
  const r = await call("POST", "/course-service/course", payload);
  return { courseId: r && (r.courseId || r.courseID || r.id) };
}

function haversine(a, b) {
  const R = 6371000, t = x => x * Math.PI / 180;
  const dLat = t(b[0] - a[0]), dLon = t(b[1] - a[1]);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(t(a[0])) * Math.cos(t(b[0])) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

module.exports = { setTokenSource, parseToken, enabled, call, sendWorkout, sendCourse, strengthPayload, haversine };
