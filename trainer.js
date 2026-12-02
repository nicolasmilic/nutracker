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
  laterales_p:  ["Elevaciones laterales polea", "LATERAL_RAISE", "CABLE_LATERAL_RAISE", "push"],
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
  zancadas:     ["Zancadas", "LUNGE", "DUMBBELL_LUNGE", "legs"]
};
const CATALOG = {};
Object.keys(RAW).forEach(id => {
  const [label, category, exercise, group] = RAW[id];
  CATALOG[id] = { id, label, category, exercise, group };
});

/* la rutina de Nico: [id, series, reps, descanso s] */
const TEMPLATES = {
  push: { name: "Push", items: [["banca", 4, 8, 150], ["inclinado", 3, 10, 120], ["aperturas", 3, 12, 75], ["laterales", 4, 12, 60], ["militar", 3, 8, 120], ["triceps_trn", 3, 12, 60]] },
  pull: { name: "Pull", items: [["dominadas", 4, 8, 150], ["remo_polea", 3, 10, 120], ["jalon", 3, 10, 90], ["remo_mancu", 3, 10, 90], ["pullover", 3, 12, 75], ["face_pull", 3, 15, 60], ["curl_mancu", 3, 12, 60]] },
  legs: { name: "Pierna", items: [["hack", 4, 8, 150], ["peso_muerto", 3, 6, 180], ["extension", 3, 12, 75], ["curl_femoral", 3, 12, 75], ["abductores", 3, 15, 60], ["gemelos", 4, 15, 60]] }
};
const DAYS = Object.keys(TEMPLATES);

/* último peso usado en cada ejercicio (historial de rutinas enviadas) */
function lastKg(prof) {
  const out = {};
  (prof.workouts || []).forEach(w => (w.items || []).forEach(it => { if (it.kg > 0) out[it.id] = { kg: it.kg, reps: it.reps, date: w.date }; }));
  return out;
}

function fromTemplate(day, prof, scale) {
  const t = TEMPLATES[day], last = lastKg(prof);
  return {
    titulo: t.name, nota: "",
    ejercicios: t.items.map(([id, s, r, d]) => ({
      id, series: Math.max(2, Math.round(s * (scale || 1))), reps: r, descanso: d,
      kg: last[id] ? last[id].kg : 0, nota: ""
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
    nota: typeof e.nota === "string" ? e.nota.trim().slice(0, 120) : ""
  }));
}

function prompt(day, prof, ctx, pedido) {
  const t = TEMPLATES[day], last = lastKg(prof);
  const cat = Object.values(CATALOG).filter(c => c.group === day).map(c => c.id + " = " + c.label).join("\n");
  const base = t.items.map(([id, s, r, d]) => "- " + id + ": " + s + "x" + r + ", descanso " + d + " s" + (last[id] ? " (última vez " + last[id].kg + " kg x " + last[id].reps + ", " + last[id].date + ")" : "")).join("\n");
  return `Eres el entrenador de fuerza de Nico. Hoy toca ${t.name.toUpperCase()} de su rutina Push/Pull/Pierna.
Arma la sesión de hoy partiendo de su rutina habitual. Ajusta series, repeticiones, descanso y kilos según cómo está hoy:
- Recuperación baja (<50%) o alerta de fatiga: baja 1 serie por ejercicio y quédate 2-3 reps lejos del fallo; mismos kilos o un poco menos.
- Recuperación buena (>67%) y última vez completó las reps: sube 2,5 kg en los básicos (o 1-2 kg en accesorios).
- Si no hay kilos previos deja kg en 0 (él los pone).
- Respeta sus ejercicios; solo cambia uno por otro equivalente del catálogo si hay una razón clara (dila en "nota").
${ctx ? "\nCómo está hoy:\n" + ctx + "\n" : ""}${pedido ? "\nPedido de Nico para hoy (tiene prioridad): " + pedido + "\n" : ""}
Rutina habitual:
${base}

Catálogo permitido (usa solo estos id):
${cat}

Responde SOLO JSON válido, sin markdown:
{"titulo":"nombre corto de la sesión","nota":"1-2 frases de por qué la ajustaste así","ejercicios":[{"id":"","series":0,"reps":0,"descanso":0,"kg":0,"nota":"tip técnico corto o vacío"}]}`;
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

module.exports = { CATALOG, TEMPLATES, DAYS, fromTemplate, clean, prompt, parseAI, toGarmin, publicCatalog };
