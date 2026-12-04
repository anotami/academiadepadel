// Lógica pura de los planes de clase (sin Firebase ni DOM), para poder
// probarla con node: arma el plan de una clase y sugiere la próxima.
import { TEMAS, FORMATOS, NIVELES_PLAN, CALENTAMIENTO, NOTA_SUPERADO } from "./planes-clase-data.js?v=2";

export const temaPorId = (id) => TEMAS.find((t) => t.id === id) || null;
export const formatoPorId = (id) => FORMATOS.find((f) => f.id === id) || null;
export const nivelPorN = (n) => NIVELES_PLAN.find((x) => x.n === Number(n)) || NIVELES_PLAN[0];
export const temasDelNivel = (n) => TEMAS.filter((t) => t.nivel === Number(n)).sort((a, b) => a.orden - b.orden);

// Devuelve el plan listo para leer: encabezado + bloques con su contenido
// (lista de líneas). Si el formato es jornada, el tema es opcional.
export function armarPlan(temaId, formatoId, minutos = 60) {
  const largo = Number(minutos) === 90;
  const formato = formatoPorId(formatoId);
  if (!formato) return null;
  const tema = temaPorId(temaId);
  if (!tema && formato.id !== "jornada") return null;
  const bloques = formato.bloques.map((b) => {
    let lineas = [];
    let subtitulo = "";
    if (b.fuente === "calor") {
      lineas = [
        "Movilidad: " + CALENTAMIENTO.movilidad.join(" · "),
        "Activación: " + CALENTAMIENTO.activacion.join(" · "),
        "Potenciación: " + CALENTAMIENTO.potenciacion.join(" · ")
      ];
    } else if (b.fuente === "texto") {
      lineas = b.detalle.split("\n");
    } else if (b.fuente.startsWith("tema.") && tema) {
      const campo = b.fuente.slice(5);
      const valor = tema[campo];
      lineas = Array.isArray(valor) ? valor.map((p, i) => `${i + 1}. ${p}`) : [valor];
      if (b.extra && b.extra.startsWith("tema.")) {
        subtitulo = "Cómo medirlo: " + tema[b.extra.slice(5)];
      }
    }
    return { min: largo ? b.min90 : b.min, titulo: b.titulo, lineas, subtitulo };
  });
  return {
    temaId: tema ? tema.id : null,
    formatoId: formato.id,
    titulo: tema ? tema.titulo : formato.nombre,
    nivel: tema ? nivelPorN(tema.nivel) : nivelPorN(1),
    foco: tema ? tema.foco : "Juego",
    objetivo: tema ? tema.objetivo : "Primera experiencia: que se diviertan y le peguen a la bola.",
    golpes: tema ? tema.golpes : ["Empuñadura", "Drive", "Revés", "Volea"],
    claves: tema ? tema.claves : [],
    correcciones: tema ? tema.correcciones : [],
    canasto: tema ? tema.canasto : "",
    formato,
    bloques,
    minutos: bloques.reduce((s, b) => s + b.min, 0)
  };
}

// historial: reservas del alumno con evaluación, en cualquier orden.
// Devuelve { golpe: { nota, fecha, anterior } } con la última nota (> 0) de cada golpe.
export function ultimasNotas(historial) {
  const conEval = (historial || [])
    .filter((r) => r.evaluacion && r.evaluacion.golpes && r.asistio !== false)
    .sort((a, b) => (a.fecha + (a.hora || "")).localeCompare(b.fecha + (b.hora || "")));
  const notas = {};
  conEval.forEach((r) => {
    Object.entries(r.evaluacion.golpes).forEach(([golpe, g]) => {
      const nota = Number(g && g.nota) || 0;
      if (nota <= 0) return;
      notas[golpe] = { nota, fecha: r.fecha, anterior: notas[golpe] ? notas[golpe].nota : null };
    });
  });
  return notas;
}

// Un tema está superado si todos sus golpes tienen nota >= NOTA_SUPERADO
// en una clase donde se trabajó ESE tema (no alcanza con haber visto el
// golpe en otro tema de otro nivel).
export function estadoTemas(historial) {
  const porTema = {};
  (historial || [])
    .filter((r) => r.evaluacion && r.evaluacion.temaId && r.asistio !== false)
    .sort((a, b) => (a.fecha + (a.hora || "")).localeCompare(b.fecha + (b.hora || "")))
    .forEach((r) => {
      const t = temaPorId(r.evaluacion.temaId);
      if (!t) return;
      const g = r.evaluacion.golpes || {};
      const prev = porTema[t.id] || { veces: 0, notas: {} };
      // Un golpe en 0 ("no trabajado") no borra la última nota que tenía.
      const notasTema = { ...prev.notas };
      t.golpes.forEach((x) => { const v = Number(g[x] && g[x].nota) || 0; if (v > 0) notasTema[x] = v; });
      const min = Math.min(...t.golpes.map((x) => notasTema[x] || 0));
      porTema[t.id] = { veces: prev.veces + 1, notas: notasTema, ultimaMin: min, fecha: r.fecha, superado: min >= NOTA_SUPERADO || prev.superado === true };
    });
  return porTema;
}

// Próximo tema sugerido para un alumno en su nivel: el primero del nivel
// (en orden) que todavía no está superado. Si superó todos, sugiere subir.
export function sugerirSiguiente(nivelN, historial) {
  const n = Number(nivelN) || 1;
  const estado = estadoTemas(historial);
  const temas = temasDelNivel(n);
  const pendiente = temas.find((t) => !(estado[t.id] && estado[t.id].superado));
  if (pendiente) {
    const e = estado[pendiente.id];
    let motivo;
    if (!e) motivo = "Todavía no lo trabajó.";
    else if (e.ultimaMin <= 1) motivo = `Lo trabajó ${e.veces} ${e.veces === 1 ? "vez" : "veces"}: sigue en técnica. Repetí con más progresión.`;
    else motivo = `Lo trabajó ${e.veces} ${e.veces === 1 ? "vez" : "veces"}: tiene control, falta dirección (80%).`;
    return { tema: pendiente, motivo, subirNivel: false };
  }
  const siguienteNivel = NIVELES_PLAN.find((x) => x.n === n + 1);
  if (siguienteNivel) {
    return { tema: temasDelNivel(siguienteNivel.n)[0], motivo: `Superó todos los temas de ${nivelPorN(n).nombre}. Proponé pasar a ${siguienteNivel.nombre}.`, subirNivel: true };
  }
  // Nivel máximo superado: repasar el tema con la nota más baja.
  const masFlojo = temas.slice().sort((a, b) => (estado[a.id]?.ultimaMin ?? 0) - (estado[b.id]?.ultimaMin ?? 0))[0];
  return { tema: masFlojo, motivo: "Completó el último nivel: repaso del tema con la nota más baja.", subirNivel: false };
}

// Para una sesión con varios alumnos: el tema sugerido del alumno con
// nivel más bajo (la clase se arma para que nadie quede afuera).
export function sugerirParaSesion(alumnos) {
  // alumnos: [{ nivel, historial }]
  if (!alumnos.length) return null;
  const masBajo = alumnos.slice().sort((a, b) => (a.nivel || 1) - (b.nivel || 1))[0];
  return sugerirSiguiente(masBajo.nivel || 1, masBajo.historial);
}

// Nota sugerida a partir de un canasto contado ("adentro de total").
// El conteo mide control; la dirección y la velocidad las define el profe.
export function notaPorConteo(adentro, total) {
  const a = Number(adentro), t = Number(total);
  if (!t || isNaN(a)) return null;
  return a / t >= 0.8 ? 2 : 1;
}
