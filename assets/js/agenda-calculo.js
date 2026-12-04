// Control de agenda del profesor (módulo puro: lo usan el panel y el asistente).
// Un profesor no puede estar en dos clases a la vez, aunque sean en pistas distintas.
//  - "misma": la clase que se quiere crear ES una clase que ya existe (misma pista,
//    fecha y hora). Se permite sumar alumnos, pero se avisa.
//  - "choques": otras clases del profesor que se pisan con ese horario (en cualquier
//    pista). Crear encima de una de estas tiene que hacer saltar una alerta.

export const CUPO_GRUPO = 4;

export function aMinutos(hhmm) {
  const [h, m] = String(hhmm || "0:0").split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
}
const aHora = (min) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;
const nombreCorto = (n) => String(n || "").trim().split(/\s+/)[0] || "(sin nombre)";
const pistaCorta = (n) => String(n || "").split(" —")[0];

// reservas: las del profesor (al menos las de esa fecha). Solo cuentan las confirmadas.
export function revisarAgenda(reservas, { fecha, hora, duracionMin = 60, pistaId, ignorar = [] }) {
  const ini = aMinutos(hora), fin = ini + (Number(duracionMin) || 60);
  const activas = reservas.filter((r) => r.fecha === fecha && r.estado === "confirmada" && !ignorar.includes(r.id));
  const esMisma = (r) => r.pistaId === pistaId && r.hora === hora;
  const misma = activas.filter(esMisma);
  const sesiones = new Map();
  activas.filter((r) => !esMisma(r)).forEach((r) => {
    const oIni = aMinutos(r.hora), oFin = oIni + (Number(r.duracionMin) || 60);
    if (!(ini < oFin && oIni < fin)) return;
    const k = `${r.pistaId}|${r.hora}`;
    if (!sesiones.has(k)) sesiones.set(k, { hora: r.hora, fin: aHora(oFin), pistaNombre: r.pistaNombre || "", claseCodigo: r.claseCodigo || "", alumnos: [] });
    sesiones.get(k).alumnos.push(r.alumnoNombre || "");
  });
  const choques = [...sesiones.values()].sort((a, b) => a.hora.localeCompare(b.hora));
  return { misma, choques };
}

export function describirSesion(s) {
  return `${s.claseCodigo ? s.claseCodigo + " · " : ""}${s.hora}–${s.fin} en ${pistaCorta(s.pistaNombre)}: ${s.alumnos.map(nombreCorto).join(", ")}`;
}

export function describirMisma(misma) {
  const r = misma[0];
  return `${r.claseCodigo ? r.claseCodigo + " · " : ""}${r.hora} en ${pistaCorta(r.pistaNombre)} (${misma.map((x) => nombreCorto(x.alumnoNombre)).join(", ")})`;
}

// ---- Grupos fijos con cupo, y si conviene sumar a alguien ----
// costoHora = pista + tu hora, por hora de clase. ingresosMiembros = lo que deja
// cada alumno actual por clase. precioNuevo = lo que deja por clase un alumno nuevo
// en el peor caso (paquete de 8 a precio de la página con 10% de referido).
export function rentabilidadGrupo({ costoHora, horas = 1, ingresosMiembros, precioNuevo }) {
  const costo = costoHora * horas;
  const ingreso = ingresosMiembros.reduce((t, v) => t + v, 0);
  const margen = ingreso - costo;
  const margenCon1 = margen + precioNuevo;
  return { costo, ingreso, margen, margenCon1, conviene: margenCon1 >= 0 };
}
