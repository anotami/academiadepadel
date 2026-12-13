// Lógica de negocio del asistente: arma un PLAN (qué se crearía, cambiaría o borraría)
// replicando las reglas de la página (assets/js/profesor-portal.js). No toca la base:
// trabaja sobre una copia en memoria y devuelve acciones; otro paso las aplica.
import {
  TIPOS_CLASE, HORAS_RESERVA, PRECIOS_CLASE_SUELTA, DURACIONES_CLASE, CANCHAS_BEELUP, NIVELES,
  esPistaBeelup, esProgramaRegular, normalizarTelefonoPeru
} from "../../assets/js/portal-common.js";

import { revisarAgenda, describirSesion, describirMisma, CUPO_GRUPO } from "../../assets/js/agenda-calculo.js";

export const SERVER_TS = "__SERVER_TIMESTAMP__";

const NIVELES_ALUMNO = ["Inicial", "Inicial-Intermedio", "Intermedio"];
const TIPOS = TIPOS_CLASE.flatMap((g) => g.opciones);
const MODALIDADES = Object.keys(PRECIOS_CLASE_SUELTA);
const CAMPOS_ALUMNO = ["nombre", "telefono", "whatsapp", "instagram", "edad", "nivel", "programa", "observaciones"];

export const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const soles = (n) => `S/ ${Math.round(n * 100) / 100}`;
const fechaValida = (f) => /^\d{4}-\d{2}-\d{2}$/.test(f || "") && !Number.isNaN(Date.parse(f + "T00:00:00Z"));
const fechaCorta = (f) => f.split("-").reverse().join("/");

// Teléfono aceptable: celular peruano (9 dígitos, con o sin +51) o número internacional
// en formato E.164 (+ código de país y 8 a 15 dígitos, ej. +1 626 825 6871). No todos los alumnos son peruanos.
export const telefonoValido = (t) => !!normalizarTelefonoPeru(t) || /^\+[1-9]\d{7,14}$/.test(String(t ?? "").replace(/[\s().-]/g, ""));

// ---------- Numeración de clases (C-0001) ----------
// Cada clase (pista + fecha + hora) lleva un número; los alumnos de una misma clase comparten el suyo.
// `acciones` = acciones "crear reservas" del plan. Reutiliza el número si la clase ya existe en `reservasExistentes`;
// las clases nuevas reciben números correlativos desde `primerLibre`, de la más vieja a la más nueva.
export const claveClase = (r) => `${r.pistaId}|${r.fecha}|${r.hora}`;
export const codigoClase = (n) => "C-" + String(n).padStart(4, "0");
export function numerosParaCreadas(reservasExistentes, acciones, primerLibre) {
  const existentes = new Map();
  reservasExistentes.forEach((r) => { if (Number.isInteger(r.claseNum) && r.estado === "confirmada" && !existentes.has(claveClase(r))) existentes.set(claveClase(r), r.claseNum); });
  const sesiones = new Map();
  acciones.forEach((a) => { const k = claveClase(a.datos); if (!sesiones.has(k)) sesiones.set(k, a.datos); });
  const porClave = {}; let n = primerLibre, cantidad = 0;
  [...sesiones.entries()].sort((x, y) => (x[1].fecha + x[1].hora).localeCompare(y[1].fecha + y[1].hora)).forEach(([k]) => {
    if (existentes.has(k)) porClave[k] = existentes.get(k); else { porClave[k] = n++; cantidad++; }
  });
  return { porClave, cantidad };
}

// ---------- Estado en memoria ----------
// estado = { profesor:{id,nombre}, alumnos:[], pistas:[], paquetes:[], reservas:[] }  (cada uno con id)
export function clonarEstado(e) { return JSON.parse(JSON.stringify(e)); }

// Los ids nuevos los genera quien aplica el plan (Firestore los crea sin red); en pruebas, uno local.
let contador = 0;
let generador = (col) => `${col}-${Date.now().toString(36)}${(contador++).toString(36)}`;
export function usarGeneradorDeIds(fn) { generador = fn; }
const idNuevo = (prefijo) => generador(prefijo === "alumno" ? "usuarios" : "reservas");

function buscarPorNombre(lista, consulta, etiqueta, extraTexto = () => "") {
  if (consulta && typeof consulta === "object" && consulta.id) {
    const x = lista.find((i) => i.id === consulta.id);
    if (!x) throw new Error(`No existe ${etiqueta} con id ${consulta.id}.`);
    return x;
  }
  const q = norm(consulta);
  if (!q) throw new Error(`Falta indicar ${etiqueta}.`);
  const exactos = lista.filter((i) => norm(i.nombre) === q);
  if (exactos.length === 1) return exactos[0];
  const tokens = q.split(" ");
  const parecidos = lista.filter((i) => { const t = norm(`${i.nombre} ${extraTexto(i)}`); return tokens.every((k) => t.includes(k)); });
  if (parecidos.length === 1) return parecidos[0];
  if (parecidos.length === 0) throw new Error(`No encontré ${etiqueta} "${consulta}".`);
  throw new Error(`"${consulta}" es ambiguo (${etiqueta}): ${parecidos.slice(0, 6).map((i) => i.nombre).join(" | ")}. Dame el nombre completo.`);
}
const buscarAlumno = (e, c) => buscarPorNombre(e.alumnos, c, "alumno");
const buscarPista = (e, c) => buscarPorNombre(e.pistas, c, "pista", (p) => p.distrito || "");

function buscarReserva(e, op, { soloConfirmadas = false } = {}) {
  const alumno = buscarAlumno(e, op.alumno);
  if (!fechaValida(op.fecha)) throw new Error(`Fecha inválida "${op.fecha}" (usa AAAA-MM-DD).`);
  let rs = e.reservas.filter((r) => r.alumnoId === alumno.id && r.fecha === op.fecha && r.estado !== "rechazada");
  if (soloConfirmadas) rs = rs.filter((r) => r.estado === "confirmada");
  if (op.hora) rs = rs.filter((r) => r.hora === op.hora);
  if (rs.length === 0) throw new Error(`${alumno.nombre} no tiene una clase el ${fechaCorta(op.fecha)}${op.hora ? " a las " + op.hora : ""}.`);
  if (rs.length > 1) throw new Error(`${alumno.nombre} tiene ${rs.length} clases el ${fechaCorta(op.fecha)} (${rs.map((r) => r.hora).join(", ")}). Indica la hora.`);
  return { alumno, reserva: rs[0] };
}

const paquetesActivos = (e, alumnoId) => e.paquetes
  .filter((p) => p.alumnoId === alumnoId && (p.clasesUsadas || 0) < p.clasesTotales)
  .sort((a, b) => (a.creadoEnSeg || 0) - (b.creadoEnSeg || 0));

// ---------- Acciones ----------
function accion(plan, a) { plan.acciones.push(a); }

function devolverClaseAlPaquete(e, plan, reserva, textos) {
  if (!reserva.paqueteId) return;
  const p = e.paquetes.find((x) => x.id === reserva.paqueteId);
  if (p) {
    const antes = p.clasesUsadas || 0;
    p.clasesUsadas = Math.max(0, antes - 1);
    accion(plan, { tipo: "actualizar", col: "paquetes", id: p.id, cambios: { clasesUsadas: p.clasesUsadas }, antes: { clasesUsadas: antes } });
    textos.push(`le devuelve la clase a su paquete "${p.tipo}" (${antes}/${p.clasesTotales} → ${p.clasesUsadas}/${p.clasesTotales})`);
  }
}

// ---------- Operaciones ----------
const OPS = {
  "alumno.crear"(e, plan, op) {
    const nombre = String(op.nombre || "").trim();
    if (!nombre) throw new Error("alumno.crear: falta el nombre.");
    const nivel = op.nivel || "Inicial";
    if (!NIVELES_ALUMNO.includes(nivel)) throw new Error(`Nivel "${nivel}" inválido. Opciones: ${NIVELES_ALUMNO.join(", ")}.`);
    const programa = op.programa || "Clase individual";
    if (!TIPOS.includes(programa)) throw new Error(`Programa "${programa}" inválido. Opciones: ${TIPOS.join(" | ")}.`);
    const tel = String(op.telefono || op.whatsapp || "").replace(/\D/g, "");
    const repetido = e.alumnos.find((a) => norm(a.nombre) === norm(nombre) || (tel && String(a.telefono || a.whatsapp || "").replace(/\D/g, "") === tel));
    if (repetido && !op.permitirDuplicado) throw new Error(`Ya existe un alumno parecido: "${repetido.nombre}". Si es otra persona, agrega "permitirDuplicado": true.`);
    const avisos = [];
    if (op.telefono && !telefonoValido(op.telefono)) avisos.push("el teléfono no parece válido: celular peruano de 9 dígitos o internacional con + y código de país");
    if (!op.programa) avisos.push('programa por defecto "Clase individual"');
    const datos = {
      rol: "alumno", nombre, telefono: String(op.telefono || "").trim(), whatsapp: String(op.whatsapp || "").trim(),
      instagram: String(op.instagram || "").trim(), edad: Number(op.edad) || null, nivel, programa,
      observaciones: String(op.observaciones || "").trim(), disponibilidad: [], cuentaPropia: false, creadoEn: SERVER_TS
    };
    const id = idNuevo("alumno");
    e.alumnos.push({ id, ...datos, creadoEn: undefined });
    accion(plan, { tipo: "crear", col: "usuarios", id, datos });
    return `CREAR alumno "${nombre}" · ${nivel} · ${programa}${datos.telefono ? " · " + datos.telefono : ""}${avisos.length ? "  (⚠ " + avisos.join("; ") + ")" : ""}`;
  },

  "alumno.modificar"(e, plan, op) {
    const alumno = buscarAlumno(e, op.alumno);
    const cambios = op.cambios || {};
    const raros = Object.keys(cambios).filter((k) => !CAMPOS_ALUMNO.includes(k));
    if (raros.length) throw new Error(`No se puede cambiar: ${raros.join(", ")}. Permitido: ${CAMPOS_ALUMNO.join(", ")}.`);
    if (!Object.keys(cambios).length) throw new Error("alumno.modificar: no hay cambios.");
    if (cambios.nivel && !NIVELES_ALUMNO.includes(cambios.nivel)) throw new Error(`Nivel "${cambios.nivel}" inválido.`);
    // "programaLibre": true deja guardar un texto que no está en la lista (ej. "Clínica de Iniciación · noviembre 2026").
    if (cambios.programa && !TIPOS.includes(cambios.programa) && !op.programaLibre) throw new Error(`Programa "${cambios.programa}" inválido (si es un texto propio a propósito, agrega "programaLibre": true).`);
    if ("nombre" in cambios && !String(cambios.nombre).trim()) throw new Error("El nombre no puede quedar vacío.");
    const antes = {}; const nuevos = {};
    for (const k of Object.keys(cambios)) { antes[k] = alumno[k] ?? null; nuevos[k] = k === "edad" ? (Number(cambios[k]) || null) : String(cambios[k]).trim(); }
    Object.assign(alumno, nuevos);
    accion(plan, { tipo: "actualizar", col: "usuarios", id: alumno.id, cambios: nuevos, antes });
    return `MODIFICAR alumno "${antes.nombre ?? alumno.nombre}": ${Object.keys(nuevos).map((k) => `${k}: ${antes[k] ?? "(vacío)"} → ${nuevos[k]}`).join("; ")}`;
  },

  // Saca al alumno de su Grupo fijo (igual que elegir "ninguno" en su ficha del panel): lo quita de
  // miembroIds del grupo y borra grupoId/grupoNombre de su ficha. Así el panel deja de generarle clases
  // nuevas; las que ya existen no se tocan (cancelarlas aparte con clase.modificar).
  "alumno.quitarDeGrupo"(e, plan, op) {
    const alumno = buscarAlumno(e, op.alumno);
    const grupos = (e.grupos || []).filter((g) => (g.miembroIds || []).includes(alumno.id) || g.id === alumno.grupoId);
    if (!grupos.length) throw new Error(`${alumno.nombre} no está en ningún grupo.`);
    for (const g of grupos) {
      const antes = [...(g.miembroIds || [])];
      if (!antes.includes(alumno.id)) continue;
      g.miembroIds = antes.filter((id) => id !== alumno.id);
      accion(plan, { tipo: "actualizar", col: "grupos", id: g.id, cambios: { miembroIds: g.miembroIds }, antes: { miembroIds: antes } });
    }
    if (alumno.grupoId || alumno.grupoNombre) {
      accion(plan, { tipo: "actualizar", col: "usuarios", id: alumno.id, cambios: { grupoId: null, grupoNombre: null }, antes: { grupoId: alumno.grupoId ?? null, grupoNombre: alumno.grupoNombre ?? null } });
      alumno.grupoId = null; alumno.grupoNombre = null;
    }
    const futuras = e.reservas.filter((r) => r.alumnoId === alumno.id && grupos.some((g) => g.id === r.grupoId) && r.estado === "confirmada" && !r.registrada).length;
    return `QUITAR a ${alumno.nombre} del grupo ${grupos.map((g) => `"${g.nombre}"`).join(", ")}: el panel ya no le genera clases nuevas${futuras ? `  (⚠ le quedan ${futuras} clases del grupo sin dar: cancelarlas aparte si no va a ir)` : ""}`;
  },

  "clase.crear"(e, plan, op) {
    const alumnos = (Array.isArray(op.alumnos) ? op.alumnos : [op.alumno]).filter(Boolean).map((a) => buscarAlumno(e, a));
    if (!alumnos.length) throw new Error("clase.crear: indica al menos un alumno.");
    if (new Set(alumnos.map((a) => a.id)).size !== alumnos.length) throw new Error("clase.crear: un alumno está repetido.");
    const pista = buscarPista(e, op.pista);
    if (!fechaValida(op.fecha)) throw new Error(`Fecha inválida "${op.fecha}" (usa AAAA-MM-DD).`);
    if (!HORAS_RESERVA.includes(op.hora)) throw new Error(`Hora "${op.hora}" inválida. Opciones: ${HORAS_RESERVA.join(", ")}.`);
    if (!TIPOS.includes(op.tipoClase)) throw new Error(`tipoClase "${op.tipoClase}" inválido. Opciones: ${TIPOS.join(" | ")}.`);
    const modalidad = op.modalidad || (alumnos.length > 1 ? "Grupal (2-4 personas)" : "Particular");
    if (!MODALIDADES.includes(modalidad)) throw new Error(`Modalidad "${modalidad}" inválida. Opciones: ${MODALIDADES.join(" | ")}.`);
    const duracionMin = Number(op.duracionMin) || 60;
    if (!DURACIONES_CLASE.includes(duracionMin)) throw new Error(`duracionMin ${duracionMin} inválida. Opciones: ${DURACIONES_CLASE.join(", ")}.`);
    const pistaNombre = `${pista.nombre} — ${pista.distrito}`;
    const avisos = [];
    if (pista.estadoPista === "Bloqueada") avisos.push("la pista está Bloqueada para clases");
    // Regla de Gabriel: las clases individuales se dan solo en X3, sin excepción.
    let canchaBeelup = null;
    if (esPistaBeelup(pistaNombre)) {
      canchaBeelup = String(op.canchaBeelup || "2");
      if (!CANCHAS_BEELUP.includes(canchaBeelup)) throw new Error(`canchaBeelup "${canchaBeelup}" inválida (${CANCHAS_BEELUP.join(", ")}).`);
    }
    const total = op.costoCanchaTotal === undefined || op.costoCanchaTotal === null ? null : Number(op.costoCanchaTotal);
    if (total !== null && !(total >= 0)) throw new Error("costoCanchaTotal inválido.");
    const costoPorAlumno = total === null ? null : total / alumnos.length;
    const monto = op.monto === undefined ? PRECIOS_CLASE_SUELTA[modalidad] : Number(op.monto);
    if (!(monto >= 0)) throw new Error("monto inválido.");
    // Control de agenda: no puedes dar dos clases a la vez (en ninguna pista). Sumar
    // alumnos a una clase que ya existe se permite, pero se avisa.
    const agenda = revisarAgenda(e.reservas, { fecha: op.fecha, hora: op.hora, duracionMin, pistaId: pista.id });
    // Individual = un solo alumno en la sesión (contando los que ya estaban si se suma a una clase existente).
    if ((alumnos.length + agenda.misma.length === 1 || modalidad === "Particular") && !/\bx3\b/.test(norm(pista.nombre))) avisos.push("clase individual fuera de X3: la regla es dar las individuales solo en X3");
    if (agenda.choques.length) {
      const txt = agenda.choques.map(describirSesion).join(" | ");
      if (op.permitirCruce !== true) throw new Error(`CHOQUE DE HORARIO: el ${fechaCorta(op.fecha)} ya tienes ${txt}. No puedes dar dos clases a la vez. Si igual quieres crearla, agrega "permitirCruce": true.`);
      avisos.push(`CHOQUE DE HORARIO con ${txt}`);
    }
    let notaSuma = "";
    if (agenda.misma.length) {
      const total = agenda.misma.length + alumnos.length;
      notaSuma = `ℹ se suma a la clase que ya existe ${describirMisma(agenda.misma)}: queda de ${total} alumnos`;
      if (total > CUPO_GRUPO) avisos.push(`la clase queda de ${total} alumnos, más de ${CUPO_GRUPO}`);
    }
    const lineas = [];
    for (const alumno of alumnos) {
      const dup = e.reservas.find((r) => r.alumnoId === alumno.id && r.pistaId === pista.id && r.fecha === op.fecha && r.hora === op.hora && r.estado !== "cancelada" && r.estado !== "rechazada");
      if (dup) throw new Error(`${alumno.nombre} ya tiene esa clase cargada (${fechaCorta(op.fecha)} ${op.hora}, ${pista.nombre}). Usa clase.modificar.`);
      const datos = {
        alumnoId: alumno.id, alumnoNombre: alumno.nombre, alumnoTelefono: alumno.telefono || "",
        profesorId: e.profesor.id, profesorNombre: e.profesor.nombre,
        tipoClase: op.tipoClase, pistaId: pista.id, pistaNombre, fecha: op.fecha, hora: op.hora, estado: "confirmada",
        modalidad, duracionMin, creadoEn: SERVER_TS
      };
      if (canchaBeelup) datos.canchaBeelup = canchaBeelup;
      let cobro;
      const usarPaquete = (op.paquete ?? "auto") !== "ninguno";
      const activos = usarPaquete ? paquetesActivos(e, alumno.id) : [];
      if (activos.length && esProgramaRegular(op.tipoClase)) {
        const p = activos[0];
        const antes = p.clasesUsadas || 0;
        p.clasesUsadas = Math.min(p.clasesTotales, antes + 1);
        datos.montoCobrado = null; datos.paqueteId = p.id;
        accion(plan, { tipo: "actualizar", col: "paquetes", id: p.id, cambios: { clasesUsadas: p.clasesUsadas }, antes: { clasesUsadas: antes } });
        cobro = `usa su paquete "${p.tipo}" (${antes}/${p.clasesTotales} → ${p.clasesUsadas}/${p.clasesTotales})`;
      } else {
        datos.montoCobrado = monto;
        cobro = `cobro suelto ${soles(monto)}`;
        if (activos.length && !esProgramaRegular(op.tipoClase)) avisos.push(`${alumno.nombre} tiene paquete pero "${op.tipoClase}" no descuenta de paquete`);
      }
      const id = idNuevo("reserva");
      e.reservas.push({ id, ...datos, creadoEn: undefined });
      accion(plan, { tipo: "crear", col: "reservas", id, datos });
      // El costo de cancha es PRIVADO: va aparte (costos_reservas), no en la reserva que ve el alumno.
      if (costoPorAlumno !== null) accion(plan, { tipo: "crear", col: "costos_reservas", id, datos: { costoCanchaPagado: costoPorAlumno, profesorId: e.profesor.id } });
      lineas.push(`${alumno.nombre} (${cobro})`);
    }
    if (notaSuma) lineas.unshift(notaSuma);
    return `CREAR clase ${op.tipoClase} · ${fechaCorta(op.fecha)} ${op.hora} · ${pistaNombre} · ${modalidad}${costoPorAlumno === null ? "" : " · cancha " + soles(costoPorAlumno) + " c/u"}\n      ${lineas.join("\n      ")}${avisos.length ? "\n      ⚠ " + avisos.join("; ") : ""}`;
  },

  "clase.modificar"(e, plan, op) {
    const { alumno, reserva } = buscarReserva(e, op);
    const c = op.cambios || {};
    const permitidos = ["fecha", "hora", "modalidad", "montoCobrado", "costoCanchaPagado", "estado", "duracionMin"];
    const raros = Object.keys(c).filter((k) => !permitidos.includes(k));
    if (raros.length) throw new Error(`No se puede cambiar: ${raros.join(", ")}. Permitido: ${permitidos.join(", ")}.`);
    if (!Object.keys(c).length) throw new Error("clase.modificar: no hay cambios.");
    const cambios = {}; const notas = []; const avisos = [];
    if (c.fecha !== undefined) { if (!fechaValida(c.fecha)) throw new Error(`Fecha inválida "${c.fecha}".`); cambios.fecha = c.fecha; }
    if (c.hora !== undefined) { if (!HORAS_RESERVA.includes(c.hora)) throw new Error(`Hora "${c.hora}" inválida.`); cambios.hora = c.hora; }
    if (c.modalidad !== undefined) { if (!MODALIDADES.includes(c.modalidad)) throw new Error(`Modalidad "${c.modalidad}" inválida.`); cambios.modalidad = c.modalidad; }
    if (c.duracionMin !== undefined) { if (!DURACIONES_CLASE.includes(Number(c.duracionMin))) throw new Error("duracionMin inválida."); cambios.duracionMin = Number(c.duracionMin); }
    if (c.montoCobrado !== undefined) {
      if (reserva.paqueteId) throw new Error(`${alumno.nombre}: esa clase ya está cobrada dentro de un paquete; no tiene monto aparte.`);
      if (!(Number(c.montoCobrado) >= 0)) throw new Error("montoCobrado inválido.");
      cambios.montoCobrado = Number(c.montoCobrado);
    }
    let costoNuevo; // undefined = no se toca
    if (c.costoCanchaPagado !== undefined) {
      costoNuevo = c.costoCanchaPagado === null ? null : Number(c.costoCanchaPagado);
      if (costoNuevo !== null && !(costoNuevo >= 0)) throw new Error("costoCanchaPagado inválido.");
      if (typeof reserva.costoCanchaPagado === "number") cambios.costoCanchaPagado = null; // limpia el dato viejo que ve el alumno
    }
    if (c.estado !== undefined) {
      if (!["confirmada", "cancelada"].includes(c.estado)) throw new Error('estado debe ser "confirmada" o "cancelada".');
      cambios.estado = c.estado;
    }
    if ((cambios.fecha || cambios.hora) && (cambios.fecha ?? reserva.fecha) + (cambios.hora ?? reserva.hora) !== reserva.fecha + reserva.hora) {
      const choque = e.reservas.find((r) => r.id !== reserva.id && r.alumnoId === alumno.id && r.pistaId === reserva.pistaId && r.fecha === (cambios.fecha ?? reserva.fecha) && r.hora === (cambios.hora ?? reserva.hora) && r.estado !== "cancelada" && r.estado !== "rechazada");
      if (choque) throw new Error(`${alumno.nombre} ya tiene una clase en esa fecha y hora.`);
      // No puedes dar dos clases a la vez: se ignoran los compañeros de su clase actual
      // (en un lote que mueve la clase entera, se mueven todos).
      const companeros = e.reservas.filter((r) => r.pistaId === reserva.pistaId && r.fecha === reserva.fecha && r.hora === reserva.hora).map((r) => r.id);
      const ag = revisarAgenda(e.reservas, { fecha: cambios.fecha ?? reserva.fecha, hora: cambios.hora ?? reserva.hora, duracionMin: cambios.duracionMin ?? reserva.duracionMin ?? 60, pistaId: reserva.pistaId, ignorar: companeros });
      if (ag.choques.length) {
        const txt = ag.choques.map(describirSesion).join(" | ");
        if (op.permitirCruce !== true) throw new Error(`CHOQUE DE HORARIO: en el horario nuevo ya tienes ${txt}. Si igual quieres moverla, agrega "permitirCruce": true.`);
        avisos.push(`CHOQUE DE HORARIO con ${txt}`);
      }
      if (reserva.videoUrl) avisos.push("tiene video de Beelup de la hora original");
      if (reserva.grupoId) avisos.push("viene de un Grupo fijo: puede volver a generarse en su fecha original");
    }
    const antes = {}; Object.keys(cambios).forEach((k) => { antes[k] = reserva[k] ?? null; });
    if (Object.keys(cambios).length) accion(plan, { tipo: "actualizar", col: "reservas", id: reserva.id, cambios, antes });
    if (costoNuevo !== undefined) {
      if (costoNuevo === null) accion(plan, { tipo: "borrar", col: "costos_reservas", id: reserva.id, antes: {} });
      else accion(plan, { tipo: "crear", col: "costos_reservas", id: reserva.id, datos: { costoCanchaPagado: costoNuevo, profesorId: e.profesor.id } });
      notas.push(`costo de cancha (privado) → ${costoNuevo === null ? "(vacío)" : soles(costoNuevo)}`);
    }
    if (cambios.estado === "cancelada" && reserva.estado !== "cancelada" && reserva.paqueteId) {
      devolverClaseAlPaquete(e, plan, reserva, notas);
      accion(plan, { tipo: "actualizar", col: "reservas", id: reserva.id, cambios: { paqueteId: null }, antes: { paqueteId: reserva.paqueteId } });
      reserva.paqueteId = null;
    }
    Object.assign(reserva, cambios);
    return `MODIFICAR clase de ${alumno.nombre} (${fechaCorta(antes.fecha ?? reserva.fecha)} ${antes.hora ?? reserva.hora}): ${[...Object.keys(cambios).filter((k) => k !== "costoCanchaPagado").map((k) => `${k}: ${antes[k] ?? "(vacío)"} → ${cambios[k]}`), ...notas].join("; ")}${avisos.length ? "\n      ⚠ " + avisos.join("; ") : ""}`;
  },

  "clase.borrar"(e, plan, op) {
    const { alumno, reserva } = buscarReserva(e, op);
    const notas = [];
    devolverClaseAlPaquete(e, plan, reserva, notas);
    accion(plan, { tipo: "borrar", col: "reservas", id: reserva.id, antes: { ...reserva } });
    accion(plan, { tipo: "borrar", col: "costos_reservas", id: reserva.id, antes: {} });
    e.reservas = e.reservas.filter((r) => r.id !== reserva.id);
    return `BORRAR clase de ${alumno.nombre} · ${fechaCorta(reserva.fecha)} ${reserva.hora} · ${reserva.pistaNombre}${notas.length ? " → " + notas.join("; ") : ""}`;
  },

  // Liga una clase existente a un paquete del alumno (o la deja suelta con "paquete": "ninguno"),
  // igual que "Vincular a paquete" del panel: devuelve la clase al paquete anterior, descuenta del
  // nuevo y borra el monto suelto (ya está pagada dentro del paquete). Nunca pasa el tope del paquete.
  "clase.vincularPaquete"(e, plan, op) {
    const { alumno, reserva } = buscarReserva(e, op, { soloConfirmadas: true });
    const sinPaquete = op.paquete === "ninguno";
    const idNuevo = sinPaquete ? null : op.paquete?.id;
    if (!sinPaquete && !idNuevo) throw new Error('clase.vincularPaquete: indica "paquete": {"id": "..."} o "ninguno".');
    if ((reserva.paqueteId || null) === idNuevo) throw new Error(`${alumno.nombre} (${fechaCorta(reserva.fecha)}): la clase ya estaba así.`);
    let nuevo = null;
    if (idNuevo) {
      nuevo = e.paquetes.find((p) => p.id === idNuevo);
      if (!nuevo) throw new Error(`No existe el paquete ${idNuevo}.`);
      if (nuevo.alumnoId !== alumno.id) throw new Error(`El paquete ${idNuevo} no es de ${alumno.nombre}.`);
      if ((nuevo.clasesUsadas || 0) >= nuevo.clasesTotales) throw new Error(`El paquete "${nuevo.tipo}" de ${alumno.nombre} ya está completo (${nuevo.clasesUsadas}/${nuevo.clasesTotales}).`);
    }
    const notas = [];
    devolverClaseAlPaquete(e, plan, reserva, notas);
    const cambios = { paqueteId: idNuevo };
    if (nuevo) {
      const antes = nuevo.clasesUsadas || 0;
      nuevo.clasesUsadas = antes + 1;
      accion(plan, { tipo: "actualizar", col: "paquetes", id: nuevo.id, cambios: { clasesUsadas: nuevo.clasesUsadas }, antes: { clasesUsadas: antes } });
      notas.push(`descuenta de su paquete "${nuevo.tipo}" ${nuevo.id.slice(0, 6)} (${antes}/${nuevo.clasesTotales} → ${nuevo.clasesUsadas}/${nuevo.clasesTotales})`);
      if (reserva.montoCobrado != null) { cambios.montoCobrado = null; notas.push(`quita el cobro suelto S/ ${reserva.montoCobrado}`); }
    }
    const antesR = Object.fromEntries(Object.keys(cambios).map((k) => [k, reserva[k] ?? null]));
    accion(plan, { tipo: "actualizar", col: "reservas", id: reserva.id, cambios, antes: antesR });
    Object.assign(reserva, cambios);
    return `VINCULAR clase de ${alumno.nombre} · ${fechaCorta(reserva.fecha)} ${reserva.hora} → ${nuevo ? "paquete " + nuevo.id.slice(0, 6) : "sin paquete"}: ${notas.join("; ")}`;
  },

  // Corrige el contador de un paquete: "clasesUsadas": número fijo, o "recalcular" (= clases
  // confirmadas que hoy apuntan a ese paquete, contando los cambios previos del mismo lote).
  "paquete.ajustar"(e, plan, op) {
    const p = e.paquetes.find((x) => x.id === op.paquete?.id);
    if (!p) throw new Error(`paquete.ajustar: no existe el paquete ${op.paquete?.id ?? "(sin id)"}.`);
    const ligadas = e.reservas.filter((r) => r.paqueteId === p.id && r.estado === "confirmada").length;
    const valor = op.clasesUsadas === "recalcular" ? ligadas : Number(op.clasesUsadas);
    if (!Number.isInteger(valor) || valor < 0 || valor > p.clasesTotales) throw new Error(`paquete.ajustar: clasesUsadas debe ser "recalcular" o un entero entre 0 y ${p.clasesTotales}.`);
    const antes = p.clasesUsadas || 0;
    if (antes === valor) throw new Error(`El paquete ${p.id.slice(0, 6)} ya está en ${valor}/${p.clasesTotales}.`);
    p.clasesUsadas = valor;
    accion(plan, { tipo: "actualizar", col: "paquetes", id: p.id, cambios: { clasesUsadas: valor }, antes: { clasesUsadas: antes } });
    const aviso = valor !== ligadas ? `  (⚠ paquete ${p.id.slice(0, 6)} de ${p.alumnoNombre || p.alumnoId} queda en ${valor} usadas con ${ligadas} clases ligadas)` : "";
    return `AJUSTAR paquete "${p.tipo}" ${p.id.slice(0, 6)} de ${p.alumnoNombre || p.alumnoId}: ${antes}/${p.clasesTotales} → ${valor}/${p.clasesTotales}${aviso}`;
  },

  // Crea un paquete (como "Activar paquete" del panel) y, si se pide, le liga clases ya
  // existentes del alumno: "ligar": [{ "fecha": "AAAA-MM-DD", "hora"?: "HH:MM" }].
  "paquete.crear"(e, plan, op) {
    const alumno = buscarAlumno(e, op.alumno);
    const clases = Number(op.clases);
    if (!Number.isInteger(clases) || clases < 1 || clases > 12) throw new Error("paquete.crear: \"clases\" debe ser un entero de 1 a 12.");
    const monto = Number(op.monto);
    if (!(monto >= 0)) throw new Error("paquete.crear: \"monto\" inválido.");
    const pagado = op.pagado !== false;
    const tipo = `${clases} ${clases === 1 ? "clase" : "clases"}`;
    const id = generador("paquetes");
    const datos = { alumnoId: alumno.id, alumnoNombre: alumno.nombre, tipo, clasesTotales: clases, clasesUsadas: 0, monto, pagado, creadoEn: SERVER_TS };
    accion(plan, { tipo: "crear", col: "paquetes", id, datos });
    e.paquetes.push({ id, ...datos, creadoEn: undefined, creadoEnSeg: Date.now() / 1000 });
    const ligar = Array.isArray(op.ligar) ? op.ligar : [];
    if (ligar.length > clases) throw new Error(`paquete.crear: pide ligar ${ligar.length} clases a un paquete de ${clases}.`);
    const notas = ligar.map((c) => OPS["clase.vincularPaquete"](e, plan, { alumno: { id: alumno.id }, fecha: c.fecha, hora: c.hora, paquete: { id } }).replace(/^VINCULAR clase de [^·]+· /, "").replaceAll(" " + id.slice(0, 6), " nuevo"));
    // (el id nuevo no va en el texto: el ID DEL PLAN se calcula con el texto y tiene que repetirse al aplicar)
    return `CREAR paquete "${tipo}" de ${alumno.nombre} · ${soles(monto)}${pagado ? " (pagado)" : " (SIN PAGAR)"}${notas.length ? "\n      " + notas.join("\n      ") : ""}`;
  },

  // Interesados (interesados_grupo): cambia el estado de uno ("interesado": nombre o {id})
  // o de todos los que estén en un estado ("todos": "nuevo"). Estados: nuevo, contactado, descartado.
  "interesado.estado"(e, plan, op) {
    const ESTADOS = ["nuevo", "contactado", "descartado"];
    if (!ESTADOS.includes(op.estado)) throw new Error(`interesado.estado: estado "${op.estado}" inválido. Opciones: ${ESTADOS.join(", ")}.`);
    const lista = e.interesados || [];
    let elegidos;
    if (op.todos) {
      if (!ESTADOS.includes(op.todos)) throw new Error(`interesado.estado: "todos" debe ser uno de ${ESTADOS.join(", ")}.`);
      elegidos = lista.filter((i) => (i.estado || "nuevo") === op.todos);
      if (!elegidos.length) throw new Error(`No hay interesados en estado "${op.todos}".`);
    } else {
      elegidos = [buscarPorNombre(lista, op.interesado, "interesado")];
    }
    const cambian = elegidos.filter((i) => (i.estado || "nuevo") !== op.estado);
    if (!cambian.length) throw new Error(`Ya están en estado "${op.estado}".`);
    cambian.forEach((i) => {
      accion(plan, { tipo: "actualizar", col: "interesados_grupo", id: i.id, cambios: { estado: op.estado }, antes: { estado: i.estado ?? null } });
      i.estado = op.estado;
    });
    const nombres = cambian.map((i) => i.nombre || i.id.slice(0, 6));
    return `INTERESADOS → ${op.estado} (${cambian.length}): ${nombres.slice(0, 25).join(", ")}${nombres.length > 25 ? "…" : ""}`;
  },

  // Borra un interesado (p. ej. un registro duplicado). Por id, para no borrar al equivocado.
  "interesado.borrar"(e, plan, op) {
    const lista = e.interesados || [];
    const i = lista.find((x) => x.id === op.interesado?.id);
    if (!i) throw new Error(`interesado.borrar: indica el interesado por id ({ "id": ... }); no existe ${op.interesado?.id ?? "(sin id)"}.`);
    accion(plan, { tipo: "borrar", col: "interesados_grupo", id: i.id, antes: { ...i } });
    e.interesados = lista.filter((x) => x.id !== i.id);
    return `BORRAR interesado ${i.nombre || "(sin nombre)"} ${i.id.slice(0, 6)} (${i.estado})${op.motivo ? " · " + op.motivo : ""}`;
  },

  // Borra un turno grupal publicado en la web (turnos_grupales), por id. Ej.: fechas de la clínica gratuita.
  "turno.borrar"(e, plan, op) {
    const lista = e.turnos || [];
    const t = lista.find((x) => x.id === op.turno?.id);
    if (!t) throw new Error(`turno.borrar: indica el turno por id ({ "id": ... }); no existe ${op.turno?.id ?? "(sin id)"}.`);
    accion(plan, { tipo: "borrar", col: "turnos_grupales", id: t.id, antes: { ...t } });
    e.turnos = lista.filter((x) => x.id !== t.id);
    return `BORRAR turno "${t.nombre || t.id.slice(0, 6)}"${t.fecha ? " del " + fechaCorta(t.fecha) : ""}${t.cupoUsado ? ` (${t.cupoUsado} cupos usados)` : ""}${op.motivo ? " · " + op.motivo : ""}`;
  },

  // Costo por hora de una pista (costos_pistas, solo el profesor lo ve): costoHoraSinLuz y/o costoHoraConLuz.
  "pista.costo"(e, plan, op) {
    const pista = buscarPista(e, op.pista);
    e.costosPistas = e.costosPistas || {};
    const actual = e.costosPistas[pista.id];
    const cambios = {};
    for (const k of ["costoHoraSinLuz", "costoHoraConLuz"]) {
      if (op[k] === undefined) continue;
      const v = Number(op[k]);
      if (!(v >= 0)) throw new Error(`pista.costo: ${k} inválido.`);
      if (!actual || actual[k] !== v) cambios[k] = v;
    }
    if (!Object.keys(cambios).length) throw new Error(`pista.costo: ${pista.nombre} ya tiene ese costo.`);
    if (actual) accion(plan, { tipo: "actualizar", col: "costos_pistas", id: pista.id, cambios, antes: Object.fromEntries(Object.keys(cambios).map((k) => [k, actual[k] ?? null])) });
    else accion(plan, { tipo: "crear", col: "costos_pistas", id: pista.id, datos: { costoHoraSinLuz: 0, costoHoraConLuz: 0, ...cambios } });
    const antesTxt = Object.keys(cambios).map((k) => `${k === "costoHoraSinLuz" ? "sin luz" : "con luz"} ${actual?.[k] ?? "—"} → ${cambios[k]}`).join("; ");
    e.costosPistas[pista.id] = { ...(actual || {}), ...cambios };
    return `COSTO de pista ${pista.nombre}: ${antesTxt} (S/ por hora; las clases ya cargadas no cambian solas)`;
  },

  // Une dos fichas de la misma persona: pasa las clases y paquetes del duplicado a la
  // ficha que se queda ("alumno") y borra la ficha duplicada.
  "alumno.fusionar"(e, plan, op) {
    const queda = buscarAlumno(e, op.alumno);
    const dup = buscarAlumno(e, op.duplicado);
    if (queda.id === dup.id) throw new Error("alumno.fusionar: es la misma ficha.");
    const rs = e.reservas.filter((r) => r.alumnoId === dup.id);
    const ps = e.paquetes.filter((p) => p.alumnoId === dup.id);
    rs.forEach((r) => {
      const cambios = { alumnoId: queda.id, alumnoNombre: queda.nombre, alumnoTelefono: queda.telefono || r.alumnoTelefono || "" };
      accion(plan, { tipo: "actualizar", col: "reservas", id: r.id, cambios, antes: { alumnoId: r.alumnoId, alumnoNombre: r.alumnoNombre ?? null, alumnoTelefono: r.alumnoTelefono ?? null } });
      Object.assign(r, cambios);
    });
    ps.forEach((p) => {
      const cambios = { alumnoId: queda.id, alumnoNombre: queda.nombre };
      accion(plan, { tipo: "actualizar", col: "paquetes", id: p.id, cambios, antes: { alumnoId: p.alumnoId, alumnoNombre: p.alumnoNombre ?? null } });
      Object.assign(p, cambios);
    });
    const grupos = (e.grupos || []).filter((g) => (g.miembroIds || []).includes(dup.id));
    grupos.forEach((g) => {
      const antes = [...g.miembroIds];
      g.miembroIds = [...new Set(antes.map((id) => (id === dup.id ? queda.id : id)))];
      accion(plan, { tipo: "actualizar", col: "grupos", id: g.id, cambios: { miembroIds: g.miembroIds }, antes: { miembroIds: antes } });
    });
    accion(plan, { tipo: "borrar", col: "usuarios", id: dup.id, antes: { ...dup } });
    e.alumnos = e.alumnos.filter((a) => a.id !== dup.id);
    return `UNIR fichas: "${dup.nombre}" → "${queda.nombre}" · pasa ${rs.length} clase(s) y ${ps.length} paquete(s)${grupos.length ? ` y su lugar en ${grupos.length} grupo(s)` : ""}; borra la ficha "${dup.nombre}"`;
  },

  // Activa o desactiva un grupo fijo (el panel deja de generarle clases si está inactivo).
  "grupo.estado"(e, plan, op) {
    const g = buscarPorNombre(e.grupos || [], op.grupo, "grupo");
    const activo = op.activo !== false;
    if ((g.activo !== false) === activo) throw new Error(`El grupo "${g.nombre}" ya está ${activo ? "activo" : "inactivo"}.`);
    accion(plan, { tipo: "actualizar", col: "grupos", id: g.id, cambios: { activo }, antes: { activo: g.activo ?? true } });
    g.activo = activo;
    return `GRUPO "${g.nombre}" → ${activo ? "activo" : "INACTIVO (no se generan más clases)"}`;
  },

  "clase.cerrar"(e, plan, op) {
    const { alumno, reserva } = buscarReserva(e, op, { soloConfirmadas: true });
    const asistio = op.asistio !== false;
    const nivelTrabajado = op.nivelTrabajado || NIVELES[0];
    if (!NIVELES.includes(nivelTrabajado)) throw new Error(`nivelTrabajado "${nivelTrabajado}" inválido. Opciones: ${NIVELES.join(", ")}.`);
    const feedback = { nivelTrabajado, comentario: String(op.comentario || ""), siguienteObjetivo: String(op.siguienteObjetivo || ""), temas: op.temas || [], materialUrl: String(op.materialUrl || "") };
    const cambios = { registrada: true, asistio, feedback };
    accion(plan, { tipo: "actualizar", col: "reservas", id: reserva.id, cambios, antes: { registrada: reserva.registrada ?? false, asistio: reserva.asistio ?? null } });
    Object.assign(reserva, cambios);
    let extra = "";
    // Si NO asistió: no se cuenta ni se cobra -> se devuelve la clase al paquete.
    if (!asistio && reserva.paqueteId) {
      const idPaq = reserva.paqueteId;
      const notasNoShow = [];
      devolverClaseAlPaquete(e, plan, reserva, notasNoShow);
      accion(plan, { tipo: "actualizar", col: "reservas", id: reserva.id, cambios: { paqueteId: null, paqueteDevuelto: idPaq }, antes: { paqueteId: idPaq, paqueteDevuelto: reserva.paqueteDevuelto ?? null } });
      reserva.paqueteId = null; reserva.paqueteDevuelto = idPaq;
      extra = "; " + notasNoShow.join("; ");
    }
    // Corrección "sí asistió" de una clase que se había devuelto: se vuelve a descontar.
    if (asistio && reserva.paqueteDevuelto && !reserva.paqueteId) {
      const p = e.paquetes.find((x) => x.id === reserva.paqueteDevuelto);
      const idPaq = reserva.paqueteDevuelto;
      if (p && (p.clasesUsadas || 0) < p.clasesTotales) {
        const antes = p.clasesUsadas || 0;
        p.clasesUsadas = antes + 1;
        accion(plan, { tipo: "actualizar", col: "paquetes", id: p.id, cambios: { clasesUsadas: p.clasesUsadas }, antes: { clasesUsadas: antes } });
        accion(plan, { tipo: "actualizar", col: "reservas", id: reserva.id, cambios: { paqueteId: p.id, paqueteDevuelto: null }, antes: { paqueteId: null, paqueteDevuelto: idPaq } });
        reserva.paqueteId = p.id; reserva.paqueteDevuelto = null;
        extra = `; vuelve a descontar de su paquete "${p.tipo}" (${antes}/${p.clasesTotales} → ${p.clasesUsadas}/${p.clasesTotales})`;
      }
    }
    if (asistio && reserva.grupoId && !reserva.paqueteId && esProgramaRegular(reserva.tipoClase)) {
      const activos = paquetesActivos(e, alumno.id);
      if (activos.length) {
        const p = activos[0]; const antes = p.clasesUsadas || 0;
        p.clasesUsadas = antes + 1;
        accion(plan, { tipo: "actualizar", col: "paquetes", id: p.id, cambios: { clasesUsadas: p.clasesUsadas }, antes: { clasesUsadas: antes } });
        accion(plan, { tipo: "actualizar", col: "reservas", id: reserva.id, cambios: { paqueteId: p.id, montoCobrado: null }, antes: { paqueteId: null, montoCobrado: reserva.montoCobrado ?? null } });
        reserva.paqueteId = p.id; reserva.montoCobrado = null;
        extra += `; descuenta de su paquete "${p.tipo}" (${antes}/${p.clasesTotales} → ${p.clasesUsadas}/${p.clasesTotales})`;
      }
    }
    return `CERRAR clase de ${alumno.nombre} · ${fechaCorta(reserva.fecha)} ${reserva.hora} · ${asistio ? "asistió" : "NO asistió"}${op.comentario ? ` · "${op.comentario}"` : ""}${extra}${op.nivelTrabajado ? "" : "  (⚠ nivel trabajado por defecto: " + nivelTrabajado + ")"}`;
  }
};

// Pestaña del panel a la que lleva el pendiente.
function destinoDeOp(nombreOp) {
  if (String(nombreOp).startsWith("interesado.") || String(nombreOp).startsWith("turno.")) return "captacion";
  return String(nombreOp).startsWith("alumno.") ? "alumnos" : "clases";
}

// ---------- Planificar un lote ----------
export function planificar(estadoReal, lote) {
  let e = clonarEstado(estadoReal);
  const plan = { acciones: [], lineas: [], errores: [], pendientes: [] };
  (Array.isArray(lote) ? lote : lote.operaciones || []).forEach((op, i) => {
    const etiqueta = `#${i + 1} ${op.op}`;
    const fn = OPS[op.op];
    if (!fn) { plan.errores.push(`${etiqueta}: operación desconocida. Disponibles: ${Object.keys(OPS).join(", ")}.`); return; }
    const antesAcciones = plan.acciones.length;
    const copia = clonarEstado(e);
    try {
      const linea = `${etiqueta}: ${fn(e, plan, op)}`;
      plan.lineas.push(linea);
      // Pendientes para que Gabriel avance desde el panel: los que pide el lote
      // (op.pendiente) y los avisos (⚠) que dejó la simulación.
      if (op.pendiente) {
        const p = typeof op.pendiente === "string" ? { titulo: op.pendiente } : op.pendiente;
        plan.pendientes.push({ titulo: String(p.titulo || "Pendiente del asistente").slice(0, 140), detalle: String(p.detalle || linea).slice(0, 400), destino: p.destino || destinoDeOp(op.op) });
      }
      const aviso = linea.match(/⚠ ([^)\n]+)/);
      if (aviso) plan.pendientes.push({ titulo: `Revisar: ${aviso[1].trim()}`.slice(0, 140), detalle: linea.split("\n")[0].slice(0, 400), destino: destinoDeOp(op.op) });
    } catch (err) {
      // Una operación con error no deja nada a medias: ni acciones ni cambios en la copia de trabajo.
      plan.acciones.length = antesAcciones;
      e = copia;
      plan.errores.push(`${etiqueta}: ${err.message}`);
    }
  });
  plan.borra = plan.acciones.some((a) => a.tipo === "borrar");
  return plan;
}

export const OPERACIONES = Object.keys(OPS);
