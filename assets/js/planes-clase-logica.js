// Lógica pura de los planes de clase (sin Firebase ni DOM), para poder
// probarla con node: arma el plan de una clase y sugiere la próxima.
import { TEMAS, FORMATOS, NIVELES_PLAN, CALENTAMIENTO, NOTA_SUPERADO, DIFICULTADES, PREGUNTAR_CADA } from "./planes-clase-data.js?v=3";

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
export function sugerirSiguiente(nivelN, historial, dificultadIds = []) {
  const n = Number(nivelN) || 1;
  const estado = estadoTemas(historial);
  const pedido = temaPorDificultades(n, dificultadIds, estado);
  if (pedido) return pedido;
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
  // alumnos: [{ nivel, historial, dificultades }]
  if (!alumnos.length) return null;
  const masBajo = alumnos.slice().sort((a, b) => (a.nivel || 1) - (b.nivel || 1))[0];
  // En grupo: la dificultad que más se repite entre los alumnos.
  const votos = {};
  alumnos.forEach((a) => (a.dificultades || []).forEach((d) => { votos[d] = (votos[d] || 0) + 1; }));
  const orden = Object.keys(votos).sort((a, b) => votos[b] - votos[a]);
  return sugerirSiguiente(masBajo.nivel || 1, masBajo.historial, orden);
}

// ---------- Lo que el alumno dice que le cuesta ----------
export const dificultadPorId = (id) => DIFICULTADES.find((d) => d.id === id) || null;

// Para la primera dificultad (en orden de prioridad) que tenga un tema
// pendiente adecuado al nivel: el del nivel del alumno; si no hay, el del
// nivel siguiente; si no, el más alto por debajo. Nunca un tema superado.
export function temaPorDificultades(nivel, dificultadIds, estado = {}) {
  for (const id of dificultadIds || []) {
    const d = dificultadPorId(id);
    if (!d) continue;
    const candidatos = d.temas.map(temaPorId).filter((t) => t && !(estado[t.id] && estado[t.id].superado));
    if (!candidatos.length) continue;
    // Nunca más de un nivel por encima (una víbora no se le da a un principiante).
    const elegido = candidatos.find((t) => t.nivel === nivel)
      || candidatos.find((t) => t.nivel === nivel + 1)
      || candidatos.filter((t) => t.nivel < nivel).sort((a, b) => b.nivel - a.nivel)[0];
    if (elegido) return { tema: elegido, motivo: `Lo pidió: le cuesta ${d.label.charAt(0).toLowerCase() + d.label.slice(1)}.`, subirNivel: false, porPedido: true };
  }
  return null;
}

// Dificultades vigentes: la respuesta más reciente entre la que cargó el
// profesor (usuario.dificultades) y la que dejó el alumno en su encuesta
// post-clase (reserva.encuesta.cuesta).
export function dificultadesActuales(usuario, historial) {
  const fuentes = [];
  if (usuario && usuario.dificultades && Array.isArray(usuario.dificultades.ids)) {
    fuentes.push({ ids: usuario.dificultades.ids, comentario: usuario.dificultades.comentario || "", fecha: usuario.dificultades.fecha || "", fuente: "profesor" });
  }
  (historial || []).forEach((r) => {
    if (r.encuesta && Array.isArray(r.encuesta.cuesta) && r.encuesta.cuesta.length) {
      fuentes.push({ ids: r.encuesta.cuesta, comentario: r.encuesta.mejorar || "", fecha: r.fecha || "", fuente: "alumno" });
    }
  });
  if (!fuentes.length) return null;
  return fuentes.sort((a, b) => b.fecha.localeCompare(a.fecha))[0];
}

// ¿Toca preguntarle? La primera vez (nunca respondió) y después cada
// PREGUNTAR_CADA clases dadas desde la última respuesta.
export function tocaPreguntar(dificultades, historial) {
  const dadas = (historial || []).filter((r) => r.registrada && r.asistio !== false);
  if (!dificultades) return { toca: true, motivo: dadas.length ? "Todavía no le preguntaste qué le cuesta." : "Primera clase: preguntale qué le cuesta." };
  const desde = dadas.filter((r) => (r.fecha || "") > dificultades.fecha).length;
  if (desde >= PREGUNTAR_CADA) return { toca: true, motivo: `Hace ${desde} clases que no le preguntás: vale la pena volver a preguntarle.` };
  return { toca: false, motivo: "" };
}

// Mensaje para preguntarle por WhatsApp. Responde con los números.
export function mensajePreguntaDificultades(nombre, primeraVez) {
  const primerNombre = (nombre || "").trim().split(/\s+/)[0] || "";
  const opciones = DIFICULTADES.map((d, i) => `${i + 1}. ${d.label}`).join("\n");
  const intro = primeraVez
    ? `Hola ${primerNombre}! Para armarte las clases a tu medida, contame qué es lo que más te cuesta hoy en la cancha.`
    : `Hola ${primerNombre}! Ya llevamos varias clases juntos y quiero ver cómo lo sentís vos. ¿Qué es lo que más te está costando ahora?`;
  return `${intro}\n\nRespondeme con uno o dos números:\n${opciones}\n\nSi es otra cosa, escribímela tal cual.`;
}

// Convierte "2, 5" (respuesta por WhatsApp) en ids de dificultad.
export function idsDesdeNumeros(texto) {
  return Array.from(new Set((String(texto).match(/\d+/g) || [])
    .map((n) => DIFICULTADES[Number(n) - 1]).filter(Boolean).map((d) => d.id)));
}

// Nota sugerida a partir de un canasto contado ("adentro de total").
// El conteo mide control; la dirección y la velocidad las define el profe.
export function notaPorConteo(adentro, total) {
  const a = Number(adentro), t = Number(total);
  if (!t || isNaN(a)) return null;
  return a / t >= 0.8 ? 2 : 1;
}

// ---------- Comparación con clases anteriores y mensaje de feedback ----------
const claveOrden = (r) => (r.fecha || "") + (r.hora || "");

// Última nota (> 0) de cada golpe en las clases ANTERIORES a la reserva dada.
export function notasAnteriores(historial, reserva) {
  const previas = (historial || []).filter((r) => r.id !== reserva.id && claveOrden(r) < claveOrden(reserva));
  const res = {};
  previas.filter((r) => r.evaluacion && r.evaluacion.golpes && r.asistio !== false)
    .sort((a, b) => claveOrden(a).localeCompare(claveOrden(b)))
    .forEach((r) => {
      Object.entries(r.evaluacion.golpes).forEach(([g, v]) => {
        if (Number(v && v.nota) > 0) res[g] = { ...v, fecha: r.fecha };
      });
    });
  return res;
}

// Serie de notas por golpe, en orden de fecha: { Drive: [{fecha, nota, adentro, total}] }.
export function seriePorGolpe(historial) {
  const serie = {};
  (historial || []).filter((r) => r.evaluacion && r.evaluacion.golpes && r.asistio !== false)
    .sort((a, b) => claveOrden(a).localeCompare(claveOrden(b)))
    .forEach((r) => {
      Object.entries(r.evaluacion.golpes).forEach(([g, v]) => {
        if (!(Number(v && v.nota) > 0)) return;
        (serie[g] ||= []).push({ fecha: r.fecha, nota: Number(v.nota), adentro: v.adentro, total: v.total });
      });
    });
  return serie;
}

const ESTADO_TXT = {
  1: "todavía lo estamos armando, es normal",
  2: "ya tenés control",
  3: "ya la mandás adonde querés",
  4: "le metés velocidad sin perder el control"
};

function lineaGolpe(golpe, actual, previo) {
  const conteo = actual.total ? `${actual.adentro} de ${actual.total} adentro` : "";
  let linea = `• ${golpe}: ${conteo ? conteo + ", " : ""}${ESTADO_TXT[actual.nota] || ""}.`;
  if (previo) {
    if (actual.total && previo.total) linea += ` La clase pasada fueron ${previo.adentro} de ${previo.total}.`;
    if (actual.nota > previo.nota) linea += " ¡Bien ahí, mejoraste!";
    else if (actual.nota < previo.nota) linea += " Hoy costó un poco más que la vez pasada, le seguimos dando.";
    else if (!(actual.total && previo.total)) linea += " Igual que la vez pasada, sostenido.";
  }
  return linea;
}

// Mensaje de WhatsApp para después de la clase, con la evolución contra
// las clases anteriores. evaluacion: { golpes, nota }.
export function mensajeFeedback({ nombre, tema, evaluacion, anteriores, siguiente }) {
  const primerNombre = (nombre || "").trim().split(/\s+/)[0] || "";
  const golpes = Object.entries(evaluacion.golpes || {})
    .filter(([, v]) => Number(v && v.nota) > 0)
    .map(([g, v]) => lineaGolpe(g, { ...v, nota: Number(v.nota) }, anteriores && anteriores[g] ? { ...anteriores[g], nota: Number(anteriores[g].nota) } : null));
  const partes = [`Hola ${primerNombre}! Te paso cómo te fue hoy.`];
  if (tema) partes.push(`Trabajamos ${tema.titulo.charAt(0).toLowerCase() + tema.titulo.slice(1)}.`);
  if (golpes.length) partes.push(golpes.join("\n"));
  if (evaluacion.nota) partes.push(`Para la próxima, ojo con esto: ${evaluacion.nota}.`);
  if (siguiente && siguiente.tema) {
    const mismo = tema && siguiente.tema.id === tema.id;
    partes.push(mismo
      ? "La que viene seguimos con lo mismo hasta que salga solo."
      : `La que viene vamos con ${siguiente.tema.titulo.charAt(0).toLowerCase() + siguiente.tema.titulo.slice(1)}.`);
  }
  partes.push("Dale, nos vemos en la cancha.");
  return partes.join("\n\n");
}

// Teléfono para wa.me: solo dígitos; si son 9 dígitos de celular peruano, agrega 51.
export function telefonoWhatsapp(telefono) {
  const d = String(telefono || "").replace(/\D/g, "");
  if (d.length === 9 && d.startsWith("9")) return "51" + d;
  return d;
}
