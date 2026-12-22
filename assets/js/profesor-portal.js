import {
  auth, db,
  onAuthStateChanged, signOut,
  doc, getDoc, setDoc, updateDoc, addDoc, deleteDoc,
  collection, query, where, orderBy, limit, onSnapshot, getDocs, serverTimestamp, increment,
  arrayUnion, arrayRemove
} from "./firebase-app.js?v=18";
import {
  DIAS, FRANJAS, NIVELES, TIPOS_PAQUETE, TIPOS_CLASE, PRECIOS_CLASE_SUELTA, HORAS_RESERVA, esProgramaRegular, soloDigitos,
  formatearFecha, formatearFechaLarga, diaDeSemana, horaAFranja, estaDisponible, fechaYaPaso, construirGrillaDisponibilidad,
  CATEGORIAS_COMUNIDAD, DISTRITOS_COMUNIDAD, HORARIOS_COMUNIDAD, POSICIONES_COMUNIDAD, normalizarTelefonoPeru,
  categoriaEnRango, detectarTelefonoPeruEnTexto, detectarCategoriaEnTexto, detectarGeneroEnTexto, elegirMensaje,
  calcularProgresoAlumno, esPistaBeelup, CANCHAS_BEELUP, DURACIONES_CLASE, videoClaseHtml,
  hoyLima, sumarDiasFecha, diaSemanaIdxFecha, diasEntreFechas, montoTopPadelPorAlumno, TARIFAS_ACADEMIA
} from "./portal-common.js?v=32";
import { escapeHtml } from "./utils.js?v=1";
import { temaDelDia } from "./historias-data.js?v=4";
import { iniciarLibretaTienda } from "./libreta-tienda.js?v=2";
import { iniciarTiendaInterno } from "./tienda-interno.js?v=1";
import { numeroParaSesion, formatoCodigo, ordenarNumeracion } from "./numeracion-clases.js?v=3";
import { iniciarControlClases } from "./control-clases.js?v=2";
import { revisarAgenda, describirSesion, describirMisma, rentabilidadGrupo, CUPO_GRUPO } from "./agenda-calculo.js?v=1";
import { guardarAsistencia } from "./cierre-clase.js?v=1";
import { REFERIDOS, REGEX_CODIGO, generarCodigo, linkInvitacion, mensajeInvitacion } from "./referidos-config.js?v=1";

let currentUid = null;
let currentPerfil = null;
let alumnosCache = [];
let pistasCache = [];
let turnosGrupalesCache = [];
let interesadosGrupoCache = [];
let gruposCache = [];
let paquetesCache = [];

function mostrarErrorConsulta(wrap, err) {
  const match = err.message && err.message.match(/https:\/\/\S+/);
  wrap.innerHTML = `<p class="empty-state">No se pudo cargar: ${err.message}${
    match ? ` — <a href="${match[0]}" target="_blank" rel="noopener">crear el índice aquí</a> y recargar la página.` : ""
  }</p>`;
}

document.getElementById("btn-logout").addEventListener("click", () => signOut(auth));

onAuthStateChanged(auth, async (user) => {
  if (!user) {
    window.location.href = "login.html";
    return;
  }
  const snap = await getDoc(doc(db, "usuarios", user.uid));
  if (!snap.exists() || snap.data().rol !== "profesor") {
    window.location.href = "login.html";
    return;
  }
  currentUid = user.uid;
  currentPerfil = snap.data();
  // Costo por hora privado (costos_profesor); si todavía está en el perfil viejo, se usa de respaldo.
  try {
    const cp = await getDoc(doc(db, "costos_profesor", user.uid));
    if (cp.exists() && typeof cp.data().costoHora === "number") {
      currentPerfil.costoHora = cp.data().costoHora;
    } else if (typeof currentPerfil.costoHora === "number") {
      // Migración automática: el costo estaba en el perfil (que leen los alumnos). Se pasa a privado.
      await setDoc(doc(db, "costos_profesor", user.uid), { costoHora: currentPerfil.costoHora });
    }
    if (typeof snap.data().costoHora === "number") await updateDoc(doc(db, "usuarios", user.uid), { costoHora: null });
  } catch { /* regla aún sin publicar: se usa el valor del perfil */ }
  document.getElementById("who-nombre").textContent = currentPerfil.nombre || user.email;
  rellenarPerfil(currentPerfil);
  await cargarPistasCache();
  await cargarCostosReservas();
  await cargarGruposCache();
  poblarSelectsGrupo();
  cargarPendientes(user.uid);
  cargarConfirmadas(user.uid);
  await cargarAlumnos();
  cargarPaquetes();
  poblarSelectPaquete();
  poblarSelectsClase();
  cargarMetricas(user.uid);
  cargarSeguimiento(user.uid);
  cargarEsperas();
  cargarTurnosGrupales();
  cargarInteresadosGrupo();
  cargarReferidos();
  cargarPendientesAsistente();
  iniciarLibretaTienda();
  iniciarTiendaInterno();
  iniciarControlClases(user.uid);
  cargarHistorialClases(user.uid);
  cargarGrupos();
  generarReservasDeGrupos();
  poblarSelectsComunidad();
  cargarComunidad();
  cargarComunidadWhatsapp();
  cargarConvocatorias();
});

function poblarSelectPaquete() {
  document.getElementById("pq-tipo").innerHTML = TIPOS_PAQUETE.map((t) => `<option>${t}</option>`).join("");
}

// ---- Nuevo alumno + registrar clase ya dictada ----
function poblarSelectsClase() {
  const opcionesTipo = TIPOS_CLASE.map((grupo) => `
    <optgroup label="${grupo.grupo}">
      ${grupo.opciones.map((op) => `<option value="${op}">${op}</option>`).join("")}
    </optgroup>
  `).join("");
  document.getElementById("na-programa").innerHTML = opcionesTipo;
  document.getElementById("cd-tipo").innerHTML = opcionesTipo;

  document.getElementById("cd-pista").innerHTML = pistasCache
    .filter((p) => p.estadoPista !== "Bloqueada")
    .map((p) => `<option value="${p.id}">${p.nombre} — ${p.distrito}</option>`)
    .join("");

  document.getElementById("cd-hora").innerHTML = HORAS_RESERVA.map((h) => `<option value="${h}">${h}</option>`).join("");

  document.getElementById("cd-monto").value = PRECIOS_CLASE_SUELTA["Particular"];

  document.getElementById("cd-cancha-beelup").innerHTML = CANCHAS_BEELUP.map((c) => `<option value="${c}" ${c === "2" ? "selected" : ""}>${c}</option>`).join("");
  document.getElementById("cd-duracion").innerHTML = DURACIONES_CLASE.map((d) => `<option value="${d}" ${d === 60 ? "selected" : ""}>${d}</option>`).join("");
  actualizarVisibilidadCanchaBeelup();
}

document.getElementById("cd-modalidad").addEventListener("change", (e) => {
  document.getElementById("cd-monto").value = PRECIOS_CLASE_SUELTA[e.target.value] ?? "";
});

// Solo tiene sentido elegir la cancha de Beelup si la pista es Club Pádel
// Lima (las demás sedes no están conectadas a Beelup).
function actualizarVisibilidadCanchaBeelup() {
  const pista = pistasCache.find((p) => p.id === document.getElementById("cd-pista").value);
  document.getElementById("cd-cancha-beelup-wrap").hidden = !esPistaBeelup(pista ? `${pista.nombre} — ${pista.distrito}` : "");
}
document.getElementById("cd-pista").addEventListener("change", actualizarVisibilidadCanchaBeelup);

document.getElementById("form-nuevo-alumno").addEventListener("submit", async (e) => {
  e.preventDefault();
  const msg = document.getElementById("nuevo-alumno-msg");
  const nombre = document.getElementById("na-nombre").value.trim();
  const telefono = document.getElementById("na-telefono").value.trim();
  const whatsapp = document.getElementById("na-whatsapp").value.trim();
  const instagram = document.getElementById("na-instagram").value.trim();
  const edad = Number(document.getElementById("na-edad").value) || null;
  const nivel = document.getElementById("na-nivel").value;
  const programa = document.getElementById("na-programa").value;
  const observaciones = document.getElementById("na-observaciones").value.trim();
  try {
    await setDoc(doc(collection(db, "usuarios")), {
      rol: "alumno", nombre, telefono, whatsapp, instagram, edad, nivel, programa, observaciones,
      disponibilidad: [], cuentaPropia: false, creadoEn: serverTimestamp()
    });
    e.target.reset();
    msg.textContent = `Alumno "${nombre}" creado — ya aparece en los selectores de abajo.`;
    msg.className = "form-msg ok";
    await cargarAlumnos();
  } catch (err) {
    msg.textContent = "No se pudo crear: " + err.message;
    msg.className = "form-msg error";
  }
});

// Por cada alumno elegido arriba, deja marcar si esta clase se cobra
// suelta o si sale de un paquete que ya tiene activo -- así "Registrar
// clase ya dictada" queda en un solo paso, sin tener que acordarse de ir
// después al historial a vincular (ni de tocar el +/- de Paquetes, que
// no deja registro de fecha/pista/cancha).
function renderPaquetesPorAlumnoClaseDictada() {
  const wrap = document.getElementById("cd-paquetes-alumno");
  const alumnoIds = Array.from(document.getElementById("cd-alumno").selectedOptions).map((o) => o.value);
  if (!alumnoIds.length) { wrap.innerHTML = ""; return; }
  wrap.innerHTML = alumnoIds.map((id) => {
    const alumno = alumnosCache.find((a) => a.id === id);
    if (!alumno) return "";
    const activos = paquetesCache
      .filter((p) => p.alumnoId === id && p.clasesUsadas < p.clasesTotales)
      .sort((a, b) => (a.creadoEn?.seconds || 0) - (b.creadoEn?.seconds || 0));
    if (!activos.length) {
      return `<p class="field-hint" style="margin:0;"><strong>${escapeHtml(alumno.nombre)}</strong>: cobra esta clase (sin paquete activo).</p>`;
    }
    // Por defecto usa su paquete activo (el más antiguo) si tiene uno --
    // antes quedaba seleccionado "suelto" aunque el alumno ya tuviera
    // paquete, y había que acordarse de cambiarlo cada vez.
    return `
      <div class="field" style="margin:0;">
        <label>${escapeHtml(alumno.nombre)}</label>
        <select data-cd-paquete="${id}">
          ${activos.map((p, i) => `<option value="${p.id}" ${i === 0 ? "selected" : ""}>Usa su paquete "${escapeHtml(p.tipo)}" (${p.clasesUsadas}/${p.clasesTotales} usadas)</option>`).join("")}
          <option value="">Cobra esta clase (suelto)</option>
        </select>
      </div>`;
  }).join("");
}
document.getElementById("cd-alumno").addEventListener("change", renderPaquetesPorAlumnoClaseDictada);

document.getElementById("form-clase-dictada").addEventListener("submit", async (e) => {
  e.preventDefault();
  const msg = document.getElementById("clase-dictada-msg");
  const alumnoIds = Array.from(document.getElementById("cd-alumno").selectedOptions).map((o) => o.value);
  const tipoClase = document.getElementById("cd-tipo").value;
  const pistaId = document.getElementById("cd-pista").value;
  const fecha = document.getElementById("cd-fecha").value;
  const hora = document.getElementById("cd-hora").value;
  const modalidad = document.getElementById("cd-modalidad").value;
  const montoCobrado = Number(document.getElementById("cd-monto").value) || 0;
  const costoCanchaPagadoRaw = document.getElementById("cd-cancha-pagada").value;
  const costoCanchaTotal = costoCanchaPagadoRaw === "" ? null : Number(costoCanchaPagadoRaw);
  const pista = pistasCache.find((p) => p.id === pistaId);
  const pistaNombre = pista ? `${pista.nombre} — ${pista.distrito}` : "";
  const duracionMin = Number(document.getElementById("cd-duracion").value) || 60;
  const canchaBeelup = esPistaBeelup(pistaNombre) ? document.getElementById("cd-cancha-beelup").value : null;
  const alumnosSeleccionados = alumnoIds.map((id) => alumnosCache.find((a) => a.id === id)).filter(Boolean);

  if (!alumnosSeleccionados.length || !pista) {
    msg.textContent = "Elegí al menos un alumno y una pista válidos.";
    msg.className = "form-msg error";
    return;
  }
  const yaLaDi = document.getElementById("cd-ya-la-di").checked;
  if (yaLaDi && !fechaYaPaso(fecha, hora)) {
    msg.textContent = "Esa clase todavía no sucede: desmarca \"Ya la di\" o corrige la fecha y la hora.";
    msg.className = "form-msg error";
    return;
  }
  // El costo de cancha es por sesión, no por persona — se reparte entre
  // todos los alumnos elegidos para que Rentabilidad no lo cuente varias veces.
  const costoCanchaPorAlumno = costoCanchaTotal === null ? null : costoCanchaTotal / alumnosSeleccionados.length;
  const paqueteElegidoPorAlumno = {};
  alumnosSeleccionados.forEach((alumno) => {
    const select = document.querySelector(`[data-cd-paquete="${alumno.id}"]`);
    paqueteElegidoPorAlumno[alumno.id] = select ? select.value : "";
  });

  // Un doble toque creaba la clase dos veces (y descontaba dos clases del paquete).
  const botonRegistrar = document.querySelector('button[form="form-clase-dictada"]');
  if (botonRegistrar.disabled) return;
  botonRegistrar.disabled = true;

  try {
    // Si el alumno ya tiene esa clase cargada (por ejemplo la generó solo un Grupo
    // fijo), registrarla otra vez la duplicaría: se edita la que ya existe.
    const mismaHora = await getDocs(query(
      collection(db, "reservas"),
      where("profesorId", "==", currentUid), where("fecha", "==", fecha), where("hora", "==", hora)
    ));
    const idsYaCargados = new Set(mismaHora.docs.map((d) => d.data())
      .filter((r) => r.pistaId === pistaId && r.estado !== "cancelada" && r.estado !== "rechazada")
      .map((r) => r.alumnoId));
    const repetidos = alumnosSeleccionados.filter((a) => idsYaCargados.has(a.id));
    if (repetidos.length) {
      msg.textContent = `${repetidos.map((a) => a.nombre).join(", ")} ya ${repetidos.length === 1 ? "tiene" : "tienen"} esa clase cargada en esa pista, fecha y hora. Editala en "2 Mis clases" → "④ Historial de clases" en vez de crearla otra vez.`;
      msg.className = "form-msg error";
      return;
    }

    // Control de agenda: avisar si se suma a una clase que ya existe, y alertar si se
    // pisa con otra clase tuya (en cualquier pista).
    const delDia = await getDocs(query(
      collection(db, "reservas"),
      where("profesorId", "==", currentUid), where("fecha", "==", fecha), where("estado", "==", "confirmada")
    ));
    const agenda = revisarAgenda(delDia.docs.map((d) => ({ id: d.id, ...d.data() })), { fecha, hora, duracionMin, pistaId });
    if (agenda.choques.length && !confirm(`⚠ CHOQUE DE HORARIO\n\nEl ${formatearFecha(fecha)} ya tienes:\n${agenda.choques.map((x) => "• " + describirSesion(x)).join("\n")}\n\nNo puedes dictar dos clases a la vez. ¿Crear esta clase igual?`)) {
      msg.textContent = "No se creó: el horario se pisa con otra clase tuya. Elige otra hora o mueve la otra clase.";
      msg.className = "form-msg error";
      return;
    }
    if (agenda.misma.length) {
      const total = agenda.misma.length + alumnosSeleccionados.length;
      if (!confirm(`Ya hay una clase en esa pista, fecha y hora: ${describirMisma(agenda.misma)}.\n\n${alumnosSeleccionados.map((a) => a.nombre).join(", ")} se suma(n) a esa clase, que quedará de ${total} alumnos${total > CUPO_GRUPO ? ` (⚠ más de ${CUPO_GRUPO})` : ""}.\n\n¿Continuar?`)) {
        msg.textContent = "No se creó la clase.";
        msg.className = "form-msg";
        return;
      }
    }

    const numeroClase = await numeroParaSesion({ profesorId: currentUid, pistaId, fecha, hora });
    for (const alumno of alumnosSeleccionados) {
      const paqueteId = paqueteElegidoPorAlumno[alumno.id];
      const datos = {
        alumnoId: alumno.id, alumnoNombre: alumno.nombre, alumnoTelefono: alumno.telefono || "",
        profesorId: currentUid, profesorNombre: currentPerfil.nombre,
        tipoClase, pistaId, pistaNombre,
        fecha, hora, estado: "confirmada",
        modalidad,
        duracionMin,
        ...numeroClase,
        creadoEn: serverTimestamp()
      };
      if (canchaBeelup) datos.canchaBeelup = canchaBeelup;
      if (yaLaDi) {
        // Se crea ya cerrada: asistió y con feedback vacío (se puede completar en el Historial).
        datos.registrada = true;
        datos.asistio = true;
        datos.feedback = { nivelTrabajado: NIVELES[0], comentario: "", siguienteObjetivo: "", temas: [], materialUrl: "" };
      }
      if (paqueteId) {
        // Ya está pagada dentro del paquete -- no se cobra aparte.
        datos.montoCobrado = null;
        datos.paqueteId = paqueteId;
        const paquete = paquetesCache.find((p) => p.id === paqueteId);
        if (paquete) {
          await updateDoc(doc(db, "paquetes", paqueteId), { clasesUsadas: Math.min(paquete.clasesTotales, (paquete.clasesUsadas || 0) + 1) });
        }
      } else {
        datos.montoCobrado = montoCobrado;
      }
      const nuevaReserva = await addDoc(collection(db, "reservas"), datos);
      if (costoCanchaPorAlumno !== null) await guardarCostoCancha(nuevaReserva.id, costoCanchaPorAlumno);
    }
    e.target.reset();
    document.getElementById("cd-monto").value = PRECIOS_CLASE_SUELTA["Particular"];
    document.getElementById("cd-paquetes-alumno").innerHTML = "";
    document.getElementById("cd-cancha-beelup").value = "2";
    document.getElementById("cd-duracion").value = "60";
    actualizarVisibilidadCanchaBeelup();
    const nombres = alumnosSeleccionados.map((a) => a.nombre).join(", ");
    msg.textContent = yaLaDi
      ? `Clase creada y cerrada para ${nombres}. Ya está en ④ Cerrada (Historial).`
      : `Clase creada para ${nombres}. Cuando su hora llegue, cerrala en "Hoy" → "③ Clases por cerrar" marcando asistencia y feedback.`;
    msg.className = "form-msg ok";
  } catch (err) {
    msg.textContent = "No se pudo crear la clase: " + err.message;
    msg.className = "form-msg error";
  } finally {
    botonRegistrar.disabled = false;
  }
});

// Costos internos de cancha: viven en costos_pistas (solo el profesor los
// lee), no dentro de la pista pública. Si una pista todavía los trae dentro
// (datos viejos, de antes de separarlos de la pista pública) se usan como respaldo.
let costosPistasCache = {};

function costoSinLuzDePista(p) {
  return ((costosPistasCache[p.id] || p).costoHoraSinLuz) || 0;
}

// Costo de UNA hora de cancha en una fecha/hora concretas: si ese bloque de la
// pista es "con luz" (de noche) cuesta costoHoraConLuz (ej. La Once: 100 de
// noche vs 80 de día); si no hay tarifa con luz cargada, cae al costo normal.
function costoHoraDeCancha(p, fecha, hora) {
  const base = costoSinLuzDePista(p);
  const conLuz = ((costosPistasCache[p.id] || p).costoHoraConLuz) || 0;
  if (!conLuz || !fecha || !hora) return base;
  const dia = diaDeSemana(fecha), franja = horaAFranja(hora);
  const bloque = (p.disponibilidad || []).find((d) => d.dia === dia && d.franja === franja);
  return bloque && bloque.tarifa === "con-luz" ? conLuz : base;
}

// Costo de cancha de cada clase: PRIVADO. Vive en costos_reservas/{reservaId}
// (solo el profesor lo lee), no en la reserva, que sí puede ver el alumno.
// Si una reserva vieja todavía lo trae adentro (de antes de separarlo)
// se usa como respaldo.
let costosReservasCache = {};

function costoCanchaDe(r) {
  const v = costosReservasCache[r.id];
  if (typeof v === "number") return v;
  return typeof r.costoCanchaPagado === "number" ? r.costoCanchaPagado : null;
}

async function cargarCostosReservas() {
  // Si la regla de costos_reservas todavía no está publicada, el panel igual carga.
  const snap = await getDocs(collection(db, "costos_reservas")).catch(() => ({ docs: [] }));
  costosReservasCache = Object.fromEntries(snap.docs.map((d) => [d.id, d.data().costoCanchaPagado]));
}

async function guardarCostoCancha(reservaId, valor, { limpiarLegacy = false } = {}) {
  const ref = doc(db, "costos_reservas", reservaId);
  if (typeof valor === "number" && !isNaN(valor)) {
    await setDoc(ref, { costoCanchaPagado: valor, profesorId: currentUid });
    costosReservasCache[reservaId] = valor;
  } else {
    await deleteDoc(ref);
    delete costosReservasCache[reservaId];
  }
  if (limpiarLegacy) await updateDoc(doc(db, "reservas", reservaId), { costoCanchaPagado: null });
}

async function cargarPistasCache() {
  const [snap, costosSnap] = await Promise.all([
    getDocs(collection(db, "pistas")),
    // Si la regla de costos_pistas todavía no está publicada, el panel igual carga.
    getDocs(collection(db, "costos_pistas")).catch(() => ({ docs: [] }))
  ]);
  pistasCache = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  costosPistasCache = Object.fromEntries(costosSnap.docs.map((d) => [d.id, d.data()]));
  poblarSelectCrucePista();
}

// ---- Disponibilidad grid ----
const dispWrap = document.getElementById("p-disponibilidad");
let dispGrid = construirGrillaDisponibilidad(dispWrap);

document.getElementById("p-disp-todo")?.addEventListener("click", () => dispGrid.seleccionarTodo(true));
document.getElementById("p-disp-ninguno")?.addEventListener("click", () => dispGrid.seleccionarTodo(false));

function rellenarPerfil(perfil) {
  document.getElementById("p-telefono").value = perfil.telefono || "";
  document.getElementById("p-especialidad").value = perfil.especialidad || "";
  document.getElementById("p-costo-hora").value = perfil.costoHora || 0;
  document.getElementById("p-bio").value = perfil.bio || "";
  dispGrid = construirGrillaDisponibilidad(dispWrap, { marcadas: perfil.disponibilidad || [] });
}

document.getElementById("form-perfil").addEventListener("submit", async (e) => {
  e.preventDefault();
  const msg = document.getElementById("perfil-msg");
  const disponibilidad = dispGrid.obtenerSeleccion();
  try {
    const costoHora = Number(document.getElementById("p-costo-hora").value) || 0;
    // Tu costo por hora es PRIVADO (costos_profesor): el perfil usuarios/{uid} lo leen los alumnos.
    await setDoc(doc(db, "costos_profesor", currentUid), { costoHora });
    await updateDoc(doc(db, "usuarios", currentUid), {
      telefono: document.getElementById("p-telefono").value.trim(),
      especialidad: document.getElementById("p-especialidad").value.trim(),
      bio: document.getElementById("p-bio").value.trim(),
      costoHora: null, // se vacía el dato viejo que sí veían los alumnos
      disponibilidad
    });
    currentPerfil.disponibilidad = disponibilidad;
    currentPerfil.costoHora = costoHora;
    recalcularGuia();
    msg.textContent = "Datos actualizados.";
    msg.className = "form-msg ok";
  } catch (err) {
    msg.textContent = "No se pudo guardar: " + err.message;
    msg.className = "form-msg error";
  }
});

// ---- Invitaciones: códigos de referido y seguimiento ----
let referidosCache = [];

const ESTADOS_REFERIDO = {
  nuevo: { label: "Nuevo", badge: "badge-pendiente" },
  convertido: { label: "Ya pagó su paquete", badge: "badge-confirmada" },
  beneficio_entregado: { label: "Regalo entregado", badge: "badge-confirmada" },
  descartado: { label: "Descartado", badge: "badge-rechazada" }
};
const ORIGEN_REFERIDO = { disponibilidad: "formulario de disponibilidad", widget: "formulario de la home", manual: "registrado a mano" };

document.getElementById("ref-benef-invitado").textContent = REFERIDOS.textoBeneficioInvitadoTercera;
document.getElementById("ref-benef-invitador").textContent = REFERIDOS.textoBeneficioInvitador;

function poblarSelectsReferidos() {
  const opciones = alumnosCache.slice().sort((a, b) => (a.nombre || "").localeCompare(b.nombre || "", "es"))
    .map((a) => `<option value="${a.id}">${escapeHtml(a.nombre || "(sin nombre)")}</option>`).join("");
  ["ref-alumno", "rm-invitador"].forEach((id) => {
    const select = document.getElementById(id);
    const previo = select.value;
    select.innerHTML = opciones;
    if (previo) select.value = previo;
  });
}

// Devuelve el código del alumno; si todavía no tiene, crea uno único.
async function obtenerOCrearCodigo(alumno) {
  if (alumno.codigoReferido) return alumno.codigoReferido;
  for (let intento = 0; intento < 6; intento++) {
    const codigo = generarCodigo(alumno.nombre);
    const ref = doc(db, "codigos_referido", codigo);
    if ((await getDoc(ref)).exists()) continue;
    await setDoc(ref, { codigo, alumnoId: alumno.id, alumnoNombre: (alumno.nombre || "").slice(0, 60), creadoEn: serverTimestamp() });
    await updateDoc(doc(db, "usuarios", alumno.id), { codigoReferido: codigo });
    alumno.codigoReferido = codigo;
    return codigo;
  }
  throw new Error("No se pudo generar un código único, intenta de nuevo.");
}

document.getElementById("btn-ref-generar").addEventListener("click", async () => {
  const wrap = document.getElementById("ref-codigo-resultado");
  const alumno = alumnosCache.find((a) => a.id === document.getElementById("ref-alumno").value);
  if (!alumno) { wrap.innerHTML = '<p class="form-msg error">Elegí un alumno.</p>'; return; }
  wrap.innerHTML = '<p class="form-msg">Generando...</p>';
  try {
    const codigo = await obtenerOCrearCodigo(alumno);
    const paraAlumno = `Hola ${alumno.nombre}! Te dejo tu código de invitación: ${codigo} 🎁\n` +
      `Si un amigo se anota con tu link (${linkInvitacion(codigo)}), él tiene ${REFERIDOS.textoBeneficioInvitadoTercera} y vos ganás ${REFERIDOS.textoBeneficioInvitador} cuando pague su primer paquete.`;
    const tel = soloDigitos(alumno.telefono);
    wrap.innerHTML = `
      <div class="request-card" style="margin-top:10px;">
        <div class="request-info">
          <p class="request-title">Código de ${escapeHtml(alumno.nombre)}: <span style="font-family:Sora,sans-serif; letter-spacing:0.05em;">${escapeHtml(codigo)}</span></p>
          <p class="court-meta">Su link: ${escapeHtml(linkInvitacion(codigo))}</p>
        </div>
        <div class="request-actions">
          <button class="btn btn-outline btn-small" type="button" data-copiar-invitacion>Copiar link</button>
          ${tel ? `<a class="btn btn-whatsapp btn-small" target="_blank" rel="noopener" href="https://wa.me/${tel}?text=${encodeURIComponent(paraAlumno)}">Enviárselo por WhatsApp</a>` : ""}
        </div>
      </div>`;
    wrap.querySelector("[data-copiar-invitacion]").addEventListener("click", async (e) => {
      try { await navigator.clipboard.writeText(linkInvitacion(codigo)); e.target.textContent = "¡Copiado!"; }
      catch { e.target.textContent = "No se pudo copiar"; }
    });
  } catch (err) {
    wrap.innerHTML = `<p class="form-msg error">No se pudo: ${escapeHtml(err.message)}</p>`;
  }
});

document.getElementById("form-ref-manual").addEventListener("submit", async (e) => {
  e.preventDefault();
  const msg = document.getElementById("rm-msg");
  const invitador = alumnosCache.find((a) => a.id === document.getElementById("rm-invitador").value);
  const invitadoNombre = document.getElementById("rm-nombre").value.trim();
  const invitadoWhatsapp = document.getElementById("rm-whatsapp").value.trim();
  if (!invitador) { msg.textContent = "Elige quién lo invitó."; msg.className = "form-msg error"; return; }
  try {
    const codigo = await obtenerOCrearCodigo(invitador);
    await addDoc(collection(db, "referidos"), {
      codigo, invitadorId: invitador.id, invitadorNombre: (invitador.nombre || "").slice(0, 60),
      invitadoNombre, invitadoWhatsapp, origen: "manual", estado: "nuevo", creadoEn: serverTimestamp()
    });
    e.target.reset();
    poblarSelectsReferidos();
    msg.textContent = `Registrado: ${invitadoNombre} llegó invitado por ${invitador.nombre}.`;
    msg.className = "form-msg ok";
  } catch (err) {
    msg.textContent = "No se pudo registrar: " + err.message;
    msg.className = "form-msg error";
  }
});

async function regalarClaseAlInvitador(r) {
  const n = REFERIDOS.clasesRegaloInvitador;
  const activos = paquetesCache
    .filter((p) => p.alumnoId === r.invitadorId && p.clasesUsadas < p.clasesTotales)
    .sort((a, b) => (a.creadoEn?.seconds || 0) - (b.creadoEn?.seconds || 0));
  let detalle;
  if (activos.length) {
    const p = activos[0];
    if (!confirm(`Se le suma ${n === 1 ? "1 clase" : n + " clases"} de regalo a ${r.invitadorNombre} en su paquete "${p.tipo}" (de ${p.clasesTotales} a ${p.clasesTotales + n}). ¿Confirmas?`)) return;
    await updateDoc(doc(db, "paquetes", p.id), { clasesTotales: p.clasesTotales + n });
    detalle = `+${n} clase en su paquete "${p.tipo}"`;
  } else {
    if (!confirm(`${r.invitadorNombre} no tiene un paquete activo. ¿Marcar el regalo como entregado igual? Se lo das en su próximo paquete.`)) return;
    detalle = "Sin paquete activo: se le da en su próximo paquete";
  }
  await updateDoc(doc(db, "referidos", r.id), { estado: "beneficio_entregado", beneficio: detalle, entregadoEn: serverTimestamp() });
}

function renderReferidos() {
  const wrap = document.getElementById("lista-referidos");
  if (!referidosCache.length) {
    wrap.innerHTML = '<p class="empty-state">Todavía nadie llegó con un código. Dale su código a un alumno en el paso 1.</p>';
    return;
  }
  wrap.innerHTML = "";
  referidosCache.forEach((r) => {
    const est = ESTADOS_REFERIDO[r.estado] || ESTADOS_REFERIDO.nuevo;
    const tel = soloDigitos(r.invitadoWhatsapp);
    const hint = {
      nuevo: `Cuando pague su primer paquete, aplicale ${REFERIDOS.textoBeneficioInvitadoTercera} y marcalo abajo.`,
      convertido: `Ya pagó: falta regalarle ${REFERIDOS.textoBeneficioInvitador} a ${escapeHtml(r.invitadorNombre || "")}.`,
      beneficio_entregado: r.beneficio ? escapeHtml(r.beneficio) : "",
      descartado: ""
    }[r.estado] || "";
    const acciones = {
      nuevo: `<button class="btn btn-primary btn-small" type="button" data-ref-accion="convertido">Ya pagó su paquete</button>
              <button class="btn btn-outline btn-small" type="button" data-ref-accion="descartado">Descartar</button>`,
      convertido: `<button class="btn btn-primary btn-small" type="button" data-ref-accion="regalar">Regalar clase a ${escapeHtml(r.invitadorNombre || "")}</button>`,
      beneficio_entregado: "",
      descartado: '<button class="btn btn-outline btn-small" type="button" data-ref-accion="nuevo">Reabrir</button>'
    }[r.estado] || "";
    const card = document.createElement("div");
    card.className = "request-card";
    card.innerHTML = `
      <div class="request-info">
        <p class="request-title">${escapeHtml(r.invitadoNombre || "")} <span class="badge ${est.badge}">${est.label}</span></p>
        <p class="court-meta">Invitado por <strong>${escapeHtml(r.invitadorNombre || "")}</strong> · código ${escapeHtml(r.codigo || "")} · ${ORIGEN_REFERIDO[r.origen] || r.origen || ""}</p>
        <p class="court-meta">${escapeHtml(r.invitadoWhatsapp || "")}</p>
        ${hint ? `<p class="field-hint" style="margin:4px 0 0;">${hint}</p>` : ""}
        <p class="form-msg"></p>
      </div>
      <div class="request-actions">
        ${tel && r.estado === "nuevo" ? `<a class="btn btn-whatsapp btn-small" target="_blank" rel="noopener" href="https://wa.me/${tel}?text=${encodeURIComponent(`Hola ${r.invitadoNombre}! Te escribo de Academia de Pádel GP: ${r.invitadorNombre} te recomendó con su código ${r.codigo}. Tienes ${REFERIDOS.textoBeneficioInvitado}. ¿Coordinamos tu primera clase?`)}">Escribirle</a>` : ""}
        ${acciones}
      </div>`;
    const msg = card.querySelector(".form-msg");
    card.querySelectorAll("[data-ref-accion]").forEach((btn) => btn.addEventListener("click", async () => {
      const accion = btn.dataset.refAccion;
      try {
        if (accion === "regalar") await regalarClaseAlInvitador(r);
        else await updateDoc(doc(db, "referidos", r.id), { estado: accion });
      } catch (err) {
        msg.textContent = "No se pudo: " + err.message;
        msg.className = "form-msg error";
      }
    }));
    wrap.appendChild(card);
  });
}

// ---- Pendientes que deja el asistente (colección pendientes_asistente) ----
function cargarPendientesAsistente() {
  const card = document.getElementById("card-pendientes-asistente");
  const lista = document.getElementById("lista-pendientes-asistente");
  onSnapshot(collection(db, "pendientes_asistente"), (snap) => {
    const abiertos = snap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((x) => !x.resuelto)
      .sort((a, b) => (a.creadoEn?.seconds || 0) - (b.creadoEn?.seconds || 0));
    guiaDatos.pendientesAsistente = abiertos;
    card.hidden = abiertos.length === 0;
    lista.innerHTML = "";
    abiertos.forEach((x) => {
      const fila = document.createElement("div");
      fila.className = "request-card";
      fila.innerHTML = `
        <div class="request-info">
          <p class="request-title">☐ ${escapeHtml(x.titulo || "")}</p>
          ${x.detalle ? `<p class="court-meta">${escapeHtml(x.detalle)}</p>` : ""}
          <p class="form-msg"></p>
        </div>
        <div class="request-actions">
          <button class="btn btn-outline btn-small" type="button" data-ir-tab="${escapeHtml(x.destino || "clases")}">Ir →</button>
          <button class="btn btn-primary btn-small" type="button" data-hecho>Hecho ✓</button>
        </div>`;
      fila.querySelector("[data-hecho]").addEventListener("click", async () => {
        try { await updateDoc(doc(db, "pendientes_asistente", x.id), { resuelto: true, resueltoEn: serverTimestamp() }); }
        catch (err) { const m = fila.querySelector(".form-msg"); m.textContent = "No se pudo: " + err.message; m.className = "form-msg error"; }
      });
      lista.appendChild(fila);
    });
    recalcularGuia();
  }, () => { card.hidden = true; }); // si la regla todavía no está publicada, el panel sigue igual
}

function cargarReferidos() {
  onSnapshot(query(collection(db, "referidos"), orderBy("creadoEn", "desc")), (snap) => {
    referidosCache = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderReferidos();
    recalcularGuia();
  }, (err) => mostrarErrorConsulta(document.getElementById("lista-referidos"), err));
}

// ---- Solicitudes pendientes ----
// ---- Ciclo de una clase: ① Nueva clase → ② Por dar → ③ Por cerrar → ④ Cerrada ----
// "Cerrar" una clase = marcar asistencia y dejar feedback (reserva.registrada).
const cicloEstado = { cargado: false, solicitudes: null, porDar: 0, porCerrar: 0, cerradas: 0 };

function plural(n, uno, varios) { return `${n} ${n === 1 ? uno : varios}`; }

function actualizarCiclo(parcial) {
  Object.assign(cicloEstado, parcial);
  const { cargado, solicitudes, porDar, porCerrar, cerradas } = cicloEstado;

  const lineas = [];
  if (cargado && porCerrar > 0) lineas.push(`<p>⚠ Tienes ${plural(porCerrar, "clase sin cerrar", "clases sin cerrar")}: falta marcar asistencia y feedback.</p>`);
  if (solicitudes > 0) lineas.push(`<p>📩 Tienes ${plural(solicitudes, "pedido de clase", "pedidos de clase")} por confirmar.</p>`);
  const aviso = !cargado && solicitudes === null
    ? '<div class="ciclo-aviso">Revisando tus clases...</div>'
    : lineas.length
      ? `<div class="ciclo-aviso alerta">${lineas.join("")}
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            ${porCerrar > 0 ? '<button class="btn btn-primary btn-small" type="button" data-ir-tab="hoy" data-ir-a="card-por-cerrar">Cerrarlas ahora →</button>' : ""}
            ${solicitudes > 0 ? '<button class="btn btn-outline btn-small" type="button" data-ir-tab="hoy" data-ir-a="card-solicitudes">Ver pedidos →</button>' : ""}
          </div>
        </div>`
      : '<div class="ciclo-aviso ok">✓ Todo al día: no tenés clases sin cerrar ni pedidos de clase por confirmar.</div>';

  const paso = (n, titulo, detalle, cantidad, destino, estado) => `
    <button class="ciclo-paso ${estado || ""}" type="button" data-ir-tab="${destino[0]}" data-ir-a="${destino[1]}">
      <span class="paso-badge">${n}</span>
      <span class="ciclo-paso-titulo">${titulo}</span>
      ${cantidad === null ? "" : `<span class="ciclo-paso-cantidad">${cantidad}</span>`}
      <span class="ciclo-paso-detalle">${detalle}</span>
    </button>`;
  const htmlCiclo = (conAviso) => `${conAviso ? aviso : ""}
    <div class="ciclo-pasos">
      ${paso(1, "Nueva clase", "Cargala aquí", null, ["clases", "card-nueva-clase"])}
      ${paso(2, "Por dar", "Confirmadas, aún no empiezan", cargado ? porDar : "…", ["clases", "card-por-dar"])}
      ${paso(3, "Por cerrar", "Falta asistencia y feedback", cargado ? porCerrar : "…", ["hoy", "card-por-cerrar"], cargado ? (porCerrar > 0 ? "alerta" : "ok") : "")}
      ${paso(4, "Cerradas", "Ya terminadas y registradas", cargado ? cerradas : "…", ["clases", "card-historial"])}
    </div>`;
  document.querySelectorAll("[data-ciclo]").forEach((el) => { el.innerHTML = htmlCiclo(!el.hasAttribute("data-ciclo-sin-aviso")); });
  recalcularGuia();
}

document.addEventListener("click", (e) => {
  const boton = e.target.closest("[data-ir-tab]");
  if (!boton) return;
  document.querySelector(`.portal-tab[data-tab="${boton.dataset.irTab}"]`)?.click();
  const destino = document.getElementById(boton.dataset.irA);
  if (destino) setTimeout(() => destino.scrollIntoView({ behavior: "smooth", block: "start" }), 60);
});

// ---- Guía: "qué hago ahora", en orden de urgencia ----
// Junta lo pendiente que ya calculan las demás secciones y lo muestra como una
// lista numerada: el primero con un botón directo, el resto debajo. Se
// recalcula solo cada vez que cambia algo (clases, paquetes, interesados...).
const guiaDatos = { solicitudesLista: [], porCerrarSesiones: [], porDarSesiones: [], confirmadas: [], pendientesAsistente: [] };

function nombresDeSesion(grupo) {
  const nombres = [...new Set(grupo.map((r) => r.alumnoNombre || ""))];
  return nombres.length > 2 ? `${nombres.slice(0, 2).join(", ")} y ${nombres.length - 2} más` : nombres.join(" y ");
}

// Historia de Instagram del día (historias.html): se marca como hecha en este navegador.
const claveHistoria = () => `gp_hist_hecha_${hoyLima()}`;
function historiaHechaHoy() {
  try { return localStorage.getItem(claveHistoria()) === "1"; } catch { return false; }
}
function iniciarHistoriaDelDia() {
  const caja = document.getElementById("historia-hecha");
  if (!caja) return;
  document.getElementById("historia-tema").textContent = `Tema de hoy: ${temaDelDia()}. Un tema distinto cada día para conseguir alumnos.`;
  caja.checked = historiaHechaHoy();
  caja.addEventListener("change", () => {
    try { localStorage.setItem(claveHistoria(), caja.checked ? "1" : "0"); } catch { /* sin almacenamiento */ }
    recalcularGuia();
  });
}
iniciarHistoriaDelDia();

function construirTareasGuia() {
  const tareas = [];
  const sol = guiaDatos.solicitudesLista;
  if (sol.length) {
    tareas.push({
      titulo: sol.length === 1 ? `Confirmá el pedido de clase de ${sol[0].alumnoNombre}` : `Confirmá ${sol.length} pedidos de clase`,
      detalle: sol.length === 1 ? `${formatearFecha(sol[0].fecha)} · ${sol[0].hora} hrs — un alumno está esperando tu respuesta.` : "Hay alumnos esperando tu respuesta.",
      boton: "Ver pedidos", destino: ["hoy", "card-solicitudes"], urgente: true
    });
  }
  const cerrar = guiaDatos.porCerrarSesiones;
  if (cerrar.length) {
    const masVieja = cerrar[0];
    tareas.push({
      titulo: cerrar.length === 1 ? `Cerrá la clase de ${nombresDeSesion(masVieja)}` : `Cerrá ${cerrar.length} clases que ya diste`,
      detalle: `Falta marcar asistencia y dejar feedback. ${cerrar.length === 1 ? "Fue el" : "La más antigua es del"} ${formatearFecha(masVieja[0].fecha)} a las ${masVieja[0].hora}.`,
      boton: "Cerrar clases", destino: ["hoy", "card-por-cerrar"], urgente: true
    });
  }
  const pend = guiaDatos.pendientesAsistente;
  if (pend.length) {
    tareas.push({
      titulo: pend.length === 1 ? `El asistente te dejó un pendiente: ${pend[0].titulo}` : `El asistente te dejó ${pend.length} pendientes`,
      detalle: pend.length === 1 ? (pend[0].detalle || "Marcalo como hecho cuando lo termines.") : `El primero: ${pend[0].titulo}`,
      boton: "Ver pendientes", destino: ["hoy", "card-pendientes-asistente"]
    });
  }
  const sinPagar = paquetesCache.filter((p) => !p.pagado);
  if (sinPagar.length) {
    tareas.push({
      titulo: sinPagar.length === 1 ? `Cobra el paquete de ${sinPagar[0].alumnoNombre}` : `Cobra ${sinPagar.length} paquetes pendientes`,
      detalle: `S/ ${sinPagar.reduce((sum, p) => sum + (p.monto || 0), 0)} por cobrar.`,
      boton: "Ver cobros", destino: ["alumnos", "seg-cobros"]
    });
  }
  // Por renovar: le queda 1 clase o ninguna Y no tiene otro paquete con clases disponibles.
  const alumnosConClases = new Set(paquetesCache.filter((p) => p.clasesTotales - p.clasesUsadas > 1).map((p) => p.alumnoId));
  const porRenovar = paquetesCache.filter((p) => p.clasesTotales - p.clasesUsadas <= 1 && !alumnosConClases.has(p.alumnoId));
  const alumnosPorRenovar = [...new Set(porRenovar.map((p) => p.alumnoNombre))];
  if (alumnosPorRenovar.length) {
    tareas.push({
      titulo: alumnosPorRenovar.length === 1 ? `Ofrece renovar el paquete de ${alumnosPorRenovar[0]}` : `Ofrece renovar el paquete a ${alumnosPorRenovar.length} alumnos`,
      detalle: "Ya usó (o casi) todas sus clases.",
      boton: "Ver renovaciones", destino: ["alumnos", "seg-renovar"]
    });
  }
  const porRegalar = referidosCache.filter((r) => r.estado === "convertido");
  if (porRegalar.length) {
    tareas.push({
      titulo: porRegalar.length === 1 ? `Entrega el regalo a ${porRegalar[0].invitadorNombre}` : `Entrega ${porRegalar.length} regalos por invitaciones`,
      detalle: porRegalar.length === 1 ? `Invitó a ${porRegalar[0].invitadoNombre}, que ya pagó su paquete: le corresponde ${REFERIDOS.textoBeneficioInvitador}.` : "Sus invitados ya pagaron su paquete.",
      boton: "Entregar regalo", destino: ["captacion", "mkt-referidos"]
    });
  }
  const invitadosNuevos = referidosCache.filter((r) => r.estado === "nuevo");
  if (invitadosNuevos.length) {
    tareas.push({
      titulo: invitadosNuevos.length === 1 ? `Escribile a ${invitadosNuevos[0].invitadoNombre}, invitado por ${invitadosNuevos[0].invitadorNombre}` : `Escribiles a ${invitadosNuevos.length} invitados`,
      detalle: `Les corresponde ${REFERIDOS.textoBeneficioInvitadoTercera}.`,
      boton: "Ver invitaciones", destino: ["captacion", "mkt-referidos"]
    });
  }
  const nuevos = interesadosGrupoCache.filter((i) => i.estado === "nuevo");
  if (nuevos.length) {
    tareas.push({
      titulo: nuevos.length === 1 ? `Escribile a ${nuevos[0].nombre}, interesado nuevo` : `Escribiles a ${nuevos.length} interesados nuevos`,
      detalle: "Se anotaron en la web y todavía no los contactaste.",
      boton: "Ver interesados", destino: ["captacion", "mkt-interesados"]
    });
  }
  if (!currentPerfil || !currentPerfil.costoHora || !(currentPerfil.disponibilidad || []).length) {
    tareas.push({
      titulo: "Completá tus datos",
      detalle: !currentPerfil?.costoHora ? "Falta tu costo por hora: sin él, la rentabilidad no es exacta." : "Falta marcar tu disponibilidad: la usa la agenda pública.",
      boton: "Ir a Mis datos", destino: ["datos", "card-mis-datos"]
    });
  }
  const hoyStr = hoyLima();
  const enRiesgo = alumnosCache.filter((a) => {
    const ultima = guiaDatos.confirmadas.filter((r) => r.alumnoId === a.id).map((r) => r.fecha).sort().pop();
    return ultima && diasEntreFechas(ultima, hoyStr) >= DIAS_RIESGO_ABANDONO;
  });
  if (enRiesgo.length) {
    tareas.push({
      titulo: enRiesgo.length === 1 ? `${enRiesgo[0].nombre} lleva ${DIAS_RIESGO_ABANDONO}+ días sin clase` : `${enRiesgo.length} alumnos llevan ${DIAS_RIESGO_ABANDONO}+ días sin clase`,
      detalle: "Un mensaje a tiempo evita que se pierdan.",
      boton: "Escribirles", destino: ["alumnos", "seg-riesgo"]
    });
  }
  if (!historiaHechaHoy()) {
    tareas.push({
      titulo: "Publicá la historia de hoy",
      detalle: `Tema: ${temaDelDia()}. Son 2 láminas listas para subir a Instagram.`,
      boton: "Ver la historia", destino: ["captacion", "card-historia"]
    });
  }
  return tareas;
}

function recalcularGuia() {
  const barra = document.getElementById("guia-barra");
  const contenedores = document.querySelectorAll("[data-guia]");
  if (!barra && !contenedores.length) return;
  const listo = cicloEstado.cargado && cicloEstado.solicitudes !== null;
  if (!listo) {
    contenedores.forEach((el) => { el.innerHTML = '<p class="guia-eyebrow">Tu siguiente paso</p><p class="guia-detalle" style="margin:0;">Revisando tus clases...</p>'; });
    if (barra) barra.hidden = true;
    return;
  }

  const tareas = construirTareasGuia();
  const boton = (t, clase) => `<button class="btn ${clase}" type="button" data-ir-tab="${t.destino[0]}" data-ir-a="${t.destino[1]}">${t.boton} →</button>`;
  const tarjeta = document.getElementById("card-guia");

  let html;
  if (tareas.length) {
    const [primera, ...resto] = tareas;
    html = `
      <p class="guia-eyebrow">Tu siguiente paso · 1 de ${tareas.length}</p>
      <h2 class="guia-titulo">${escapeHtml(primera.titulo)}</h2>
      <p class="guia-detalle">${escapeHtml(primera.detalle)}</p>
      ${boton(primera, "btn-primary")}
      ${resto.length ? `
        <p class="guia-despues-titulo">Después</p>
        <ol class="guia-despues">${resto.map((t, i) => `
          <li><button class="guia-item" type="button" data-ir-tab="${t.destino[0]}" data-ir-a="${t.destino[1]}">
            <span class="paso-badge">${i + 2}</span>
            <span>${escapeHtml(t.titulo)}<span class="guia-item-detalle">${escapeHtml(t.detalle)}</span></span>
            <span class="guia-item-flecha">→</span>
          </button></li>`).join("")}
        </ol>` : ""}`;
    if (tarjeta) tarjeta.classList.remove("ok");
  } else {
    const proxima = guiaDatos.porDarSesiones[0];
    html = `
      <p class="guia-eyebrow">Tu siguiente paso</p>
      <h2 class="guia-titulo">✓ Estás al día</h2>
      <p class="guia-detalle">${proxima
        ? `Tu próxima clase: ${escapeHtml(nombresDeSesion(proxima))} · ${formatearFecha(proxima[0].fecha)} a las ${proxima[0].hora} · ${escapeHtml(proxima[0].pistaNombre || "")}.`
        : "No tenés clases por dar. Cuando quieras, carga una clase nueva."}</p>
      <button class="btn btn-primary" type="button" data-ir-tab="clases" data-ir-a="card-nueva-clase">Cargar una clase nueva →</button>`;
    if (tarjeta) tarjeta.classList.add("ok");
  }
  contenedores.forEach((el) => { el.innerHTML = html; });

  if (barra) {
    const tabActiva = document.querySelector(".portal-tab.activo")?.dataset.tab;
    barra.hidden = tabActiva === "hoy";
    barra.classList.toggle("ok", !tareas.length);
    barra.innerHTML = tareas.length
      ? `<span class="guia-barra-texto">👉 <strong>Siguiente paso:</strong> ${escapeHtml(tareas[0].titulo)}${tareas.length > 1 ? ` <span class="court-meta">(+${tareas.length - 1} más)</span>` : ""}</span>
         ${boton(tareas[0], "btn-primary btn-small")}`
      : '<span class="guia-barra-texto">✓ Estás al día: no tenés nada pendiente.</span>';
  }

  const urgentes = tareas.filter((t) => t.urgente).length;
  const badge = document.getElementById("hoy-badge");
  if (badge) {
    badge.hidden = urgentes === 0;
    badge.textContent = urgentes;
    badge.title = `${urgentes} cosas por hacer ahora`;
  }
}

// La barra solo se muestra fuera de Hoy (ahí ya está la tarjeta completa).
document.querySelector(".portal-tabs")?.addEventListener("click", () => setTimeout(recalcularGuia, 0));

actualizarCiclo({});

function cargarPendientes(uid) {
  const wrap = document.getElementById("lista-pendientes");
  const q = query(
    collection(db, "reservas"),
    where("profesorId", "==", uid),
    where("estado", "==", "pendiente"),
    orderBy("creadoEn", "asc")
  );
  onSnapshot(q, (snap) => {
    guiaDatos.solicitudesLista = snap.docs.map((d) => d.data());
    actualizarCiclo({ solicitudes: snap.size });
    if (snap.empty) {
      wrap.innerHTML = '<p class="empty-state">No hay pedidos de clase pendientes.</p>';
      return;
    }
    wrap.innerHTML = "";
    snap.docs.forEach((d) => {
      const r = d.data();
      const card = document.createElement("div");
      card.className = "request-card";
      card.innerHTML = `
        <div class="request-info">
          <p class="request-title">${r.tipoClase ? r.tipoClase + " — " : ""}${escapeHtml(r.alumnoNombre)}</p>
          <p>${r.pistaNombre} · ${formatearFecha(r.fecha)} · ${r.hora} hrs ${r.alumnoTelefono ? "· " + r.alumnoTelefono : ""}</p>
          ${r.nota ? `<p>"${escapeHtml(r.nota)}"</p>` : ""}
          ${badgesDisponibilidad(r)}
        </div>
        <div class="request-actions">
          <button class="btn btn-primary btn-small" data-action="confirmar">Confirmar</button>
          <button class="btn btn-outline btn-small" data-action="rechazar">Rechazar</button>
        </div>`;

      card.querySelector('[data-action="confirmar"]').addEventListener("click", () => confirmar(d.id, r));
      card.querySelector('[data-action="rechazar"]').addEventListener("click", () => rechazar(d.id));
      wrap.appendChild(card);
    });
  }, (err) => mostrarErrorConsulta(wrap, err));
}

// Compara el horario pedido contra tu disponibilidad y la de la pista.
function badgesDisponibilidad(r) {
  const dia = diaDeSemana(r.fecha);
  const franja = horaAFranja(r.hora);
  const pista = pistasCache.find((p) => p.id === r.pistaId);
  const okProfesor = estaDisponible(currentPerfil.disponibilidad, dia, franja);
  const okPista = pista ? estaDisponible(pista.disponibilidad, dia, franja) : false;
  const badge = (ok, label) =>
    `<span class="badge ${ok ? "badge-confirmada" : "badge-rechazada"}">${ok ? "✓" : "⚠"} ${label}</span>`;
  return `<p>${badge(okProfesor, "tu disponibilidad")} ${badge(okPista, "disponibilidad de la pista")}</p>`;
}

// ¿Hay otra clase confirmada que se pise con [hora, hora + duración) en esa pista y fecha?
// Compara intervalos reales (ej. 17:00 de 60 min y 17:30 se pisan), no solo la misma hora de inicio.
// `ignorar` = ids de las reservas que se están moviendo (no cuentan como choque consigo mismas).
function aMinutosHora(hhmm) { const [h, m] = String(hhmm || "0:0").split(":").map(Number); return h * 60 + (m || 0); }
// Un profesor no puede estar en dos clases a la vez, aunque sean en pistas distintas: mira
// TODAS tus clases confirmadas de ese día. Devuelve la descripción de la clase con la que
// se pisa (texto), o null si el horario está libre.
async function claseQueSePisa(pistaId, fecha, hora, duracionMin, ignorar = []) {
  const snap = await getDocs(query(
    collection(db, "reservas"),
    where("profesorId", "==", currentUid), where("fecha", "==", fecha), where("estado", "==", "confirmada")
  ));
  const { misma, choques } = revisarAgenda(snap.docs.map((d) => ({ id: d.id, ...d.data() })), { fecha, hora, duracionMin, pistaId, ignorar });
  if (choques.length) return describirSesion(choques[0]);
  if (misma.length) return describirMisma(misma);
  return null;
}

async function confirmar(reservaId, reserva) {
  const choque = await claseQueSePisa(reserva.pistaId, reserva.fecha, reserva.hora, reserva.duracionMin ?? 60, [reservaId]);
  if (choque) {
    alert("Ese horario se pisa con otra clase tuya: " + choque + ". Rechaza esta o coordina otro horario con el alumno.");
    return;
  }
  const cambiosConfirmar = { estado: "confirmada", duracionMin: reserva.duracionMin ?? 60 };
  if (esPistaBeelup(reserva.pistaNombre) && !reserva.canchaBeelup) cambiosConfirmar.canchaBeelup = "2";
  if (!Number.isInteger(reserva.claseNum)) Object.assign(cambiosConfirmar, await numeroParaSesion({ profesorId: reserva.profesorId || currentUid, pistaId: reserva.pistaId, fecha: reserva.fecha, hora: reserva.hora }));
  await updateDoc(doc(db, "reservas", reservaId), cambiosConfirmar);

  if (esProgramaRegular(reserva.tipoClase)) {
    await descontarClaseDePaquete(reservaId, reserva.alumnoId);
  }
}

// Busca el paquete activo más antiguo del alumno y le descuenta una clase.
// Si no tiene paquete activo, confirma igual pero sin tocar paquetes (ej. alumno nuevo sin paquete).
async function descontarClaseDePaquete(reservaId, alumnoId) {
  const snap = await getDocs(query(collection(db, "paquetes"), where("alumnoId", "==", alumnoId)));
  const activos = snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((p) => p.clasesUsadas < p.clasesTotales)
    .sort((a, b) => (a.creadoEn?.seconds || 0) - (b.creadoEn?.seconds || 0));
  if (activos.length === 0) return;

  const paquete = activos[0];
  await updateDoc(doc(db, "paquetes", paquete.id), { clasesUsadas: paquete.clasesUsadas + 1 });
  await updateDoc(doc(db, "reservas", reservaId), { paqueteId: paquete.id });
}

// Las clases de una clase semanal fija se autogeneran directamente como "confirmada"
// con cobro suelto (generarReservasDeGrupos no sabe si el alumno tiene
// paquete) -- esto recién decide, al registrar la clase ya dictada, si
// había un paquete activo para usar en vez de cobrarla aparte. Se limita a
// reservas con grupoId (vienen del generador) sin tocar las que ya tienen
// paqueteId (confirmadas por el flujo normal) ni las que el profesor marcó
// a propósito como sueltas desde "Registrar clase ya dictada" (esas no
// tienen grupoId).
// Si esta reserva ya consumió una clase de un paquete (paqueteId), al cancelarla
// se la devuelve -- igual que "Borrar". Sin esto, un alumno que no viene y al
// que se le quita de la clase perdía una clase de su paquete.
async function devolverClaseAlPaquete(r) {
  if (!r.paqueteId) return false;
  const ref = doc(db, "paquetes", r.paqueteId);
  const snap = await getDoc(ref);
  if (snap.exists()) await updateDoc(ref, { clasesUsadas: Math.max(0, (snap.data().clasesUsadas || 0) - 1) });
  await updateDoc(doc(db, "reservas", r.id), { paqueteId: null });
  return true;
}

// Una reserva cuenta como clase dada/cobrable salvo que se haya marcado que el
// alumno NO asistió (asistio === false). Las no registradas aún cuentan normal.
const cuentaComoDada = (r) => r.asistio !== false;

// guardarAsistencia y vincularAPaqueteSiCorresponde viven en cierre-clase.js
// (los usa también la pestaña Plan de clase para cerrar con la evaluación).

async function rechazar(reservaId) {
  await updateDoc(doc(db, "reservas", reservaId), { estado: "rechazada" });
}

// Agrupa reservas que son la MISMA sesión (misma pista, fecha y hora) --
// pasa siempre que una clase grupal se registró con "Registrar clase ya
// dictada": se crea una reserva por alumno, pero es una sola clase en
// cancha. Las agrupa para mostrarlas juntas en vez de una tarjeta repetida
// por alumno. Preserva el orden en que aparece cada sesión por primera vez.
// Etiqueta con el número de clase (C-0001), si ya lo tiene.
function badgeNumero(r) { return r && r.claseCodigo ? `<span class="badge badge-clase-num" title="Número de clase">${escapeHtml(r.claseCodigo)}</span> ` : ""; }

function agruparPorSesion(reservas) {
  const grupos = [];
  const indicePorClave = new Map();
  reservas.forEach((r) => {
    const clave = `${r.pistaId}|${r.fecha}|${r.hora}`;
    if (indicePorClave.has(clave)) {
      grupos[indicePorClave.get(clave)].push(r);
    } else {
      indicePorClave.set(clave, grupos.length);
      grupos.push([r]);
    }
  });
  return grupos;
}

// ---- Próximas confirmadas + clases por registrar ----
// Una sola consulta (confirmadas) que se reparte en dos listas según la fecha:
// pasadas sin registrar (asistencia + feedback) y futuras.
// Mantiene el N° de las clases que todavía no se dieron en orden de fecha (C-0019 el 03/12, C-0020 el 04/12…), aunque una
// clase se cargue, confirme, reprograme o cancele después que otras más lejanas. Las de días pasados no cambian.
// Corre (con una pausa corta) cada vez que cambian las clases confirmadas; si ya están en orden no escribe nada.
let ordenTimer = null, ordenando = false, ordenPendiente = false;
function programarOrdenNumeros() {
  clearTimeout(ordenTimer);
  ordenTimer = setTimeout(async () => {
    if (ordenando) { ordenPendiente = true; return; }
    ordenando = true;
    try { await ordenarNumeracion(currentUid, hoyLima()); }
    catch (e) { console.warn("No se pudo ordenar la numeración de clases:", e.message); }
    finally { ordenando = false; if (ordenPendiente) { ordenPendiente = false; programarOrdenNumeros(); } }
  }, 1500);
}

function cargarConfirmadas(uid) {
  const wrapFuturas = document.getElementById("lista-confirmadas");
  const wrapPorRegistrar = document.getElementById("lista-por-registrar");
  const q = query(
    collection(db, "reservas"),
    where("profesorId", "==", uid),
    where("estado", "==", "confirmada"),
    orderBy("fecha", "asc")
  );
  onSnapshot(q, (snap) => {
    programarOrdenNumeros();
    const porRegistrar = [];
    const futuras = [];
    const cerradasLista = [];
    snap.docs.forEach((d) => {
      const r = { id: d.id, ...d.data() };
      if (fechaYaPaso(r.fecha, r.hora) && !r.registrada) porRegistrar.push(r);
      else if (!r.registrada || !fechaYaPaso(r.fecha, r.hora)) futuras.push(r);
      if (r.registrada && fechaYaPaso(r.fecha, r.hora)) cerradasLista.push(r);
    });
    const ordenarSesiones = (grupos) => grupos.sort((a, b) => a[0].fecha.localeCompare(b[0].fecha) || (a[0].hora || "").localeCompare(b[0].hora || ""));
    guiaDatos.porCerrarSesiones = ordenarSesiones(agruparPorSesion(porRegistrar));
    guiaDatos.porDarSesiones = ordenarSesiones(agruparPorSesion(futuras.filter((r) => !fechaYaPaso(r.fecha, r.hora))));
    guiaDatos.confirmadas = snap.docs.map((d) => d.data()).filter(cuentaComoDada);
    actualizarCiclo({
      cargado: true,
      porCerrar: guiaDatos.porCerrarSesiones.length,
      porDar: agruparPorSesion(futuras).length,
      cerradas: agruparPorSesion(cerradasLista).length
    });

    wrapPorRegistrar.innerHTML = "";
    if (porRegistrar.length === 0) {
      wrapPorRegistrar.innerHTML = '<p class="empty-state">✓ No tenés clases por cerrar.</p>';
    } else {
      agruparPorSesion(porRegistrar).forEach((grupo) => wrapPorRegistrar.appendChild(
        grupo.length > 1 ? construirTarjetaRegistroGrupal(grupo) : construirTarjetaRegistro(grupo[0])
      ));
      activarPausaEnvioMasivo(wrapPorRegistrar);
    }

    wrapFuturas.innerHTML = "";
    if (futuras.length === 0) {
      wrapFuturas.innerHTML = '<p class="empty-state">Aún no tenés clases confirmadas.</p>';
    } else {
      agruparPorSesion(futuras).forEach((grupo) => wrapFuturas.appendChild(
        grupo.length > 1 ? construirTarjetaFuturaGrupal(grupo) : construirTarjetaFutura(grupo[0])
      ));
      activarPausaEnvioMasivo(wrapFuturas);
    }
  }, (err) => {
    mostrarErrorConsulta(wrapFuturas, err);
    mostrarErrorConsulta(wrapPorRegistrar, err);
  });
}

function construirTarjetaFutura(r) {
  const card = document.createElement("div");
  card.className = "request-card";
  card.innerHTML = `
    <div class="request-info">
      <p class="request-title">${badgeNumero(r)}${r.tipoClase ? r.tipoClase + " — " : ""}${escapeHtml(r.alumnoNombre)}</p>
      <p>${r.pistaNombre} · ${formatearFecha(r.fecha)} · ${r.hora} hrs ${r.alumnoTelefono ? "· " + r.alumnoTelefono : ""}</p>
      <div class="field-full" data-reprogramar-form hidden style="margin-top:8px; display:flex; gap:8px; flex-wrap:wrap; align-items:flex-end;">
        <div class="field"><label>Nueva fecha</label><input type="date" data-campo="fecha" value="${r.fecha}"></div>
        <div class="field"><label>Nueva hora</label><select data-campo="hora">${HORAS_RESERVA.map((h) => `<option ${h === r.hora ? "selected" : ""}>${h}</option>`).join("")}</select></div>
        <button class="btn btn-primary btn-small" type="button" data-guardar-reprogramacion>Guardar</button>
      </div>
      <p class="form-msg"></p>
    </div>
    <div class="request-actions">
      <span class="badge badge-confirmada">confirmada</span>
      ${linkRecordatorio(r)}
      <button class="btn btn-outline btn-small" type="button" data-toggle-reprogramar>Reprogramar</button>
      <button class="btn btn-outline btn-small" type="button" data-cancelar>Cancelar</button>
    </div>`;

  const form = card.querySelector("[data-reprogramar-form]");
  card.querySelector("[data-toggle-reprogramar]").addEventListener("click", () => {
    form.hidden = !form.hidden;
  });
  const msg = card.querySelector(".form-msg");

  card.querySelector("[data-cancelar]").addEventListener("click", async () => {
    if (!confirm(`¿Cancelar la clase de ${r.alumnoNombre} del ${formatearFecha(r.fecha)}?${r.paqueteId ? " Se le devolverá la clase a su paquete." : ""}`)) return;
    try {
      await updateDoc(doc(db, "reservas", r.id), { estado: "cancelada" });
      await devolverClaseAlPaquete(r);
    } catch (err) {
      msg.textContent = "No se pudo cancelar: " + err.message;
      msg.className = "form-msg error";
    }
  });
  card.querySelector("[data-guardar-reprogramacion]").addEventListener("click", async () => {
    const fecha = form.querySelector('[data-campo="fecha"]').value;
    const hora = form.querySelector('[data-campo="hora"]').value;
    const choque = await claseQueSePisa(r.pistaId, fecha, hora, r.duracionMin ?? 60, [r.id]);
    if (choque) {
      msg.textContent = `Ese horario se pisa con otra clase tuya: ${choque}.`;
      msg.className = "form-msg error";
      return;
    }
    try {
      await updateDoc(doc(db, "reservas", r.id), { fecha, hora });
      msg.textContent = "Reprogramada.";
      msg.className = "form-msg ok";
    } catch (err) {
      msg.textContent = "No se pudo reprogramar: " + err.message;
      msg.className = "form-msg error";
    }
  });

  return card;
}

// Misma sesión grupal (misma pista/fecha/hora, varias reservas una por
// alumno). Reprogramar mueve a TODOS los alumnos del grupo a la vez;
// cancelar es por alumno, porque alguien puede bajarse sin que se caiga
// la clase para el resto.
function construirTarjetaFuturaGrupal(grupo) {
  const base = grupo[0];
  const card = document.createElement("div");
  card.className = "request-card";
  card.innerHTML = `
    <div class="request-info" style="flex:1 1 100%;">
      <p class="request-title">${badgeNumero(base)}${base.tipoClase ? base.tipoClase + " — " : ""}Grupal (${grupo.length} alumnos)</p>
      <p>${base.pistaNombre} · ${formatearFecha(base.fecha)} · ${base.hora} hrs</p>
      <div style="margin:10px 0;">
        ${grupo.map((r) => `
          <div class="court-meta" style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; padding:5px 0;" data-fila="${r.id}">
            <span>${escapeHtml(r.alumnoNombre)}${r.alumnoTelefono ? " · " + escapeHtml(r.alumnoTelefono) : ""}</span>
            ${linkRecordatorio(r)}
            <button class="btn btn-outline btn-small" type="button" data-cancelar-uno="${r.id}">Quitar de esta clase</button>
          </div>`).join("")}
      </div>
      <div class="field-full" data-reprogramar-form hidden style="margin-top:8px; display:flex; gap:8px; flex-wrap:wrap; align-items:flex-end;">
        <div class="field"><label>Nueva fecha</label><input type="date" data-campo="fecha" value="${base.fecha}"></div>
        <div class="field"><label>Nueva hora</label><select data-campo="hora">${HORAS_RESERVA.map((h) => `<option ${h === base.hora ? "selected" : ""}>${h}</option>`).join("")}</select></div>
        <button class="btn btn-primary btn-small" type="button" data-guardar-reprogramacion>Guardar para todo el grupo</button>
      </div>
      <p class="form-msg"></p>
    </div>
    <div class="request-actions">
      <span class="badge badge-confirmada">confirmada</span>
      <button class="btn btn-outline btn-small" type="button" data-toggle-reprogramar>Reprogramar grupo</button>
    </div>`;

  const form = card.querySelector("[data-reprogramar-form]");
  const msg = card.querySelector(".form-msg");
  card.querySelector("[data-toggle-reprogramar]").addEventListener("click", () => { form.hidden = !form.hidden; });

  card.querySelectorAll("[data-cancelar-uno]").forEach((btn) => {
    btn.addEventListener("click", async () => {
      const r = grupo.find((x) => x.id === btn.dataset.cancelarUno);
      if (!confirm(`¿Quitar a ${r.alumnoNombre} de esta clase grupal?${r.paqueteId ? " Se le devolverá la clase a su paquete." : ""}`)) return;
      try {
        await updateDoc(doc(db, "reservas", r.id), { estado: "cancelada" });
        await devolverClaseAlPaquete(r);
      }
      catch (err) { msg.textContent = "No se pudo cancelar: " + err.message; msg.className = "form-msg error"; }
    });
  });

  card.querySelector("[data-guardar-reprogramacion]").addEventListener("click", async () => {
    const fecha = form.querySelector('[data-campo="fecha"]').value;
    const hora = form.querySelector('[data-campo="hora"]').value;
    const ids = grupo.map((r) => r.id);
    const choque = await claseQueSePisa(base.pistaId, fecha, hora, base.duracionMin ?? 60, ids);
    if (choque) {
      msg.textContent = `Ese horario se pisa con otra clase tuya: ${choque}.`;
      msg.className = "form-msg error";
      return;
    }
    try {
      await Promise.all(grupo.map((r) => updateDoc(doc(db, "reservas", r.id), { fecha, hora })));
      msg.textContent = "Clase reprogramada.";
      msg.className = "form-msg ok";
    } catch (err) {
      msg.textContent = "No se pudo reprogramar: " + err.message;
      msg.className = "form-msg error";
    }
  });

  return card;
}

// ---- Pausa anti-ráfaga de WhatsApp ----
// Variar el texto (elegirMensaje) no alcanza si de todos modos se abren
// muchos chats prellenados seguidos, a números distintos, en pocos
// segundos — eso es justo el patrón que WhatsApp detecta como
// "comportamiento automatizado" y puede terminar en bloqueo de cuenta.
// Esto no controla lo que pasa dentro de WhatsApp (ahí el envío sigue
// siendo 100% manual), pero sí evita que el panel deje abrir el
// siguiente chat de la misma lista de inmediato: tras cada clic, los
// demás botones de WhatsApp de ese bloque quedan bloqueados un rato
// (con duración variable, para no ser tampoco un patrón fijo).
function activarPausaEnvioMasivo(contenedor) {
  if (!contenedor) return;
  const enlaces = Array.from(contenedor.querySelectorAll("a.btn-whatsapp, a.badge[href*='wa.me'], [data-abrir-wa]"));
  if (enlaces.length < 2) return;
  enlaces.forEach((el) => {
    // Idempotente: contenedores que crecen con el tiempo (como #avisos-feedback)
    // llaman esta función de nuevo en cada elemento nuevo -- no hay que volver
    // a cablear los que ya tienen el listener puesto.
    if (el.dataset.pausaWired === "1") return;
    el.dataset.pausaWired = "1";
    el.addEventListener("click", () => {
      if (el.dataset.pausaActiva === "1") return;
      const espera = Math.floor(18 + Math.random() * 22); // 18–40s, nunca el mismo número
      const otros = enlaces.filter((o) => o !== el && o.dataset.pausaActiva !== "1");
      otros.forEach((o) => {
        o.dataset.pausaActiva = "1";
        o.dataset.textoOriginal = o.dataset.textoOriginal || o.innerHTML;
        o.style.pointerEvents = "none";
        o.style.opacity = "0.45";
      });
      let restante = espera;
      const pintar = () => otros.forEach((o) => { o.innerHTML = `Espera ${restante}s`; });
      pintar();
      const intervalo = setInterval(() => {
        restante -= 1;
        if (restante <= 0) {
          clearInterval(intervalo);
          otros.forEach((o) => {
            o.dataset.pausaActiva = "";
            o.style.pointerEvents = "";
            o.style.opacity = "";
            o.innerHTML = o.dataset.textoOriginal;
          });
        } else {
          pintar();
        }
      }, 1000);
    });
  });
}

// Mismo vocabulario que el banco de ejercicios (ejercicios-padel-data.js) --
// chips para marcar rápido qué se trabajó, en vez de escribirlo a mano.
const TEMAS_CLASE = [
  "Entrada en calor", "Empuñadura", "Posiciones", "Desplazamientos",
  "Drive", "Revés", "Volea", "Bandeja", "Víbora", "Smash", "Remate",
  "Saque", "Globo", "Chiquita", "Salida de pared", "Contrapared", "Pared lateral",
  "Defensa", "Táctica", "Competencia", "Corrección", "Juego"
];

function chipsTemas() {
  return TEMAS_CLASE.map((t) =>
    `<button type="button" class="btn btn-outline btn-small" data-chip-tema data-tema="${t}" style="margin:2px;">${t}</button>`
  ).join("");
}

// Igual que chipsTemas() pero arrancando con algunos ya marcados -- para
// reabrir el feedback de una clase ya registrada y corregirlo.
function chipsTemasConSeleccion(seleccionados) {
  return TEMAS_CLASE.map((t) => {
    const activo = seleccionados.includes(t);
    return `<button type="button" class="btn ${activo ? "btn-primary" : "btn-outline"} btn-small" data-chip-tema data-tema="${t}" style="margin:2px;">${t}</button>`;
  }).join("");
}

function temasSeleccionados(ambito) {
  return Array.from(ambito.querySelectorAll("[data-chip-tema].btn-primary")).map((b) => b.dataset.tema);
}

function wireChipsTemas(ambito) {
  ambito.querySelectorAll("[data-chip-tema]").forEach((chip) => {
    chip.addEventListener("click", () => {
      chip.classList.toggle("btn-primary");
      chip.classList.toggle("btn-outline");
    });
  });
}

// ---- Avisarle al alumno el resumen de su clase por WhatsApp (1 toque) ----
function mensajeAvisoFeedback(nombre, feedback) {
  const temasTxt = (feedback.temas || []).length ? feedback.temas.join(", ") : "";
  const objetivoTxt = feedback.siguienteObjetivo || "";
  const materialTxt = feedback.materialUrl ? `\n📸 Fotos/videos de la clase: ${feedback.materialUrl}` : "";
  return elegirMensaje([
    `Hola ${nombre}! Así quedó tu clase de hoy${temasTxt ? `: trabajamos ${temasTxt}` : ""}.${objetivoTxt ? ` Para la próxima, enfocate en ${objetivoTxt}.` : ""}${materialTxt}`,
    `${nombre}, resumen de la clase de hoy${temasTxt ? ` — trabajamos ${temasTxt}` : ""}.${objetivoTxt ? ` Lo que sigue: ${objetivoTxt}.` : ""}${materialTxt}`,
    `Hola ${nombre}! Buena clase hoy${temasTxt ? ` (${temasTxt})` : ""}.${objetivoTxt ? ` Para mejorar: ${objetivoTxt}.` : ""}${materialTxt}`,
    `${nombre}, dejo el resumen de hoy${temasTxt ? `: ${temasTxt}` : ""}.${objetivoTxt ? ` Próximo foco: ${objetivoTxt}.` : ""}${materialTxt}`
  ]);
}

// Vive en un contenedor aparte de la lista "por registrar" a propósito: esa
// lista se vuelve a dibujar entera apenas se guarda el registro (la reserva
// deja de aparecer ahí), así que un botón adentro de esa tarjeta
// desaparecería antes de que el profesor llegue a tocarlo.
function mostrarAvisoFeedback({ nombre, telefono, feedback }) {
  const wrap = document.getElementById("avisos-feedback");
  if (!wrap) return;
  const tel = soloDigitos(telefono);
  const card = document.createElement("div");
  card.className = "request-card";
  card.innerHTML = `
    <div class="request-info">
      <p class="request-title">${escapeHtml(nombre)} — clase cerrada</p>
      ${tel
        ? `<a class="btn btn-whatsapp btn-small" target="_blank" rel="noopener" href="https://wa.me/${tel}?text=${encodeURIComponent(mensajeAvisoFeedback(nombre, feedback))}">Avisarle por WhatsApp</a>`
        : '<p class="court-meta">Sin teléfono para avisarle.</p>'}
      <button class="btn btn-outline btn-small" type="button" data-descartar-aviso style="margin-left:6px;">Ocultar</button>
    </div>`;
  card.querySelector("[data-descartar-aviso]").addEventListener("click", () => card.remove());
  wrap.prepend(card);
  activarPausaEnvioMasivo(wrap);
}

function linkPedirOpinion(nombre, telefono) {
  const tel = soloDigitos(telefono);
  if (!tel) return "";
  const texto = elegirMensaje([
    `Hola ${nombre}, ¿cómo te fue en la clase de hoy? Contame en tu portal (academiadepadel.pe) cómo te sentiste, me ayuda un montón para planear la siguiente 🎾`,
    `${nombre}, antes de que se te pase: entrá a tu portal y dejame tu feedback de la clase de hoy, así ajusto lo que sigue 👍`,
    `Hola ${nombre}! Un favor rápido: contame en tu portal qué tal la clase de hoy, son dos minutos nomás 🙌`,
    `${nombre}, ¿tenés un minuto? Me ayudaría mucho que me cuentes en tu portal cómo sentiste la clase de hoy.`,
    `Hola ${nombre}, me interesa tu opinión sobre la clase de hoy — entrá a tu portal y dejame unas líneas cuando puedas 🎾`
  ]);
  return `<a class="btn btn-whatsapp btn-small" target="_blank" rel="noopener" style="margin-top:10px;" href="https://wa.me/${tel}?text=${encodeURIComponent(texto)}">Pedir su opinión por WhatsApp</a>`;
}

function construirTarjetaRegistro(r) {
  const card = document.createElement("div");
  card.className = "request-card";
  card.innerHTML = `
    <div class="request-info" style="flex:1 1 100%;">
      <p class="request-title">${badgeNumero(r)}${r.tipoClase ? r.tipoClase + " — " : ""}${escapeHtml(r.alumnoNombre)}</p>
      <p>${r.pistaNombre} · ${formatearFecha(r.fecha)} · ${r.hora} hrs</p>
      <label class="avail-slot" style="display:inline-flex; margin:8px 0;">
        <input type="checkbox" checked data-campo="asistio"> Asistió a la clase
      </label>
      <div class="field field-full">
        <label>¿Qué trabajaron? (tocá los que apliquen)</label>
        <div data-temas-wrap>${chipsTemas()}</div>
      </div>
      <div class="form-grid">
        <div class="field">
          <label>Nivel trabajado</label>
          <select data-campo="nivel">${NIVELES.map((n) => `<option>${n}</option>`).join("")}</select>
        </div>
        <div class="field">
          <label>Próximo objetivo / a mejorar</label>
          <input type="text" data-campo="objetivo" placeholder="Ej: afirmar la volea" list="dl-sugerencias-mejora">
        </div>
        <div class="field field-full">
          <label>Comentario de la sesión</label>
          <input type="text" data-campo="comentario" placeholder="Qué se trabajó, cómo le fue...">
        </div>
        <div class="field field-full">
          <label>Link de fotos/videos de la clase (opcional)</label>
          <input type="url" data-campo="materialUrl" placeholder="Drive, Google Fotos...">
        </div>
      </div>
      <button class="btn btn-primary btn-small" type="button" data-guardar style="margin-top:10px;">Cerrar clase</button>
      ${linkPedirOpinion(r.alumnoNombre, r.alumnoTelefono)}
      <p class="form-msg"></p>
    </div>`;

  wireChipsTemas(card);
  const msg = card.querySelector(".form-msg");
  card.querySelector("[data-guardar]").addEventListener("click", async () => {
    const asistio = card.querySelector('[data-campo="asistio"]').checked;
    const nivelTrabajado = card.querySelector('[data-campo="nivel"]').value;
    const siguienteObjetivo = card.querySelector('[data-campo="objetivo"]').value.trim();
    const comentario = card.querySelector('[data-campo="comentario"]').value.trim();
    const materialUrl = card.querySelector('[data-campo="materialUrl"]').value.trim();
    const temas = temasSeleccionados(card);
    const feedback = { nivelTrabajado, comentario, siguienteObjetivo, temas, materialUrl };
    try {
      await guardarAsistencia(r, asistio, feedback);
      msg.textContent = asistio ? "Clase cerrada. El alumno ya puede verla." : "Clase cerrada como NO asistió: no se cuenta ni se cobra.";
      msg.className = "form-msg ok";
      mostrarAvisoFeedback({ nombre: r.alumnoNombre, telefono: r.alumnoTelefono, feedback });
    } catch (err) {
      msg.textContent = "No se pudo guardar: " + err.message;
      msg.className = "form-msg error";
    }
  });

  return card;
}

// Asistencia y feedback son por alumno incluso en una clase grupal -- cada
// uno guarda su propio registro, pero comparten una sola tarjeta.
function construirTarjetaRegistroGrupal(grupo) {
  const base = grupo[0];
  const card = document.createElement("div");
  card.className = "request-card";
  card.innerHTML = `
    <div class="request-info" style="flex:1 1 100%;">
      <p class="request-title">${badgeNumero(base)}${base.tipoClase ? base.tipoClase + " — " : ""}Grupal (${grupo.length} alumnos)</p>
      <p>${base.pistaNombre} · ${formatearFecha(base.fecha)} · ${base.hora} hrs</p>
      ${grupo.map((r) => `
        <div style="border-top:1px solid var(--border); padding-top:12px; margin-top:12px;" data-fila="${r.id}">
          <p style="font-weight:700;">${escapeHtml(r.alumnoNombre)}</p>
          <label class="avail-slot" style="display:inline-flex; margin:6px 0;">
            <input type="checkbox" checked data-campo="asistio"> Asistió a la clase
          </label>
          <div class="field field-full">
            <label>¿Qué trabajaron? (tocá los que apliquen)</label>
            <div data-temas-wrap>${chipsTemas()}</div>
          </div>
          <div class="form-grid">
            <div class="field">
              <label>Nivel trabajado</label>
              <select data-campo="nivel">${NIVELES.map((n) => `<option>${n}</option>`).join("")}</select>
            </div>
            <div class="field">
              <label>Próximo objetivo / a mejorar</label>
              <input type="text" data-campo="objetivo" placeholder="Ej: afirmar la volea" list="dl-sugerencias-mejora">
            </div>
            <div class="field field-full">
              <label>Comentario de la sesión</label>
              <input type="text" data-campo="comentario" placeholder="Qué se trabajó, cómo le fue...">
            </div>
            <div class="field field-full">
              <label>Link de fotos/videos de la clase (opcional)</label>
              <input type="url" data-campo="materialUrl" placeholder="Drive, Google Fotos...">
            </div>
          </div>
          <button class="btn btn-primary btn-small" type="button" data-guardar style="margin-top:10px;">Cerrar clase de ${escapeHtml(r.alumnoNombre)}</button>
          ${linkPedirOpinion(r.alumnoNombre, r.alumnoTelefono)}
          <p class="form-msg"></p>
        </div>`).join("")}
    </div>`;

  wireChipsTemas(card);
  grupo.forEach((r) => {
    const fila = card.querySelector(`[data-fila="${r.id}"]`);
    const msg = fila.querySelector(".form-msg");
    fila.querySelector("[data-guardar]").addEventListener("click", async () => {
      const asistio = fila.querySelector('[data-campo="asistio"]').checked;
      const nivelTrabajado = fila.querySelector('[data-campo="nivel"]').value;
      const siguienteObjetivo = fila.querySelector('[data-campo="objetivo"]').value.trim();
      const comentario = fila.querySelector('[data-campo="comentario"]').value.trim();
      const materialUrl = fila.querySelector('[data-campo="materialUrl"]').value.trim();
      const temas = temasSeleccionados(fila);
      const feedback = { nivelTrabajado, comentario, siguienteObjetivo, temas, materialUrl };
      try {
        await guardarAsistencia(r, asistio, feedback);
        msg.textContent = asistio ? "Clase cerrada. El alumno ya puede verla." : "Clase cerrada como NO asistió: no se cuenta ni se cobra.";
        msg.className = "form-msg ok";
        mostrarAvisoFeedback({ nombre: r.alumnoNombre, telefono: r.alumnoTelefono, feedback });
      } catch (err) {
        msg.textContent = "No se pudo guardar: " + err.message;
        msg.className = "form-msg error";
      }
    });
  });

  return card;
}

// ---- Historial de clases registradas (ver + corregir monto/cancha) ----
const NOMBRES_MES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio", "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];
function nombreMes(aaaaMm) {
  const [anio, mes] = aaaaMm.split("-");
  return `${NOMBRES_MES[Number(mes) - 1]} ${anio}`;
}

let historialReservasCache = [];
let historialMesSeleccionado = "todos";

function cargarHistorialClases(uid) {
  const wrap = document.getElementById("lista-historial");
  const selectMes = document.getElementById("historial-mes");
  const q = query(
    collection(db, "reservas"),
    where("profesorId", "==", uid),
    orderBy("fecha", "desc"),
    limit(150)
  );
  onSnapshot(q, (snap) => {
    historialReservasCache = snap.docs.map((d) => ({ id: d.id, ...d.data() }));

    // Filtro por mes -- limit(150) ya acota la consulta, pero sin filtro el
    // scroll de esta lista crece sin parar a medida que pasan los meses.
    const meses = Array.from(new Set(historialReservasCache.map((r) => r.fecha.slice(0, 7)))).sort().reverse();
    const valorPrevio = selectMes.value || historialMesSeleccionado;
    selectMes.innerHTML = '<option value="todos">Todos los meses</option>' +
      meses.map((m) => `<option value="${m}">${nombreMes(m)}</option>`).join("");
    selectMes.value = (valorPrevio === "todos" || meses.includes(valorPrevio)) ? valorPrevio : "todos";
    historialMesSeleccionado = selectMes.value;

    renderHistorial();
  }, (err) => mostrarErrorConsulta(wrap, err));
}

document.getElementById("historial-mes").addEventListener("change", (e) => {
  historialMesSeleccionado = e.target.value;
  renderHistorial();
});

function renderHistorial() {
  const wrap = document.getElementById("lista-historial");
  const reservas = historialMesSeleccionado === "todos"
    ? historialReservasCache
    : historialReservasCache.filter((r) => r.fecha.slice(0, 7) === historialMesSeleccionado);

  // Lista de TODAS las sesiones cargadas (sin el filtro de mes), para el
  // selector "Mover a otra clase" de cada reserva -- tiene que poder unir
  // una clase a una sesión de otro mes, no solo del que se está viendo.
  historialSesionesCache = agruparPorSesion(historialReservasCache).map((g) => ({
    clave: claveSesion(g[0]),
    pistaId: g[0].pistaId, pistaNombre: g[0].pistaNombre,
    fecha: g[0].fecha, hora: g[0].hora,
    tipoClase: g[0].tipoClase, modalidad: g[0].modalidad,
    n: g.length
  }));

  wrap.innerHTML = "";
  if (historialReservasCache.length === 0) {
    wrap.innerHTML = '<p class="empty-state">Aún no tenés clases cargadas.</p>';
    return;
  }
  if (reservas.length === 0) {
    wrap.innerHTML = '<p class="empty-state">No hay clases ese mes.</p>';
    return;
  }
  // La consulta trae fecha desc, así que las clases de una clase semanal fija
  // generadas para 3-4 semanas adelante quedaban arriba de todo, tapando la
  // última clase realmente dictada. Separar deja lo ya dictado primero
  // (más reciente primero) y lo que falta, aparte y pintado distinto.
  const grupos = agruparPorSesion(reservas);
  const pasadas = grupos.filter((g) => fechaYaPaso(g[0].fecha, g[0].hora));
  const futuras = grupos.filter((g) => !fechaYaPaso(g[0].fecha, g[0].hora))
    .sort((a, b) => a[0].fecha.localeCompare(b[0].fecha) || a[0].hora.localeCompare(b[0].hora));

  pasadas.forEach((grupo) => wrap.appendChild(
    grupo.length > 1 ? construirTarjetaHistorialGrupal(grupo) : construirTarjetaHistorial(grupo[0])
  ));

  if (futuras.length) {
    const divisor = document.createElement("h3");
    divisor.textContent = `② Por dar — aún no suceden (${futuras.length})`;
    divisor.style.cssText = "margin-top:22px; padding-top:14px; border-top:2px solid var(--border);";
    wrap.appendChild(divisor);
    futuras.forEach((grupo) => wrap.appendChild(
      grupo.length > 1 ? construirTarjetaHistorialGrupal(grupo) : construirTarjetaHistorial(grupo[0])
    ));
  }
}

let historialSesionesCache = [];
// Etiqueta de en qué parte del ciclo está una clase (individual o de una sesión).
function badgeCiclo(esFutura, cerrada, noAsistio) {
  if (noAsistio && !esFutura) return '<span class="badge badge-rechazada" title="No se cuenta ni se cobra">④ No asistió</span>';
  if (esFutura) return '<span class="badge badge-pendiente">② Por dar</span>';
  return cerrada
    ? '<span class="badge badge-confirmada">④ Cerrada</span>'
    : '<span class="badge badge-rechazada">③ Por cerrar</span>';
}

function claveSesion(r) { return `${r.pistaId}|${r.fecha}|${r.hora}`; }

// Fecha y hora editables de una reserva (para mover una clase de día u hora
// sin borrarla y volver a registrarla). Mueve solo a ese alumno.
function camposFechaHoraHtml(r) {
  const horas = HORAS_RESERVA.includes(r.hora) ? HORAS_RESERVA : [...HORAS_RESERVA, r.hora].sort();
  return `
        <div class="field">
          <label>Fecha</label>
          <input type="date" data-campo="fecha" value="${escapeHtml(r.fecha || "")}">
        </div>
        <div class="field">
          <label>Hora</label>
          <select data-campo="hora">${horas.map((h) => `<option ${h === r.hora ? "selected" : ""}>${h}</option>`).join("")}</select>
        </div>
        <p class="field-hint field-full" style="margin-top:-4px;">Para pasar esta clase a otro día u hora. Mueve solo a ${escapeHtml(r.alumnoNombre || "este alumno")}: si la clase tiene más alumnos, movelos uno por uno.</p>`;
}

// Devuelve { fecha, hora, cambio } o null si falta la fecha.
function leerFechaHora(form, r) {
  const fecha = form.querySelector('[data-campo="fecha"]').value;
  const hora = form.querySelector('[data-campo="hora"]').value;
  if (!fecha) return null;
  return { fecha, hora, cambio: fecha !== r.fecha || hora !== r.hora };
}

// Avisos antes de mover: el video de Beelup queda atado a la hora original y
// un Grupo fijo futuro se vuelve a generar en su fecha de siempre.
function confirmarMovimientoDeClase(r) {
  if (r.videoUrl && !confirm("Esta clase ya tiene un video de Beelup de su fecha y hora originales. Si la mueves, ese video no corresponde a la nueva hora. ¿Mover igual?")) return false;
  if (r.grupoId && !fechaYaPaso(r.fecha, r.hora) && !confirm("Esta clase viene de una clase semanal fija: el sistema puede volver a crearla en su fecha original. ¿Mover igual?")) return false;
  return true;
}

// Select con las otras sesiones existentes (excluye la propia), para
// "mover" una reserva y que se agrupe con otra clase ya registrada.
function opcionesMoverSesion(claveActual) {
  const otras = historialSesionesCache.filter((s) => s.clave !== claveActual);
  if (!otras.length) return "";
  return `<option value="">— Elegir sesión —</option>` + otras.map((s) =>
    `<option value="${s.clave}">${formatearFecha(s.fecha)} · ${s.hora} hrs · ${escapeHtml(s.pistaNombre)} (${s.n} alumno${s.n > 1 ? "s" : ""})</option>`
  ).join("");
}

// Botón "+ Agregar alumno a esta clase": crea una reserva nueva con el
// mismo pista/fecha/hora/tipoClase que la sesión base, sin reescribirlos.
function construirFormAgregarAlumno(base) {
  const wrap = document.createElement("div");
  wrap.style.cssText = "margin-top:12px; padding-top:12px; border-top:1px solid var(--border);";
  wrap.innerHTML = `
    <button class="btn btn-outline btn-small" type="button" data-toggle-agregar>+ Agregar alumno a esta clase</button>
    <div class="form-grid" data-agregar-form hidden style="margin-top:8px;">
      <div class="field">
        <label>Alumno</label>
        <select data-campo="alumnoId">${alumnosCache.map((a) => `<option value="${a.id}">${escapeHtml(a.nombre)}</option>`).join("")}</select>
      </div>
      <div class="field">
        <label>Monto cobrado (S/)</label>
        <input type="number" min="0" step="1" data-campo="monto" value="${PRECIOS_CLASE_SUELTA["Grupal (2-4 personas)"]}">
      </div>
      <button class="btn btn-primary btn-small" type="button" data-guardar-agregar>Agregar</button>
    </div>
    <p class="form-msg"></p>`;
  const form = wrap.querySelector("[data-agregar-form]");
  const msg = wrap.querySelector(".form-msg");
  wrap.querySelector("[data-toggle-agregar]").addEventListener("click", () => { form.hidden = !form.hidden; });
  wrap.querySelector("[data-guardar-agregar]").addEventListener("click", async () => {
    const alumnoId = form.querySelector('[data-campo="alumnoId"]').value;
    const alumno = alumnosCache.find((a) => a.id === alumnoId);
    const montoCobrado = Number(form.querySelector('[data-campo="monto"]').value) || 0;
    if (!alumno) { msg.textContent = "Elegí un alumno."; msg.className = "form-msg error"; return; }
    try {
      // Avisa antes de sumar: quién está en la clase y de cuántos queda.
      const delDia = await getDocs(query(
        collection(db, "reservas"),
        where("profesorId", "==", currentUid), where("fecha", "==", base.fecha), where("estado", "==", "confirmada")
      ));
      const { misma } = revisarAgenda(delDia.docs.map((d) => ({ id: d.id, ...d.data() })), { fecha: base.fecha, hora: base.hora, duracionMin: base.duracionMin ?? 60, pistaId: base.pistaId });
      if (misma.some((r) => r.alumnoId === alumno.id)) { msg.textContent = `${alumno.nombre} ya está en esta clase.`; msg.className = "form-msg error"; return; }
      const total = misma.length + 1;
      const clase = misma.length ? describirMisma(misma) : `la clase del ${formatearFecha(base.fecha)} a las ${base.hora}`;
      if (!confirm(`Vas a sumar a ${alumno.nombre} a ${clase}.\nLa clase quedará de ${total} alumno${total === 1 ? "" : "s"}${total > CUPO_GRUPO ? ` (⚠ más de ${CUPO_GRUPO})` : ""}.\n\n¿Continuar?`)) return;
      const numeroClase = Number.isInteger(base.claseNum)
        ? { claseNum: base.claseNum, claseCodigo: base.claseCodigo || formatoCodigo(base.claseNum) }
        : await numeroParaSesion({ profesorId: currentUid, pistaId: base.pistaId, fecha: base.fecha, hora: base.hora });
      await addDoc(collection(db, "reservas"), {
        ...numeroClase,
        alumnoId: alumno.id, alumnoNombre: alumno.nombre, alumnoTelefono: alumno.telefono || "",
        profesorId: currentUid, profesorNombre: currentPerfil.nombre,
        tipoClase: base.tipoClase, pistaId: base.pistaId, pistaNombre: base.pistaNombre,
        fecha: base.fecha, hora: base.hora, estado: "confirmada",
        modalidad: "Grupal (2-4 personas)", montoCobrado,
        // Misma sesión (pista/fecha/hora) que `base` -- hereda su cancha/duración
        // en vez de volver a preguntarlas.
        duracionMin: base.duracionMin ?? 60,
        ...(base.canchaBeelup !== undefined ? { canchaBeelup: base.canchaBeelup } : {}),
        creadoEn: serverTimestamp()
      });
      msg.textContent = `${alumno.nombre} agregado a esta clase.`;
      msg.className = "form-msg ok";
    } catch (err) {
      msg.textContent = "No se pudo agregar: " + err.message;
      msg.className = "form-msg error";
    }
  });
  return wrap;
}

// Borra una clase del historial. Si estaba descontada de un paquete
// (paqueteId), le devuelve la clase al paquete para que no se le pierda.
async function borrarReservaHistorial(r, msg) {
  if (!confirm(`¿Borrar esta clase de ${r.alumnoNombre}?${r.paqueteId ? " Se le devolverá la clase a su paquete." : ""}`)) return;
  try {
    if (r.paqueteId) {
      const paqueteSnap = await getDoc(doc(db, "paquetes", r.paqueteId));
      if (paqueteSnap.exists()) {
        const clasesUsadas = paqueteSnap.data().clasesUsadas || 0;
        await updateDoc(doc(db, "paquetes", r.paqueteId), { clasesUsadas: Math.max(0, clasesUsadas - 1) });
      }
    }
    await deleteDoc(doc(db, "reservas", r.id));
    if (msg) { msg.textContent = "Clase borrada."; msg.className = "form-msg ok"; }
  } catch (err) {
    if (msg) { msg.textContent = "No se pudo borrar: " + err.message; msg.className = "form-msg error"; }
  }
}

// Opciones de paquete del alumno de esta reserva, para el select de
// "Vincular a paquete" del historial.
function opcionesPaquetesAlumno(alumnoId, paqueteIdActual) {
  const paquetes = paquetesCache.filter((p) => p.alumnoId === alumnoId);
  const suelta = `<option value="" ${!paqueteIdActual ? "selected" : ""}>— Clase suelta (sin paquete) —</option>`;
  if (!paquetes.length) return suelta;
  return suelta + paquetes.map((p) =>
    `<option value="${p.id}" ${p.id === paqueteIdActual ? "selected" : ""}>${escapeHtml(p.tipo)} (${p.clasesUsadas}/${p.clasesTotales} usadas)</option>`
  ).join("");
}

// Vincula/desvincula esta reserva de un paquete, ajustando clasesUsadas del
// paquete anterior y del nuevo para que el contador quede correcto.
async function vincularReservaAPaquete(r, paqueteIdNuevo, msg) {
  if ((r.paqueteId || "") === (paqueteIdNuevo || "")) {
    if (msg) { msg.textContent = "Ya estaba así."; msg.className = "form-msg ok"; }
    return;
  }
  try {
    if (r.paqueteId) {
      const anteriorSnap = await getDoc(doc(db, "paquetes", r.paqueteId));
      if (anteriorSnap.exists()) {
        const usadas = anteriorSnap.data().clasesUsadas || 0;
        await updateDoc(doc(db, "paquetes", r.paqueteId), { clasesUsadas: Math.max(0, usadas - 1) });
      }
    }
    if (paqueteIdNuevo) {
      const nuevoSnap = await getDoc(doc(db, "paquetes", paqueteIdNuevo));
      if (nuevoSnap.exists()) {
        const p = nuevoSnap.data();
        await updateDoc(doc(db, "paquetes", paqueteIdNuevo), { clasesUsadas: Math.min(p.clasesTotales, (p.clasesUsadas || 0) + 1) });
      }
      // Ya se cobró dentro del monto del paquete -- un cobro aparte en esta
      // clase sería cobrarle dos veces por lo mismo.
      await updateDoc(doc(db, "reservas", r.id), { paqueteId: paqueteIdNuevo, montoCobrado: null });
    } else {
      await updateDoc(doc(db, "reservas", r.id), { paqueteId: null });
    }
    if (msg) { msg.textContent = "Vinculado."; msg.className = "form-msg ok"; }
  } catch (err) {
    if (msg) { msg.textContent = "No se pudo vincular: " + err.message; msg.className = "form-msg error"; }
  }
}

function construirTarjetaHistorial(r) {
  const card = document.createElement("div");
  const esFutura = !fechaYaPaso(r.fecha, r.hora);
  card.className = "request-card";
  if (esFutura) card.style.cssText = "background:var(--card-futura-bg, #fff8e6); border:1px solid var(--card-futura-border, #e6c766);";
  const estadoLabel = { confirmada: "confirmada", cancelada: "cancelada", rechazada: "rechazada", pendiente: "pendiente" }[r.estado] || r.estado;
  card.innerHTML = `
    <div class="request-info" style="flex:1 1 100%;">
      <p class="request-title">${badgeNumero(r)}${r.tipoClase ? r.tipoClase + " — " : ""}${escapeHtml(r.alumnoNombre)} ${badgeCiclo(esFutura, !!r.registrada, r.asistio === false)}</p>
      <p>${r.pistaNombre || ""} · ${formatearFecha(r.fecha)} · ${r.hora} hrs
        ${r.modalidad ? "· " + r.modalidad : ""}
        ${typeof r.montoCobrado === "number" ? `· cobrado S/ ${r.montoCobrado}` : ""}
        ${typeof costoCanchaDe(r) === "number" ? `· pista S/ ${costoCanchaDe(r).toFixed(2)}` : ""}
      </p>
      ${!esFutura ? `<p>${videoClaseHtml(r)}</p>` : ""}
      <div class="form-grid" data-editar-form hidden style="margin-top:8px;">
        <div class="field">
          <label>Modalidad</label>
          <select data-campo="modalidad">
            <option value="Particular" ${r.modalidad === "Particular" ? "selected" : ""}>Particular</option>
            <option value="Grupal (2-4 personas)" ${r.modalidad === "Grupal (2-4 personas)" ? "selected" : ""}>Grupal (2-4 personas)</option>
            <option value="Dúo (2 personas)" ${r.modalidad === "Dúo (2 personas)" ? "selected" : ""}>Dúo (2 personas)</option>
            ${r.modalidad === "Grupal (3-4 personas)" ? `<option value="${r.modalidad}" selected>${r.modalidad} (anterior)</option>` : ""}
          </select>
        </div>
        <div class="field">
          <label>Monto cobrado (S/)</label>
          <input type="number" min="0" step="1" data-campo="montoCobrado" value="${typeof r.montoCobrado === "number" ? r.montoCobrado : ""}" ${r.paqueteId ? "disabled" : ""}>
          ${r.paqueteId ? '<p class="field-hint">Ya está cobrada dentro del paquete — desvinculala abajo si querés cargarle un cobro aparte.</p>' : ""}
        </div>
        <div class="field">
          <label>Costo de pista de ESTA clase (S/)</label>
          <input type="number" min="0" step="0.01" data-campo="costoCanchaPagado" value="${typeof costoCanchaDe(r) === "number" ? costoCanchaDe(r).toFixed(2) : ""}">
          <p class="field-hint">Si fue grupal, poné aquí la parte que le toca a este alumno (el total de la pista dividido entre todos), no el total de la sesión.</p>
        </div>
        <div class="field">
          <label>Estado</label>
          <select data-campo="estado">
            <option value="confirmada" ${r.estado === "confirmada" ? "selected" : ""}>Confirmada</option>
            <option value="cancelada" ${r.estado === "cancelada" ? "selected" : ""}>Cancelada</option>
          </select>
        </div>
        ${camposFechaHoraHtml(r)}
        ${esPistaBeelup(r.pistaNombre) ? `
        <div class="field">
          <label>Pista (video Beelup)</label>
          <select data-campo="canchaBeelup">${CANCHAS_BEELUP.map((c) => `<option value="${c}" ${c === (r.canchaBeelup || "2") ? "selected" : ""}>${c}</option>`).join("")}</select>
        </div>` : ""}
        <div class="field">
          <label>Duración (min)</label>
          <select data-campo="duracionMin">${DURACIONES_CLASE.map((d) => `<option value="${d}" ${d === (r.duracionMin ?? 60) ? "selected" : ""}>${d}</option>`).join("")}</select>
        </div>
        <button class="btn btn-primary btn-small" type="button" data-guardar-historial>Guardar</button>
        ${!esFutura ? `
        <div class="field field-full" style="margin-top:10px; padding-top:10px; border-top:1px solid var(--border);">
          <label>Feedback de la clase</label>
          <label class="avail-slot" style="display:inline-flex; margin:6px 0;">
            <input type="checkbox" data-campo="asistio" ${r.asistio === false ? "" : "checked"}> Asistió a la clase
          </label>
          <div class="form-grid" style="margin-top:0;">
            <div class="field">
              <label>Nivel trabajado</label>
              <select data-campo="nivel">${NIVELES.map((n) => `<option ${n === r.feedback?.nivelTrabajado ? "selected" : ""}>${n}</option>`).join("")}</select>
            </div>
            <div class="field">
              <label>Próximo objetivo / a mejorar</label>
              <input type="text" data-campo="objetivo" value="${escapeHtml(r.feedback?.siguienteObjetivo || "")}" list="dl-sugerencias-mejora">
            </div>
            <div class="field field-full">
              <label>Comentario de la sesión</label>
              <input type="text" data-campo="comentario" value="${escapeHtml(r.feedback?.comentario || "")}">
            </div>
            <div class="field field-full">
              <label>Link de fotos/videos (opcional)</label>
              <input type="url" data-campo="materialUrl" value="${escapeHtml(r.feedback?.materialUrl || "")}">
            </div>
            <div class="field field-full">
              <label>¿Qué trabajaron?</label>
              <div data-temas-wrap>${chipsTemasConSeleccion(r.feedback?.temas || [])}</div>
            </div>
          </div>
          <button class="btn btn-primary btn-small" type="button" data-guardar-feedback style="margin-top:8px;">Cerrar clase</button>
          <p class="field-hint">${r.registrada ? "Esta clase ya estaba cerrada — esto corrige lo que quedó cargado." : "Esta clase todavía no estaba cerrada: al guardar queda cerrada."}</p>
        </div>` : ""}
        <div class="field field-full" style="margin-top:10px; padding-top:10px; border-top:1px solid var(--border);">
          <label>Unir esta clase a otra clase ya cargada</label>
          <select data-mover-sesion>${opcionesMoverSesion(claveSesion(r))}</select>
          <p class="field-hint">Le cambia la pista/fecha/hora/tipo de clase a esta reserva para que quede agrupada con la que elijas.</p>
        </div>
        <button class="btn btn-outline btn-small" type="button" data-guardar-mover>Unir</button>
        <div class="field field-full" style="margin-top:10px; padding-top:10px; border-top:1px solid var(--border);">
          <label>Vincular a un paquete de ${escapeHtml(r.alumnoNombre)}</label>
          <select data-vincular-paquete>${opcionesPaquetesAlumno(r.alumnoId, r.paqueteId)}</select>
          <p class="field-hint">Si esta clase se pagó dentro de un paquete, vincúlala acá para que no se cuente aparte como clase suelta.</p>
        </div>
        <button class="btn btn-outline btn-small" type="button" data-guardar-vincular>Vincular</button>
      </div>
      <p class="form-msg"></p>
    </div>
    <div class="request-actions">
      <span class="badge ${r.estado === "confirmada" ? "badge-confirmada" : "badge-pendiente"}">${estadoLabel}</span>
      <button class="btn btn-outline btn-small" type="button" data-toggle-editar-historial>Editar</button>
      <button class="btn btn-outline btn-small" type="button" data-borrar-historial>Borrar</button>
    </div>`;

  const form = card.querySelector("[data-editar-form]");
  wireChipsTemas(form);
  card.querySelector("[data-toggle-editar-historial]").addEventListener("click", () => {
    form.hidden = !form.hidden;
  });
  const msg = card.querySelector(".form-msg");
  card.querySelector("[data-borrar-historial]").addEventListener("click", () => borrarReservaHistorial(r, msg));
  card.querySelector("[data-guardar-vincular]").addEventListener("click", () => {
    const paqueteId = form.querySelector("[data-vincular-paquete]").value;
    vincularReservaAPaquete(r, paqueteId || null, msg);
  });
  card.querySelector("[data-guardar-feedback]")?.addEventListener("click", async () => {
    const asistio = form.querySelector('[data-campo="asistio"]').checked;
    const nivelTrabajado = form.querySelector('[data-campo="nivel"]').value;
    const siguienteObjetivo = form.querySelector('[data-campo="objetivo"]').value.trim();
    const comentario = form.querySelector('[data-campo="comentario"]').value.trim();
    const materialUrl = form.querySelector('[data-campo="materialUrl"]').value.trim();
    const temas = temasSeleccionados(form);
    const feedback = { nivelTrabajado, comentario, siguienteObjetivo, temas, materialUrl };
    try {
      await guardarAsistencia(r, asistio, feedback);
      msg.textContent = "Feedback actualizado.";
      msg.className = "form-msg ok";
    } catch (err) {
      msg.textContent = "No se pudo guardar el feedback: " + err.message;
      msg.className = "form-msg error";
    }
  });
  card.querySelector("[data-guardar-historial]").addEventListener("click", async () => {
    const modalidad = form.querySelector('[data-campo="modalidad"]').value;
    const montoCobrado = r.paqueteId ? null : (Number(form.querySelector('[data-campo="montoCobrado"]').value) || 0);
    const costoCanchaRaw = form.querySelector('[data-campo="costoCanchaPagado"]').value;
    const estado = form.querySelector('[data-campo="estado"]').value;
    const duracionMin = Number(form.querySelector('[data-campo="duracionMin"]').value) || 60;
    const campoCancha = form.querySelector('[data-campo="canchaBeelup"]');
    const fh = leerFechaHora(form, r);
    if (!fh) { msg.textContent = "Elegí la fecha de la clase."; msg.className = "form-msg error"; return; }
    if (fh.cambio && !confirmarMovimientoDeClase(r)) return;
    try {
      const cambios = {
        modalidad,
        montoCobrado,
        costoCanchaPagado: null, // el costo ya no vive en la reserva (ver guardarCostoCancha)
        estado,
        duracionMin
      };
      await guardarCostoCancha(r.id, costoCanchaRaw === "" ? null : Number(costoCanchaRaw));
      if (fh.cambio) { cambios.fecha = fh.fecha; cambios.hora = fh.hora; }
      if (campoCancha) cambios.canchaBeelup = campoCancha.value;
      await updateDoc(doc(db, "reservas", r.id), cambios);
      if (estado === "cancelada" && r.estado !== "cancelada") await devolverClaseAlPaquete(r);
      msg.textContent = "Actualizado.";
      msg.className = "form-msg ok";
    } catch (err) {
      msg.textContent = "No se pudo guardar: " + err.message;
      msg.className = "form-msg error";
    }
  });
  card.querySelector("[data-guardar-mover]").addEventListener("click", async () => {
    const clave = form.querySelector("[data-mover-sesion]").value;
    const destino = historialSesionesCache.find((s) => s.clave === clave);
    if (!destino) { msg.textContent = "Elegí a qué sesión unirla."; msg.className = "form-msg error"; return; }
    try {
      await updateDoc(doc(db, "reservas", r.id), {
        pistaId: destino.pistaId, pistaNombre: destino.pistaNombre,
        fecha: destino.fecha, hora: destino.hora, tipoClase: destino.tipoClase
      });
      msg.textContent = "Unida a esa sesión.";
      msg.className = "form-msg ok";
    } catch (err) {
      msg.textContent = "No se pudo unir: " + err.message;
      msg.className = "form-msg error";
    }
  });
  card.querySelector(".request-info").appendChild(construirFormAgregarAlumno(r));
  card.querySelector(".request-info p:nth-of-type(2)")?.insertAdjacentElement("afterend", construirEditorDeClase([r]));

  return card;
}

// "Editar datos de la clase": cambia sede/pista, fecha, hora y modalidad de TODA la sesión de una vez
// (a todos los alumnos que comparten la tarjeta), en vez de ir alumno por alumno.
function construirEditorDeClase(grupo) {
  const base = grupo[0];
  const horas = HORAS_RESERVA.includes(base.hora) ? HORAS_RESERVA : [...HORAS_RESERVA, base.hora].sort();
  const pistaActual = pistasCache.find((x) => x.id === base.pistaId);
  const MODALIDADES = ["Particular", "Grupal (2-4 personas)", "Dúo (2 personas)"];
  const modalidades = base.modalidad && !MODALIDADES.includes(base.modalidad) ? [...MODALIDADES, base.modalidad] : MODALIDADES;
  const wrap = document.createElement("div");
  wrap.style.cssText = "margin:8px 0;";
  wrap.innerHTML = `
    <button class="btn btn-outline btn-small" type="button" data-toggle-editar-clase>Editar datos de la clase</button>
    <div class="form-grid" data-editar-clase-form hidden style="margin-top:8px;">
      <div class="field field-full">
        <label>Sede / pista</label>
        <select data-ec="pistaId">
          ${pistaActual ? "" : `<option value="">${escapeHtml(base.pistaNombre || "— Elegir pista —")} (actual)</option>`}
          ${pistasCache.map((x) => `<option value="${x.id}" ${x.id === base.pistaId ? "selected" : ""}>${escapeHtml(x.nombre)} — ${escapeHtml(x.distrito || "")}</option>`).join("")}
        </select>
      </div>
      <div class="field"><label>Fecha</label><input type="date" data-ec="fecha" value="${escapeHtml(base.fecha || "")}"></div>
      <div class="field"><label>Hora</label><select data-ec="hora">${horas.map((h) => `<option ${h === base.hora ? "selected" : ""}>${h}</option>`).join("")}</select></div>
      <div class="field"><label>Modalidad</label><select data-ec="modalidad">${modalidades.map((m) => `<option value="${escapeHtml(m)}" ${m === base.modalidad ? "selected" : ""}>${escapeHtml(m)}</option>`).join("")}</select></div>
      <button class="btn btn-primary btn-small" type="button" data-guardar-editar-clase>Guardar para ${grupo.length === 1 ? "esta clase" : "los " + grupo.length + " alumnos"}</button>
      <p class="field-hint field-full">Cambia sede/pista, fecha, hora y modalidad de ${grupo.length === 1 ? "esta clase" : "toda la sesión"}. Cobros, costos y feedback de cada alumno no se tocan.</p>
    </div>
    <p class="form-msg" data-msg-editar-clase></p>`;
  const form = wrap.querySelector("[data-editar-clase-form]");
  const msg = wrap.querySelector("[data-msg-editar-clase]");
  wrap.querySelector("[data-toggle-editar-clase]").addEventListener("click", () => { form.hidden = !form.hidden; });
  wrap.querySelector("[data-guardar-editar-clase]").addEventListener("click", async () => {
    const q = (k) => form.querySelector(`[data-ec="${k}"]`).value;
    const fecha = q("fecha"), hora = q("hora"), modalidad = q("modalidad"), pistaId = q("pistaId");
    if (!fecha) { msg.textContent = "Elegí la fecha de la clase."; msg.className = "form-msg error"; return; }
    const cambios = {};
    if (fecha !== base.fecha) cambios.fecha = fecha;
    if (hora !== base.hora) cambios.hora = hora;
    if (modalidad !== base.modalidad) cambios.modalidad = modalidad;
    if (pistaId && pistaId !== base.pistaId) {
      const nueva = pistasCache.find((x) => x.id === pistaId);
      if (!nueva) { msg.textContent = "No encontré esa pista."; msg.className = "form-msg error"; return; }
      cambios.pistaId = nueva.id;
      cambios.pistaNombre = `${nueva.nombre} — ${nueva.distrito}`;
      cambios.canchaBeelup = esPistaBeelup(cambios.pistaNombre) ? (base.canchaBeelup || "2") : null;
    }
    if (!Object.keys(cambios).length) { msg.textContent = "No cambiaste nada."; msg.className = "form-msg"; return; }
    if ((cambios.fecha || cambios.hora) && !confirmarMovimientoDeClase(base)) return;
    try {
      await Promise.all(grupo.map((r) => updateDoc(doc(db, "reservas", r.id), cambios)));
      msg.textContent = "Clase actualizada.";
      msg.className = "form-msg ok";
    } catch (err) {
      msg.textContent = "No se pudo guardar: " + err.message;
      msg.className = "form-msg error";
    }
  });
  return wrap;
}

// Misma sesión grupal en el historial -- cada alumno mantiene su propio
// monto/costo de cancha/estado editable (puede diferir si alguno pagó
// distinto o se le canceló solo a él), pero comparten la tarjeta.
function construirTarjetaHistorialGrupal(grupo) {
  const base = grupo[0];
  const esFutura = !fechaYaPaso(base.fecha, base.hora);
  const card = document.createElement("div");
  card.className = "request-card";
  if (esFutura) card.style.cssText = "background:var(--card-futura-bg, #fff8e6); border:1px solid var(--card-futura-border, #e6c766);";
  const estadoLabel = (r) => ({ confirmada: "confirmada", cancelada: "cancelada", rechazada: "rechazada", pendiente: "pendiente" }[r.estado] || r.estado);
  card.innerHTML = `
    <div class="request-info" style="flex:1 1 100%;">
      <p class="request-title">${badgeNumero(base)}${base.tipoClase ? base.tipoClase + " — " : ""}Grupal (${grupo.length} alumnos) ${badgeCiclo(esFutura, grupo.every((x) => x.registrada))}</p>
      <p>${base.pistaNombre || ""} · ${formatearFecha(base.fecha)} · ${base.hora} hrs ${base.modalidad ? "· " + base.modalidad : ""}</p>
      ${!esFutura ? `<p>${videoClaseHtml(base)}</p>` : ""}
      <div class="form-grid" style="margin-top:8px;">
        <div class="field">
          <label>Costo total de esta sesión (pista + otros, S/)</label>
          <input type="number" min="0" step="0.01" data-campo="costoSesionTotal" placeholder="Ej: pista, pelotas...">
        </div>
        <button class="btn btn-outline btn-small" type="button" data-dividir-costo-sesion>Dividir entre los ${grupo.length} alumnos</button>
        <p class="field-hint">Poné el costo total de la sesión (pista + lo que gastaste) y lo reparte por igual entre los ${grupo.length} alumnos de esta clase — reemplaza lo que tenía cargado cada uno.</p>
      </div>
      <div class="form-grid" style="margin-top:8px;">
        ${esPistaBeelup(base.pistaNombre) ? `
        <div class="field">
          <label>Pista (video Beelup) de esta sesión</label>
          <select data-campo-sesion="canchaBeelup">${CANCHAS_BEELUP.map((c) => `<option value="${c}" ${c === (base.canchaBeelup || "2") ? "selected" : ""}>${c}</option>`).join("")}</select>
        </div>` : ""}
        <div class="field">
          <label>Duración (min) de esta sesión</label>
          <select data-campo-sesion="duracionMin">${DURACIONES_CLASE.map((d) => `<option value="${d}" ${d === (base.duracionMin ?? 60) ? "selected" : ""}>${d}</option>`).join("")}</select>
        </div>
        <button class="btn btn-outline btn-small" type="button" data-guardar-cancha-sesion>Guardar para toda la sesión</button>
      </div>
      <p class="form-msg" data-msg-cancha-sesion></p>
      <p class="form-msg" data-msg-dividir-costo></p>
      ${grupo.map((r) => `
        <div style="border-top:1px solid var(--border); padding-top:10px; margin-top:10px;" data-fila="${r.id}">
          <p>
            <strong>${escapeHtml(r.alumnoNombre)}</strong>
            ${typeof r.montoCobrado === "number" ? ` · cobrado S/ ${r.montoCobrado}` : ""}
            ${typeof costoCanchaDe(r) === "number" ? ` · pista S/ ${costoCanchaDe(r).toFixed(2)}` : ""}
            <span class="badge ${r.estado === "confirmada" ? "badge-confirmada" : "badge-pendiente"}">${estadoLabel(r)}</span>${r.asistio === false ? ' <span class="badge badge-rechazada" title="No se cuenta ni se cobra">no asistió</span>' : ""}
          </p>
          <button class="btn btn-outline btn-small" type="button" data-toggle-editar>Editar</button>
          <button class="btn btn-outline btn-small" type="button" data-borrar-fila>Borrar</button>
          <div class="form-grid" data-editar-form hidden style="margin-top:8px;">
            <div class="field">
              <label>Modalidad</label>
              <select data-campo="modalidad">
                <option value="Particular" ${r.modalidad === "Particular" ? "selected" : ""}>Particular</option>
                <option value="Grupal (2-4 personas)" ${r.modalidad === "Grupal (2-4 personas)" ? "selected" : ""}>Grupal (2-4 personas)</option>
                <option value="Dúo (2 personas)" ${r.modalidad === "Dúo (2 personas)" ? "selected" : ""}>Dúo (2 personas)</option>
            ${r.modalidad === "Grupal (3-4 personas)" ? `<option value="${r.modalidad}" selected>${r.modalidad} (anterior)</option>` : ""}
              </select>
            </div>
            <div class="field">
              <label>Monto cobrado (S/)</label>
              <input type="number" min="0" step="1" data-campo="montoCobrado" value="${typeof r.montoCobrado === "number" ? r.montoCobrado : ""}" ${r.paqueteId ? "disabled" : ""}>
              ${r.paqueteId ? '<p class="field-hint">Ya está cobrada dentro del paquete — desvinculala abajo si querés cargarle un cobro aparte.</p>' : ""}
            </div>
            <div class="field">
              <label>Costo de pista de ESTE alumno (S/)</label>
              <input type="number" min="0" step="0.01" data-campo="costoCanchaPagado" value="${typeof costoCanchaDe(r) === "number" ? costoCanchaDe(r).toFixed(2) : ""}">
              <p class="field-hint">La parte que le toca a él (el total de la pista dividido entre todos).</p>
            </div>
            <div class="field">
              <label>Estado</label>
              <select data-campo="estado">
                <option value="confirmada" ${r.estado === "confirmada" ? "selected" : ""}>Confirmada</option>
                <option value="cancelada" ${r.estado === "cancelada" ? "selected" : ""}>Cancelada</option>
              </select>
            </div>
            ${camposFechaHoraHtml(r)}
            <button class="btn btn-primary btn-small" type="button" data-guardar>Guardar</button>
            ${!esFutura ? `
            <div class="field field-full" style="margin-top:10px; padding-top:10px; border-top:1px solid var(--border);">
              <label>Feedback de ${escapeHtml(r.alumnoNombre)}</label>
              <label class="avail-slot" style="display:inline-flex; margin:6px 0;">
                <input type="checkbox" data-campo="asistio" ${r.asistio === false ? "" : "checked"}> Asistió a la clase
              </label>
              <div class="form-grid" style="margin-top:0;">
                <div class="field">
                  <label>Nivel trabajado</label>
                  <select data-campo="nivel">${NIVELES.map((n) => `<option ${n === r.feedback?.nivelTrabajado ? "selected" : ""}>${n}</option>`).join("")}</select>
                </div>
                <div class="field">
                  <label>Próximo objetivo / a mejorar</label>
                  <input type="text" data-campo="objetivo" value="${escapeHtml(r.feedback?.siguienteObjetivo || "")}" list="dl-sugerencias-mejora">
                </div>
                <div class="field field-full">
                  <label>Comentario de la sesión</label>
                  <input type="text" data-campo="comentario" value="${escapeHtml(r.feedback?.comentario || "")}">
                </div>
                <div class="field field-full">
                  <label>Link de fotos/videos (opcional)</label>
                  <input type="url" data-campo="materialUrl" value="${escapeHtml(r.feedback?.materialUrl || "")}">
                </div>
                <div class="field field-full">
                  <label>¿Qué trabajaron?</label>
                  <div data-temas-wrap>${chipsTemasConSeleccion(r.feedback?.temas || [])}</div>
                </div>
              </div>
              <button class="btn btn-primary btn-small" type="button" data-guardar-feedback style="margin-top:8px;">Cerrar clase</button>
            </div>` : ""}
            <div class="field field-full" style="margin-top:10px; padding-top:10px; border-top:1px solid var(--border);">
              <label>Sacar a ${escapeHtml(r.alumnoNombre)} de esta clase y unir su reserva a otra clase ya cargada</label>
              <select data-mover-sesion>${opcionesMoverSesion(claveSesion(r))}</select>
              <p class="field-hint">Es para corregir una clase que quedó mal cargada (pista/fecha/hora equivocada) — las opciones son otras clases que ya cargaste, no tus Grupos fijos. Para cambiarla de Grupo fijo (su clase semanal), hacelo en "Alumnos y pagos" → "Tus alumnos" → Editar.</p>
            </div>
            <button class="btn btn-outline btn-small" type="button" data-guardar-mover>Unir</button>
            <div class="field field-full" style="margin-top:10px; padding-top:10px; border-top:1px solid var(--border);">
              <label>Vincular a un paquete de ${escapeHtml(r.alumnoNombre)}</label>
              <select data-vincular-paquete>${opcionesPaquetesAlumno(r.alumnoId, r.paqueteId)}</select>
              <p class="field-hint">Si esta clase se pagó dentro de un paquete, vincúlala acá para que no se cuente aparte como clase suelta.</p>
            </div>
            <button class="btn btn-outline btn-small" type="button" data-guardar-vincular>Vincular</button>
          </div>
          <p class="form-msg"></p>
        </div>`).join("")}
    </div>`;

  grupo.forEach((r) => {
    const fila = card.querySelector(`[data-fila="${r.id}"]`);
    const form = fila.querySelector("[data-editar-form]");
    wireChipsTemas(form);
    const msg = fila.querySelector(".form-msg");
    fila.querySelector("[data-toggle-editar]").addEventListener("click", () => { form.hidden = !form.hidden; });
    fila.querySelector("[data-borrar-fila]").addEventListener("click", () => borrarReservaHistorial(r, msg));
    fila.querySelector("[data-guardar-vincular]").addEventListener("click", () => {
      const paqueteId = form.querySelector("[data-vincular-paquete]").value;
      vincularReservaAPaquete(r, paqueteId || null, msg);
    });
    fila.querySelector("[data-guardar-feedback]")?.addEventListener("click", async () => {
      const asistio = form.querySelector('[data-campo="asistio"]').checked;
      const nivelTrabajado = form.querySelector('[data-campo="nivel"]').value;
      const siguienteObjetivo = form.querySelector('[data-campo="objetivo"]').value.trim();
      const comentario = form.querySelector('[data-campo="comentario"]').value.trim();
      const materialUrl = form.querySelector('[data-campo="materialUrl"]').value.trim();
      const temas = temasSeleccionados(form);
      const feedback = { nivelTrabajado, comentario, siguienteObjetivo, temas, materialUrl };
      try {
        await guardarAsistencia(r, asistio, feedback);
        msg.textContent = "Feedback actualizado.";
        msg.className = "form-msg ok";
      } catch (err) {
        msg.textContent = "No se pudo guardar el feedback: " + err.message;
        msg.className = "form-msg error";
      }
    });
    fila.querySelector("[data-guardar]").addEventListener("click", async () => {
      const modalidad = form.querySelector('[data-campo="modalidad"]').value;
      const montoCobrado = r.paqueteId ? null : (Number(form.querySelector('[data-campo="montoCobrado"]').value) || 0);
      const costoCanchaRaw = form.querySelector('[data-campo="costoCanchaPagado"]').value;
      const estado = form.querySelector('[data-campo="estado"]').value;
      const fh = leerFechaHora(form, r);
      if (!fh) { msg.textContent = "Elegí la fecha de la clase."; msg.className = "form-msg error"; return; }
      if (fh.cambio && !confirmarMovimientoDeClase(r)) return;
      try {
        const cambios = {
          modalidad,
          montoCobrado,
          costoCanchaPagado: null, // el costo ya no vive en la reserva (ver guardarCostoCancha)
          estado
        };
        await guardarCostoCancha(r.id, costoCanchaRaw === "" ? null : Number(costoCanchaRaw));
        if (fh.cambio) { cambios.fecha = fh.fecha; cambios.hora = fh.hora; }
        await updateDoc(doc(db, "reservas", r.id), cambios);
        if (estado === "cancelada" && r.estado !== "cancelada") await devolverClaseAlPaquete(r);
        msg.textContent = "Actualizado.";
        msg.className = "form-msg ok";
      } catch (err) {
        msg.textContent = "No se pudo guardar: " + err.message;
        msg.className = "form-msg error";
      }
    });
    fila.querySelector("[data-guardar-mover]").addEventListener("click", async () => {
      const clave = form.querySelector("[data-mover-sesion]").value;
      const destino = historialSesionesCache.find((s) => s.clave === clave);
      if (!destino) { msg.textContent = "Elegí a qué sesión unirlo."; msg.className = "form-msg error"; return; }
      try {
        await updateDoc(doc(db, "reservas", r.id), {
          pistaId: destino.pistaId, pistaNombre: destino.pistaNombre,
          fecha: destino.fecha, hora: destino.hora, tipoClase: destino.tipoClase
        });
        msg.textContent = "Unido a esa sesión.";
        msg.className = "form-msg ok";
      } catch (err) {
        msg.textContent = "No se pudo unir: " + err.message;
        msg.className = "form-msg error";
      }
    });
  });

  card.querySelector("[data-dividir-costo-sesion]").addEventListener("click", async () => {
    const msgDividir = card.querySelector("[data-msg-dividir-costo]");
    const totalRaw = card.querySelector('[data-campo="costoSesionTotal"]').value;
    const total = Number(totalRaw);
    if (totalRaw === "" || isNaN(total) || total < 0) {
      msgDividir.textContent = "Poné el costo total de la sesión primero.";
      msgDividir.className = "form-msg error";
      return;
    }
    const porAlumno = total / grupo.length;
    try {
      await Promise.all(grupo.map((r) => guardarCostoCancha(r.id, porAlumno, { limpiarLegacy: true })));
      msgDividir.textContent = `Repartido: S/ ${porAlumno.toFixed(2)} por alumno.`;
      msgDividir.className = "form-msg ok";
    } catch (err) {
      msgDividir.textContent = "No se pudo repartir: " + err.message;
      msgDividir.className = "form-msg error";
    }
  });

  card.querySelector("[data-guardar-cancha-sesion]")?.addEventListener("click", async () => {
    const msgCancha = card.querySelector("[data-msg-cancha-sesion]");
    const duracionMin = Number(card.querySelector('[data-campo-sesion="duracionMin"]').value) || 60;
    const campoCanchaSesion = card.querySelector('[data-campo-sesion="canchaBeelup"]');
    const cambios = { duracionMin };
    if (campoCanchaSesion) cambios.canchaBeelup = campoCanchaSesion.value;
    try {
      await Promise.all(grupo.map((r) => updateDoc(doc(db, "reservas", r.id), cambios)));
      msgCancha.textContent = "Guardado para toda la sesión.";
      msgCancha.className = "form-msg ok";
    } catch (err) {
      msgCancha.textContent = "No se pudo guardar: " + err.message;
      msgCancha.className = "form-msg error";
    }
  });

  card.querySelector(".request-info").appendChild(construirFormAgregarAlumno(base));
  card.querySelector(".request-info p:nth-of-type(2)")?.insertAdjacentElement("afterend", construirEditorDeClase(grupo));

  return card;
}

// ---- Grupos fijos (clase recurrente con roster, como un mini sistema de reservas) ----

async function cargarGruposCache() {
  const snap = await getDocs(collection(db, "grupos"));
  gruposCache = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
}

function poblarSelectsGrupo() {
  document.getElementById("gr-tipo").innerHTML = TIPOS_CLASE.map((grupo) => `
    <optgroup label="${grupo.grupo}">
      ${grupo.opciones.map((op) => `<option value="${op}">${op}</option>`).join("")}
    </optgroup>
  `).join("");
  document.getElementById("gr-pista").innerHTML = pistasCache
    .filter((p) => p.estadoPista !== "Bloqueada")
    .map((p) => `<option value="${p.id}">${p.nombre} — ${p.distrito}</option>`)
    .join("");
  document.getElementById("gr-dia").innerHTML = casillasDias([]);
  document.getElementById("gr-hora").innerHTML = HORAS_RESERVA.map((h) => `<option value="${h}">${h}</option>`).join("");
  document.getElementById("gr-monto").value = PRECIOS_CLASE_SUELTA["Grupal (2-4 personas)"];

  document.getElementById("gr-cancha-beelup").innerHTML = CANCHAS_BEELUP.map((c) => `<option value="${c}" ${c === "2" ? "selected" : ""}>${c}</option>`).join("");
  document.getElementById("gr-duracion").innerHTML = DURACIONES_CLASE.map((d) => `<option value="${d}" ${d === 60 ? "selected" : ""}>${d}</option>`).join("");
  actualizarVisibilidadCanchaBeelupGrupo();
}

// Un grupo puede repetirse varios días por semana (ej. martes y jueves).
// Se guarda en `dias`; los grupos viejos solo tienen `dia` (uno) y se leen igual.
function diasDeGrupo(g) {
  const dias = Array.isArray(g.dias) && g.dias.length ? g.dias : (g.dia ? [g.dia] : []);
  return DIAS.filter((d) => dias.includes(d)); // en orden de la semana
}
function textoDias(dias) {
  return dias.length > 1 ? `${dias.slice(0, -1).join(", ")} y ${dias[dias.length - 1]}` : (dias[0] || "");
}
function casillasDias(marcados) {
  return DIAS.map((d) => `<label class="avail-slot" style="display:inline-flex;"><input type="checkbox" data-dia value="${d}" ${marcados.includes(d) ? "checked" : ""}> ${d}</label>`).join("");
}
function diasMarcados(contenedor) {
  return [...contenedor.querySelectorAll("input[data-dia]:checked")].map((i) => i.value);
}

function actualizarVisibilidadCanchaBeelupGrupo() {
  const pista = pistasCache.find((p) => p.id === document.getElementById("gr-pista").value);
  document.getElementById("gr-cancha-beelup-wrap").hidden = !esPistaBeelup(pista ? `${pista.nombre} — ${pista.distrito}` : "");
}
document.getElementById("gr-pista").addEventListener("change", actualizarVisibilidadCanchaBeelupGrupo);

document.getElementById("form-grupo").addEventListener("submit", async (e) => {
  e.preventDefault();
  const msg = document.getElementById("grupo-msg");
  const nombre = document.getElementById("gr-nombre").value.trim();
  const tipoClase = document.getElementById("gr-tipo").value;
  const pista = pistasCache.find((p) => p.id === document.getElementById("gr-pista").value);
  const dias = diasMarcados(document.getElementById("gr-dia"));
  const hora = document.getElementById("gr-hora").value;
  const montoCobrado = Number(document.getElementById("gr-monto").value) || 0;
  const cupoMaximo = Number(document.getElementById("gr-cupo").value) || 1;
  const pistaNombre = `${pista?.nombre || ""} — ${pista?.distrito || ""}`;
  const duracionMin = Number(document.getElementById("gr-duracion").value) || 60;
  const canchaBeelup = pista && esPistaBeelup(pistaNombre) ? document.getElementById("gr-cancha-beelup").value : null;
  if (!pista) { msg.textContent = "Elegí una pista válida."; msg.className = "form-msg error"; return; }
  if (!dias.length) { msg.textContent = "Marcá al menos un día."; msg.className = "form-msg error"; return; }
  try {
    const datosGrupo = {
      nombre, tipoClase, pistaId: pista.id, pistaNombre,
      dias, dia: dias[0], hora, montoCobrado, cupoMaximo, duracionMin, miembroIds: [], activo: true, creadoEn: serverTimestamp()
    };
    if (canchaBeelup) datosGrupo.canchaBeelup = canchaBeelup;
    await addDoc(collection(db, "grupos"), datosGrupo);
    e.target.reset();
    document.getElementById("gr-dia").innerHTML = casillasDias([]);
    document.getElementById("gr-cupo").value = 4;
    document.getElementById("gr-monto").value = PRECIOS_CLASE_SUELTA["Grupal (2-4 personas)"];
    document.getElementById("gr-cancha-beelup").value = "2";
    document.getElementById("gr-duracion").value = "60";
    actualizarVisibilidadCanchaBeelupGrupo();
    msg.textContent = "Clase semanal fija creada — ahora asignale alumnos desde \"Tus alumnos\".";
    msg.className = "form-msg ok";
  } catch (err) {
    msg.textContent = "No se pudo crear: " + err.message;
    msg.className = "form-msg error";
  }
});

function cargarGrupos() {
  onSnapshot(collection(db, "grupos"), (snap) => {
    gruposCache = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (a.nombre || "").localeCompare(b.nombre || "", "es"));
    renderGrupos();
    renderGruposConCupo();
    // "Tus alumnos" se carga una sola vez al entrar al panel -- si creas
    // un grupo nuevo sin recargar la página, su select "Grupo" se queda
    // con la lista vieja. Lo refresca cada vez que cambian los grupos.
    cargarAlumnos();
  }, (err) => mostrarErrorConsulta(document.getElementById("lista-grupos"), err));
}

function renderGrupos() {
  const wrap = document.getElementById("lista-grupos");
  if (!gruposCache.length) {
    wrap.innerHTML = '<p class="empty-state">Todavía no creaste ningún grupo.</p>';
    return;
  }
  wrap.innerHTML = "";
  gruposCache.forEach((g) => {
    const miembros = (g.miembroIds || [])
      .map((id) => alumnosCache.find((a) => a.id === id))
      .filter(Boolean);
    const card = document.createElement("div");
    card.className = "court-card";
    card.innerHTML = `
      <h3>${escapeHtml(g.nombre)} ${g.activo === false ? '<span class="badge badge-rechazada">Pausado</span>' : '<span class="badge badge-confirmada">Activo</span>'}</h3>
      <p class="court-meta">${escapeHtml(textoDias(diasDeGrupo(g)))} · ${escapeHtml(g.hora)} hrs · ${escapeHtml(g.pistaNombre)}</p>
      <p class="court-meta">${escapeHtml(g.tipoClase)} · S/ ${g.montoCobrado} por persona · ${g.duracionMin ?? 60} min${esPistaBeelup(g.pistaNombre) ? ` · Cancha ${escapeHtml(g.canchaBeelup || "2")}` : ""}</p>
      <p><span class="badge ${miembros.length >= g.cupoMaximo ? "badge-pendiente" : "badge-confirmada"}">${miembros.length}/${g.cupoMaximo} cupos</span></p>
      <p>${miembros.length ? miembros.map((a) => `<span class="badge badge-confirmada">${escapeHtml(a.nombre)}</span>`).join(" ") : '<span class="court-meta">Sin alumnos todavía — asignalos desde "Tus alumnos".</span>'}</p>
      <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:8px;">
        <button class="btn btn-outline btn-small" type="button" data-toggle-activo>${g.activo === false ? "Reactivar" : "Pausar"}</button>
        <button class="btn btn-outline btn-small" type="button" data-toggle-editar>Editar</button>
        <button class="btn btn-outline btn-small" type="button" data-borrar>Borrar</button>
      </div>
      <div class="form-grid" data-editar-form hidden style="margin:10px 0;">
        <div class="field"><label>Nombre</label><input type="text" data-campo="nombre" value="${escapeHtml(g.nombre)}"></div>
        <div class="field" style="grid-column:1 / -1;"><label>Días</label><div data-campo="dias" style="display:flex; flex-wrap:wrap; gap:6px;">${casillasDias(diasDeGrupo(g))}</div></div>
        <div class="field"><label>Hora</label><select data-campo="hora">${HORAS_RESERVA.map((h) => `<option value="${h}" ${h === g.hora ? "selected" : ""}>${h}</option>`).join("")}</select></div>
        <div class="field"><label>Monto por persona (S/)</label><input type="number" min="0" step="1" data-campo="montoCobrado" value="${g.montoCobrado}"></div>
        <div class="field"><label>Cupo máximo</label><input type="number" min="1" data-campo="cupoMaximo" value="${g.cupoMaximo}"></div>
        ${esPistaBeelup(g.pistaNombre) ? `
        <div class="field"><label>Pista (video Beelup)</label>
          <select data-campo="canchaBeelup">${CANCHAS_BEELUP.map((c) => `<option value="${c}" ${c === (g.canchaBeelup || "2") ? "selected" : ""}>${c}</option>`).join("")}</select>
        </div>` : ""}
        <div class="field"><label>Duración (min)</label>
          <select data-campo="duracionMin">${DURACIONES_CLASE.map((d) => `<option value="${d}" ${d === (g.duracionMin ?? 60) ? "selected" : ""}>${d}</option>`).join("")}</select>
        </div>
        <button class="btn btn-primary btn-small" type="button" data-guardar>Guardar</button>
        <p class="field-hint">Cambiar día/hora/pista acá NO mueve las clases que ya se generaron — reprogramalas desde "Mis clases" si hace falta.</p>
      </div>
      <p class="form-msg"></p>`;
    const form = card.querySelector("[data-editar-form]");
    const msg = card.querySelector(".form-msg");
    card.querySelector("[data-toggle-activo]").addEventListener("click", async () => {
      try { await updateDoc(doc(db, "grupos", g.id), { activo: g.activo === false }); }
      catch (err) { msg.textContent = "No se pudo cambiar: " + err.message; msg.className = "form-msg error"; }
    });
    card.querySelector("[data-toggle-editar]").addEventListener("click", () => { form.hidden = !form.hidden; });
    card.querySelector("[data-guardar]").addEventListener("click", async () => {
      const dias = diasMarcados(form.querySelector('[data-campo="dias"]'));
      if (!dias.length) { msg.textContent = "Marcá al menos un día."; msg.className = "form-msg error"; return; }
      try {
        const cambios = {
          nombre: form.querySelector('[data-campo="nombre"]').value.trim(),
          dias, dia: dias[0],
          hora: form.querySelector('[data-campo="hora"]').value,
          montoCobrado: Number(form.querySelector('[data-campo="montoCobrado"]').value) || 0,
          cupoMaximo: Number(form.querySelector('[data-campo="cupoMaximo"]').value) || 1,
          duracionMin: Number(form.querySelector('[data-campo="duracionMin"]').value) || 60
        };
        const campoCancha = form.querySelector('[data-campo="canchaBeelup"]');
        if (campoCancha) cambios.canchaBeelup = campoCancha.value;
        await updateDoc(doc(db, "grupos", g.id), cambios);
        msg.textContent = "Guardado."; msg.className = "form-msg ok";
      } catch (err) { msg.textContent = "No se pudo guardar: " + err.message; msg.className = "form-msg error"; }
    });
    card.querySelector("[data-borrar]").addEventListener("click", async () => {
      if (!confirm(`¿Borrar el grupo "${g.nombre}"? Las clases ya generadas no se borran, solo el grupo.`)) return;
      try { await deleteDoc(doc(db, "grupos", g.id)); }
      catch (err) { msg.textContent = "No se pudo borrar: " + err.message; msg.className = "form-msg error"; }
    });
    wrap.appendChild(card);
  });
}

// Próximas `cantidad` fechas (YYYY-MM-DD) en que cae un día de la semana,
// empezando por la más próxima desde hoy (reusa proximaFechaDia).
function proximasFechasDia(diaNombre, cantidad) {
  const primera = proximaFechaDia(diaNombre);
  if (!primera) return [];
  const fechas = [];
  for (let i = 0; i < cantidad; i++) fechas.push(sumarDiasFecha(primera, i * 7));
  return fechas;
}

const SEMANAS_A_GENERAR = 4;

// Esto reemplaza un cron/Cloud Function que este sitio no tiene (es
// estático, sin backend propio): cada vez que abres el panel, revisa los
// grupos activos y completa las reservas confirmadas que falten para las
// próximas SEMANAS_A_GENERAR fechas de cada uno. Es idempotente -- no
// duplica si ya existen -- así que no hay problema en que corra en cada
// visita. Si no abres el panel por varias semanas, se pone al día apenas
// vuelvas a entrar.
async function generarReservasDeGrupos() {
  const msg = document.getElementById("grupos-gen-msg");
  const activos = gruposCache.filter((g) => g.activo !== false && (g.miembroIds || []).length > 0);
  if (!activos.length) { msg.textContent = ""; return; }

  let creadas = 0;
  const conflictos = [];

  for (const g of activos) {
    // Todas las fechas de todos sus días (máx. 7 días × 4 semanas = 28, dentro del límite de 30 del "in").
    const fechas = [...new Set(diasDeGrupo(g).flatMap((d) => proximasFechasDia(d, SEMANAS_A_GENERAR)))].sort();
    if (!fechas.length) continue;
    let existentes;
    let canceladasDelGrupo = [];
    let agendaProfesor = [];
    try {
      const snap = await getDocs(query(
        collection(db, "reservas"),
        where("pistaId", "==", g.pistaId),
        where("hora", "==", g.hora),
        where("fecha", "in", fechas)
      ));
      const todas = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      existentes = todas.filter((r) => r.estado !== "cancelada" && r.estado !== "rechazada");
      // Si cancelaste la clase de UN alumno una semana (no puede ir), eso ya está decidido:
      // no se vuelve a crear solo cada vez que abres el panel.
      canceladasDelGrupo = todas.filter((r) => r.estado === "cancelada" && r.grupoId === g.id);
      // Tus otras clases de esas fechas, en cualquier pista: el grupo no se agenda encima.
      const snapProf = await getDocs(query(
        collection(db, "reservas"),
        where("profesorId", "==", currentUid),
        where("fecha", "in", fechas)
      ));
      agendaProfesor = snapProf.docs.map((d) => ({ id: d.id, ...d.data() }));
    } catch (err) {
      mostrarErrorConsulta(msg, err);
      return;
    }

    for (const fecha of fechas) {
      const enEsaFecha = existentes.filter((r) => r.fecha === fecha);
      // Alumnos de otro grupo o sueltos en esa misma cancha y hora: si ya hay miembros de este
      // grupo en esa clase, son invitados/suplentes (ej. alguien faltó y entró otro) y no es
      // un choque. Solo es choque si la cancha la ocupa otra clase y el grupo todavía no está.
      const hayMiembrosYa = enEsaFecha.some((r) => g.miembroIds.includes(r.alumnoId)) || canceladasDelGrupo.some((r) => r.fecha === fecha);
      if (!hayMiembrosYa && enEsaFecha.some((r) => !g.miembroIds.includes(r.alumnoId))) {
        conflictos.push(`"${g.nombre}" el ${formatearFecha(fecha)}: la pista ya tiene otra clase confirmada — revisalo en "Mis clases".`);
        continue;
      }
      // Control de agenda: si a esa hora ya tienes otra clase (en cualquier pista), no se
      // genera la del grupo y se avisa. Si el grupo ya estaba agendado ese día, no se toca.
      const { choques } = revisarAgenda(agendaProfesor, { fecha, hora: g.hora, duracionMin: g.duracionMin ?? 60, pistaId: g.pistaId });
      if (choques.length && !hayMiembrosYa) {
        conflictos.push(`"${g.nombre}" el ${formatearFecha(fecha)} no se agendó: se pisa con ${choques.map(describirSesion).join(" y ")}.`);
        continue;
      }
      let numeroClaseSesion = null;
      for (const alumnoId of g.miembroIds) {
        if (enEsaFecha.some((r) => r.alumnoId === alumnoId)) continue;
        if (canceladasDelGrupo.some((r) => r.fecha === fecha && r.alumnoId === alumnoId)) continue;
        const alumno = alumnosCache.find((a) => a.id === alumnoId);
        if (!alumno) continue;
        try {
          const datosReserva = {
            alumnoId: alumno.id, alumnoNombre: alumno.nombre, alumnoTelefono: alumno.telefono || "",
            profesorId: currentUid, profesorNombre: currentPerfil.nombre,
            tipoClase: g.tipoClase, pistaId: g.pistaId, pistaNombre: g.pistaNombre,
            fecha, hora: g.hora, estado: "confirmada",
            modalidad: "Grupal (2-4 personas)", montoCobrado: g.montoCobrado,
            grupoId: g.id,
            duracionMin: g.duracionMin ?? 60,
            creadoEn: serverTimestamp()
          };
          if (g.canchaBeelup) datosReserva.canchaBeelup = g.canchaBeelup;
          if (!numeroClaseSesion) numeroClaseSesion = await numeroParaSesion({ profesorId: currentUid, pistaId: g.pistaId, fecha, hora: g.hora });
          Object.assign(datosReserva, numeroClaseSesion);
          await addDoc(collection(db, "reservas"), datosReserva);
          creadas++;
        } catch {
          // Si falla una reserva puntual, sigue con el resto del grupo.
        }
      }
    }
  }

  const partes = [];
  if (creadas) partes.push(`Se generaron ${creadas} clase(s) nueva(s) de tus grupos.`);
  if (conflictos.length) partes.push(conflictos.join(" "));
  if (partes.length) {
    msg.textContent = partes.join(" ");
    msg.className = conflictos.length ? "form-msg error" : "form-msg ok";
  }
}

// ---- Disponibilidad de alumnos ----
async function cargarAlumnos() {
  const wrap = document.getElementById("lista-alumnos");
  const [snapAlumnos, snapReservas] = await Promise.all([
    getDocs(query(collection(db, "usuarios"), where("rol", "==", "alumno"))),
    getDocs(query(collection(db, "reservas"), where("profesorId", "==", currentUid)))
  ]);
  // Un alumno que activó su cuenta (ver activar-cuenta.html) queda duplicado
  // un instante: el doc viejo (sin cuentaPropia) sigue en Firestore hasta
  // que tú lo borres a mano, pero el nuevo ya tiene migradoDe apuntando al
  // viejo -- se oculta el viejo para no mostrar la misma persona dos veces.
  const todos = snapAlumnos.docs.map((d) => ({ id: d.id, ...d.data() }));
  const migrados = new Set(todos.map((a) => a.migradoDe).filter(Boolean));
  alumnosCache = todos.filter((a) => !migrados.has(a.id));
  poblarSelectsReferidos();
  recalcularGuia();

  // Qué tipos de clase tomó cada alumno hasta ahora — un alumno no queda
  // encasillado en un solo programa, cada reserva elige el suyo.
  const tiposPorAlumno = {};
  const encuestasPorAlumno = {};
  const reservasPorAlumno = {};
  snapReservas.docs.forEach((d) => {
    const r = d.data();
    if (!r.alumnoId) return;
    if (r.tipoClase) (tiposPorAlumno[r.alumnoId] ||= new Set()).add(r.tipoClase);
    if (r.encuesta) (encuestasPorAlumno[r.alumnoId] ||= []).push({ fecha: r.fecha, ...r.encuesta });
    (reservasPorAlumno[r.alumnoId] ||= []).push(r);
  });
  Object.values(encuestasPorAlumno).forEach((lista) => lista.sort((a, b) => b.fecha.localeCompare(a.fecha)));

  const opcionesAlumno = alumnosCache.map((a) => `<option value="${a.id}">${a.nombre}</option>`).join("");
  document.getElementById("pq-alumno").innerHTML = opcionesAlumno;
  document.getElementById("cd-alumno").innerHTML = opcionesAlumno;

  if (!alumnosCache.length) {
    wrap.innerHTML = '<p class="empty-state">Todavía no hay alumnos registrados.</p>';
    return;
  }
  wrap.innerHTML = "";
  const subieronNivel = [];
  alumnosCache.forEach((a) => {
    const chipsDisp = (a.disponibilidad || [])
      .map((x) => `<span class="badge badge-confirmada">${x.dia} · ${x.franja}</span>`)
      .join(" ");
    const clasesTomadas = Array.from(tiposPorAlumno[a.id] || []);
    const encuestas = encuestasPorAlumno[a.id] || [];
    const progreso = calcularProgresoAlumno(reservasPorAlumno[a.id] || []);
    if (progreso.nivel > (a.ultimoNivelVisto || 1)) {
      subieronNivel.push({ alumno: a, progreso });
    }
    const clasesRecientes = (reservasPorAlumno[a.id] || [])
      .filter((r) => fechaYaPaso(r.fecha, r.hora))
      .sort((x, y) => y.fecha.localeCompare(x.fecha) || y.hora.localeCompare(x.hora))
      .slice(0, 10);
    const card = document.createElement("div");
    card.className = "court-card";
    const instagramHandle = escapeHtml((a.instagram || "").replace(/^@/, ""));
    const instagramLink = a.instagram
      ? `<a href="https://instagram.com/${instagramHandle}" target="_blank" rel="noopener">@${instagramHandle}</a>`
      : "";
    const telAlumno = soloDigitos(a.whatsapp || a.telefono);
    const mensajePedirDisponibilidad = elegirMensaje([
      `Hola ${a.nombre}, ¿me actualizas tu disponibilidad acá? https://academiadepadel.pe/disponibilidad.html?alumno=${a.id}`,
      `${a.nombre}, cuando tengas un momento actualiza tu disponibilidad por acá: https://academiadepadel.pe/disponibilidad.html?alumno=${a.id}`,
      `Hola ${a.nombre}! Para armarte el horario necesito tu disponibilidad actualizada — https://academiadepadel.pe/disponibilidad.html?alumno=${a.id}`,
      `${a.nombre}, ¿me confirmás tu disponibilidad por este link? https://academiadepadel.pe/disponibilidad.html?alumno=${a.id}`
    ]);
    // Todos los alumnos tienen la opción, tengan o no ya disponibilidad
    // cargada (para actualizarla) y tengan o no un teléfono con el que se
    // pueda armar un link de WhatsApp directo (si no, copia el mensaje).
    const linkPedirDisponibilidad = telAlumno
      ? `<a class="btn btn-whatsapp btn-small" target="_blank" rel="noopener" style="margin-top:8px; margin-left:8px;" href="https://wa.me/${telAlumno}?text=${encodeURIComponent(mensajePedirDisponibilidad)}">Pedir disponibilidad</a>`
      : `<button class="btn btn-outline btn-small" type="button" data-copiar-pedir-disp style="margin-top:8px; margin-left:8px;" title="No tiene un teléfono válido para abrir WhatsApp directo — copia el mensaje y pegalo donde le escribas.">Pedir disponibilidad (copiar mensaje)</button>`;
    // Por defecto se ofrece activar cuenta a todo alumno que no esté
    // marcado explícitamente como cuentaPropia:true (los que tú das de alta
    // desde el panel no tienen login real hasta que activan por este link).
    const linkActivarCuenta = a.cuentaPropia ? "" : (telAlumno
      ? `<a class="btn btn-whatsapp btn-small" target="_blank" rel="noopener" style="margin-top:8px; margin-left:8px;" href="https://wa.me/${telAlumno}?text=${encodeURIComponent(elegirMensaje([
          `Hola ${a.nombre}! Ya podés entrar a tu portal y ver tus clases, feedback y paquete — activa tu cuenta acá: https://academiadepadel.pe/activar-cuenta.html?alumno=${a.id}`,
          `${a.nombre}, arma tu cuenta del portal para ver tu historial de clases: https://academiadepadel.pe/activar-cuenta.html?alumno=${a.id}`,
          `Hola ${a.nombre}, te paso el link para activar tu cuenta y ver tu progreso: https://academiadepadel.pe/activar-cuenta.html?alumno=${a.id}`,
          `${a.nombre}! Te dejo el link para entrar a tu portal: https://academiadepadel.pe/activar-cuenta.html?alumno=${a.id}`
        ]))}">Activar su cuenta</a>`
      : "");
    card.innerHTML = `
      <h3>${escapeHtml(a.nombre)} <span class="badge badge-confirmada" title="${progreso.xp} XP · ${progreso.clasesTomadas} clases">Nv. ${progreso.nivel} — ${escapeHtml(progreso.nombreNivel)}</span></h3>
      <p class="court-meta">🔓 ${progreso.golpesDesbloqueados.length}/${progreso.golpesTotales} golpes</p>
      <p class="court-meta">${escapeHtml(a.telefono) || "Sin teléfono"} · Nivel ${escapeHtml(a.nivel) || "—"}</p>
      ${a.whatsapp ? `<p class="court-meta">WhatsApp: ${escapeHtml(a.whatsapp)}</p>` : ""}
      ${instagramLink ? `<p class="court-meta">Instagram: ${instagramLink}</p>` : ""}
      ${a.programa ? `<p class="court-meta">Llegó por: ${escapeHtml(a.programa)}</p>` : ""}
      ${clasesTomadas.length ? `<p class="court-meta">Clases tomadas: ${escapeHtml(clasesTomadas.join(", "))}</p>` : ""}
      ${a.apoderado ? `<p class="court-meta">👪 Apoderado: ${escapeHtml(a.apoderado.nombre)} · ${escapeHtml(a.apoderado.telefono)}</p>` : ""}
      ${a.referidoPor ? `<p class="court-meta">🤝 Invitado por: ${escapeHtml(a.referidoPor)}</p>` : ""}
      ${a.observaciones ? `<p class="court-meta">📝 ${escapeHtml(a.observaciones)}</p>` : ""}
      ${a.grupoNombre ? `<p class="court-meta">👥 Clase semanal fija: ${escapeHtml(a.grupoNombre)}</p>` : ""}
      <p>${chipsDisp || '<span class="court-meta">Sin disponibilidad cargada todavía.</span>'}</p>
      <button class="btn btn-outline btn-small" type="button" data-toggle-editar style="margin-top:8px;">Editar</button>
      ${linkPedirDisponibilidad}
      ${linkActivarCuenta}
      ${encuestas.length ? `<button class="btn btn-outline btn-small" type="button" data-toggle-evolucion style="margin-top:8px; margin-left:8px;">Ver evolución (${encuestas.length})</button>` : ""}
      <div data-evolucion-panel hidden style="margin-top:10px;">
        ${encuestas.map((en) => `
          <div class="request-card" style="margin-bottom:8px;">
            <div class="request-info">
              <p class="request-title">${formatearFecha(en.fecha)} · Sensación ${en.sentimiento}/10 · Esfuerzo ${en.esfuerzo}/10</p>
              ${en.trabajado ? `<p>Trabajó: ${escapeHtml(en.trabajado)}</p>` : ""}
              ${en.comentario ? `<p>${escapeHtml(en.comentario)}</p>` : ""}
              ${en.mejorar ? `<p><em>Quiere mejorar: ${escapeHtml(en.mejorar)}</em></p>` : ""}
            </div>
          </div>`).join("")}
      </div>
      ${clasesRecientes.length ? `<button class="btn btn-outline btn-small" type="button" data-toggle-clases style="margin-top:8px; margin-left:8px;">Ver clases (${clasesRecientes.length})</button>` : ""}
      <div data-clases-panel hidden style="margin-top:10px;">
        ${clasesRecientes.map((cl) => `
          <div class="request-card" style="margin-bottom:8px;">
            <div class="request-info">
              <p class="request-title">${formatearFecha(cl.fecha)} · ${cl.hora} hrs ${cl.pistaNombre ? "· " + escapeHtml(cl.pistaNombre) : ""}</p>
              <p>${videoClaseHtml(cl)}</p>
            </div>
          </div>`).join("")}
      </div>
      <div class="form-grid" data-editar-form hidden style="margin:10px 0;">
        <div class="field"><label>Nombre</label><input type="text" data-campo="nombre" value="${a.nombre || ""}"></div>
        <div class="field"><label>Teléfono</label><input type="tel" data-campo="telefono" value="${a.telefono || ""}"></div>
        <div class="field"><label>Usuario de WhatsApp</label><input type="text" data-campo="whatsapp" value="${a.whatsapp || ""}"></div>
        <div class="field"><label>Usuario de Instagram</label><input type="text" data-campo="instagram" value="${a.instagram || ""}"></div>
        <div class="field"><label>Nivel</label>
          <select data-campo="nivel">
            ${["Inicial", "Inicial-Intermedio", "Intermedio"].map((n) => `<option ${n === a.nivel ? "selected" : ""}>${n}</option>`).join("")}
          </select>
        </div>
        <div class="field"><label>Clase semanal fija</label>
          <select data-campo="grupoId">
            <option value="">Ninguna</option>
            ${gruposCache.map((g) => `<option value="${g.id}" ${g.id === a.grupoId ? "selected" : ""}>${escapeHtml(g.nombre)}</option>`).join("")}
          </select>
        </div>
        <div class="field field-full"><label>Observaciones</label><textarea data-campo="observaciones" rows="2">${a.observaciones || ""}</textarea></div>
        <div class="field field-full">
          <div class="disp-grid-head">
            <label style="margin:0;">Disponibilidad</label>
            <div class="disp-grid-actions">
              <button class="btn btn-outline btn-small" type="button" data-disp-todo>Marcar todo</button>
              <button class="btn btn-outline btn-small" type="button" data-disp-ninguno>Limpiar todo</button>
            </div>
          </div>
          <div class="availability-grid" data-disp-grid></div>
        </div>
        <button class="btn btn-primary btn-small" type="button" data-guardar-alumno>Guardar</button>
      </div>
      <p class="form-msg"></p>`;
    const form = card.querySelector("[data-editar-form]");
    const msg = card.querySelector(".form-msg");
    let dispGridAlumno = null;
    card.querySelector("[data-toggle-evolucion]")?.addEventListener("click", () => {
      const panel = card.querySelector("[data-evolucion-panel]");
      panel.hidden = !panel.hidden;
    });
    card.querySelector("[data-toggle-clases]")?.addEventListener("click", () => {
      const panel = card.querySelector("[data-clases-panel]");
      panel.hidden = !panel.hidden;
    });
    card.querySelector("[data-copiar-pedir-disp]")?.addEventListener("click", async (e) => {
      const btn = e.target;
      const textoOriginal = btn.textContent;
      try {
        await navigator.clipboard.writeText(mensajePedirDisponibilidad);
        btn.textContent = "Copiado — pegalo donde le escribas";
      } catch {
        prompt("Copiá el mensaje:", mensajePedirDisponibilidad);
      }
      setTimeout(() => { btn.textContent = textoOriginal; }, 2200);
    });
    card.querySelector("[data-toggle-editar]").addEventListener("click", () => {
      form.hidden = !form.hidden;
      if (!form.hidden && !dispGridAlumno) {
        dispGridAlumno = construirGrillaDisponibilidad(form.querySelector("[data-disp-grid]"), { marcadas: a.disponibilidad || [] });
        form.querySelector("[data-disp-todo]").addEventListener("click", () => dispGridAlumno.seleccionarTodo(true));
        form.querySelector("[data-disp-ninguno]").addEventListener("click", () => dispGridAlumno.seleccionarTodo(false));
      }
    });
    card.querySelector("[data-guardar-alumno]").addEventListener("click", async () => {
      const nombre = form.querySelector('[data-campo="nombre"]').value.trim();
      const telefono = form.querySelector('[data-campo="telefono"]').value.trim();
      const whatsapp = form.querySelector('[data-campo="whatsapp"]').value.trim();
      const instagram = form.querySelector('[data-campo="instagram"]').value.trim();
      const nivel = form.querySelector('[data-campo="nivel"]').value;
      const observaciones = form.querySelector('[data-campo="observaciones"]').value.trim();
      const disponibilidad = dispGridAlumno ? dispGridAlumno.obtenerSeleccion() : (a.disponibilidad || []);
      const grupoId = form.querySelector('[data-campo="grupoId"]').value;
      const grupoNuevo = gruposCache.find((g) => g.id === grupoId) || null;
      try {
        await updateDoc(doc(db, "usuarios", a.id), {
          nombre, telefono, whatsapp, instagram, nivel, observaciones, disponibilidad,
          grupoId: grupoId || null,
          grupoNombre: grupoNuevo ? grupoNuevo.nombre : null
        });
        if (grupoId !== (a.grupoId || "")) {
          if (a.grupoId) await updateDoc(doc(db, "grupos", a.grupoId), { miembroIds: arrayRemove(a.id) }).catch(() => {});
          if (grupoId) await updateDoc(doc(db, "grupos", grupoId), { miembroIds: arrayUnion(a.id) }).catch(() => {});
        }
        msg.textContent = "Guardado.";
        msg.className = "form-msg ok";
        await cargarAlumnos();
      } catch (err) {
        msg.textContent = "No se pudo guardar: " + err.message; msg.className = "form-msg error";
      }
    });
    wrap.appendChild(card);
  });
  activarPausaEnvioMasivo(wrap);
  renderLogrosRecientes(subieronNivel);
  renderCrucePersonas();
  renderEstadisticas();
}

// Detecta subidas de nivel comparando el nivel calculado ahora contra
// usuarios/{id}.ultimoNivelVisto (si no existe, se asume nivel 1 -- así un
// alumno nuevo en nivel 1 no dispara un aviso falso). No se publica nada
// solo: el profesor decide si lo menciona en redes y recién ahí se marca
// como visto, para no repetir el aviso en cada carga del panel.
function renderLogrosRecientes(subieronNivel) {
  const wrap = document.getElementById("logros-recientes");
  if (!wrap) return;
  if (!subieronNivel.length) { wrap.innerHTML = ""; return; }
  wrap.innerHTML = subieronNivel.map(({ alumno, progreso }) => {
    return `
      <div class="callout" data-logro="${alumno.id}" style="margin-bottom:10px;">
        <span class="callout-icon">🎉</span>
        <div style="flex:1;">
          <p><strong>${escapeHtml(alumno.nombre)}</strong> subió a nivel ${progreso.nivel} — ${escapeHtml(progreso.nombreNivel)}</p>
          <button class="btn btn-outline btn-small" type="button" data-copiar-logro style="margin-top:6px;">Copiar texto para redes</button>
          <button class="btn btn-outline btn-small" type="button" data-marcar-visto style="margin-top:6px; margin-left:6px;">Marcar como visto</button>
          <p class="form-msg" data-logro-msg></p>
        </div>
      </div>`;
  }).join("");

  subieronNivel.forEach(({ alumno, progreso }) => {
    const bloque = wrap.querySelector(`[data-logro="${alumno.id}"]`);
    const msg = bloque.querySelector("[data-logro-msg]");
    bloque.querySelector("[data-copiar-logro]").addEventListener("click", async () => {
      const textoRedes = elegirMensaje([
        `🎾 ¡${alumno.nombre} subió a nivel ${progreso.nivel} — ${progreso.nombreNivel} — en Academia de Pádel GP! 💪`,
        `🏆 ${alumno.nombre} llegó a nivel ${progreso.nivel} (${progreso.nombreNivel}) en la academia. ¡Vamos con todo!`,
        `🎾 Otro nivel más para ${alumno.nombre}: nivel ${progreso.nivel} — ${progreso.nombreNivel} 🔥`,
        `💪 ${alumno.nombre} avanzó a nivel ${progreso.nivel} (${progreso.nombreNivel}) — ¡se nota el progreso en pista!`
      ]);
      try {
        await navigator.clipboard.writeText(textoRedes);
        msg.textContent = "Copiado.";
        msg.className = "form-msg ok";
      } catch {
        prompt("Copiá el texto:", textoRedes);
      }
    });
    bloque.querySelector("[data-marcar-visto]").addEventListener("click", async () => {
      try {
        await updateDoc(doc(db, "usuarios", alumno.id), { ultimoNivelVisto: progreso.nivel });
        bloque.remove();
      } catch (err) {
        msg.textContent = "No se pudo actualizar: " + err.message;
        msg.className = "form-msg error";
      }
    });
  });
}

// ---- Paquetes de clases ----
// Invitación: si el alumno llegó invitado (un referido "nuevo" que calza por
// WhatsApp o nombre, o un código tipeado a mano) y es su PRIMER paquete, se
// ofrece el descuento ya aplicado al monto, y al pagar el referido pasa a
// "Ya pagó su paquete" (queda pendiente solo regalarle la clase a quien invitó).
let refManual = null; // { codigo, invitadorId, invitadorNombre } validado en codigos_referido

function normalizarNombre(t) {
  return (t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").trim().toLowerCase();
}

function referidoDeAlumno(alumno) {
  if (!alumno) return null;
  const tel = normalizarTelefonoPeru(alumno.telefono);
  const nom = normalizarNombre(alumno.nombre);
  return referidosCache.find((r) => r.estado === "nuevo" && !r.paqueteId && (
    (tel && normalizarTelefonoPeru(r.invitadoWhatsapp) === tel) ||
    (nom && normalizarNombre(r.invitadoNombre) === nom)
  )) || null;
}

function descuentoReferidoPara(alumnoId) {
  const alumno = alumnosCache.find((a) => a.id === alumnoId);
  if (!alumno) return null;
  if (paquetesCache.some((p) => p.alumnoId === alumnoId)) return null; // solo el primer paquete
  const existente = referidoDeAlumno(alumno);
  if (existente) return { referido: existente, invitadorNombre: existente.invitadorNombre, codigo: existente.codigo };
  if (refManual && refManual.invitadorId !== alumnoId) return { referido: null, invitadorNombre: refManual.invitadorNombre, codigo: refManual.codigo };
  return null;
}

function montoConDescuento(monto) {
  return Math.round(monto * (1 - REFERIDOS.descuentoInvitadoPct / 100));
}

function actualizarAvisoReferidoPaquete() {
  const wrap = document.getElementById("pq-ref-wrap");
  const info = descuentoReferidoPara(document.getElementById("pq-alumno").value);
  if (!info) { wrap.hidden = true; return; }
  wrap.hidden = false;
  document.getElementById("pq-ref-texto").textContent =
    `Llegó invitado por ${info.invitadorNombre || "un alumno"} (${info.codigo}): aplicar ${REFERIDOS.descuentoInvitadoPct}% de descuento a su primer paquete`;
  const monto = Number(document.getElementById("pq-monto").value);
  const aplicar = document.getElementById("pq-ref-aplicar").checked;
  document.getElementById("pq-ref-preview").textContent = monto > 0 && aplicar
    ? `Monto de lista S/ ${monto} → se cobra S/ ${montoConDescuento(monto)} (el sistema lo guarda ya con el descuento).`
    : (monto > 0 ? `Se cobra S/ ${monto}, sin descuento.` : "Escribí el monto de lista: el descuento se calcula solo.");
}

// Tarifa de lista (de la academia o de Top Padel): al elegir el tamaño del grupo, llena el monto por alumno.
function aplicarTarifaTopPadel() {
  const valor = document.getElementById("pq-personas").value;
  const hint = document.getElementById("pq-personas-hint");
  if (!valor) { hint.textContent = "Llena el monto por alumno con la tarifa de lista (paquetes de 4 u 8 clases)."; return; }
  const clases = Number(document.getElementById("pq-tipo").value.split(" ")[0]);
  if (valor.startsWith("a")) {
    const tam = Number(valor.slice(1));
    const monto = (TARIFAS_ACADEMIA[clases] || {})[tam];
    if (!monto) { hint.textContent = "La academia solo tiene tarifa para paquetes de 4 u 8 clases: elige uno de esos."; return; }
    document.getElementById("pq-monto").value = monto;
    const nombre = tam === 1 ? "particular" : tam === 2 ? "dúo" : "grupo de 3 o 4";
    hint.textContent = `Paquete ${nombre} de ${clases} clases: S/ ${monto} por alumno (S/ ${Math.round(monto / clases)} por clase).`;
    actualizarAvisoReferidoPaquete();
    return;
  }
  const personas = Number(valor);
  const t = montoTopPadelPorAlumno(clases, personas);
  if (!t) { hint.textContent = "Top Padel solo tiene tarifa para paquetes de 4 u 8 clases: elige uno de esos."; return; }
  document.getElementById("pq-monto").value = t.porAlumno;
  hint.textContent = personas === 1
    ? `Paquete de ${clases} clases: S/ ${t.total}.`
    : `Paquete de ${clases} clases para ${personas}: S/ ${t.total} en total → S/ ${t.porAlumno} por alumno.`;
  actualizarAvisoReferidoPaquete();
}
["pq-personas", "pq-tipo"].forEach((id) => document.getElementById(id).addEventListener("change", aplicarTarifaTopPadel));

["pq-alumno", "pq-monto", "pq-ref-aplicar"].forEach((id) => {
  document.getElementById(id).addEventListener("input", actualizarAvisoReferidoPaquete);
  document.getElementById(id).addEventListener("change", actualizarAvisoReferidoPaquete);
});

document.getElementById("pq-codigo").addEventListener("input", async (ev) => {
  const codigo = ev.target.value.trim().toUpperCase();
  refManual = null;
  if (REGEX_CODIGO.test(codigo)) {
    try {
      const snap = await getDoc(doc(db, "codigos_referido", codigo));
      if (snap.exists() && document.getElementById("pq-codigo").value.trim().toUpperCase() === codigo) {
        const d = snap.data();
        refManual = { codigo, invitadorId: d.alumnoId, invitadorNombre: d.alumnoNombre || "" };
      }
    } catch { /* sin permiso o sin red: queda sin código */ }
  }
  actualizarAvisoReferidoPaquete();
});

document.getElementById("form-paquete").addEventListener("submit", async (e) => {
  e.preventDefault();
  const msg = document.getElementById("paquete-msg");
  const alumnoId = document.getElementById("pq-alumno").value;
  const alumno = alumnosCache.find((a) => a.id === alumnoId);
  const tipo = document.getElementById("pq-tipo").value;
  let monto = Number(document.getElementById("pq-monto").value);
  const pagado = document.getElementById("pq-pagado").checked;
  const infoRef = descuentoReferidoPara(alumnoId);
  const aplicarRef = !!infoRef && document.getElementById("pq-ref-aplicar").checked;
  const montoLista = monto;
  if (aplicarRef) monto = montoConDescuento(monto);

  if (!alumno) {
    msg.textContent = "Elegí un alumno (primero debe existir al menos uno registrado).";
    msg.className = "form-msg error";
    return;
  }

  try {
    // Si llegó con un código tipeado a mano, se registra la invitación.
    let referidoId = infoRef?.referido?.id || null;
    if (infoRef && !referidoId) {
      const nuevo = await addDoc(collection(db, "referidos"), {
        codigo: refManual.codigo, invitadorId: refManual.invitadorId, invitadorNombre: refManual.invitadorNombre,
        invitadoNombre: alumno.nombre, invitadoWhatsapp: alumno.telefono || "sin-whatsapp",
        origen: "manual", estado: "nuevo", creadoEn: serverTimestamp()
      });
      referidoId = nuevo.id;
    }
    const datosPaquete = {
      alumnoId,
      alumnoNombre: alumno.nombre,
      tipo,
      clasesTotales: Number(tipo.split(" ")[0]),
      clasesUsadas: 0,
      monto,
      pagado,
      creadoEn: serverTimestamp()
    };
    if (aplicarRef && referidoId) {
      datosPaquete.descuentoPct = REFERIDOS.descuentoInvitadoPct;
      datosPaquete.montoLista = montoLista;
      datosPaquete.referidoId = referidoId;
    }
    const nuevoPaquete = await addDoc(collection(db, "paquetes"), datosPaquete);
    if (aplicarRef && referidoId) {
      await updateDoc(doc(db, "referidos", referidoId), pagado
        ? { estado: "convertido", alumnoId, paqueteId: nuevoPaquete.id, convertidoEn: serverTimestamp() }
        : { alumnoId, paqueteId: nuevoPaquete.id });
    }
    msg.textContent = `Paquete de ${alumno.nombre} activado.` + (aplicarRef ? ` Se aplicó el ${REFERIDOS.descuentoInvitadoPct}% de invitación (S/ ${montoLista} → S/ ${monto}).` : "");
    msg.className = "form-msg ok";
    e.target.reset();
    refManual = null;
    document.getElementById("pq-pagado").checked = true;
    actualizarAvisoReferidoPaquete();
  } catch (err) {
    msg.textContent = "No se pudo activar: " + err.message;
    msg.className = "form-msg error";
  }
});

function cargarPaquetes() {
  const wrap = document.getElementById("lista-paquetes");
  onSnapshot(collection(db, "paquetes"), (snap) => {
    paquetesCache = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderPaquetesPorAlumnoClaseDictada();
    renderGruposConCupo();
    recalcularGuia();
    if (snap.empty) {
      wrap.innerHTML = '<p class="empty-state">Todavía no activaste ningún paquete.</p>';
      return;
    }
    const porAlumno = {};
    snap.docs.forEach((d) => {
      const p = { id: d.id, ...d.data() };
      (porAlumno[p.alumnoId] ||= []).push(p);
    });
    wrap.innerHTML = "";
    Object.values(porAlumno).forEach((paquetes) => {
      paquetes.sort((a, b) => (b.creadoEn?.seconds || 0) - (a.creadoEn?.seconds || 0));
      const card = document.createElement("div");
      card.className = "court-card";
      card.innerHTML = `<h3>${escapeHtml(paquetes[0].alumnoNombre)}</h3>`;
      paquetes.forEach((p) => card.appendChild(construirFilaPaquete(p)));
      wrap.appendChild(card);
    });
  }, (err) => mostrarErrorConsulta(wrap, err));
}

function construirFilaPaquete(p) {
  const agotado = p.clasesUsadas >= p.clasesTotales;
  const fila = document.createElement("div");
  fila.className = "paquete-fila";
  fila.innerHTML = `
    <p>
      ${p.tipo}:
      <button class="btn btn-outline btn-small" type="button" data-menos title="Restar una clase usada" ${p.clasesUsadas <= 0 ? "disabled" : ""} style="padding:2px 10px;">−</button>
      ${p.clasesUsadas}/${p.clasesTotales} usadas
      <button class="btn btn-outline btn-small" type="button" data-mas title="Sumar una clase usada" ${p.clasesUsadas >= p.clasesTotales ? "disabled" : ""} style="padding:2px 10px;">+</button>
      <span class="badge ${agotado ? "badge-rechazada" : "badge-confirmada"}">${agotado ? "agotado" : "activo"}</span>
      <span class="badge ${p.pagado ? "badge-confirmada" : "badge-pendiente"}">${p.pagado ? "pagado" : "pendiente de pago"}</span>
      · S/ ${p.monto}
      <button class="btn btn-outline btn-small" type="button" data-toggle-editar>Editar</button>
      <button class="btn btn-outline btn-small" type="button" data-borrar>Borrar</button>
    </p>
    <div class="form-grid" data-editar-form hidden style="margin:8px 0;">
      <div class="field"><label>Clases usadas</label><input type="number" min="0" data-campo="clasesUsadas" value="${p.clasesUsadas}"></div>
      <div class="field"><label>Monto (S/)</label><input type="number" min="0" data-campo="monto" value="${p.monto}"></div>
      <div class="field"><label>Pagado</label>
        <label class="avail-slot" style="display:inline-flex;"><input type="checkbox" data-campo="pagado" ${p.pagado ? "checked" : ""}> Ya pagó</label>
      </div>
      <button class="btn btn-primary btn-small" type="button" data-guardar-paquete>Guardar</button>
    </div>
    <p class="form-msg"></p>
  `;

  const form = fila.querySelector("[data-editar-form]");
  const msg = fila.querySelector(".form-msg");

  fila.querySelector("[data-toggle-editar]").addEventListener("click", () => {
    form.hidden = !form.hidden;
  });

  fila.querySelector("[data-menos]")?.addEventListener("click", async () => {
    try { await updateDoc(doc(db, "paquetes", p.id), { clasesUsadas: Math.max(0, p.clasesUsadas - 1) }); }
    catch (err) { msg.textContent = "No se pudo actualizar: " + err.message; msg.className = "form-msg error"; }
  });
  fila.querySelector("[data-mas]")?.addEventListener("click", async () => {
    // Este botón SOLO mueve el contador -- no crea una clase en el
    // historial (sin fecha, sin pista, sin costo de cancha). Para una
    // clase recién dictada el camino correcto es "Registrar clase ya
    // dictada" (pestaña Alumnos y pagos), eligiendo ahí mismo el paquete
    // -- así queda un solo paso y no hay que acordarse de nada más.
    const seguro = confirm(
      `Esto solo mueve el contador de ${p.alumnoNombre} a ${p.clasesUsadas + 1}/${p.clasesTotales} — no registra la clase (sin fecha, pista ni costo de pista).\n\n` +
      `Si es una clase que acabas de dictar, cancela esto y usá "① Nueva clase" en la pestaña Mis clases, eligiendo el paquete ahí mismo.\n\n` +
      `¿Seguro que querés ajustar solo el contador?`
    );
    if (!seguro) return;
    try { await updateDoc(doc(db, "paquetes", p.id), { clasesUsadas: Math.min(p.clasesTotales, p.clasesUsadas + 1) }); }
    catch (err) { msg.textContent = "No se pudo actualizar: " + err.message; msg.className = "form-msg error"; }
  });

  fila.querySelector("[data-guardar-paquete]").addEventListener("click", async () => {
    const clasesUsadas = Number(form.querySelector('[data-campo="clasesUsadas"]').value) || 0;
    const monto = Number(form.querySelector('[data-campo="monto"]').value) || 0;
    const pagado = form.querySelector('[data-campo="pagado"]').checked;
    try {
      await updateDoc(doc(db, "paquetes", p.id), { clasesUsadas, monto, pagado });
      // Si este paquete traía el descuento de una invitación y recién se pagó, el referido ya convirtió.
      if (pagado && !p.pagado && p.referidoId) {
        const ref = referidosCache.find((x) => x.id === p.referidoId);
        if (ref && ref.estado === "nuevo") await updateDoc(doc(db, "referidos", ref.id), { estado: "convertido", convertidoEn: serverTimestamp() });
      }
      msg.textContent = "Guardado.";
      msg.className = "form-msg ok";
    } catch (err) {
      msg.textContent = "No se pudo guardar: " + err.message;
      msg.className = "form-msg error";
    }
  });

  fila.querySelector("[data-borrar]").addEventListener("click", async () => {
    if (!confirm(`¿Borrar este paquete de ${p.alumnoNombre} (${p.tipo}, S/ ${p.monto})?`)) return;
    try {
      await deleteDoc(doc(db, "paquetes", p.id));
    } catch (err) {
      msg.textContent = "No se pudo borrar: " + err.message;
      msg.className = "form-msg error";
    }
  });

  return fila;
}

// ---- Recordatorio por WhatsApp (link manual, no se envía solo) ----
function linkRecordatorio(r) {
  const telefono = soloDigitos(r.alumnoTelefono);
  if (!telefono) return "";
  const texto = elegirMensaje([
    `Hola ${r.alumnoNombre}, te recuerdo tu clase de pádel el ${formatearFecha(r.fecha)} a las ${r.hora} hrs en ${r.pistaNombre}. ¡Nos vemos en la pista!`,
    `${r.alumnoNombre}, no te olvides: clase el ${formatearFecha(r.fecha)} a las ${r.hora} hrs en ${r.pistaNombre} 🎾`,
    `Hola ${r.alumnoNombre}! Recordatorio rápido de tu clase: ${formatearFecha(r.fecha)}, ${r.hora} hrs, en ${r.pistaNombre}.`,
    `${r.alumnoNombre}, nos vemos el ${formatearFecha(r.fecha)} a las ${r.hora} hrs en ${r.pistaNombre} para tu clase.`
  ]);
  return `<a class="btn btn-whatsapp btn-small" target="_blank" rel="noopener" href="https://wa.me/${telefono}?text=${encodeURIComponent(texto)}">Recordar</a>`;
}

// ---- Resumen / métricas ----
let metricasReservasCache = null;

// Una clase compartida (varios alumnos, misma pista + fecha + hora) es UNA
// sola clase dictada, aunque tenga una reserva por alumno. Misma clave que
// usa Rentabilidad para contar la cancha una sola vez.
function agruparSesiones(reservas) {
  const sesiones = new Map();
  reservas.forEach((r) => {
    const clave = `${r.pistaId}|${r.fecha}|${r.hora}`;
    if (!sesiones.has(clave)) sesiones.set(clave, { fecha: r.fecha, hora: r.hora, pistaNombre: r.pistaNombre, alumnos: [] });
    sesiones.get(clave).alumnos.push(r.alumnoNombre || "");
  });
  return Array.from(sesiones.values());
}

async function cargarMetricas(uid) {
  const wrap = document.getElementById("metricas");
  const wrapRent = document.getElementById("rentabilidad");
  try {
    await cargarCostosReservas();
    const snap = await getDocs(query(collection(db, "reservas"), where("profesorId", "==", uid)));
    const reservas = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    metricasReservasCache = reservas;
    // Migración automática: pasa a privado el costo de cancha que aún estaba dentro de la reserva
    // (la que lee el alumno). Se hace solo al abrir el panel; no hace falta nada más.
    const conCostoViejo = reservas.filter((r) => typeof r.costoCanchaPagado === "number" && typeof costosReservasCache[r.id] !== "number");
    if (conCostoViejo.length) {
      try {
        for (const r of conCostoViejo) await guardarCostoCancha(r.id, r.costoCanchaPagado, { limpiarLegacy: true });
        conCostoViejo.forEach((r) => { r.costoCanchaPagado = null; });
      } catch { /* regla de costos_reservas aún sin publicar: se reintenta la próxima vez */ }
    }

    // "Confirmada" es el estado de la reserva, no si ya sucedió -- un Grupo
    // fijo tiene semanas adelante ya confirmadas. Separarlas para que
    // "dictadas" sea de verdad lo ya dado, no una mezcla con lo que falta.
    const confirmadasTodas = reservas.filter((r) => r.estado === "confirmada");
    const dictadas = agruparSesiones(confirmadasTodas.filter((r) => fechaYaPaso(r.fecha, r.hora) && cuentaComoDada(r))).length;
    const proximas = agruparSesiones(confirmadasTodas.filter((r) => !fechaYaPaso(r.fecha, r.hora) && cuentaComoDada(r))).length;
    const rechazadas = reservas.filter((r) => r.estado === "rechazada").length;
    const pendientes = reservas.filter((r) => r.estado === "pendiente").length;

    const conteoPistas = {};
    agruparSesiones(confirmadasTodas.filter((r) => fechaYaPaso(r.fecha, r.hora) && cuentaComoDada(r))).forEach((ses) => {
      conteoPistas[ses.pistaNombre] = (conteoPistas[ses.pistaNombre] || 0) + 1;
    });
    const pistaTop = Object.entries(conteoPistas).sort((a, b) => b[1] - a[1])[0];

    const conNps = reservas.filter((r) => typeof r.nps === "number");
    const npsPromedio = conNps.length
      ? (conNps.reduce((sum, r) => sum + r.nps, 0) / conNps.length).toFixed(1)
      : "—";

    const alumnosActivos = new Set(confirmadasTodas.filter((r) => fechaYaPaso(r.fecha, r.hora) && cuentaComoDada(r)).map((r) => r.alumnoId)).size;

    wrap.innerHTML = `
      <div class="card clickable" data-detalle-metrica="dictadas"><div class="card-icon">✅</div><h3>${dictadas}</h3><p>Clases dictadas</p></div>
      <div class="card clickable" data-detalle-metrica="proximas"><div class="card-icon">📅</div><h3>${proximas}</h3><p>Próximas confirmadas</p></div>
      <div class="card clickable" data-detalle-metrica="rechazadas"><div class="card-icon">🚫</div><h3>${rechazadas}</h3><p>Rechazadas</p></div>
      <div class="card clickable" data-detalle-metrica="pendientes"><div class="card-icon">⏳</div><h3>${pendientes}</h3><p>Pendientes ahora</p></div>
      <div class="card clickable" data-detalle-metrica="pistas"><div class="card-icon">📍</div><h3>${pistaTop ? pistaTop[0] : "—"}</h3><p>Pista más usada${pistaTop ? ` (${pistaTop[1]})` : ""}</p></div>
      <div class="card clickable" data-detalle-metrica="nps"><div class="card-icon">⭐</div><h3>${npsPromedio}</h3><p>NPS promedio (${conNps.length} respuestas)</p></div>
      <div class="card clickable" data-detalle-metrica="alumnos"><div class="card-icon">👥</div><h3>${alumnosActivos}</h3><p>Alumnos con clase dictada</p></div>
    `;
    wrap.querySelectorAll("[data-detalle-metrica]").forEach((card) => {
      card.addEventListener("click", () => mostrarDetalleMetrica(card.dataset.detalleMetrica, card));
    });

    await calcularRentabilidad(wrapRent, reservas);
    renderEstadisticas();
  } catch (err) {
    mostrarErrorConsulta(wrap, err);
  }
}

// ---- Detalle al tocar una tarjeta de Resumen ----
function mostrarDetalleMetrica(tipo, cardEl) {
  const wrap = document.getElementById("metricas-detalle");
  const yaAbierto = !wrap.hidden && wrap.dataset.tipo === tipo;
  document.querySelectorAll('#metricas [data-detalle-metrica]').forEach((c) => c.classList.remove("activa"));
  if (yaAbierto) { wrap.hidden = true; wrap.dataset.tipo = ""; return; }
  wrap.dataset.tipo = tipo;
  cardEl.classList.add("activa");
  const reservas = metricasReservasCache || [];
  const filaReserva = (r) => `<tr><td>${formatearFecha(r.fecha)} · ${r.hora}</td><td>${escapeHtml(r.alumnoNombre || "")}</td><td>${escapeHtml(r.pistaNombre || "")}</td></tr>`;
  const filaSesion = (ses) => `<tr><td>${formatearFecha(ses.fecha)} · ${ses.hora}</td><td>${ses.alumnos.map(escapeHtml).join(", ")}</td><td>${escapeHtml(ses.pistaNombre || "")}</td></tr>`;

  if (tipo === "dictadas" || tipo === "proximas" || tipo === "rechazadas" || tipo === "pendientes") {
    let filtradas;
    if (tipo === "dictadas") filtradas = reservas.filter((r) => r.estado === "confirmada" && fechaYaPaso(r.fecha, r.hora) && cuentaComoDada(r));
    else if (tipo === "proximas") filtradas = reservas.filter((r) => r.estado === "confirmada" && !fechaYaPaso(r.fecha, r.hora) && cuentaComoDada(r));
    else filtradas = reservas.filter((r) => r.estado === { rechazadas: "rechazada", pendientes: "pendiente" }[tipo]);
    const porSesion = tipo === "dictadas" || tipo === "proximas";
    // dictadas/próximas se cuentan por clase (una compartida = 1); rechazadas y pendientes son pedidos de cada alumno.
    if (porSesion) filtradas = agruparSesiones(filtradas);
    filtradas = filtradas.sort((a, b) => tipo === "proximas" ? a.fecha.localeCompare(b.fecha) : b.fecha.localeCompare(a.fecha));
    wrap.innerHTML = filtradas.length
      ? `<table class="detalle-table"><thead><tr><th>Fecha</th><th>${porSesion ? "Alumnos" : "Alumno"}</th><th>Pista</th></tr></thead><tbody>${filtradas.slice(0, 50).map(porSesion ? filaSesion : filaReserva).join("")}</tbody></table>${filtradas.length > 50 ? `<p class="field-hint">Mostrando las 50 ${tipo === "proximas" ? "más próximas" : "más recientes"} de ${filtradas.length}.</p>` : ""}`
      : '<p class="empty-state">Sin registros.</p>';
  } else if (tipo === "pistas") {
    const conteo = {};
    agruparSesiones(reservas.filter((r) => r.estado === "confirmada" && fechaYaPaso(r.fecha, r.hora) && cuentaComoDada(r))).forEach((ses) => { conteo[ses.pistaNombre] = (conteo[ses.pistaNombre] || 0) + 1; });
    const filas = Object.entries(conteo).sort((a, b) => b[1] - a[1]);
    wrap.innerHTML = filas.length
      ? `<table class="detalle-table"><thead><tr><th>Pista</th><th>Clases dictadas</th></tr></thead><tbody>${filas.map(([nombre, n]) => `<tr><td>${escapeHtml(nombre)}</td><td>${n}</td></tr>`).join("")}</tbody></table>`
      : '<p class="empty-state">Sin registros.</p>';
  } else if (tipo === "nps") {
    const conNps = reservas.filter((r) => typeof r.nps === "number").sort((a, b) => b.fecha.localeCompare(a.fecha));
    wrap.innerHTML = conNps.length
      ? `<table class="detalle-table"><thead><tr><th>Fecha</th><th>Alumno</th><th>NPS</th></tr></thead><tbody>${conNps.map((r) => `<tr><td>${formatearFecha(r.fecha)}</td><td>${escapeHtml(r.alumnoNombre || "")}</td><td>${r.nps}</td></tr>`).join("")}</tbody></table>`
      : '<p class="empty-state">Todavía no hay respuestas de NPS.</p>';
  } else if (tipo === "alumnos") {
    const conteo = {};
    reservas.filter((r) => r.estado === "confirmada" && fechaYaPaso(r.fecha, r.hora) && cuentaComoDada(r)).forEach((r) => { conteo[r.alumnoNombre] = (conteo[r.alumnoNombre] || 0) + 1; });
    const filas = Object.entries(conteo).sort((a, b) => b[1] - a[1]);
    wrap.innerHTML = filas.length
      ? `<table class="detalle-table"><thead><tr><th>Alumno</th><th>Clases dictadas</th></tr></thead><tbody>${filas.map(([nombre, n]) => `<tr><td>${escapeHtml(nombre)}</td><td>${n}</td></tr>`).join("")}</tbody></table>`
      : '<p class="empty-state">Sin registros.</p>';
  }
  wrap.hidden = false;
}

let rentabilidadDetalleCache = { ingreso: [], costo: [], cobrado: [] };

async function calcularRentabilidad(wrap, reservas) {
  const paquetesSnap = await getDocs(collection(db, "paquetes"));
  const paquetesPagados = paquetesSnap.docs.map((d) => ({ id: d.id, ...d.data() })).filter((p) => p.pagado);

  // Clases sueltas registradas con su propio monto (ej. "Registrar clase ya
  // dictada"), que no pertenecen a ningún paquete — cuentan aparte. Solo
  // clases que ya pasaron: una clase de una clase semanal fija se autogenera hasta
  // 4 semanas por adelantado con su monto ya cargado, así que sin este
  // filtro aparecían como "ingreso ya ganado" clases que ni se dictaron.
  const reservasSueltas = reservas.filter((r) => r.estado === "confirmada" && !r.paqueteId && typeof r.montoCobrado === "number" && r.montoCobrado > 0 && fechaYaPaso(r.fecha, r.hora) && cuentaComoDada(r));

  if (paquetesPagados.length === 0 && reservasSueltas.length === 0) {
    wrap.innerHTML = '<p class="empty-state">Todavía no hay paquetes pagados ni clases sueltas con monto cargado para calcular rentabilidad.</p>';
    rentabilidadDetalleCache = { ingreso: [], costo: [], cobrado: [] };
    return;
  }

  const costoPromedioPistas = pistasCache.length
    ? pistasCache.reduce((sum, p) => sum + costoSinLuzDePista(p), 0) / pistasCache.length
    : 0;
  const costoProfesorHora = currentPerfil.costoHora || 0;

  let ingresoTotal = 0;
  let costoTotal = 0;
  let cobradoEfectivoTotal = 0;
  const detalleIngreso = [];
  const detalleCosto = [];
  const detalleCobrado = [];

  // Ingreso devengado: la plata de un paquete se reconoce EN PROPORCIÓN a
  // las clases que ya se dictaron, no toda junta el día que se paga -- si
  // cobraste un paquete de 4 y solo diste 1, hoy solo ganaste 1/4 de eso.
  // El resto no es ingreso todavía, aunque ya lo tengas en la mano (eso se
  // ve aparte, en "Cobrado en efectivo").
  paquetesPagados.forEach((paquete) => {
    const monto = paquete.monto || 0;
    cobradoEfectivoTotal += monto;
    const fechaActivacion = paquete.creadoEn?.seconds ? new Date(paquete.creadoEn.seconds * 1000 - 5 * 3600 * 1000).toISOString().slice(0, 10) : null;
    detalleCobrado.push({ concepto: `${escapeHtml(paquete.alumnoNombre || "")} — paquete ${escapeHtml(paquete.tipo || "")}`, monto, fecha: fechaActivacion });

    const clasesTotales = paquete.clasesTotales || 0;
    const clasesUsadas = Math.min(paquete.clasesUsadas || 0, clasesTotales);
    const devengado = clasesTotales > 0 ? (monto / clasesTotales) * clasesUsadas : 0;
    ingresoTotal += devengado;
    if (devengado > 0) {
      // Cada clase dictada del paquete aporta (monto / clases del paquete) en SU fecha;
      // lo que el contador del paquete marca como usado pero no tiene una clase con
      // fecha registrada se junta aparte, para que el total siga cuadrando.
      const valorClase = monto / clasesTotales;
      const alumnoHtml = escapeHtml(paquete.alumnoNombre || "");
      const notaPaquete = `paquete ${escapeHtml(paquete.tipo || "")}`;
      const dictadasConFecha = reservas
        .filter((r) => r.estado === "confirmada" && r.paqueteId === paquete.id && fechaYaPaso(r.fecha, r.hora) && cuentaComoDada(r))
        .sort((a, b) => a.fecha.localeCompare(b.fecha) || (a.hora || "").localeCompare(b.hora || ""))
        .slice(0, clasesUsadas);
      dictadasConFecha.forEach((r) => detalleIngreso.push({ fecha: r.fecha, alumno: alumnoHtml, nota: notaPaquete, monto: valorClase }));
      const sinFecha = clasesUsadas - dictadasConFecha.length;
      if (sinFecha > 0) {
        detalleIngreso.push({ fecha: null, alumno: alumnoHtml, nota: `${notaPaquete} · ${sinFecha} clase${sinFecha === 1 ? "" : "s"} sin fecha registrada`, monto: valorClase * sinFecha });
      }
    }
  });
  // Las clases sueltas se cobran la misma sesión en que se dictan, así que
  // ahí "devengado" y "cobrado en efectivo" ya son lo mismo.
  reservasSueltas.forEach((r) => {
    ingresoTotal += r.montoCobrado;
    cobradoEfectivoTotal += r.montoCobrado;
    detalleIngreso.push({ fecha: r.fecha, alumno: escapeHtml(r.alumnoNombre || ""), nota: "clase suelta", monto: r.montoCobrado });
    detalleCobrado.push({ concepto: `${escapeHtml(r.alumnoNombre || "")} — ${formatearFecha(r.fecha)}`, monto: r.montoCobrado, fecha: r.fecha });
  });

  // Costo: TODAS las clases confirmadas, vengan de un paquete o sueltas,
  // agrupadas por sesión real (misma pista+fecha+hora). Así, si una clase
  // grupal mezcla alumnos de paquete con alumnos sueltos, la cancha no se
  // cuenta de más por cada alumno de paquete (antes se cobraba la tarifa
  // completa de la pista por cada uno, sin dividir) y tu hora de profesor
  // se cuenta UNA sola vez por sesión, no una vez por alumno.
  // Solo clases que ya pasaron -- igual que Ingreso, una sesión de Grupo
  // fijo autogenerada para dentro de 3 semanas no te cuesta nada todavía.
  const confirmadas = reservas.filter((r) => r.estado === "confirmada" && fechaYaPaso(r.fecha, r.hora));
  const sesiones = new Map();
  confirmadas.forEach((r) => {
    const clave = `${r.pistaId}|${r.fecha}|${r.hora}`;
    if (!sesiones.has(clave)) sesiones.set(clave, []);
    sesiones.get(clave).push(r);
  });
  sesiones.forEach((reservasDeLaSesion) => {
    reservasDeLaSesion.forEach((r) => {
      const pista = pistasCache.find((p) => p.id === r.pistaId);
      // Una clase compartida usa UNA sola cancha: si el alumno no trae su
      // parte ya cargada (costoCanchaPagado), la hora de cancha se reparte
      // entre los alumnos de la sesión en vez de cobrarse completa a cada uno.
      const horaDeCancha = pista ? costoHoraDeCancha(pista, r.fecha, r.hora) : costoPromedioPistas;
      const costoCancha = typeof costoCanchaDe(r) === "number"
        ? costoCanchaDe(r)
        : horaDeCancha / reservasDeLaSesion.length;
      costoTotal += costoCancha;
      detalleCosto.push({ concepto: `${escapeHtml(r.alumnoNombre || "")} — ${formatearFecha(r.fecha)} (cancha)`, monto: costoCancha, tipo: "cancha", fecha: r.fecha });
    });
    // Si NADIE asistió, no hubo clase: la cancha igual se pagó, pero no tu hora.
    if (!reservasDeLaSesion.some(cuentaComoDada)) return;
    costoTotal += costoProfesorHora;
    const primera = reservasDeLaSesion[0];
    detalleCosto.push({ concepto: `${formatearFecha(primera.fecha)} ${primera.hora} — tu hora de clase`, monto: costoProfesorHora, tipo: "hora", fecha: primera.fecha });
  });

  const margenTotal = ingresoTotal - costoTotal;
  const margenPct = ingresoTotal ? Math.round((margenTotal / ingresoTotal) * 100) : 0;
  const sinDatos = costoPromedioPistas === 0 && costoProfesorHora === 0 && !confirmadas.some((r) => typeof costoCanchaDe(r) === "number");
  const pendienteDeDictar = cobradoEfectivoTotal - ingresoTotal;

  rentabilidadDetalleCache = { ingreso: detalleIngreso, costo: detalleCosto, cobrado: detalleCobrado, ingresoTotal, costoTotal, cobradoEfectivoTotal, margenTotal, margenPct };

  wrap.innerHTML = `
    <div class="card clickable" data-detalle-rent="ingreso"><div class="card-icon">💵</div><h3>S/ ${ingresoTotal.toFixed(0)}</h3><p>Ingreso devengado (solo clases ya dictadas)</p></div>
    <div class="card clickable" data-detalle-rent="costo"><div class="card-icon">🧾</div><h3>S/ ${costoTotal.toFixed(0)}</h3><p>Costo estimado (pista + tu hora)</p></div>
    <div class="card clickable" data-detalle-rent="margen"><div class="card-icon">${margenTotal >= 0 ? "📈" : "📉"}</div><h3>S/ ${margenTotal.toFixed(0)}</h3><p>Margen neto</p></div>
    <div class="card clickable" data-detalle-rent="margen"><div class="card-icon">%</div><h3>${margenPct}%</h3><p>Margen sobre ingreso</p></div>
    <div class="card clickable" data-detalle-rent="cobrado"><div class="card-icon">💰</div><h3>S/ ${cobradoEfectivoTotal.toFixed(0)}</h3><p>Cobrado en efectivo (incluye paquetes con clases pendientes)</p></div>
    ${sinDatos ? '<p class="empty-state" style="grid-column:1/-1;">⚠ No cargaste costo de pista ni tu costo por hora todavía, así que el costo estimado es S/0 y no refleja la realidad. Cargalos en pistas.html y en "Mis datos" (o el costo de pista específico al registrar cada clase suelta).</p>' : ""}
    ${pendienteDeDictar > 0.5 ? `<p class="field-hint" style="grid-column:1/-1;">De lo cobrado, S/ ${pendienteDeDictar.toFixed(0)} todavía son clases de paquete sin dictar — no cuentan como ingreso hasta que las des.</p>` : ""}
  `;
  wrap.querySelectorAll("[data-detalle-rent]").forEach((card) => {
    card.addEventListener("click", () => mostrarDetalleRentabilidad(card.dataset.detalleRent, card));
  });
}

// ---- Detalle al tocar una tarjeta de Rentabilidad ----
function mostrarDetalleRentabilidad(tipo, cardEl) {
  const wrap = document.getElementById("rentabilidad-detalle");
  const yaAbierto = !wrap.hidden && wrap.dataset.tipo === tipo;
  document.querySelectorAll('#rentabilidad [data-detalle-rent]').forEach((c) => c.classList.remove("activa"));
  if (yaAbierto) { wrap.hidden = true; wrap.dataset.tipo = ""; return; }
  wrap.dataset.tipo = tipo;
  document.querySelectorAll(`#rentabilidad [data-detalle-rent="${tipo}"]`).forEach((c) => c.classList.add("activa"));
  const { ingreso, costo, cobrado, ingresoTotal, costoTotal, cobradoEfectivoTotal, margenTotal, margenPct } = rentabilidadDetalleCache;
  // Los resúmenes de paquete (sin una fecha puntual) van primero; el resto,
  // ordenado por fecha (más reciente arriba) en vez del orden en que
  // llegaron de Firestore, que salía salteado.
  const ordenarPorFecha = (filas) => [...filas].sort((a, b) => {
    if (!a.fecha && !b.fecha) return 0;
    if (!a.fecha) return -1;
    if (!b.fecha) return 1;
    return b.fecha.localeCompare(a.fecha);
  });
  const tabla = (filas) => filas.length
    ? `<table class="detalle-table"><thead><tr><th>Concepto</th><th>Monto</th></tr></thead><tbody>${ordenarPorFecha(filas).map((f) => `<tr class="${f.tipo ? `fila-${f.tipo}` : ""}"><td>${f.concepto}</td><td>S/ ${f.monto.toFixed(0)}</td></tr>`).join("")}</tbody></table>`
    : '<p class="empty-state">Sin datos.</p>';

  // Ingreso: por día (más reciente arriba), con el total de cada día y, adentro, cada alumno.
  const tablaIngresoPorDia = (filas, totalLabel = "Total ingreso", itemHtml = (f) => `${f.alumno}${f.nota ? ` <span class="court-meta">· ${f.nota}</span>` : ""}`, ordenInterno = (a, b) => (a.alumno || "").localeCompare(b.alumno || "", "es")) => {
    if (!filas.length) return '<p class="empty-state">Sin datos.</p>';
    const porDia = new Map();
    filas.forEach((f) => {
      const clave = f.fecha || "";
      if (!porDia.has(clave)) porDia.set(clave, []);
      porDia.get(clave).push(f);
    });
    const dias = Array.from(porDia.keys()).sort((a, b) => (!a ? 1 : !b ? -1 : b.localeCompare(a)));
    const cuerpo = dias.map((dia) => {
      const delDia = porDia.get(dia).sort(ordenInterno);
      const totalDia = delDia.reduce((sum, f) => sum + f.monto, 0);
      return `<tr class="fila-dia"><td>${dia ? formatearFecha(dia) : "Sin fecha registrada"}</td><td>S/ ${totalDia.toFixed(0)}</td></tr>`
        + delDia.map((f) => `<tr class="fila-alumno"><td>${itemHtml(f)}</td><td>S/ ${f.monto.toFixed(0)}</td></tr>`).join("");
    }).join("");
    const total = filas.reduce((sum, f) => sum + f.monto, 0);
    return `<table class="detalle-table"><thead><tr><th>Día / alumno</th><th>Monto</th></tr></thead><tbody>${cuerpo}<tr class="fila-total"><td>${totalLabel}</td><td>S/ ${total.toFixed(0)}</td></tr></tbody></table>`;
  };

  if (tipo === "ingreso") {
    wrap.innerHTML = `<p class="field-hint">Solo lo que ya ganaste por clases realmente dictadas, por día. Cada clase de un paquete vale lo que costó el paquete dividido entre sus clases. Un paquete pagado pero sin empezar no suma acá todavía.</p>${tablaIngresoPorDia(ingreso)}`;
  }
  else if (tipo === "costo") {
    wrap.innerHTML = `<p class="field-hint"><span style="color:#b02a24; font-weight:700;">● Pista</span> = plata que le pagás al club &nbsp; <span style="color:#157347; font-weight:700;">● Tu hora</span> = tu ingreso por dictar la clase, no un gasto real</p>${tablaIngresoPorDia(costo, "Total costo", (f) => f.concepto, (a, b) => (a.tipo === b.tipo ? 0 : a.tipo === "cancha" ? -1 : 1))}`;
  }
  else if (tipo === "margen") {
    wrap.innerHTML = `<p>Ingreso devengado <strong>S/ ${(ingresoTotal || 0).toFixed(0)}</strong> − Costo <strong>S/ ${(costoTotal || 0).toFixed(0)}</strong> = Margen <strong>S/ ${(margenTotal || 0).toFixed(0)}</strong> (${margenPct || 0}% sobre el ingreso devengado).</p>`;
  }
  else if (tipo === "cobrado") {
    wrap.innerHTML = `<p class="field-hint">Plata que ya tenés en la mano, incluidos paquetes con clases todavía por dictar (S/ ${((cobradoEfectivoTotal || 0) - (ingresoTotal || 0)).toFixed(0)} de eso es a futuro). Los paquetes van en el día en que los activaste.</p>${tablaIngresoPorDia(cobrado, "Total cobrado", (f) => f.concepto, () => 0)}`;
  }
  wrap.hidden = false;
}

// ---- Estadísticas: alumnos, interesados, horarios y tipos de clase más demandados ----
let estadisticasDetalleCache = {};

function renderEstadisticas() {
  const wrap = document.getElementById("estadisticas");
  if (!wrap || !metricasReservasCache) return;

  const confirmadas = metricasReservasCache.filter((r) => r.estado === "confirmada" && cuentaComoDada(r));

  const porNivel = {};
  alumnosCache.forEach((a) => { porNivel[a.nivel || "Sin nivel"] = (porNivel[a.nivel || "Sin nivel"] || 0) + 1; });

  const interesadosActivos = interesadosGrupoCache.filter((i) => i.estado !== "descartado");
  const porEstadoInteresado = {};
  interesadosGrupoCache.forEach((i) => { porEstadoInteresado[i.estado] = (porEstadoInteresado[i.estado] || 0) + 1; });

  const porHorario = {};
  // Por CLASE, no por alumno: una clase compartida por 3 es 1 sola demanda de horario.
  agruparSesiones(confirmadas).forEach((r) => {
    const clave = `${diaDeSemana(r.fecha)} · ${horaAFranja(r.hora)}`;
    porHorario[clave] = (porHorario[clave] || 0) + 1;
  });
  const horarioTop = Object.entries(porHorario).sort((a, b) => b[1] - a[1])[0];

  const porTipo = {};
  confirmadas.forEach((r) => { porTipo[r.tipoClase || "Sin tipo"] = (porTipo[r.tipoClase || "Sin tipo"] || 0) + 1; });
  const tipoTop = Object.entries(porTipo).sort((a, b) => b[1] - a[1])[0];

  estadisticasDetalleCache = { porNivel, porEstadoInteresado, porHorario, porTipo };

  wrap.innerHTML = `
    <div class="card clickable" data-detalle-estad="alumnos"><div class="card-icon">🎓</div><h3>${alumnosCache.length}</h3><p>Alumnos registrados</p></div>
    <div class="card clickable" data-detalle-estad="interesados"><div class="card-icon">🙋</div><h3>${interesadosActivos.length}</h3><p>Interesados activos (${interesadosGrupoCache.length} en total)</p></div>
    <div class="card clickable" data-detalle-estad="horario"><div class="card-icon">🕒</div><h3>${horarioTop ? horarioTop[0] : "—"}</h3><p>Horario más demandado${horarioTop ? ` (${horarioTop[1]})` : ""}</p></div>
    <div class="card clickable" data-detalle-estad="tipo"><div class="card-icon">🎾</div><h3>${tipoTop ? tipoTop[0] : "—"}</h3><p>Tipo de clase más tomado${tipoTop ? ` (${tipoTop[1]})` : ""}</p></div>
  `;
  wrap.querySelectorAll("[data-detalle-estad]").forEach((card) => {
    card.addEventListener("click", () => mostrarDetalleEstadistica(card.dataset.detalleEstad, card));
  });
}

function mostrarDetalleEstadistica(tipo, cardEl) {
  const wrap = document.getElementById("estadisticas-detalle");
  const yaAbierto = !wrap.hidden && wrap.dataset.tipo === tipo;
  document.querySelectorAll('#estadisticas [data-detalle-estad]').forEach((c) => c.classList.remove("activa"));
  if (yaAbierto) { wrap.hidden = true; wrap.dataset.tipo = ""; return; }
  wrap.dataset.tipo = tipo;
  cardEl.classList.add("activa");
  const { porNivel, porEstadoInteresado, porHorario, porTipo } = estadisticasDetalleCache;
  const tablaConteo = (obj, colA) => {
    const filas = Object.entries(obj).sort((a, b) => b[1] - a[1]);
    return filas.length
      ? `<table class="detalle-table"><thead><tr><th>${colA}</th><th>Cantidad</th></tr></thead><tbody>${filas.map(([k, v]) => `<tr><td>${escapeHtml(k)}</td><td>${v}</td></tr>`).join("")}</tbody></table>`
      : '<p class="empty-state">Sin datos.</p>';
  };
  if (tipo === "alumnos") wrap.innerHTML = tablaConteo(porNivel, "Nivel");
  else if (tipo === "interesados") wrap.innerHTML = tablaConteo(porEstadoInteresado, "Estado");
  else if (tipo === "horario") wrap.innerHTML = tablaConteo(porHorario, "Día · franja");
  else if (tipo === "tipo") wrap.innerHTML = tablaConteo(porTipo, "Tipo de clase");
  wrap.hidden = false;
}

// ---- Seguimiento: riesgo de abandono, renovaciones, cobros pendientes ----
const DIAS_RIESGO_ABANDONO = 14;

// La jornada "¡Conociendo el Pádel!". Antes se llamaba "Jornada gratuita ¡Conociendo el Pádel!": se reconocen los dos nombres.
const TIPOS_JORNADA = [TIPOS_CLASE.find((g) => g.grupo === "Otros").opciones[0], "Jornada gratuita ¡Conociendo el Pádel!"];

async function cargarSeguimiento(uid) {
  const wrapRiesgo = document.getElementById("lista-riesgo");
  const wrapRenovar = document.getElementById("lista-renovar");
  const wrapCobros = document.getElementById("lista-cobros");
  const wrapLeads = document.getElementById("lista-leads");

  try {
    const [reservasSnap, paquetesSnap] = await Promise.all([
      getDocs(query(collection(db, "reservas"), where("profesorId", "==", uid))),
      getDocs(collection(db, "paquetes"))
    ]);
    const reservas = reservasSnap.docs.map((d) => d.data());
    const paquetes = paquetesSnap.docs.map((d) => ({ id: d.id, ...d.data() }));

    renderRiesgoAbandono(wrapRiesgo, reservas);
    renderPorRenovar(wrapRenovar, paquetes);
    renderCobrosPendientes(wrapCobros, paquetes);
    renderLeadsJornada(wrapLeads, reservas, paquetes);
  } catch (err) {
    mostrarErrorConsulta(wrapRiesgo, err);
    mostrarErrorConsulta(wrapRenovar, err);
    mostrarErrorConsulta(wrapCobros, err);
    mostrarErrorConsulta(wrapLeads, err);
  }
}

function renderLeadsJornada(wrap, reservas, paquetes) {
  const leads = reservas.filter((r) => TIPOS_JORNADA.includes(r.tipoClase) && fechaYaPaso(r.fecha, r.hora));
  if (leads.length === 0) {
    wrap.innerHTML = '<p class="empty-state">Nadie ha hecho la jornada ¡Conociendo el Pádel! todavía.</p>';
    return;
  }
  const alumnosConPaquete = new Set(paquetes.map((p) => p.alumnoId));
  wrap.innerHTML = leads.map((r) => {
    const convirtio = alumnosConPaquete.has(r.alumnoId);
    const alumno = alumnosCache.find((a) => a.id === r.alumnoId);
    const telefono = soloDigitos(alumno?.telefono);
    const texto = elegirMensaje([
      `Hola ${r.alumnoNombre}, ¿qué te pareció la jornada "Conociendo el Pádel"? Te cuento los paquetes para seguir jugando.`,
      `${r.alumnoNombre}, ¿cómo te fue en la jornada? Si te gustó, te paso los paquetes para que sigas jugando 🎾`,
      `Hola ${r.alumnoNombre}! Quería saber qué te pareció probar el pádel con nosotros — ¿seguimos con clases?`,
      `${r.alumnoNombre}, contame qué tal la jornada — tengo paquetes que te pueden interesar para continuar.`
    ]);
    const link = !convirtio && telefono
      ? `<a class="btn btn-whatsapp btn-small" target="_blank" rel="noopener" href="https://wa.me/${telefono}?text=${encodeURIComponent(texto)}">Dar seguimiento</a>`
      : "";
    return `
      <div class="request-card">
        <div class="request-info">
          <p class="request-title">${escapeHtml(r.alumnoNombre)}</p>
          <p>Jornada: ${formatearFecha(r.fecha)}</p>
        </div>
        <span class="badge ${convirtio ? "badge-confirmada" : "badge-pendiente"}">${convirtio ? "✓ Convirtió" : "Sin paquete aún"}</span>
        ${link}
      </div>`;
  }).join("");
  activarPausaEnvioMasivo(wrap);
}

function renderRiesgoAbandono(wrap, reservas) {
  const hoyStr = hoyLima();
  const enRiesgo = alumnosCache.map((a) => {
    const confirmadasAlumno = reservas.filter((r) => r.alumnoId === a.id && r.estado === "confirmada" && cuentaComoDada(r));
    const ultimaFecha = confirmadasAlumno.map((r) => r.fecha).sort().pop();
    const diasSinClase = ultimaFecha
      ? diasEntreFechas(ultimaFecha, hoyStr)
      : null;
    return { alumno: a, ultimaFecha, diasSinClase };
  }).filter((x) => x.diasSinClase === null || x.diasSinClase >= DIAS_RIESGO_ABANDONO);

  if (enRiesgo.length === 0) {
    wrap.innerHTML = '<p class="empty-state">Todos tus alumnos tuvieron clase en los últimos ' + DIAS_RIESGO_ABANDONO + ' días.</p>';
    return;
  }

  wrap.innerHTML = enRiesgo.map(({ alumno, ultimaFecha, diasSinClase }) => {
    const telefono = soloDigitos(alumno.telefono);
    const texto = elegirMensaje([
      `Hola ${alumno.nombre}, hace tiempo no te vemos por la academia — ¿coordinamos tu próxima clase de pádel?`,
      `${alumno.nombre}, ¿cómo vas? Hace rato no jugamos — ¿te animas a coordinar una clase?`,
      `Hola ${alumno.nombre}! Te extrañamos en la pista, ¿vemos horario para tu próxima clase?`,
      `${alumno.nombre}, ¿seguimos con las clases? Cuando quieras coordinamos un horario.`
    ]);
    const link = telefono ? `<a class="btn btn-whatsapp btn-small" target="_blank" rel="noopener" href="https://wa.me/${telefono}?text=${encodeURIComponent(texto)}">Escribirle</a>` : "";
    return `
      <div class="request-card">
        <div class="request-info">
          <p class="request-title">${escapeHtml(alumno.nombre)}</p>
          <p>${ultimaFecha ? `Última clase: ${formatearFecha(ultimaFecha)} (${diasSinClase} días)` : "Nunca tuvo una clase confirmada"}</p>
        </div>
        ${link}
      </div>`;
  }).join("");
  activarPausaEnvioMasivo(wrap);
}

function renderPorRenovar(wrap, paquetes) {
  const porRenovar = paquetes.filter((p) => p.clasesTotales - p.clasesUsadas <= 1);
  if (porRenovar.length === 0) {
    wrap.innerHTML = '<p class="empty-state">Ningún paquete está por agotarse.</p>';
    return;
  }
  wrap.innerHTML = porRenovar.map((p) => {
    const alumno = alumnosCache.find((a) => a.id === p.alumnoId);
    const telefono = soloDigitos(alumno?.telefono);
    const restantes = p.clasesTotales - p.clasesUsadas;
    const estadoPaquete = restantes <= 0 ? "ya usaste todas las clases de tu paquete" : "te queda solo " + restantes + " clase de tu paquete";
    const texto = elegirMensaje([
      `Hola ${p.alumnoNombre}, ${estadoPaquete} "${p.tipo}" — ¿coordinamos la renovación?`,
      `${p.alumnoNombre}, ${estadoPaquete} "${p.tipo}". ¿Vemos la renovación para que sigas sin parar?`,
      `Hola ${p.alumnoNombre}! Tu paquete "${p.tipo}" está por acabarse — ¿renovamos?`,
      `${p.alumnoNombre}, ${estadoPaquete} "${p.tipo}" — avísame si querés renovar.`
    ]);
    const link = telefono ? `<a class="btn btn-whatsapp btn-small" target="_blank" rel="noopener" href="https://wa.me/${telefono}?text=${encodeURIComponent(texto)}">Ofrecer renovación</a>` : "";
    return `
      <div class="request-card">
        <div class="request-info">
          <p class="request-title">${escapeHtml(p.alumnoNombre)} — ${p.tipo}</p>
          <p>${restantes <= 0 ? "Agotado" : `${restantes} clase restante`}</p>
        </div>
        ${link}
      </div>`;
  }).join("");
  activarPausaEnvioMasivo(wrap);
}

function renderCobrosPendientes(wrap, paquetes) {
  const pendientes = paquetes.filter((p) => !p.pagado);
  if (pendientes.length === 0) {
    wrap.innerHTML = '<p class="empty-state">No hay cobros pendientes.</p>';
    return;
  }
  wrap.innerHTML = pendientes.map((p) => {
    const alumno = alumnosCache.find((a) => a.id === p.alumnoId);
    const telefono = soloDigitos(alumno?.telefono);
    const texto = elegirMensaje([
      `Hola ${p.alumnoNombre}, te recuerdo que el pago de tu paquete "${p.tipo}" (S/ ${p.monto}) está pendiente.`,
      `${p.alumnoNombre}, cuando puedas me pasas el pago de tu paquete "${p.tipo}" (S/ ${p.monto})? Gracias!`,
      `Hola ${p.alumnoNombre}! Quedó pendiente el pago de "${p.tipo}" (S/ ${p.monto}) — me avisás cuando lo hagas.`,
      `${p.alumnoNombre}, te escribo por el pago de tu paquete "${p.tipo}" (S/ ${p.monto}), sigue pendiente.`
    ]);
    const link = telefono ? `<a class="btn btn-whatsapp btn-small" target="_blank" rel="noopener" href="https://wa.me/${telefono}?text=${encodeURIComponent(texto)}">Cobrar</a>` : "";
    return `
      <div class="request-card">
        <div class="request-info">
          <p class="request-title">${escapeHtml(p.alumnoNombre)} — ${p.tipo}</p>
          <p>S/ ${p.monto}</p>
        </div>
        ${link}
      </div>`;
  }).join("");
  activarPausaEnvioMasivo(wrap);
}

// ---- Lista de espera ----
function cargarEsperas() {
  const wrap = document.getElementById("lista-esperas");
  onSnapshot(collection(db, "esperas"), (snap) => {
    if (snap.empty) {
      wrap.innerHTML = '<p class="empty-state">Nadie está esperando un horario ahora mismo.</p>';
      return;
    }
    const esperas = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (a.creadoEn?.seconds || 0) - (b.creadoEn?.seconds || 0));
    wrap.innerHTML = esperas.map((e) => {
      const telefono = soloDigitos(e.alumnoTelefono);
      const texto = elegirMensaje([
        `Hola ${e.alumnoNombre}, se liberó el horario que esperabas: ${e.pistaNombre}, ${formatearFecha(e.fecha)} ${e.hora} hrs. ¿Lo confirmamos?`,
        `${e.alumnoNombre}, buenas noticias: se abrió el horario que querías — ${e.pistaNombre}, ${formatearFecha(e.fecha)} ${e.hora} hrs. ¿Te lo reservo?`,
        `Hola ${e.alumnoNombre}! Justo se liberó ${e.pistaNombre} el ${formatearFecha(e.fecha)} a las ${e.hora} hrs — ¿lo tomas?`,
        `${e.alumnoNombre}, tu horario en ${e.pistaNombre} (${formatearFecha(e.fecha)} ${e.hora} hrs) ya está libre. ¿Confirmamos?`
      ]);
      const link = telefono ? `<a class="btn btn-whatsapp btn-small" target="_blank" rel="noopener" href="https://wa.me/${telefono}?text=${encodeURIComponent(texto)}">Avisarle</a>` : "";
      return `
        <div class="request-card">
          <div class="request-info">
            <p class="request-title">${escapeHtml(e.alumnoNombre)}${e.tipoClase ? " — " + e.tipoClase : ""}</p>
            <p>${e.pistaNombre} · ${formatearFecha(e.fecha)} · ${e.hora} hrs</p>
          </div>
          ${link}
        </div>`;
    }).join("");
    activarPausaEnvioMasivo(wrap);
  }, (err) => mostrarErrorConsulta(wrap, err));
}

// ---- Grupo nuevo: turnos e interesados ("¿Eres nuevo en el pádel?" en la web) ----

document.getElementById("form-turno").addEventListener("submit", async (e) => {
  e.preventDefault();
  const msg = document.getElementById("turno-msg");
  const nombre = document.getElementById("tg-nombre").value.trim();
  const horarioTexto = document.getElementById("tg-horario").value.trim();
  const fecha = document.getElementById("tg-fecha").value || null;
  const cupoTotal = Number(document.getElementById("tg-cupo").value) || 1;
  const tipo = document.getElementById("tg-tipo").value;
  const sede = document.getElementById("tg-sede").value;
  const cupoUsado = Math.min(cupoTotal, Math.max(0, Number(document.getElementById("tg-usado").value) || 0));
  try {
    await addDoc(collection(db, "turnos_grupales"), {
      nombre, horarioTexto, fecha, sede, cupoTotal, tipo, activo: true, cupoUsado, creadoEn: serverTimestamp()
    });
    e.target.reset();
    document.getElementById("tg-cupo").value = 4;
    document.getElementById("tg-usado").value = 0;
    msg.textContent = "Convocatoria agregada."; msg.className = "form-msg ok";
  } catch (err) {
    msg.textContent = "No se pudo agregar: " + err.message; msg.className = "form-msg error";
  }
});

// Próxima fecha (desde hoy) en que cae un día de la semana dado, para poder
// ordenar cronológicamente turnos recurrentes (sin fecha propia, ej.
// "Lunes, 6:00 – 8:00 am") junto con turnos puntuales (con fecha, ej. la
// clínica mensual) en una sola lista por "qué sigue primero".
function proximaFechaDia(diaNombre) {
  const idx = DIAS.indexOf(diaNombre);
  if (idx === -1) return null;
  const hoy = hoyLima();
  const hoyIdx = diaSemanaIdxFecha(hoy); // 0=Lunes...6=Domingo, mismo orden que DIAS
  const delta = (idx - hoyIdx + 7) % 7;
  return sumarDiasFecha(hoy, delta);
}

function fechaDeOrden(t) {
  if (t.fecha) return t.fecha;
  const dia = (t.horarioTexto || "").split(",")[0].trim();
  return proximaFechaDia(dia) || "9999-99-99";
}

function cargarTurnosGrupales() {
  onSnapshot(collection(db, "turnos_grupales"), (snap) => {
    turnosGrupalesCache = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => fechaDeOrden(a).localeCompare(fechaDeOrden(b)));
    renderTurnos();
    poblarSelectTurnoManual();
  }, (err) => mostrarErrorConsulta(document.getElementById("lista-turnos"), err));
}

function poblarSelectTurnoManual() {
  const select = document.getElementById("im-turno");
  const valorPrevio = select.value;
  select.innerHTML = '<option value="">Sin convocatoria por ahora</option>' + turnosGrupalesCache
    .map((t) => `<option value="${t.id}">${escapeHtml(t.nombre)} — ${t.fecha ? formatearFechaLarga(t.fecha) + ", " : ""}${escapeHtml(t.horarioTexto)}</option>`)
    .join("");
  if (turnosGrupalesCache.some((t) => t.id === valorPrevio)) select.value = valorPrevio;
}

document.getElementById("btn-copiar-link-disp").addEventListener("click", async () => {
  const msg = document.getElementById("copiar-link-disp-msg");
  const texto = "Hola! Para armar tu clase contame tu disponibilidad acá: https://academiadepadel.pe/disponibilidad.html — así cruzo mejor los horarios.";
  try {
    await navigator.clipboard.writeText(texto);
    msg.textContent = "Copiado — pegalo en WhatsApp.";
    msg.className = "form-msg ok";
  } catch {
    msg.textContent = texto;
    msg.className = "form-msg";
  }
});

let dispGridInteresadoManual = construirGrillaDisponibilidad(document.getElementById("im-disponibilidad"));
document.getElementById("im-disp-todo").addEventListener("click", () => dispGridInteresadoManual.seleccionarTodo(true));
document.getElementById("im-disp-ninguno").addEventListener("click", () => dispGridInteresadoManual.seleccionarTodo(false));

document.getElementById("form-interesado-manual").addEventListener("submit", async (e) => {
  e.preventDefault();
  const msg = document.getElementById("interesado-manual-msg");
  const nombre = document.getElementById("im-nombre").value.trim();
  const whatsapp = document.getElementById("im-whatsapp").value.trim();
  const nivel = document.getElementById("im-nivel").value;
  const turnoId = document.getElementById("im-turno").value;
  const notas = document.getElementById("im-notas").value.trim();
  const disponibilidad = dispGridInteresadoManual.obtenerSeleccion();
  // El turno es opcional: sin turno queda como interesado "suelto" (se le arma grupo después).
  const turno = turnosGrupalesCache.find((t) => t.id === turnoId) || null;
  try {
    await addDoc(collection(db, "interesados_grupo"), {
      nombre, whatsapp, email: "",
      nivel,
      turnoId: turno ? turno.id : "",
      turnoNombre: turno ? turno.nombre : "",
      estado: "nuevo",
      origen: "manual",
      disponibilidad,
      notas,
      creadoEn: serverTimestamp()
    });
    if (turno) {
      try {
        await updateDoc(doc(db, "turnos_grupales", turno.id), { cupoUsado: increment(1) });
      } catch {
        // No bloquea si el contador público no se pudo actualizar.
      }
    }
    e.target.reset();
    dispGridInteresadoManual = construirGrillaDisponibilidad(document.getElementById("im-disponibilidad"));
    msg.textContent = turno ? `Agregado a "${turno.nombre}".` : `${nombre} agregado como interesado (sin convocatoria).`;
    msg.className = "form-msg ok";
  } catch (err) {
    msg.textContent = "No se pudo agregar: " + err.message;
    msg.className = "form-msg error";
  }
});

const SEDES_TURNO = [["", "A coordinar"], ["x3", "Club adidas X3"], ["once", "La Once"], ["benavides", "Benavides"], ["molina", "Top Pádel La Molina"]];

function renderTurnos() {
  const wrap = document.getElementById("lista-turnos");
  if (!turnosGrupalesCache.length) {
    wrap.innerHTML = '<p class="empty-state">Todavía no creaste ninguna convocatoria — agregá una arriba para que aparezca en la web.</p>';
    return;
  }
  wrap.innerHTML = "";
  turnosGrupalesCache.forEach((t) => {
    const interesados = interesadosGrupoCache.filter((i) => i.turnoId === t.id && i.estado !== "descartado");
    const libres = Math.max(0, t.cupoTotal - (t.cupoUsado || 0));
    const sedeTxt = (SEDES_TURNO.find(([id]) => id === (t.sede || "")) || SEDES_TURNO[0])[1];
    const fechaPasada = t.fecha && fechaYaPaso(t.fecha);
    const card = document.createElement("div");
    card.className = "court-card";
    card.innerHTML = `
      <h3>${escapeHtml(t.nombre)} ${t.tipo === "clinica-gratuita" ? '<span class="badge badge-pendiente">Clínica mensual</span>' : ""}</h3>
      ${t.fecha ? `<p class="court-meta"><strong>${formatearFechaLarga(t.fecha)}</strong>${fechaPasada ? ' <span class="badge badge-rechazada">Fecha pasada</span>' : ""}</p>` : ""}
      <p class="court-meta">${escapeHtml(t.horarioTexto)} · Sede: ${escapeHtml(sedeTxt)}</p>
      <p>
        <span class="badge ${libres ? "badge-confirmada" : "badge-pendiente"}">${libres ? `${libres} de ${t.cupoTotal} libres en la web` : "Lleno en la web"}</span>
        <span class="badge">${interesados.length} anotados</span>
        <span class="badge ${t.activo ? "badge-confirmada" : "badge-rechazada"}">${t.activo ? "Abierto en la web" : "Cerrado"}</span>
      </p>
      <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:8px;">
        <button class="btn btn-outline btn-small" type="button" data-toggle-activo>${t.activo ? "Cerrar convocatoria" : "Abrir convocatoria"}</button>
        <button class="btn btn-outline btn-small" type="button" data-toggle-editar>Editar</button>
        <button class="btn btn-outline btn-small" type="button" data-borrar>Borrar</button>
      </div>
      <div class="form-grid" data-editar-form hidden style="margin:10px 0;">
        <div class="field"><label>Nombre</label><input type="text" data-campo="nombre" value="${escapeHtml(t.nombre)}"></div>
        <div class="field"><label>Horario</label><input type="text" data-campo="horarioTexto" value="${escapeHtml(t.horarioTexto)}"></div>
        <div class="field"><label>Sede</label><select data-campo="sede">${SEDES_TURNO.map(([id, n]) => `<option value="${id}"${id === (t.sede || "") ? " selected" : ""}>${n}</option>`).join("")}</select></div>
        <div class="field"><label>Fecha puntual (opcional)</label><input type="date" data-campo="fecha" value="${t.fecha || ""}"></div>
        <div class="field"><label>Cupos totales</label><input type="number" min="1" data-campo="cupoTotal" value="${t.cupoTotal}"></div>
        <div class="field"><label>Ya ocupados</label><input type="number" min="0" data-campo="cupoUsado" value="${t.cupoUsado || 0}"></div>
        <button class="btn btn-primary btn-small" type="button" data-guardar-turno>Guardar</button>
      </div>
      <p class="form-msg"></p>`;
    const form = card.querySelector("[data-editar-form]");
    const msg = card.querySelector(".form-msg");
    card.querySelector("[data-toggle-activo]").addEventListener("click", async () => {
      try { await updateDoc(doc(db, "turnos_grupales", t.id), { activo: !t.activo }); }
      catch (err) { msg.textContent = "No se pudo cambiar: " + err.message; msg.className = "form-msg error"; }
    });
    card.querySelector("[data-toggle-editar]").addEventListener("click", () => { form.hidden = !form.hidden; });
    card.querySelector("[data-guardar-turno]").addEventListener("click", async () => {
      const nombre = form.querySelector('[data-campo="nombre"]').value.trim();
      const horarioTexto = form.querySelector('[data-campo="horarioTexto"]').value.trim();
      const fecha = form.querySelector('[data-campo="fecha"]').value || null;
      const cupoTotal = Number(form.querySelector('[data-campo="cupoTotal"]').value) || 1;
      const sede = form.querySelector('[data-campo="sede"]').value;
      const cupoUsado = Math.min(cupoTotal, Math.max(0, Number(form.querySelector('[data-campo="cupoUsado"]').value) || 0));
      try {
        await updateDoc(doc(db, "turnos_grupales", t.id), { nombre, horarioTexto, fecha, sede, cupoTotal, cupoUsado });
        msg.textContent = "Guardado."; msg.className = "form-msg ok";
      } catch (err) { msg.textContent = "No se pudo guardar: " + err.message; msg.className = "form-msg error"; }
    });
    card.querySelector("[data-borrar]").addEventListener("click", async () => {
      if (!confirm(`¿Borrar la convocatoria "${t.nombre}"? Los interesados que ya se anotaron no se borran.`)) return;
      try { await deleteDoc(doc(db, "turnos_grupales", t.id)); }
      catch (err) { msg.textContent = "No se pudo borrar: " + err.message; msg.className = "form-msg error"; }
    });
    wrap.appendChild(card);
  });
}

const ESTADOS_INTERESADO = ["nuevo", "contactado", "descartado"];
const BADGE_POR_ESTADO_INTERESADO = { nuevo: "badge-pendiente", contactado: "badge-confirmada", descartado: "badge-rechazada" };
// "descartado" es el valor que ya existía en Firestore -- se muestra como
// "Archivado" (no se borra nada, solo se saca de la vista por defecto).
const LABEL_ESTADO_INTERESADO = { nuevo: "nuevo", contactado: "contactado", descartado: "archivado" };
let filtroInteresados = "activos"; // activos | archivados | todos

// Nivel de interesado (texto largo del widget/link) -> nivel corto de
// alumno, al convertir uno en el otro. Sin match (ej. vino del link
// directo, sin nivel) cae en "Inicial" por defecto.
const NIVEL_INTERESADO_A_ALUMNO = {
  "Nunca jugué pádel ni un deporte de raqueta": "Inicial",
  "Ya jugué pádel algunas veces, pero recién estoy empezando": "Inicial",
  "Jugué tenis, frontón u otro deporte de raqueta, pero nunca pádel": "Inicial-Intermedio",
  "Mantengo peloteo con control básico y rebote simple, busco regularidad y táctica": "Intermedio"
};

document.querySelectorAll("[data-filtro-interesado]").forEach((btn) => {
  btn.addEventListener("click", () => {
    filtroInteresados = btn.dataset.filtroInteresado;
    document.querySelectorAll("[data-filtro-interesado]").forEach((b) => b.classList.toggle("activo", b === btn));
    renderInteresados();
  });
});

function cargarInteresadosGrupo() {
  onSnapshot(collection(db, "interesados_grupo"), (snap) => {
    interesadosGrupoCache = snap.docs.map((d) => ({ id: d.id, ...d.data() }))
      .sort((a, b) => (b.creadoEn?.seconds || 0) - (a.creadoEn?.seconds || 0));
    recalcularGuia();
    renderTurnos();
    renderInteresados();
    renderSugerenciasGrupo();
    renderGruposConCupo();
    renderEstadisticas();
  }, (err) => mostrarErrorConsulta(document.getElementById("lista-interesados"), err));
}

// ---- Sugerencias de grupo nuevo (interesados que coinciden en día/horario) ----
// Mismo mínimo que "Confirmación garantizada desde 2 personas" en la web: con
// 2 que calcen ya alcanza para avisar.
const UMBRAL_SUGERENCIA_GRUPO = 2;

function renderSugerenciasGrupo() {
  const wrap = document.getElementById("sugerencias-grupo");
  const candidatos = interesadosGrupoCache.filter((i) =>
    i.estado !== "descartado" && !i.alumnoId && (i.disponibilidad || []).length
  );
  if (candidatos.length < UMBRAL_SUGERENCIA_GRUPO) { wrap.innerHTML = ""; return; }

  const sugerencias = [];
  DIAS.forEach((dia) => {
    FRANJAS.forEach((franja) => {
      const coinciden = candidatos.filter((i) => estaDisponible(i.disponibilidad, dia, franja));
      if (coinciden.length >= UMBRAL_SUGERENCIA_GRUPO) sugerencias.push({ dia, franja, personas: coinciden });
    });
  });
  if (!sugerencias.length) { wrap.innerHTML = ""; return; }

  sugerencias.sort((a, b) => b.personas.length - a.personas.length);
  const top = sugerencias.slice(0, 5);

  wrap.innerHTML = `
    <div class="callout" style="margin-bottom:18px;">
      <span class="callout-icon" aria-hidden="true">💡</span>
      <div style="flex:1;">
        <p><strong>Posibles grupos nuevos</strong> — varios interesados coinciden en el mismo horario. Verifica tu disponibilidad y la de la pista en "Cruce de disponibilidad" antes de abrir el turno.</p>
        <div id="sugerencias-grupo-lista"></div>
      </div>
    </div>`;

  const lista = wrap.querySelector("#sugerencias-grupo-lista");
  top.forEach((s) => {
    // Alumnos ya registrados que también tienen esa disponibilidad -- no
    // cuentan como "interesados nuevos", pero suman para ver si de verdad
    // conviene abrir el turno (quizás ya hay 3 alumnos sueltos que calzan).
    const alumnosCoinciden = alumnosCache.filter((a) => (a.disponibilidad || []).length && estaDisponible(a.disponibilidad, s.dia, s.franja));

    const card = document.createElement("div");
    card.style.cssText = "margin-top:10px; padding-top:10px; border-top:1px solid var(--border);";
    const chips = s.personas.map((i) => {
      const tel = soloDigitos(i.whatsapp);
      const otros = s.personas.length - 1;
      const gente = otros > 0 ? `${otros} persona${otros === 1 ? "" : "s"} más` : "gente";
      const texto = elegirMensaje([
        `Hola ${i.nombre}, tengo ${gente} interesada en jugar el ${s.dia.toLowerCase()} de ${s.franja} hrs — ¿confirmás que seguís interesado? Si me confirman todos, abro el grupo ya.`,
        `${i.nombre}, ya casi cierro un grupo el ${s.dia.toLowerCase()} de ${s.franja} hrs con ${gente} — ¿seguís interesado? Confirmame y lo armamos.`,
        `Hola ${i.nombre}! Tengo ${gente} para el ${s.dia.toLowerCase()} ${s.franja} hrs — si me confirmás, abrimos el grupo.`,
        `${i.nombre}, ¿va lo del ${s.dia.toLowerCase()} de ${s.franja} hrs? Tengo ${gente} esperando tu confirmación para abrir el grupo.`
      ]);
      return tel
        ? `<a class="badge badge-confirmada" target="_blank" rel="noopener" style="text-decoration:none;" href="https://wa.me/${tel}?text=${encodeURIComponent(texto)}">${escapeHtml(i.nombre)}</a>`
        : `<span class="badge badge-confirmada">${escapeHtml(i.nombre)}</span>`;
    }).join(" ");
    const chipsAlumnos = alumnosCoinciden.map((a) => {
      const tel = soloDigitos(a.whatsapp || a.telefono);
      const texto = elegirMensaje([
        `Hola ${a.nombre}, estoy armando un grupo fijo el ${s.dia.toLowerCase()} de ${s.franja} hrs, justo tu horario — ¿te sumás?`,
        `${a.nombre}, tengo la oportunidad de armar un grupo fijo el ${s.dia.toLowerCase()} ${s.franja} hrs — calza con tu disponibilidad, ¿te animas?`,
        `Hola ${a.nombre}! ¿Te interesaría un grupo fijo el ${s.dia.toLowerCase()} de ${s.franja} hrs? Justo es tu horario.`,
        `${a.nombre}, ¿te sumás a un grupo el ${s.dia.toLowerCase()} ${s.franja} hrs? Encaja con tu disponibilidad.`
      ]);
      return tel
        ? `<a class="badge badge-pendiente" target="_blank" rel="noopener" style="text-decoration:none;" href="https://wa.me/${tel}?text=${encodeURIComponent(texto)}">${escapeHtml(a.nombre)}</a>`
        : `<span class="badge badge-pendiente">${escapeHtml(a.nombre)}</span>`;
    }).join(" ");
    card.innerHTML = `
      <p><strong>${escapeHtml(s.dia)} · ${escapeHtml(s.franja)}</strong> — ${alumnosCoinciden.length} alumno${alumnosCoinciden.length === 1 ? "" : "s"} y ${s.personas.length} interesado${s.personas.length === 1 ? "" : "s"} coinciden</p>
      <p class="court-meta" style="margin:4px 0 2px;">Pediles que confirmen (toca el nombre para abrir WhatsApp):</p>
      <p style="margin:0 0 6px;">${chips}</p>
      ${chipsAlumnos ? `<p class="court-meta" style="margin:4px 0 2px;">Alumnos que ya tienen clase y también calzan en ese horario:</p><p style="margin:0 0 6px;">${chipsAlumnos}</p>` : ""}
      <button class="btn btn-outline btn-small" type="button" data-prefill-turno>Prellenar convocatoria con este horario</button>`;
    card.querySelector("[data-prefill-turno]").addEventListener("click", () => {
      const nombreInput = document.getElementById("tg-nombre");
      document.getElementById("tg-horario").value = `${s.dia}, ${s.franja.replace("–", " - ")} hrs`;
      nombreInput.value = `${s.dia} ${s.franja}`;
      nombreInput.scrollIntoView({ behavior: "smooth", block: "center" });
      nombreInput.focus();
    });
    lista.appendChild(card);
  });
  activarPausaEnvioMasivo(lista);
}

// ---- Grupos fijos con cupo libre: a qué interesados ofrecérselos ----
// Solo se listan los grupos donde sumar a una persona más deja la clase en positivo
// (cubre pista + tu hora), calculado en el peor caso: alumno nuevo con paquete de
// 8 clases a precio de la página y 10% de descuento de referido.
const PRECIO_CLASE_NUEVO_PEOR_CASO = 54; // S/ 480 / 8 clases, menos 10%

function valorClaseDeAlumno(alumnoId, g) {
  // Su paquete más reciente marca lo que paga por clase (las clases de un grupo fijo se
  // descuentan al agendarse, así que el paquete puede figurar "lleno" aunque siga vigente).
  const p = paquetesCache
    .filter((x) => x.alumnoId === alumnoId && x.clasesTotales && x.monto)
    .sort((a, b) => (b.creadoEn?.seconds || 0) - (a.creadoEn?.seconds || 0))[0];
  if (p) return p.monto / p.clasesTotales;
  return typeof g.montoCobrado === "number" && g.montoCobrado > 0 ? g.montoCobrado : PRECIO_CLASE_NUEVO_PEOR_CASO;
}

function renderGruposConCupo() {
  const wrap = document.getElementById("grupos-con-cupo");
  if (!wrap) return;
  const abiertos = gruposCache.filter((g) => g.activo !== false && (g.miembroIds || []).length < (g.cupoMaximo || CUPO_GRUPO));
  if (!abiertos.length) { wrap.innerHTML = ""; return; }
  const costoProfesor = currentPerfil?.costoHora || 0;
  const interesados = interesadosGrupoCache.filter((i) => i.estado !== "descartado" && !i.alumnoId && (i.disponibilidad || []).length);
  const soles = (v) => `${v < 0 ? "−" : "+"}S/ ${Math.abs(Math.round(v))}`;
  const filas = abiertos.map((g) => {
    const pista = pistasCache.find((p) => p.id === g.pistaId);
    const dias = diasDeGrupo(g);
    const fecha = dias.length ? proximaFechaDia(dias[0]) : null;
    const horas = (Number(g.duracionMin) || 60) / 60;
    const costoHora = (pista ? costoHoraDeCancha(pista, fecha, g.hora) : 0) + costoProfesor;
    const r = rentabilidadGrupo({ costoHora, horas, ingresosMiembros: (g.miembroIds || []).map((id) => valorClaseDeAlumno(id, g)), precioNuevo: PRECIO_CLASE_NUEVO_PEOR_CASO });
    const franja = horaAFranja(g.hora);
    const calzan = interesados.filter((i) => dias.some((d) => estaDisponible(i.disponibilidad, d, franja)));
    return { g, dias, pista, r, calzan, miembros: (g.miembroIds || []).length, cupos: (g.cupoMaximo || CUPO_GRUPO) - (g.miembroIds || []).length };
  });
  const convienen = filas.filter((f) => f.pista && f.r.conviene);
  const ocultos = filas.length - convienen.length;
  if (!convienen.length) {
    wrap.innerHTML = `<p class="court-meta" style="margin-bottom:12px;">Grupos con cupo: ${filas.length}, pero ninguno te conviene ofrecer — aun sumando a una persona, no cubren pista + tu hora.</p>`;
    return;
  }
  wrap.innerHTML = `
    <div class="callout" style="margin-bottom:18px;">
      <span class="callout-icon" aria-hidden="true">🎾</span>
      <div style="flex:1;">
        <p><strong>Grupos con cupo para sumar interesados</strong> — solo los que te convienen: con una persona más, la clase cubre pista + tu hora (peor caso: paquete de 8 con 10% de referido, S/ ${PRECIO_CLASE_NUEVO_PEOR_CASO} por clase).</p>
        <div data-lista-cupos></div>
        ${ocultos ? `<p class="court-meta" style="margin-top:8px;">${ocultos} grupo(s) con cupo no se muestran: aun sumando a alguien no cubren pista + tu hora.</p>` : ""}
      </div>
    </div>`;
  const lista = wrap.querySelector("[data-lista-cupos]");
  convienen.forEach(({ g, dias, pista, r, calzan, miembros, cupos }) => {
    const pistaNombre = (pista.nombre || g.pistaNombre || "").split(" —")[0];
    const chips = calzan.map((i) => {
      const tel = soloDigitos(i.whatsapp);
      const texto = `Hola ${i.nombre}! Tengo un grupo de pádel los ${textoDias(dias).toLowerCase()} a las ${g.hora} en ${pistaNombre} y le ${cupos === 1 ? "queda 1 cupo" : `quedan ${cupos} cupos`}. Calza con tu disponibilidad, ¿te sumas?`;
      return tel
        ? `<a class="badge badge-confirmada" target="_blank" rel="noopener" style="text-decoration:none;" href="https://wa.me/${tel}?text=${encodeURIComponent(texto)}">${escapeHtml(i.nombre)}</a>`
        : `<span class="badge badge-confirmada">${escapeHtml(i.nombre)}</span>`;
    }).join(" ");
    const card = document.createElement("div");
    card.style.cssText = "margin-top:10px; padding-top:10px; border-top:1px solid var(--border);";
    card.innerHTML = `
      <p><strong>${escapeHtml(g.nombre || "Grupo")}</strong> · ${escapeHtml(textoDias(dias))} ${escapeHtml(g.hora || "")} · ${escapeHtml(pistaNombre)} — ${miembros} alumno${miembros === 1 ? "" : "s"}, ${cupos} cupo${cupos === 1 ? "" : "s"} libre${cupos === 1 ? "" : "s"}</p>
      <p class="court-meta" style="margin:4px 0;">Hoy deja ${soles(r.margen)} por clase sobre pista + tu hora; con 1 alumno más, ${soles(r.margenCon1)}.</p>
      ${chips ? `<p class="court-meta" style="margin:4px 0 2px;">Interesados que calzan (toca el nombre para abrir WhatsApp):</p><p style="margin:0 0 6px;">${chips}</p>` : `<p class="court-meta" style="margin:4px 0;">Ningún interesado activo marcó ese horario todavía.</p>`}`;
    lista.appendChild(card);
  });
}

function renderInteresados() {
  const wrap = document.getElementById("lista-interesados");

  // Contadores en los botones de filtro, se recalculan en cada render.
  const totalActivos = interesadosGrupoCache.filter((i) => i.estado !== "descartado").length;
  const totalArchivados = interesadosGrupoCache.filter((i) => i.estado === "descartado").length;
  const btnActivos = document.querySelector('[data-filtro-interesado="activos"]');
  const btnArchivados = document.querySelector('[data-filtro-interesado="archivados"]');
  const btnTodos = document.querySelector('[data-filtro-interesado="todos"]');
  if (btnActivos) btnActivos.textContent = `Activos (${totalActivos})`;
  if (btnArchivados) btnArchivados.textContent = `Archivados (${totalArchivados})`;
  if (btnTodos) btnTodos.textContent = `Todos (${interesadosGrupoCache.length})`;

  const visibles = interesadosGrupoCache.filter((i) => {
    if (filtroInteresados === "archivados") return i.estado === "descartado";
    if (filtroInteresados === "todos") return true;
    return i.estado !== "descartado";
  });

  if (!interesadosGrupoCache.length) {
    wrap.innerHTML = '<p class="empty-state">Todavía nadie se anotó en "¿Sos nuevo en el pádel?".</p>';
    renderCrucePersonas();
    return;
  }
  if (!visibles.length) {
    wrap.innerHTML = filtroInteresados === "archivados"
      ? '<p class="empty-state">No tenés interesados archivados.</p>'
      : '<p class="empty-state">No hay interesados activos — mirá en "Archivados" o "Todos".</p>';
    renderCrucePersonas();
    return;
  }
  wrap.innerHTML = "";
  visibles.forEach((i) => {
    const telefono = soloDigitos(i.whatsapp);
    const origenTexto = i.turnoNombre ? `el turno "${i.turnoNombre}"` : (i.canchaInteresada ? `jugar en ${i.canchaInteresada}` : "armar grupo");
    const texto = elegirMensaje([
      `Hola ${i.nombre}, soy Gabriel de Academia de Pádel GP. Vi que te interesó ${origenTexto} — ¿coordinamos tu primera clase?`,
      `${i.nombre}, soy Gabriel de Academia de Pádel GP — vi tu interés en ${origenTexto}. ¿Vemos tu primera clase?`,
      `Hola ${i.nombre}! Te escribo de Academia de Pádel GP por ${origenTexto} — ¿coordinamos?`,
      `${i.nombre}, soy Gabriel (Academia de Pádel GP). Me quedé con tu interés en ${origenTexto} — ¿seguimos por acá?`
    ]);
    const waLink = telefono ? `<a class="btn btn-whatsapp btn-small" target="_blank" rel="noopener" href="https://wa.me/${telefono}?text=${encodeURIComponent(texto)}">Escribirle</a>` : "";
    const chipsDisp = (i.disponibilidad || [])
      .map((x) => `<span class="badge badge-confirmada">${escapeHtml(x.dia)} · ${escapeHtml(x.franja)}</span>`)
      .join(" ");
    const linea2 = [i.turnoNombre, i.nivel].filter(Boolean).map(escapeHtml).join(" · ") || '<span class="court-meta">Completó el link de disponibilidad directo.</span>';
    const card = document.createElement("div");
    card.className = "request-card";
    card.innerHTML = `
      <div class="request-info">
        <p class="request-title">${escapeHtml(i.nombre)} <span class="badge ${BADGE_POR_ESTADO_INTERESADO[i.estado] || "badge-pendiente"}">${LABEL_ESTADO_INTERESADO[i.estado] || i.estado}</span>${i.origen === "link_directo" ? ' <span class="badge badge-confirmada">Vía link directo</span>' : ""}</p>
        <p>${linea2}</p>
        ${i.canchaInteresada ? `<p class="court-meta">Pista de preferencia: ${escapeHtml(i.canchaInteresada)}</p>` : ""}
        <p class="court-meta">${escapeHtml(i.whatsapp)}${i.email ? " · " + escapeHtml(i.email) : ""}${i.instagram ? ` · <a href="https://instagram.com/${escapeHtml(i.instagram.replace(/^@/, ""))}" target="_blank" rel="noopener">@${escapeHtml(i.instagram.replace(/^@/, ""))}</a>` : ""}</p>
        ${i.notas ? `<p class="court-meta">📝 ${escapeHtml(i.notas)}</p>` : ""}
        <button class="btn btn-outline btn-small" type="button" data-toggle-notas style="margin-top:2px;">Editar notas</button>
        <div data-notas-form hidden style="margin-top:6px;">
          <textarea data-campo-notas rows="2" style="width:100%;">${escapeHtml(i.notas || "")}</textarea>
          <button class="btn btn-primary btn-small" type="button" data-guardar-notas style="margin-top:6px;">Guardar notas</button>
        </div>
        <select data-estado style="margin-top:6px;">
          ${ESTADOS_INTERESADO.map((e) => `<option value="${e}" ${e === i.estado ? "selected" : ""}>${LABEL_ESTADO_INTERESADO[e]}</option>`).join("")}
        </select>
        <button class="btn btn-outline btn-small" type="button" data-archivar style="margin-top:6px; margin-left:6px;">${i.estado === "descartado" ? "Reactivar" : "Archivar"}</button>
        <p style="margin-top:8px;">${chipsDisp || '<span class="court-meta">Sin disponibilidad cargada todavía.</span>'}</p>
        <button class="btn btn-outline btn-small" type="button" data-toggle-disp style="margin-top:4px;">Editar disponibilidad</button>
        <div class="availability-grid" data-disp-grid hidden style="margin-top:8px;"></div>
        ${i.alumnoId
          ? '<p class="court-meta" style="margin-top:8px;">✓ Ya es alumno.</p>'
          : '<button class="btn btn-primary btn-small" type="button" data-convertir style="margin-top:8px;">Convertir en alumno</button>'}
        <p class="form-msg" data-disp-msg></p>
      </div>
      ${waLink}`;
    card.querySelector("[data-estado]").addEventListener("change", async (e) => {
      try { await updateDoc(doc(db, "interesados_grupo", i.id), { estado: e.target.value }); }
      catch (err) { alert("No se pudo cambiar el estado: " + err.message); }
    });
    card.querySelector("[data-archivar]").addEventListener("click", async () => {
      try { await updateDoc(doc(db, "interesados_grupo", i.id), { estado: i.estado === "descartado" ? "nuevo" : "descartado" }); }
      catch (err) { alert("No se pudo actualizar: " + err.message); }
    });
    const notasForm = card.querySelector("[data-notas-form]");
    card.querySelector("[data-toggle-notas]").addEventListener("click", () => {
      notasForm.hidden = !notasForm.hidden;
    });
    card.querySelector("[data-guardar-notas]").addEventListener("click", async () => {
      const notas = notasForm.querySelector("[data-campo-notas]").value.trim();
      try { await updateDoc(doc(db, "interesados_grupo", i.id), { notas }); }
      catch (err) { alert("No se pudo guardar la nota: " + err.message); }
    });
    const dispMsgConvertir = card.querySelector("[data-disp-msg]");
    card.querySelector("[data-convertir]")?.addEventListener("click", async (e) => {
      const btn = e.target;
      btn.disabled = true;
      try {
        const nuevoRef = doc(collection(db, "usuarios"));
        await setDoc(nuevoRef, {
          rol: "alumno",
          nombre: i.nombre,
          telefono: i.whatsapp || "",
          whatsapp: i.whatsapp || "",
          instagram: "",
          edad: null,
          nivel: NIVEL_INTERESADO_A_ALUMNO[i.nivel] || "Inicial",
          programa: i.turnoNombre || (i.origen === "link_directo" ? "Link de disponibilidad" : ""),
          observaciones: [i.notas, i.canchaInteresada ? `Prefería la pista ${i.canchaInteresada}.` : ""].filter(Boolean).join(" ") || "Interesado convertido.",
          disponibilidad: i.disponibilidad || [],
          cuentaPropia: false,
          creadoEn: serverTimestamp()
        });
        await updateDoc(doc(db, "interesados_grupo", i.id), { alumnoId: nuevoRef.id, estado: "contactado" });
        await cargarAlumnos();
        dispMsgConvertir.textContent = `Convertido — ya está en "Tus alumnos".`;
        dispMsgConvertir.className = "form-msg ok";
      } catch (err) {
        btn.disabled = false;
        dispMsgConvertir.textContent = "No se pudo convertir: " + err.message;
        dispMsgConvertir.className = "form-msg error";
      }
    });
    const dispGridWrap = card.querySelector("[data-disp-grid]");
    const dispMsg = card.querySelector("[data-disp-msg]");
    let dispGridInteresado = null;
    card.querySelector("[data-toggle-disp]").addEventListener("click", async () => {
      const abrir = dispGridWrap.hidden;
      dispGridWrap.hidden = !abrir;
      if (abrir && !dispGridInteresado) {
        dispGridInteresado = construirGrillaDisponibilidad(dispGridWrap, { marcadas: i.disponibilidad || [] });
        const btnGuardar = document.createElement("button");
        btnGuardar.type = "button";
        btnGuardar.className = "btn btn-primary btn-small";
        btnGuardar.style.marginTop = "8px";
        btnGuardar.textContent = "Guardar disponibilidad";
        btnGuardar.addEventListener("click", async () => {
          try {
            await updateDoc(doc(db, "interesados_grupo", i.id), { disponibilidad: dispGridInteresado.obtenerSeleccion() });
            dispMsg.textContent = "Guardado."; dispMsg.className = "form-msg ok";
          } catch (err) {
            dispMsg.textContent = "No se pudo guardar: " + err.message; dispMsg.className = "form-msg error";
          }
        });
        dispGridWrap.after(btnGuardar);
      }
    });
    wrap.appendChild(card);
  });
  activarPausaEnvioMasivo(wrap);
  renderCrucePersonas();
}

// ---- Cruce de disponibilidad (tú + alumnos/interesados que elijas + pista) ----
const cruceAlumnosSeleccionados = new Set();
const cruceInteresadosSeleccionados = new Set();

function poblarSelectCrucePista() {
  const select = document.getElementById("cr-pista");
  const valorPrevio = select.value;
  select.innerHTML = '<option value="">Todas las pistas</option>' +
    pistasCache.map((p) => `<option value="${p.id}">${escapeHtml(p.nombre)} — ${escapeHtml(p.distrito || "")}</option>`).join("");
  if (pistasCache.some((p) => p.id === valorPrevio)) select.value = valorPrevio;
  renderCruceGrid();
}
document.getElementById("cr-pista").addEventListener("change", renderCruceGrid);

function filaCrucePersona(id, nombre, disponibilidad, seleccionados, atributo) {
  const marcado = seleccionados.has(id);
  return `<label class="avail-slot${marcado ? " checked" : ""}">
    <input type="checkbox" ${atributo}="${id}" ${marcado ? "checked" : ""}>
    ${escapeHtml(nombre)}${(disponibilidad || []).length ? "" : ' <span class="court-meta">(sin disponibilidad cargada)</span>'}
  </label>`;
}

function renderCrucePersonas() {
  const wrapAlumnos = document.getElementById("cr-alumnos");
  wrapAlumnos.innerHTML = alumnosCache.length
    ? alumnosCache.map((a) => filaCrucePersona(a.id, a.nombre, a.disponibilidad, cruceAlumnosSeleccionados, "data-cruce-alumno")).join("")
    : '<p class="empty-state">Todavía no hay alumnos registrados.</p>';
  wrapAlumnos.querySelectorAll("[data-cruce-alumno]").forEach((input) => {
    input.addEventListener("change", () => {
      const id = input.dataset.cruceAlumno;
      if (input.checked) cruceAlumnosSeleccionados.add(id); else cruceAlumnosSeleccionados.delete(id);
      input.closest(".avail-slot").classList.toggle("checked", input.checked);
      renderCruceGrid();
    });
  });

  const wrapInteresados = document.getElementById("cr-interesados");
  const interesadosActivos = interesadosGrupoCache.filter((i) => i.estado !== "descartado");
  wrapInteresados.innerHTML = interesadosActivos.length
    ? interesadosActivos.map((i) => filaCrucePersona(i.id, i.nombre, i.disponibilidad, cruceInteresadosSeleccionados, "data-cruce-interesado")).join("")
    : '<p class="empty-state">Todavía no hay interesados activos.</p>';
  wrapInteresados.querySelectorAll("[data-cruce-interesado]").forEach((input) => {
    input.addEventListener("change", () => {
      const id = input.dataset.cruceInteresado;
      if (input.checked) cruceInteresadosSeleccionados.add(id); else cruceInteresadosSeleccionados.delete(id);
      input.closest(".avail-slot").classList.toggle("checked", input.checked);
      renderCruceGrid();
    });
  });

  renderCruceGrid();
}

function marcarTodosCruce(lista, seleccionados, marcar) {
  seleccionados.clear();
  if (marcar) lista.forEach((x) => seleccionados.add(x.id));
  renderCrucePersonas();
}
[
  ["alumnos", () => alumnosCache, cruceAlumnosSeleccionados],
  ["interesados", () => interesadosGrupoCache.filter((i) => i.estado !== "descartado"), cruceInteresadosSeleccionados]
].forEach(([clave, lista, seleccionados]) => {
  document.getElementById(`cr-${clave}-todos`).addEventListener("click", () => marcarTodosCruce(lista(), seleccionados, true));
  document.getElementById(`cr-${clave}-ninguno`).addEventListener("click", () => marcarTodosCruce(lista(), seleccionados, false));
});

// Escala de color tipo Excel (rojo → amarillo → verde) según qué fracción
// de los marcados calza en ese bloque — mismos tonos que ya usan los badges
// (badge-rechazada/pendiente/confirmada) para que no se vea como una
// paleta nueva.
function colorEscalaCruce(ratio) {
  const rojo = [0xfd, 0xe2, 0xe1];
  const amarillo = [0xff, 0xf3, 0xcd];
  const verde = [0xd9, 0xf3, 0xe3];
  const [desde, hasta] = ratio <= 0.5 ? [rojo, amarillo] : [amarillo, verde];
  const t = ratio <= 0.5 ? ratio / 0.5 : (ratio - 0.5) / 0.5;
  const mezclar = (i) => Math.round(desde[i] + (hasta[i] - desde[i]) * t);
  return `rgb(${mezclar(0)}, ${mezclar(1)}, ${mezclar(2)})`;
}

function renderCruceGrid() {
  const wrap = document.getElementById("cr-grid");
  const detalle = document.getElementById("cr-detalle");
  if (!currentPerfil) return;
  const pistaId = document.getElementById("cr-pista").value;
  const pistaFiltrada = pistaId ? pistasCache.find((p) => p.id === pistaId) : null;

  const personas = [
    ...alumnosCache.filter((a) => cruceAlumnosSeleccionados.has(a.id)).map((a) => ({ nombre: a.nombre, disponibilidad: a.disponibilidad || [] })),
    ...interesadosGrupoCache.filter((i) => cruceInteresadosSeleccionados.has(i.id)).map((i) => ({ nombre: i.nombre, disponibilidad: i.disponibilidad || [] }))
  ];

  wrap.classList.add("disp-grid");
  wrap.innerHTML = "";
  const headRow = document.createElement("div");
  headRow.className = "disp-row";
  headRow.innerHTML = `<span class="disp-cell disp-cell-corner"></span>` +
    DIAS.map((dia) => `<span class="disp-cell disp-cell-head" title="${dia}">${dia.slice(0, 3)}</span>`).join("");
  wrap.appendChild(headRow);

  FRANJAS.forEach((franja) => {
    const row = document.createElement("div");
    row.className = "disp-row";
    row.innerHTML = `<span class="disp-cell disp-cell-label">${franja}</span>`;
    DIAS.forEach((dia) => {
      const profesorOk = estaDisponible(currentPerfil.disponibilidad, dia, franja);
      const pistaOk = pistaFiltrada
        ? estaDisponible(pistaFiltrada.disponibilidad, dia, franja)
        : pistasCache.some((p) => estaDisponible(p.disponibilidad, dia, franja));
      const disponibles = personas.filter((p) => estaDisponible(p.disponibilidad, dia, franja));
      const total = personas.length;

      let claseExtra = "";
      let texto = "";
      let fondo = "";
      if (!profesorOk || !pistaOk) {
        claseExtra = "disp-off";
      } else if (total === 0) {
        claseExtra = "on";
      } else {
        texto = `${disponibles.length}/${total}`;
        fondo = colorEscalaCruce(disponibles.length / total);
      }

      const cell = document.createElement("button");
      cell.type = "button";
      cell.className = `disp-cell disp-toggle ${claseExtra}`;
      if (fondo) { cell.style.background = fondo; cell.style.color = "var(--ink)"; cell.style.fontWeight = "700"; }
      cell.textContent = texto;
      cell.addEventListener("click", () => {
        const faltan = personas.filter((p) => !estaDisponible(p.disponibilidad, dia, franja)).map((p) => p.nombre);
        const partes = [`${dia}, ${franja}:`, profesorOk ? "vos estás libre" : "vos NO estás libre"];
        partes.push(pistaFiltrada
          ? (pistaOk ? `pista libre en ${pistaFiltrada.nombre}` : `sin pista libre en ${pistaFiltrada.nombre}`)
          : (pistaOk ? "hay al menos una pista libre" : "ninguna pista libre"));
        if (total > 0) {
          partes.push(disponibles.length ? `calzan: ${disponibles.map((p) => p.nombre).join(", ")}` : "nadie de los marcados calza");
          if (faltan.length) partes.push(`no calzan: ${faltan.join(", ")}`);
        }
        detalle.textContent = partes.join(" · ");
      });
      row.appendChild(cell);
    });
    wrap.appendChild(row);
  });
}

// ---- Exportar a CSV ----
function descargarCSV(nombreArchivo, filas) {
  if (filas.length === 0) {
    alert("No hay datos para exportar todavía.");
    return;
  }
  const encabezados = Object.keys(filas[0]);
  const escapar = (valor) => `"${String(valor ?? "").replace(/"/g, '""')}"`;
  const csv = [encabezados.join(",")]
    .concat(filas.map((fila) => encabezados.map((h) => escapar(fila[h])).join(",")))
    .join("\n");
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = nombreArchivo;
  a.click();
  URL.revokeObjectURL(url);
}

document.getElementById("btn-exportar-reservas").addEventListener("click", async () => {
  const snap = await getDocs(query(collection(db, "reservas"), where("profesorId", "==", currentUid)));
  const filas = snap.docs.map((d) => {
    const r = d.data();
    return {
      fecha: r.fecha,
      hora: r.hora,
      alumno: r.alumnoNombre,
      telefono: r.alumnoTelefono || "",
      tipoClase: r.tipoClase || "",
      pista: r.pistaNombre,
      estado: r.estado,
      asistio: r.asistio === undefined ? "" : r.asistio ? "si" : "no",
      nps: r.nps === undefined ? "" : r.nps
    };
  });
  descargarCSV("reservas.csv", filas);
});

document.getElementById("btn-exportar-paquetes").addEventListener("click", async () => {
  const snap = await getDocs(collection(db, "paquetes"));
  const filas = snap.docs.map((d) => {
    const p = d.data();
    return {
      alumno: p.alumnoNombre,
      tipo: p.tipo,
      clasesTotales: p.clasesTotales,
      clasesUsadas: p.clasesUsadas,
      monto: p.monto,
      pagado: p.pagado ? "si" : "no"
    };
  });
  descargarCSV("paquetes.csv", filas);
});

// ============================================================
// ---- Comunidad: directorio de jugadores, "falta el cuarto", leads ----
// ============================================================

// Accesos directos de la pestaña MKT (evitan scrollear toda la pestaña,
// que ahora junta Interesados + Turnos + Cruce + Jugadores + Falta el
// cuarto + Leads + Importar en un solo lugar).
document.querySelectorAll("[data-ir-a]").forEach((btn) => {
  btn.addEventListener("click", () => {
    const destino = document.getElementById(btn.dataset.irA);
    if (destino) destino.scrollIntoView({ behavior: "smooth", block: "start" });
  });
});

let comunidadCache = [];
let convocatoriasCache = [];
let comunidadFilaMarcadas = new Set();
let comunidadImportFilas = [];

const ICONOS_CATEGORIA_COMUNIDAD = {
  "1ra": "🏆", "2da": "🥇", "3ra": "🥈", "4ta": "🥉", "5ta": "🎾",
  "6ta": "🎾", "7ma": "🎾", "8va": "🌱", "No sé / empezando": "🙋"
};

function poblarSelectsComunidad() {
  const catOpts = CATEGORIAS_COMUNIDAD.map((c) => `<option value="${c}">${c}</option>`).join("");
  document.getElementById("com-filtro-categoria").innerHTML = '<option value="">Todas</option>' + catOpts;
  document.getElementById("fc-categoria").innerHTML = catOpts;
  const distOpts = DISTRITOS_COMUNIDAD.map((d) => `<option value="${d}">${d}</option>`).join("");
  document.getElementById("com-filtro-distrito").innerHTML = '<option value="">Todos</option>' + distOpts;
  document.getElementById("fc-distrito").innerHTML = '<option value="">Cualquiera</option>' + distOpts;
  document.getElementById("com-filtro-horario").innerHTML = '<option value="">Todos</option>' +
    HORARIOS_COMUNIDAD.map((h) => `<option value="${h}">${h}</option>`).join("");
  document.getElementById("fc-hora").innerHTML = HORAS_RESERVA.map((h) => `<option value="${h}">${h}</option>`).join("");
  document.getElementById("fc-pista").innerHTML = '<option value="">— Elegir pista —</option>' +
    pistasCache.filter((p) => p.estadoPista !== "Bloqueada")
      .map((p) => `<option value="${p.id}" data-nombre="${escapeHtml(p.nombre)} — ${escapeHtml(p.distrito || "")}">${escapeHtml(p.nombre)} — ${escapeHtml(p.distrito || "")}</option>`)
      .join("");
}

// "+51987654321" -> "+51 9•• ••• 321" -- nunca se muestra el teléfono completo.
function enmascararTelefono(whatsapp) {
  const d = soloDigitos(whatsapp).replace(/^51/, "");
  if (d.length !== 9) return "Sin teléfono";
  return `+51 ${d[0]}•• ••• ${d.slice(6)}`;
}

function horaABucketComunidad(hora) {
  const h = Number((hora || "0").split(":")[0]);
  if (h < 12) return "Mañana";
  if (h < 18) return "Tarde";
  return "Noche";
}

function cargarComunidad() {
  onSnapshot(collection(db, "jugadores_comunidad"), (snap) => {
    comunidadCache = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderComunidadContadores();
    renderComunidadJugadores();
    renderComunidadLeads();
    renderFaltaElCuartoCandidatos();
  }, (err) => mostrarErrorConsulta(document.getElementById("com-lista-jugadores"), err));
}

function cargarConvocatorias() {
  onSnapshot(query(collection(db, "convocatorias"), orderBy("creadoEn", "desc"), limit(30)), (snap) => {
    convocatoriasCache = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderConvocatoriasHistorial();
    renderFaltaElCuartoCandidatos();
  }, (err) => mostrarErrorConsulta(document.getElementById("fc-historial"), err));
}

// ---- Jugadores: contadores y directorio ----

function renderComunidadContadores() {
  const wrap = document.getElementById("com-contadores");
  const fEstado = document.getElementById("com-filtro-estado")?.value || "activos";
  const base = comunidadCache.filter((j) => fEstado === "todos" ? true : fEstado === "baja" ? j.activo === false : j.activo !== false);
  wrap.innerHTML = CATEGORIAS_COMUNIDAD.map((c) => {
    const n = base.filter((j) => j.categoria === c).length;
    return `<div class="card clickable" data-com-cat="${escapeHtml(c)}"><div class="card-icon">${ICONOS_CATEGORIA_COMUNIDAD[c] || "🎾"}</div><h3>${n}</h3><p>${escapeHtml(c)}</p></div>`;
  }).join("");
  wrap.querySelectorAll("[data-com-cat]").forEach((card) => {
    card.addEventListener("click", () => {
      document.getElementById("com-filtro-categoria").value = card.dataset.comCat;
      renderComunidadJugadores();
    });
  });
}

function jugadoresComunidadFiltrados() {
  const buscar = (document.getElementById("com-buscar").value || "").trim().toLowerCase();
  const fCategoria = document.getElementById("com-filtro-categoria").value;
  const fGenero = document.getElementById("com-filtro-genero").value;
  const fDistrito = document.getElementById("com-filtro-distrito").value;
  const fHorario = document.getElementById("com-filtro-horario").value;
  const fClases = document.getElementById("com-filtro-clases").value;
  const fVerificado = document.getElementById("com-filtro-verificado").value;
  const fEstado = document.getElementById("com-filtro-estado").value;

  return comunidadCache.filter((j) => {
    if (fEstado === "activos" && j.activo === false) return false;
    if (fEstado === "baja" && j.activo !== false) return false;
    if (buscar && !(j.nombreCompleto || "").toLowerCase().includes(buscar)) return false;
    if (fCategoria && j.categoria !== fCategoria) return false;
    if (fGenero && j.genero !== fGenero) return false;
    if (fDistrito && j.distrito !== fDistrito) return false;
    if (fHorario && !(j.horarios || []).includes(fHorario)) return false;
    if (fClases && j.interesadoClases !== fClases) return false;
    if (fVerificado === "si" && j.categoriaEstado !== "verificada") return false;
    if (fVerificado === "no" && j.categoriaEstado === "verificada") return false;
    return true;
  });
}

function renderComunidadJugadores() {
  const wrap = document.getElementById("com-lista-jugadores");
  const filtrados = jugadoresComunidadFiltrados().sort((a, b) => (a.nombreCompleto || "").localeCompare(b.nombreCompleto || "", "es"));
  if (!filtrados.length) { wrap.innerHTML = '<p class="empty-state">Nadie calza con esos filtros.</p>'; return; }
  wrap.innerHTML = "";
  filtrados.forEach((j) => wrap.appendChild(construirTarjetaJugador(j)));
}

function construirTarjetaJugador(j) {
  const card = document.createElement("div");
  card.className = "court-card";
  const telDigits = soloDigitos(j.whatsapp);
  const estadoBadge = j.categoriaEstado === "verificada"
    ? '<span class="badge badge-confirmada">Verificado</span>'
    : '<span class="badge badge-pendiente">A verificar</span>';
  const bajaBadge = j.activo === false ? ' <span class="badge badge-rechazada">De baja</span>' : "";
  const interesLabel = { si: "Sí", tal_vez: "Tal vez", no: "No" }[j.interesadoClases] || "—";
  card.innerHTML = `
    <h3>${escapeHtml(j.nombreCompleto)} ${estadoBadge}${bajaBadge}</h3>
    <p class="court-meta">${escapeHtml(j.categoria || "—")} · ${escapeHtml(j.genero || "Sin especificar")} · ${escapeHtml(j.posicion || "Indistinto")}</p>
    <p class="court-meta">${escapeHtml(j.distrito || "Sin distrito")} · ${(j.horarios || []).map((h) => escapeHtml(h)).join(", ") || "Sin horario"} · Clases: ${interesLabel}</p>
    <p class="court-meta">${enmascararTelefono(j.whatsapp)}</p>
    <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:8px;">
      ${telDigits
        ? `<a class="btn btn-whatsapp btn-small" target="_blank" rel="noopener" href="https://wa.me/${telDigits}">WhatsApp</a>`
        : '<button class="btn btn-outline btn-small" type="button" disabled style="opacity:.5;">Sin teléfono</button>'}
      ${j.categoriaEstado !== "verificada" ? '<button class="btn btn-outline btn-small" type="button" data-verificar>Verificar</button>' : ""}
      <button class="btn btn-outline btn-small" type="button" data-toggle-editar-jugador>Editar</button>
      ${j.activo === false
        ? '<button class="btn btn-outline btn-small" type="button" data-reactivar>Reactivar</button>'
        : '<button class="btn btn-outline btn-small" type="button" data-dar-baja>Dar de baja</button>'}
      <button class="btn btn-outline btn-small" type="button" data-borrar-jugador>Borrar definitivo</button>
    </div>
    <div class="form-grid" data-editar-form hidden style="margin:10px 0;">
      <div class="field"><label>Nombre</label><input type="text" data-campo="nombreCompleto" value="${escapeHtml(j.nombreCompleto || "")}"></div>
      <div class="field"><label>Categoría</label><select data-campo="categoria">${CATEGORIAS_COMUNIDAD.map((c) => `<option ${c === j.categoria ? "selected" : ""}>${c}</option>`).join("")}</select></div>
      <div class="field"><label>Género</label>
        <select data-campo="genero">
          <option value="">Sin especificar</option>
          <option value="Femenino" ${j.genero === "Femenino" ? "selected" : ""}>Femenino</option>
          <option value="Masculino" ${j.genero === "Masculino" ? "selected" : ""}>Masculino</option>
        </select>
      </div>
      <div class="field"><label>Posición</label><select data-campo="posicion">${POSICIONES_COMUNIDAD.map((p) => `<option ${p === j.posicion ? "selected" : ""}>${p}</option>`).join("")}</select></div>
      <div class="field"><label>Distrito</label>
        <select data-campo="distrito">
          <option value="" ${!j.distrito ? "selected" : ""}>Sin distrito</option>
          ${DISTRITOS_COMUNIDAD.map((d) => `<option ${d === j.distrito ? "selected" : ""}>${d}</option>`).join("")}
        </select>
      </div>
      <div class="field"><label>Interés en clases</label>
        <select data-campo="interesadoClases">
          <option value="si" ${j.interesadoClases === "si" ? "selected" : ""}>Sí</option>
          <option value="tal_vez" ${j.interesadoClases === "tal_vez" ? "selected" : ""}>Tal vez</option>
          <option value="no" ${j.interesadoClases === "no" ? "selected" : ""}>No</option>
        </select>
      </div>
      <div class="field field-full">
        <label style="margin:0 0 6px;">Horarios</label>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          ${HORARIOS_COMUNIDAD.map((h) => `<label class="avail-slot${(j.horarios || []).includes(h) ? " checked" : ""}" style="display:inline-flex;"><input type="checkbox" data-campo="horarios" value="${h}" ${(j.horarios || []).includes(h) ? "checked" : ""}> ${h}</label>`).join("")}
        </div>
      </div>
      <div class="field field-full"><label>Notas</label><textarea data-campo="notas" rows="2">${escapeHtml(j.notas || "")}</textarea></div>
      <button class="btn btn-primary btn-small" type="button" data-guardar-jugador>Guardar</button>
    </div>
    <p class="form-msg"></p>`;
  wireJugadorCard(card, j);
  return card;
}

function wireJugadorCard(card, j) {
  const form = card.querySelector("[data-editar-form]");
  const msg = card.querySelector(".form-msg");
  card.querySelector("[data-toggle-editar-jugador]").addEventListener("click", () => { form.hidden = !form.hidden; });
  form.querySelectorAll('[data-campo="horarios"]').forEach((input) => {
    input.addEventListener("change", () => input.closest(".avail-slot").classList.toggle("checked", input.checked));
  });
  card.querySelector("[data-verificar]")?.addEventListener("click", async () => {
    try { await updateDoc(doc(db, "jugadores_comunidad", j.id), { categoriaEstado: "verificada" }); }
    catch (err) { msg.textContent = "No se pudo verificar: " + err.message; msg.className = "form-msg error"; }
  });
  card.querySelector("[data-dar-baja]")?.addEventListener("click", async () => {
    if (!confirm(`¿Dar de baja a ${j.nombreCompleto}? Dejá de aparecer en el directorio activo, pero no se borra.`)) return;
    try { await updateDoc(doc(db, "jugadores_comunidad", j.id), { activo: false }); }
    catch (err) { msg.textContent = "No se pudo dar de baja: " + err.message; msg.className = "form-msg error"; }
  });
  card.querySelector("[data-reactivar]")?.addEventListener("click", async () => {
    try { await updateDoc(doc(db, "jugadores_comunidad", j.id), { activo: true }); }
    catch (err) { msg.textContent = "No se pudo reactivar: " + err.message; msg.className = "form-msg error"; }
  });
  card.querySelector("[data-borrar-jugador]").addEventListener("click", async () => {
    if (!confirm(`¿Borrar DEFINITIVAMENTE a ${j.nombreCompleto}? Esto no se puede deshacer — úsalo solo si el jugador pidió que lo borres.`)) return;
    try { await deleteDoc(doc(db, "jugadores_comunidad", j.id)); }
    catch (err) { msg.textContent = "No se pudo borrar: " + err.message; msg.className = "form-msg error"; }
  });
  card.querySelector("[data-guardar-jugador]").addEventListener("click", async () => {
    try {
      await updateDoc(doc(db, "jugadores_comunidad", j.id), {
        nombreCompleto: form.querySelector('[data-campo="nombreCompleto"]').value.trim(),
        categoria: form.querySelector('[data-campo="categoria"]').value,
        genero: form.querySelector('[data-campo="genero"]').value,
        posicion: form.querySelector('[data-campo="posicion"]').value,
        distrito: form.querySelector('[data-campo="distrito"]').value,
        interesadoClases: form.querySelector('[data-campo="interesadoClases"]').value,
        horarios: Array.from(form.querySelectorAll('[data-campo="horarios"]:checked')).map((i) => i.value),
        notas: form.querySelector('[data-campo="notas"]').value.trim()
      });
      msg.textContent = "Guardado.";
      msg.className = "form-msg ok";
    } catch (err) {
      msg.textContent = "No se pudo guardar: " + err.message;
      msg.className = "form-msg error";
    }
  });
}

document.getElementById("com-buscar").addEventListener("input", renderComunidadJugadores);
["com-filtro-categoria", "com-filtro-genero", "com-filtro-distrito", "com-filtro-horario", "com-filtro-clases", "com-filtro-verificado", "com-filtro-estado"]
  .forEach((id) => document.getElementById(id).addEventListener("change", () => { renderComunidadJugadores(); renderComunidadContadores(); }));

document.getElementById("btn-exportar-jugadores").addEventListener("click", () => {
  const filas = comunidadCache.map((j) => ({
    nombre: j.nombreCompleto,
    whatsapp: j.whatsapp,
    categoria: j.categoria,
    categoriaEstado: j.categoriaEstado,
    genero: j.genero || "",
    posicion: j.posicion || "",
    distrito: j.distrito || "",
    horarios: (j.horarios || []).join(" / "),
    interesadoClases: j.interesadoClases || "",
    activo: j.activo === false ? "no" : "si"
  }));
  descargarCSV("jugadores_comunidad.csv", filas);
});

// ---- Falta el cuarto ----

// Varias redacciones del mismo aviso -- se manda uno distinto a cada
// candidato (ver renderFaltaElCuartoCandidatos) para que WhatsApp no vea
// el mismo texto saliendo hacia muchos números seguidos.
let fcVariantesAuto = [];

function construirVariantesFaltaElCuarto(categoria, dia, fechaLarga, hora, lugar) {
  return [
    `¡Hola! Nos falta el cuarto para un partido de ${categoria} el ${dia} ${fechaLarga} a las ${hora} en ${lugar}. ¿Te prendés?`,
    `Hola! Armamos partido de ${categoria} el ${dia} ${fechaLarga}, ${hora} hrs, en ${lugar} — nos falta uno. ¿Te animas?`,
    `¡Hola! Buscamos un cuarto para jugar ${categoria} este ${dia} ${fechaLarga} a las ${hora} en ${lugar}. ¿Te sumas?`,
    `Hola, tenemos partido de ${categoria} el ${dia} ${fechaLarga} (${hora} hrs) en ${lugar} y nos falta uno — ¿jugás?`
  ];
}

function actualizarMensajeFaltaElCuarto() {
  const categoria = document.getElementById("fc-categoria").value;
  const fecha = document.getElementById("fc-fecha").value;
  const hora = document.getElementById("fc-hora").value;
  const lugar = document.getElementById("fc-lugar").value.trim();
  const textarea = document.getElementById("fc-mensaje");
  const eraAuto = textarea.value === "" || fcVariantesAuto.includes(textarea.value);
  if (categoria && fecha && hora && lugar) {
    const dia = diaDeSemana(fecha).toLowerCase();
    fcVariantesAuto = construirVariantesFaltaElCuarto(categoria, dia, formatearFecha(fecha), hora, lugar);
    if (eraAuto) textarea.value = fcVariantesAuto[0];
  } else {
    fcVariantesAuto = [];
  }
  renderFaltaElCuartoCandidatos();
}

document.getElementById("fc-pista").addEventListener("change", (e) => {
  const opt = e.target.selectedOptions[0];
  if (opt && opt.dataset.nombre) document.getElementById("fc-lugar").value = opt.dataset.nombre;
  actualizarMensajeFaltaElCuarto();
});
["fc-categoria", "fc-fecha", "fc-hora", "fc-lugar"].forEach((id) =>
  document.getElementById(id).addEventListener("input", actualizarMensajeFaltaElCuarto)
);
["fc-margen", "fc-distrito"].forEach((id) =>
  document.getElementById(id).addEventListener("change", renderFaltaElCuartoCandidatos)
);

function renderFaltaElCuartoCandidatos() {
  const wrap = document.getElementById("fc-candidatos");
  const categoria = document.getElementById("fc-categoria").value;
  const margen = Number(document.getElementById("fc-margen").value) || 0;
  const hora = document.getElementById("fc-hora").value;
  const distrito = document.getElementById("fc-distrito").value;
  if (!categoria || !hora) { wrap.innerHTML = '<p class="empty-state">Elige categoría, fecha y hora para ver candidatos.</p>'; return; }
  const bucket = horaABucketComunidad(hora);
  const candidatos = comunidadCache
    .filter((j) => j.activo !== false
      && categoriaEnRango(j.categoria, categoria, margen)
      && (j.horarios || []).includes(bucket)
      && (!distrito || j.distrito === distrito))
    .sort((a, b) => {
      const va = a.categoriaEstado === "verificada" ? 0 : 1;
      const vb = b.categoriaEstado === "verificada" ? 0 : 1;
      if (va !== vb) return va - vb;
      return (a.nombreCompleto || "").localeCompare(b.nombreCompleto || "", "es");
    });
  if (!candidatos.length) { wrap.innerHTML = '<p class="empty-state">Nadie calza con esos filtros todavía.</p>'; return; }

  wrap.innerHTML = "";
  candidatos.forEach((j) => {
    const telDigits = soloDigitos(j.whatsapp);
    const yaConvocado = convocatoriasCache.some((c) => (c.jugadorIds || []).includes(j.id));
    const fila = document.createElement("div");
    fila.style.cssText = "display:flex; align-items:center; gap:10px; padding:8px 0; border-bottom:1px solid var(--border); flex-wrap:wrap;";
    fila.innerHTML = `
      <label style="display:flex; align-items:center; gap:6px; flex:1 1 220px;">
        <input type="checkbox" data-marcar-candidato ${comunidadFilaMarcadas.has(j.id) ? "checked" : ""}>
        <span><strong>${escapeHtml(j.nombreCompleto)}</strong> · ${escapeHtml(j.categoria)} ${j.categoriaEstado === "verificada" ? "✓" : "(a verificar)"}</span>
      </label>
      ${yaConvocado ? '<span class="badge badge-pendiente">Ya convocado antes</span>' : ""}
      ${telDigits ? '<a class="btn btn-whatsapp btn-small" target="_blank" rel="noopener" data-abrir-wa>WhatsApp</a>' : '<span class="badge badge-rechazada">Sin teléfono</span>'}`;
    const checkbox = fila.querySelector("[data-marcar-candidato]");
    checkbox.addEventListener("change", () => {
      if (checkbox.checked) comunidadFilaMarcadas.add(j.id); else comunidadFilaMarcadas.delete(j.id);
    });
    const waBtn = fila.querySelector("[data-abrir-wa]");
    if (waBtn) {
      waBtn.addEventListener("click", (e) => {
        e.preventDefault();
        const base = document.getElementById("fc-mensaje").value;
        // Si el mensaje sigue siendo el autogenerado, cada candidato recibe
        // una redacción distinta. Si el profesor lo editó a mano, se respeta
        // su texto tal cual (es su elección, no lo pisamos).
        const mensaje = fcVariantesAuto.includes(base) ? elegirMensaje(fcVariantesAuto) : base;
        comunidadFilaMarcadas.add(j.id);
        checkbox.checked = true;
        window.open(`https://wa.me/${telDigits}?text=${encodeURIComponent(mensaje)}`, "_blank", "noopener");
      });
    }
    wrap.appendChild(fila);
  });
  activarPausaEnvioMasivo(wrap);
}

document.getElementById("btn-copiar-mensaje-cuarto").addEventListener("click", async () => {
  const msg = document.getElementById("fc-copiar-msg");
  try {
    await navigator.clipboard.writeText(document.getElementById("fc-mensaje").value);
    msg.textContent = "Mensaje copiado.";
    msg.className = "form-msg ok";
  } catch {
    msg.textContent = "No se pudo copiar — seleccioná y copiá el texto a mano.";
    msg.className = "form-msg error";
  }
});

document.getElementById("btn-guardar-convocatoria").addEventListener("click", async () => {
  const msg = document.getElementById("fc-convocatoria-msg");
  const jugadorIds = Array.from(comunidadFilaMarcadas);
  if (!jugadorIds.length) { msg.textContent = "Marca al menos un jugador."; msg.className = "form-msg error"; return; }
  try {
    await addDoc(collection(db, "convocatorias"), {
      categoria: document.getElementById("fc-categoria").value,
      margen: Number(document.getElementById("fc-margen").value) || 0,
      fecha: document.getElementById("fc-fecha").value,
      hora: document.getElementById("fc-hora").value,
      lugar: document.getElementById("fc-lugar").value.trim(),
      mensaje: document.getElementById("fc-mensaje").value,
      jugadorIds,
      creadoEn: serverTimestamp()
    });
    comunidadFilaMarcadas.clear();
    msg.textContent = `Convocatoria guardada con ${jugadorIds.length} jugador(es).`;
    msg.className = "form-msg ok";
    renderFaltaElCuartoCandidatos();
  } catch (err) {
    msg.textContent = "No se pudo guardar: " + err.message;
    msg.className = "form-msg error";
  }
});

function renderConvocatoriasHistorial() {
  const wrap = document.getElementById("fc-historial");
  if (!convocatoriasCache.length) { wrap.innerHTML = '<p class="empty-state">Todavía no armaste ninguna.</p>'; return; }
  wrap.innerHTML = `<table class="detalle-table"><thead><tr><th>Fecha pedida</th><th>Categoría</th><th>Lugar</th><th>Jugadores</th></tr></thead><tbody>${
    convocatoriasCache.map((c) => `<tr><td>${c.fecha ? formatearFecha(c.fecha) : "—"} ${escapeHtml(c.hora || "")}</td><td>${escapeHtml(c.categoria || "")}</td><td>${escapeHtml(c.lugar || "")}</td><td>${(c.jugadorIds || []).length}</td></tr>`).join("")
  }</tbody></table>`;
}

// ---- Leads (captación) ----

function renderComunidadLeads() {
  const wrap = document.getElementById("com-leads");
  const leads = comunidadCache
    .filter((j) => j.activo !== false && (j.interesadoClases === "si" || j.interesadoClases === "tal_vez"))
    .sort((a, b) => (b.creadoEn?.seconds || 0) - (a.creadoEn?.seconds || 0));
  if (!leads.length) { wrap.innerHTML = '<p class="empty-state">Todavía no hay leads.</p>'; return; }
  wrap.innerHTML = "";
  leads.forEach((j) => {
    const telDigits = soloDigitos(j.whatsapp);
    const texto = elegirMensaje([
      `Hola ${j.nombreCompleto}, vi que te interesa tomar clases de pádel. Tenemos la jornada "¡Conociendo el Pádel!" para que lo pruebes desde cero — ¿coordinamos?`,
      `${j.nombreCompleto}, soy Gabriel de Academia de Pádel GP — tenemos una jornada para probar el pádel desde cero, ¿te animas?`,
      `Hola ${j.nombreCompleto}! Vi tu interés en pádel — te invito a "¡Conociendo el Pádel!", una jornada para empezar desde cero.`,
      `${j.nombreCompleto}, ¿querés probar una clase de pádel antes de inscribirte? Coordinamos cuando quieras.`
    ]);
    const card = document.createElement("div");
    card.className = "court-card";
    card.innerHTML = `
      <h3>${escapeHtml(j.nombreCompleto)} <span class="badge ${j.interesadoClases === "si" ? "badge-confirmada" : "badge-pendiente"}">${j.interesadoClases === "si" ? "Interesado" : "Tal vez"}</span></h3>
      <p class="court-meta">${escapeHtml(j.categoria || "—")} · ${escapeHtml(j.distrito || "Sin distrito")}</p>
      ${telDigits
        ? `<a class="btn btn-whatsapp btn-small" target="_blank" rel="noopener" style="margin-top:8px;" href="https://wa.me/${telDigits}?text=${encodeURIComponent(texto)}">Invitar a la jornada</a>`
        : '<p class="court-meta">Sin teléfono.</p>'}`;
    wrap.appendChild(card);
  });
  activarPausaEnvioMasivo(wrap);
}

// ---- Comunidad WhatsApp (formulario comunidad.html, por nivel) ----

let comunidadWhatsappCache = [];

function cargarComunidadWhatsapp() {
  onSnapshot(query(collection(db, "comunidad_whatsapp"), orderBy("creadoEn", "desc")), (qs) => {
    comunidadWhatsappCache = qs.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderComunidadWhatsapp();
  }, (err) => mostrarErrorConsulta(document.getElementById("lista-comunidad-whatsapp"), err));
}

function renderComunidadWhatsapp() {
  const wrap = document.getElementById("lista-comunidad-whatsapp");
  const nivel = document.getElementById("cw-filtro-nivel").value;
  const filas = nivel ? comunidadWhatsappCache.filter((c) => c.nivel === nivel) : comunidadWhatsappCache;
  if (!filas.length) { wrap.innerHTML = '<p class="empty-state">Todavía no hay inscripciones.</p>'; return; }
  const NOMBRES_NIVEL = { cero: "Cero", principiante: "Principiante", intermedio: "Intermedio", avanzado: "Avanzado" };
  wrap.innerHTML = filas.map((c) => {
    const telDigits = soloDigitos(c.whatsapp);
    return `
    <div class="court-card">
      <h3>${escapeHtml(c.nombre)} <span class="badge badge-confirmada">${NOMBRES_NIVEL[c.nivel] || escapeHtml(c.nivel)}</span></h3>
      <p class="court-meta">${escapeHtml(c.sedePreferida || "")} · ${(c.horariosDisponibles || []).join(", ") || "Sin horarios"}</p>
      <p class="court-meta">Llegó por: ${escapeHtml(c.comoNosConocio || "—")}</p>
      ${telDigits ? `<a class="btn btn-whatsapp btn-small" target="_blank" rel="noopener" style="margin-top:8px;" href="https://wa.me/${telDigits}">Escribirle</a>` : ""}
    </div>`;
  }).join("");
}

document.getElementById("cw-filtro-nivel").addEventListener("change", renderComunidadWhatsapp);
document.getElementById("btn-exportar-comunidad-whatsapp").addEventListener("click", () => {
  descargarCSV("comunidad_whatsapp.csv", comunidadWhatsappCache.map((c) => ({
    Nombre: c.nombre, WhatsApp: c.whatsapp, Nivel: c.nivel, Sede: c.sedePreferida,
    Horarios: (c.horariosDisponibles || []).join(" / "), "Cómo nos conoció": c.comoNosConocio || ""
  })));
});

// ---- Importar desde WhatsApp ----

function parsearChatWhatsApp(texto) {
  const lineas = texto.split(/\r?\n/);
  const prefijo = /^\[?(\d{1,2}\/\d{1,2}\/\d{2,4}),?\s+(\d{1,2}:\d{2}(?::\d{2})?\s*(?:[ap]\.?\s*m\.?)?)\]?\s*-?\s*/i;
  const porRemitente = new Map();

  lineas.forEach((linea) => {
    const m = linea.match(prefijo);
    if (!m) return; // continuación de un mensaje multilínea o basura -- se ignora
    const resto = linea.slice(m[0].length);
    const corte = resto.indexOf(": ");
    if (corte === -1) return; // mensaje de sistema sin remitente -- se ignora
    const remitente = resto.slice(0, corte).trim();
    const mensaje = resto.slice(corte + 2).trim();
    if (!remitente) return;
    if (!porRemitente.has(remitente)) porRemitente.set(remitente, []);
    porRemitente.get(remitente).push(mensaje);
  });

  const candidatos = [];
  porRemitente.forEach((mensajes, remitente) => {
    const blob = `${remitente} ${mensajes.slice(0, 20).join(" ")}`;
    const telefono = detectarTelefonoPeruEnTexto(remitente) || detectarTelefonoPeruEnTexto(blob);
    candidatos.push({
      nombreCompleto: remitente,
      telefono: telefono || "",
      categoria: detectarCategoriaEnTexto(blob),
      genero: detectarGeneroEnTexto(blob),
      muestra: mensajes[0] ? mensajes[0].slice(0, 80) : "",
      // Las cuentas de canchas que spamean promos todos los días mandan
      // decenas/cientos de mensajes; un jugador real suele mandar unos
      // pocos. Sirve para filtrarlas y priorizar a quién de verdad importa.
      totalMensajes: mensajes.length
    });
  });
  return candidatos;
}

document.getElementById("com-import-file").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  const msg = document.getElementById("com-import-msg");
  if (!file) return;
  msg.textContent = "Leyendo archivo...";
  msg.className = "form-msg";
  try {
    const texto = await file.text();
    comunidadImportFilas = parsearChatWhatsApp(texto).map((f, i) => ({ ...f, id: i, incluir: !!normalizarTelefonoPeru(f.telefono) }));
    const hayFilas = comunidadImportFilas.length > 0;
    document.getElementById("com-import-filtros").hidden = !hayFilas;
    document.getElementById("btn-import-marcar-visibles").hidden = !hayFilas;
    document.getElementById("btn-import-desmarcar-visibles").hidden = !hayFilas;
    document.getElementById("com-import-contador").hidden = !hayFilas;
    if (!hayFilas) {
      msg.textContent = "No se reconoció ningún remitente en ese archivo — ¿es un .txt exportado de WhatsApp?";
      msg.className = "form-msg error";
      document.getElementById("com-import-tabla").innerHTML = "";
      document.getElementById("btn-guardar-import").hidden = true;
      return;
    }
    msg.textContent = `${comunidadImportFilas.length} remitente(s) encontrados. Revisá y corregí antes de guardar.`;
    msg.className = "form-msg ok";
    // Limpia filtros que hayan quedado de una importación anterior.
    document.getElementById("com-import-buscar").value = "";
    document.getElementById("com-import-filtro-telefono").value = "";
    document.getElementById("com-import-filtro-categoria").value = "";
    document.getElementById("com-import-filtro-genero").value = "";
    document.getElementById("com-import-max-mensajes").value = "";
    document.getElementById("com-import-orden").value = "mensajes-asc";
    renderImportTabla();
  } catch (err) {
    msg.textContent = "No se pudo leer el archivo: " + err.message;
    msg.className = "form-msg error";
  }
});

// Con cientos de remitentes en un grupo real, estos filtros son lo que
// hace usable la tabla -- ej. revisar primero solo a quienes se les
// detectó categoría, antes de meterse con el resto a mano.
function importFilasVisibles() {
  const buscar = (document.getElementById("com-import-buscar").value || "").trim().toLowerCase();
  const fTelefono = document.getElementById("com-import-filtro-telefono").value;
  const fCategoria = document.getElementById("com-import-filtro-categoria").value;
  const fGenero = document.getElementById("com-import-filtro-genero").value;
  const maxMensajesRaw = document.getElementById("com-import-max-mensajes").value;
  const maxMensajes = maxMensajesRaw === "" ? null : Number(maxMensajesRaw);
  const orden = document.getElementById("com-import-orden").value;

  const filtradas = comunidadImportFilas.filter((f) => {
    if (buscar && !(f.nombreCompleto || "").toLowerCase().includes(buscar)) return false;
    if (fTelefono === "con" && !f.telefono) return false;
    if (fTelefono === "sin" && f.telefono) return false;
    if (fCategoria === "con" && !f.categoria) return false;
    if (fCategoria === "sin" && f.categoria) return false;
    if (fGenero === "con" && !f.genero) return false;
    if (fGenero === "sin" && f.genero) return false;
    if (maxMensajes !== null && f.totalMensajes > maxMensajes) return false;
    return true;
  });

  if (orden === "mensajes-desc") filtradas.sort((a, b) => b.totalMensajes - a.totalMensajes);
  else if (orden === "nombre") filtradas.sort((a, b) => (a.nombreCompleto || "").localeCompare(b.nombreCompleto || "", "es"));
  else filtradas.sort((a, b) => a.totalMensajes - b.totalMensajes); // "mensajes-asc" (default)

  return filtradas;
}

function renderImportTabla() {
  const wrap = document.getElementById("com-import-tabla");
  document.getElementById("btn-guardar-import").hidden = comunidadImportFilas.length === 0;
  if (!comunidadImportFilas.length) { wrap.innerHTML = ""; return; }

  const visibles = importFilasVisibles();
  const contador = document.getElementById("com-import-contador");
  if (contador) contador.textContent = `Mostrando ${visibles.length} de ${comunidadImportFilas.length} fila(s).`;

  if (!visibles.length) { wrap.innerHTML = '<p class="empty-state">Nadie calza con esos filtros.</p>'; return; }

  wrap.innerHTML = `<div style="overflow-x:auto;"><table class="detalle-table"><thead><tr>
    <th></th><th>Nombre</th><th>Mensajes</th><th>Teléfono</th><th>Categoría</th><th>Género</th><th>Mensaje de muestra</th>
  </tr></thead><tbody>${visibles.map((f) => `
    <tr data-fila-import="${f.id}">
      <td><input type="checkbox" data-campo="incluir" ${f.incluir ? "checked" : ""}></td>
      <td><input type="text" data-campo="nombreCompleto" value="${escapeHtml(f.nombreCompleto)}" style="width:140px;"></td>
      <td class="court-meta" style="text-align:center;">${f.totalMensajes}</td>
      <td><input type="text" data-campo="telefono" value="${escapeHtml(f.telefono)}" placeholder="999 111 222" style="width:120px;"></td>
      <td><select data-campo="categoria"><option value="">—</option>${CATEGORIAS_COMUNIDAD.map((c) => `<option value="${c}" ${c === f.categoria ? "selected" : ""}>${c}</option>`).join("")}</select></td>
      <td><select data-campo="genero"><option value="">—</option><option value="Femenino" ${f.genero === "Femenino" ? "selected" : ""}>Femenino</option><option value="Masculino" ${f.genero === "Masculino" ? "selected" : ""}>Masculino</option></select></td>
      <td class="court-meta" style="max-width:220px;">${escapeHtml(f.muestra)}</td>
    </tr>`).join("")}</tbody></table></div>`;

  visibles.forEach((f) => {
    const fila = wrap.querySelector(`[data-fila-import="${f.id}"]`);
    fila.querySelectorAll("[data-campo]").forEach((campo) => {
      const evento = campo.tagName === "SELECT" || campo.type === "checkbox" ? "change" : "input";
      campo.addEventListener(evento, () => {
        f[campo.dataset.campo] = campo.type === "checkbox" ? campo.checked : campo.value;
      });
    });
  });
}

document.getElementById("com-import-buscar").addEventListener("input", renderImportTabla);
document.getElementById("com-import-max-mensajes").addEventListener("input", renderImportTabla);
["com-import-filtro-telefono", "com-import-filtro-categoria", "com-import-filtro-genero", "com-import-orden"].forEach((id) =>
  document.getElementById(id).addEventListener("change", renderImportTabla)
);
document.getElementById("btn-import-marcar-visibles").addEventListener("click", () => {
  importFilasVisibles().forEach((f) => { f.incluir = true; });
  renderImportTabla();
});
document.getElementById("btn-import-desmarcar-visibles").addEventListener("click", () => {
  importFilasVisibles().forEach((f) => { f.incluir = false; });
  renderImportTabla();
});

document.getElementById("btn-guardar-import").addEventListener("click", async () => {
  const msg = document.getElementById("com-import-guardar-msg");
  const seleccionadas = comunidadImportFilas.filter((f) => f.incluir);
  if (!seleccionadas.length) { msg.textContent = "Marca al menos una fila."; msg.className = "form-msg error"; return; }

  let guardados = 0;
  const errores = [];
  for (const f of seleccionadas) {
    const whatsapp = normalizarTelefonoPeru(f.telefono);
    if (!whatsapp) { errores.push(`${f.nombreCompleto || "(sin nombre)"}: teléfono inválido`); continue; }
    if (!f.nombreCompleto || !f.nombreCompleto.trim()) { errores.push(`${whatsapp}: falta el nombre`); continue; }
    try {
      await setDoc(doc(db, "jugadores_comunidad", whatsapp), {
        nombreCompleto: f.nombreCompleto.trim(), whatsapp,
        categoria: f.categoria || "No sé / empezando", categoriaEstado: "a_verificar",
        genero: f.genero || "", posicion: "Indistinto", distrito: "",
        horarios: [], interesadoClases: "tal_vez",
        consentimiento: { aceptado: true, fecha: serverTimestamp() },
        origen: "import_whatsapp", activo: true,
        notas: `Importado de WhatsApp (${f.totalMensajes} mensaje${f.totalMensajes === 1 ? "" : "s"} en el chat). Mensaje de muestra: "${f.muestra}"`,
        creadoEn: serverTimestamp(), actualizadoEn: serverTimestamp()
      }, { merge: true });
      guardados++;
    } catch (err) {
      errores.push(`${f.nombreCompleto}: ${err.message}`);
    }
  }

  comunidadImportFilas = [];
  document.getElementById("com-import-tabla").innerHTML = "";
  document.getElementById("btn-guardar-import").hidden = true;
  document.getElementById("com-import-filtros").hidden = true;
  document.getElementById("btn-import-marcar-visibles").hidden = true;
  document.getElementById("btn-import-desmarcar-visibles").hidden = true;
  document.getElementById("com-import-contador").hidden = true;
  document.getElementById("com-import-file").value = "";
  msg.textContent = `${guardados} jugador(es) guardado(s).${errores.length ? " Con errores: " + errores.join("; ") : ""}`;
  msg.className = errores.length ? "form-msg error" : "form-msg ok";
});
