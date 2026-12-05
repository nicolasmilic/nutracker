/*
 * Entrenador: arma la rutina del día según el Push / Pull / Pierna de Nico.
 * Catálogo de ejercicios con su nombre en Garmin (categoría + variante), las
 * plantillas de cada día y el prompt para que la IA ajuste series, reps y kilos
 * según la recuperación y lo que levantó la última vez.
 */
"use strict";

/* id → [nombre visible, categoría Garmin, variante Garmin, grupo] */
const RAW = {
  banca:        ["Press banca", "BENCH_PRESS", "BARBELL_BENCH_PRESS", "push"],
  inclinado:    ["Press inclinado mancuernas", "BENCH_PRESS", "INCLINE_DUMBBELL_BENCH_PRESS", "push"],
  inclinado_b:  ["Press inclinado barra", "BENCH_PRESS", "INCLINE_BARBELL_BENCH_PRESS", "push"],
  aperturas:    ["Aperturas de pecho", "FLYE", "DUMBBELL_FLYE", "push"],
  cruce_polea:  ["Cruce en polea", "FLYE", "CABLE_CROSSOVER", "push"],
  laterales:    ["Elevaciones laterales", "LATERAL_RAISE", "DUMBBELL_LATERAL_RAISE", "push"],
  laterales_p:  ["Elevaciones laterales polea", "LATERAL_RAISE", "ONE_ARM_CABLE_LATERAL_RAISE", "push"],
  militar:      ["Press militar", "SHOULDER_PRESS", "OVERHEAD_BARBELL_PRESS", "push"],
  militar_m:    ["Press militar mancuernas", "SHOULDER_PRESS", "DUMBBELL_SHOULDER_PRESS", "push"],
  triceps_trn:  ["Tríceps en polea (cuerda)", "TRICEPS_EXTENSION", "TRICEPS_PRESSDOWN", "push"],
  triceps_ovh:  ["Extensión de tríceps sobre la cabeza", "TRICEPS_EXTENSION", "CABLE_OVERHEAD_TRICEPS_EXTENSION", "push"],
  fondos:       ["Fondos", "TRICEPS_EXTENSION", "BODY_WEIGHT_DIP", "push"],

  dominadas:    ["Dominadas", "PULL_UP", "PULL_UP", "pull"],
  remo_barra:   ["Remo con barra", "ROW", "BARBELL_ROW", "pull"],
  remo_polea:   ["Remo sentado en polea", "ROW", "SEATED_CABLE_ROW", "pull"],
  jalon:        ["Jalón al pecho", "PULL_UP", "LAT_PULLDOWN", "pull"],
  remo_mancu:   ["Remo con mancuerna", "ROW", "ONE_ARM_BENT_OVER_ROW", "pull"],
  pullover:     ["Pullover en polea", "PULL_UP", "STRAIGHT_ARM_PULLDOWN", "pull"],
  face_pull:    ["Face pull", "ROW", "FACE_PULL", "pull"],
  curl_mancu:   ["Curl de bíceps mancuernas", "CURL", "DUMBBELL_BICEPS_CURL", "pull"],
  curl_barra:   ["Curl de bíceps barra", "CURL", "BARBELL_BICEPS_CURL", "pull"],
  curl_martillo:["Curl martillo", "CURL", "DUMBBELL_HAMMER_CURL", "pull"],

  hack:         ["Sentadilla hack", "SQUAT", "BARBELL_HACK_SQUAT", "legs"],
  sentadilla:   ["Sentadilla", "SQUAT", "BARBELL_BACK_SQUAT", "legs"],
  peso_muerto:  ["Peso muerto", "DEADLIFT", "BARBELL_DEADLIFT", "legs"],
  peso_muerto_r:["Peso muerto rumano", "DEADLIFT", "ROMANIAN_DEADLIFT", "legs"],
  extension:    ["Extensión de cuádriceps", "CRUNCH", "LEG_EXTENSIONS", "legs"],
  curl_femoral: ["Curl femoral", "LEG_CURL", "LEG_CURL", "legs"],
  abductores:   ["Abductores en máquina", "HIP_STABILITY", "STANDING_HIP_ABDUCTION", "legs"],
  gemelos:      ["Gemelos de pie", "CALF_RAISE", "STANDING_CALF_RAISE", "legs"],
  prensa:       ["Prensa de piernas", "SQUAT", "LEG_PRESS", "legs"],
  zancadas:     ["Zancadas", "LUNGE", "DUMBBELL_LUNGE", "legs"],
  hip_thrust:   ["Hip thrust", "HIP_RAISE", "BARBELL_HIP_THRUST_WITH_BENCH", "legs"],
  bulgara:      ["Sentadilla búlgara", "LUNGE", "DUMBBELL_BULGARIAN_SPLIT_SQUAT", "legs"],

  plancha:      ["Plancha", "PLANK", "PLANK", "core"],
  crunch_polea: ["Crunch en polea", "CRUNCH", "CABLE_CRUNCH", "core"],
  elev_piernas: ["Elevación de piernas colgado", "LEG_RAISE", "HANGING_LEG_RAISE", "core"],
  rueda:        ["Rueda abdominal", "CORE", "KNEELING_AB_WHEEL", "core"],
  pallof:       ["Press Pallof", "CHOP", null, "core"],
  flexiones:    ["Flexiones", "PUSH_UP", "PUSH_UP", "push"],
  pajaros:      ["Pájaros (deltoide posterior)", "LATERAL_RAISE", "BENT_OVER_LATERAL_RAISE", "pull"],
  encogimientos:["Encogimientos (trapecio)", "SHRUG", "DUMBBELL_SHRUG", "pull"],
  kettlebell:   ["Swing con kettlebell", "HIP_SWING", "SINGLE_ARM_KETTLEBELL_SWING", "legs"],
  pec_inverso:  ["Pec deck inverso (deltoide posterior)", "FLYE", null, "pull"],
  cruce_inv:    ["Cruce inverso en polea (deltoide posterior)", "FLYE", "SINGLE_ARM_STANDING_CABLE_REVERSE_FLYE", "pull"],
  glute_builder:["Glute builder (máquina)", "HIP_RAISE", null, "legs"],
  elev_cruzadas:["Elevaciones de piernas cruzadas", "LEG_RAISE", "LEG_RAISE", "core"],
  giro_ruso:    ["Giro ruso", "CORE", "RUSSIAN_TWIST", "core"],
  toques_talon: ["Toques con el talón", "CRUNCH", null, "core"]
};
const CATALOG = {};
Object.keys(RAW).forEach(id => {
  const [label, category, exercise, group] = RAW[id];
  CATALOG[id] = { id, label, category, exercise, group };
});

/* la rutina de Nico: [id, series, reps objetivo, descanso s, rango de reps].
 * Básicos primero (más pesados, más descanso) y aislamientos al final. ~9-12 series
 * duras por músculo en cada sesión: con PPL 2 veces por semana suman 15-20 semanales. */
const TEMPLATES = {
  push: { name: "Push", items: [["banca", 3, 6, 180, "5-8"], ["inclinado", 3, 8, 150, "8-10"], ["militar", 3, 8, 150, "6-10"], ["aperturas", 3, 12, 90, "10-15"],
    ["laterales", 4, 15, 60, "12-20"], ["triceps_ovh", 3, 10, 90, "8-12"], ["triceps_trn", 3, 12, 60, "10-15"],
    ["elev_cruzadas", 3, 20, 45, "15-20"], ["crunch_polea", 3, 12, 60, "10-15"], ["toques_talon", 3, 20, 45, "15-20"]] },
  pull: { name: "Pull", items: [["dominadas", 3, 8, 180, "6-10"], ["remo_polea", 3, 10, 150, "8-12"], ["jalon", 3, 10, 120, "8-12"], ["remo_mancu", 3, 10, 120, "8-12"],
    ["face_pull", 3, 15, 60, "12-20"], ["pajaros", 4, 15, 60, "12-20"], ["laterales_p", 3, 15, 60, "12-20"], ["curl_mancu", 3, 12, 75, "8-15"], ["curl_martillo", 3, 10, 75, "8-12"], ["gemelos", 3, 15, 60, "12-20"]] },
  legs: { name: "Pierna", items: [["sentadilla", 3, 6, 180, "5-8"], ["prensa", 3, 10, 120, "8-12"], ["peso_muerto_r", 3, 8, 150, "6-10"], ["extension", 3, 12, 90, "10-15"], ["curl_femoral", 4, 12, 90, "10-15"],
    ["glute_builder", 3, 10, 90, "8-12"], ["abductores", 3, 15, 60, "12-20"], ["gemelos", 4, 12, 60, "10-15"]] }
};
/* principios con evidencia (meta-análisis + Huberman/Galpin) que la IA debe respetar */
const PRINCIPIOS = `- Volumen: 10-20 series duras por músculo a la semana (Schoenfeld 2017; Galpin: mínimo 10, ideal 15-20). Más allá de ~25 rinde poco.
- Frecuencia: cada músculo 2 veces por semana rinde más que 1 (Schoenfeld 2016) → PPL ideal 5-6 días.
- Cercanía al fallo: series a 0-3 repeticiones en reserva (RIR); aislamientos más cerca del fallo, básicos pesados a 1-3 RIR (Refalo 2023, Robinson 2024).
- Repeticiones: hipertrofia funciona de 5 a 30 reps si la serie es dura; básicos 5-10, aislamientos 10-20.
- Descanso: 2-3 min en básicos (más de 90 s rinde mejor; Singer 2024), 60-90 s en aislamientos.
- Orden: básicos multiarticulares primero, aislamientos al final. Tríceps: un ejercicio sobre la cabeza (porción larga) + uno de extensión en polea.
- Progresión doble: cuando completa el tope del rango en todas las series, sube 2,5 kg (básicos) o 1-2 kg (aislamientos) y vuelve al piso del rango.`;
const DAYS = Object.keys(TEMPLATES);

/* peso de trabajo de referencia (series de ~8-12 reps, nivel intermedio) como fracción del peso corporal.
 * Barra/máquina = peso total; mancuernas = por mano. 0 = peso corporal. Es un punto de partida: se ajusta. */
const REF = { banca: .8, inclinado: .28, inclinado_b: .65, aperturas: .14, cruce_polea: .15, laterales: .1, laterales_p: .07, militar: .5, militar_m: .22,
  triceps_trn: .3, triceps_ovh: .25, fondos: 0, flexiones: 0, dominadas: 0, remo_barra: .7, remo_polea: .7, jalon: .7, remo_mancu: .35, pullover: .3, face_pull: .25,
  curl_mancu: .14, curl_barra: .35, curl_martillo: .16, pajaros: .08, encogimientos: .35, hack: 1, sentadilla: 1, peso_muerto: 1.3, peso_muerto_r: .9, extension: .6,
  curl_femoral: .5, abductores: .7, gemelos: 1, prensa: 2, zancadas: .2, hip_thrust: 1.2, bulgara: .2, kettlebell: .24, plancha: 0, crunch_polea: .4, elev_piernas: 0, rueda: 0, pallof: .15,
  pec_inverso: .3, cruce_inv: .06, glute_builder: .8, elev_cruzadas: 0, giro_ruso: 0, toques_talon: 0 };
/* sus marcas actuales (peso de trabajo) calibran las referencias de cada grupo:
 * banca → push, remo con barra → pull, sentadilla → pierna */
const DEFAULT_ME = { bw: 75, lifts: { banca: 80, remo_barra: 60, sentadilla: 80 } };
const ANCHOR = { push: "banca", pull: "remo_barra", legs: "sentadilla" };
function cleanMe(m) {
  m = m && typeof m === "object" ? m : {};
  const n = (v, lo, hi) => { v = Number(v); return v >= lo && v <= hi ? Math.round(v * 2) / 2 : null; };
  const lifts = {};
  Object.values(ANCHOR).forEach(k => { const v = n(m.lifts && m.lifts[k], 1, 500); if (v) lifts[k] = v; });
  return { bw: n(m.bw, 30, 250), lifts };
}
function meOf(prof) {
  const m = cleanMe(prof && prof.trainer);
  return { bw: m.bw || DEFAULT_ME.bw, lifts: Object.keys(m.lifts).length ? m.lifts : DEFAULT_ME.lifts };
}
function refKg(id, me) {
  me = me && typeof me === "object" ? me : { bw: me };
  const f = REF[id], w = Number(me.bw) > 30 && Number(me.bw) < 250 ? Number(me.bw) : 75, L = me.lifts || {};
  if (L[id]) return L[id];
  if (!f) return 0;
  const c = CATALOG[id], a = c && ANCHOR[c.group];
  const k = a && L[a] && REF[a] ? Math.max(.5, Math.min(2, L[a] / (REF[a] * w))) : 1;
  return Math.max(2, Math.round(f * w * k / 2.5) * 2.5);
}

/* último peso usado en cada ejercicio (historial de rutinas enviadas) */
function lastKg(prof) {
  const out = {};
  (prof.workouts || []).forEach(w => (w.items || []).forEach(it => { if (it.kg > 0) out[it.id] = { kg: it.kg, reps: it.reps, date: w.date }; }));
  return out;
}

function fromTemplate(day, prof, scale, bw) {
  const t = TEMPLATES[day], last = lastKg(prof);
  return {
    titulo: t.name, nota: "",
    ejercicios: t.items.map(([id, s, r, d, rg]) => ({
      id, series: Math.max(2, Math.round(s * (scale || 1))), reps: r, descanso: d,
      kg: last[id] ? last[id].kg : refKg(id, bw), ref: !last[id] && refKg(id, bw) > 0, nota: "Rango " + rg + " reps"
    }))
  };
}

/* normaliza lo que viene de la IA o del cliente */
function clean(list) {
  const n = (v, lo, hi, def) => { v = Number(v); return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : def; };
  return (Array.isArray(list) ? list : []).filter(e => e && CATALOG[e.id]).slice(0, 14).map(e => ({
    id: e.id,
    series: Math.round(n(e.series, 1, 10, 3)),
    reps: Math.round(n(e.reps, 1, 50, 10)),
    descanso: Math.round(n(e.descanso, 15, 600, 90)),
    kg: Math.round(n(e.kg, 0, 500, 0) * 2) / 2,
    nota: typeof e.nota === "string" ? e.nota.trim().slice(0, 120) : "",
    ref: !!e.ref
  }));
}

function prompt(day, prof, ctx, pedido, bw) {
  const last = lastKg(prof);
  const lastTxt = id => last[id] ? " (última vez " + last[id].kg + " kg x " + last[id].reps + ", " + last[id].date + ")"
    : refKg(id, bw) ? " (sin historial; referencia ≈" + refKg(id, bw) + " kg" + (/mancu|laterales$|aperturas|curl_mancu|curl_martillo|pajaros|bulgara|zancadas|kettlebell|inclinado$|militar_m|encogimientos/.test(id) ? " por mano" : "") + ")" : " (peso corporal)";
  const recent = (prof.workouts || []).slice(-6).map(w => w.date + " " + w.titulo).join("; ");
  const head = `Eres el entrenador de fuerza de Nico (hipertrofia y fuerza, gimnasio completo). Respondes en español de Chile.`;
  const tail = `
Principios con evidencia que debes respetar:
${PRINCIPIOS}

Ajuste según cómo está hoy:
- Recuperación baja (<50%) o alerta de fatiga: 1 serie menos por ejercicio, 3-4 RIR, mismos kilos o un poco menos.
- Recuperación buena (>67%) y la última vez completó el rango: aplica la progresión doble.
- Pesos: SIEMPRE da un kg de trabajo. Si hay historial, parte de la última vez. Si no, usa la referencia indicada (calculada con su peso corporal y sus marcas actuales: ${bw && bw.lifts ? Object.keys(bw.lifts).map(k => k + " " + bw.lifts[k] + " kg").join(", ") : ""}) y marca "ref": true. Mancuernas = kg por mano. Ejercicios con peso corporal: kg 0.
${ctx ? "\nCómo está hoy:\n" + ctx + "\n" : ""}${recent ? "\nÚltimas rutinas enviadas: " + recent + "\n" : ""}`;
  const out = `
Responde SOLO JSON válido, sin markdown:
{"titulo":"nombre corto de la sesión","nota":"1-2 frases de por qué la armaste así","ejercicios":[{"id":"","series":0,"reps":0,"descanso":0,"kg":0,"ref":false,"nota":"rango de reps y tip técnico corto"}]}`;
  const allCat = Object.values(CATALOG).map(c => c.id + " = " + c.label + " [" + c.group + "]" + lastTxt(c.id)).join("\n");
  if (day === "custom") {
    return head + `
Nico te dice qué quiere entrenar hoy. Arma una sesión a su medida (4-8 ejercicios, 40-75 min salvo que pida otra cosa).
Lo que pide: "${pedido || "una sesión completa"}"
` + tail + `
Catálogo permitido (usa solo estos id):
${allCat}
` + out;
  }
  const t = TEMPLATES[day];
  const base = t.items.map(([id, s, r, d, rg]) => "- " + id + ": " + s + " series, rango " + rg + " reps, descanso " + d + " s" + lastTxt(id)).join("\n");
  const cat = Object.values(CATALOG).filter(c => c.group === day || c.group === "core").map(c => c.id + " = " + c.label).join("\n");
  return head + `
Hoy toca ${t.name.toUpperCase()} de su rutina Push/Pull/Pierna. Parte de su rutina habitual (son SUS ejercicios: respétalos) y ajusta series, reps, descanso y kilos.
Solo cambia un ejercicio por otro equivalente del catálogo si hay una razón clara (dila en "nota").
${pedido ? "\nPedido de Nico para hoy (tiene prioridad): " + pedido + "\n" : ""}
Rutina habitual:
${base}
` + tail + `
Catálogo permitido (usa solo estos id):
${cat}
` + out;
}

function parseAI(text) {
  const s = String(text || ""), a = s.indexOf("{"), b = s.lastIndexOf("}");
  if (a < 0 || b <= a) return null;
  try {
    const j = JSON.parse(s.slice(a, b + 1));
    const ej = clean(j.ejercicios);
    return ej.length ? { titulo: String(j.titulo || "").slice(0, 60), nota: String(j.nota || "").slice(0, 300), ejercicios: ej } : null;
  } catch (e) { return null; }
}

/* lista para garminwrite.sendWorkout */
function toGarmin(list) {
  return clean(list).map(e => {
    const c = CATALOG[e.id];
    return { label: c.label, category: c.category, exercise: c.exercise, sets: e.series, reps: e.reps, rest: e.descanso, kg: e.kg, note: e.nota };
  });
}

/* catálogo para el cliente (sin datos de Garmin) */
const publicCatalog = () => Object.values(CATALOG).map(c => ({ id: c.id, label: c.label, group: c.group }));

module.exports = { refKg, meOf, cleanMe, CATALOG, TEMPLATES, DAYS, fromTemplate, clean, prompt, parseAI, toGarmin, publicCatalog };
