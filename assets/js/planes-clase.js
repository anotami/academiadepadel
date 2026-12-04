// Pestaña "Plan de clase" del panel del profesor:
//  1) Clases de hoy y próximas: cada sesión con su plan sugerido o asignado,
//     y la evaluación del rendimiento de cada alumno por golpe.
//  2) Visor del plan (para leer y seguir en la cancha, o imprimir).
//  3) Evolución por alumno: nivel, últimas notas y próximo tema sugerido.
//  4) Biblioteca de temas por nivel.
// Guarda en la reserva de cada alumno: plan {temaId, formatoId} y
// evaluacion {temaId, formatoId, golpes:{Golpe:{nota, adentro, total}}, nota}.
// En la ficha del alumno (usuarios): nivelPlan (1 a 4).
// No toca asistencia ni feedback: eso sigue en Hoy → ③ Clases por cerrar.
import {
  auth, db, onAuthStateChanged,
  doc, getDoc, updateDoc, collection, query, where, orderBy, onSnapshot, getDocs, serverTimestamp
} from "./firebase-app.js?v=18";
import { escapeHtml } from "./utils.js?v=1";
import { formatearFecha, hoyLima, sumarDiasFecha } from "./portal-common.js?v=32";
import { NIVELES_PLAN, FORMATOS, ESCALA, DURACIONES, formatoPorCantidad } from "./planes-clase-data.js?v=2";
import {
  temaPorId, temasDelNivel, armarPlan, nivelPorN, ultimasNotas, estadoTemas, sugerirSiguiente, sugerirParaSesion, notaPorConteo
} from "./planes-clase-logica.js?v=2";

const $ = (id) => document.getElementById(id);
const panel = document.querySelector('[data-tabpanel="planes"]');

let reservasCache = [];
let alumnosPorId = {};
let uidProfesor = null;

// ---------- Arranque ----------
onAuthStateChanged(auth, async (user) => {
  if (!user || !panel) return;
  const snap = await getDoc(doc(db, "usuarios", user.uid));
  if (!snap.exists() || snap.data().rol !== "profesor") return;
  uidProfesor = user.uid;
  await cargarAlumnos();
  escucharReservas();
  pintarSelectoresVisor();
  pintarBiblioteca();
});

async function cargarAlumnos() {
  try {
    const qs = await getDocs(query(collection(db, "usuarios"), where("rol", "==", "alumno")));
    alumnosPorId = {};
    qs.docs.forEach((d) => { alumnosPorId[d.id] = { id: d.id, ...d.data() }; });
  } catch (err) {
    $("pc-sesiones").innerHTML = `<p class="empty-state">No se pudieron cargar los alumnos: ${escapeHtml(err.message)}</p>`;
  }
}

function escucharReservas() {
  const q = query(
    collection(db, "reservas"),
    where("profesorId", "==", uidProfesor),
    where("estado", "==", "confirmada"),
    orderBy("fecha", "asc")
  );
  onSnapshot(q, (snap) => {
    reservasCache = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    pintarSesiones();
    pintarSelectorAlumnos();
    pintarEvolucion();
  }, (err) => {
    $("pc-sesiones").innerHTML = `<p class="empty-state">No se pudieron cargar las clases: ${escapeHtml(err.message)}</p>`;
  });
}

// ---------- Ayudas ----------
const NIVEL_LEGADO = { "Inicial": 1, "Inicial-Intermedio": 2, "Intermedio": 3 };
function nivelAlumno(alumnoId) {
  const a = alumnosPorId[alumnoId];
  if (!a) return 1;
  if (a.nivelPlan) return Number(a.nivelPlan);
  return NIVEL_LEGADO[a.nivel] || 1;
}
function historialAlumno(alumnoId) { return reservasCache.filter((r) => r.alumnoId === alumnoId); }
function nombreAlumno(r) { return r.alumnoNombre || alumnosPorId[r.alumnoId]?.nombre || "Alumno"; }
function agruparSesiones(reservas) {
  const mapa = new Map();
  reservas.forEach((r) => {
    const k = `${r.pistaId}|${r.fecha}|${r.hora}`;
    if (!mapa.has(k)) mapa.set(k, []);
    mapa.get(k).push(r);
  });
  return Array.from(mapa.values());
}
function opcionesTemas(seleccionado) {
  return NIVELES_PLAN.map((nv) => `<optgroup label="Nivel ${nv.n} · ${escapeHtml(nv.nombre)}">${
    temasDelNivel(nv.n).map((t) => `<option value="${t.id}" ${t.id === seleccionado ? "selected" : ""}>${nv.n}.${t.orden} ${escapeHtml(t.titulo)}</option>`).join("")
  }</optgroup>`).join("");
}
function opcionesFormatos(seleccionado) {
  return FORMATOS.map((f) => `<option value="${f.id}" ${f.id === seleccionado ? "selected" : ""}>${escapeHtml(f.nombre)}</option>`).join("");
}
function opcionesEscala(seleccionado) {
  return ESCALA.map((e) => `<option value="${e.v}" ${Number(seleccionado) === e.v ? "selected" : ""}>${e.v} · ${escapeHtml(e.nombre)}</option>`).join("");
}
function opcionesDuracion(sel) {
  return DURACIONES.map((m) => `<option value="${m}" ${Number(sel) === m ? "selected" : ""}>${m} min${m === 60 ? "" : " (opcional)"}</option>`).join("");
}
const duracionValida = (m) => (DURACIONES.includes(Number(m)) ? Number(m) : 60);
const nombreNota = (v) => (ESCALA.find((e) => e.v === Number(v)) || ESCALA[0]).corto;

// ---------- 1) Clases de hoy y próximas ----------
function pintarSesiones() {
  const wrap = $("pc-sesiones");
  const hoy = hoyLima();
  const desde = sumarDiasFecha(hoy, -7);
  const hasta = sumarDiasFecha(hoy, 7);
  const enRango = reservasCache.filter((r) => r.fecha >= desde && r.fecha <= hasta);
  // Próximas (desde hoy) y pasadas sin evaluar (últimos 7 días).
  const sesiones = agruparSesiones(enRango).filter((g) => g[0].fecha >= hoy || g.some((r) => !r.evaluacion && r.asistio !== false));
  sesiones.sort((a, b) => (a[0].fecha + a[0].hora).localeCompare(b[0].fecha + b[0].hora));
  if (!sesiones.length) {
    wrap.innerHTML = `<p class="empty-state">No tenés clases entre el ${formatearFecha(desde)} y el ${formatearFecha(hasta)}. Podés abrir cualquier plan en el visor de abajo.</p>`;
    return;
  }
  // Mantener abiertos los formularios de evaluación mientras se repinta.
  const abiertas = new Set(Array.from(wrap.querySelectorAll("[data-sesion][data-eval-abierta]")).map((el) => el.dataset.sesion));
  wrap.innerHTML = "";
  sesiones.forEach((g) => wrap.appendChild(tarjetaSesion(g, abiertas)));
}

function tarjetaSesion(grupo, abiertas) {
  const base = grupo[0];
  const clave = `${base.pistaId}|${base.fecha}|${base.hora}`;
  const conPlan = grupo.find((r) => r.plan && r.plan.temaId);
  const sugerencia = sugerirParaSesion(grupo.map((r) => ({ nivel: nivelAlumno(r.alumnoId), historial: historialAlumno(r.alumnoId) })));
  const temaSel = conPlan ? conPlan.plan.temaId : sugerencia?.tema?.id;
  const formatoSel = conPlan ? conPlan.plan.formatoId : formatoPorCantidad(grupo.length, base.tipoClase || "");
  const minutosSel = duracionValida(conPlan?.plan?.minutos ?? base.duracionMin ?? 60);
  const pasada = base.fecha < hoyLima();
  const evaluadas = grupo.filter((r) => r.evaluacion).length;

  const card = document.createElement("div");
  card.className = "request-card pc-sesion";
  card.dataset.sesion = clave;
  card.innerHTML = `
    <div class="request-info" style="flex:1 1 100%;">
      <p class="request-title">${formatearFecha(base.fecha)} · ${escapeHtml(base.hora || "")} hrs · ${escapeHtml(base.pistaNombre || "")}${base.tipoClase ? " — " + escapeHtml(base.tipoClase) : ""}</p>
      <p>${grupo.map((r) => `${escapeHtml(nombreAlumno(r))} <span class="badge">N${nivelAlumno(r.alumnoId)}</span>`).join(" · ")}</p>
      <p class="field-hint">${conPlan
        ? `✅ Plan asignado: <strong>${escapeHtml(temaPorId(conPlan.plan.temaId)?.titulo || "")}</strong>`
        : sugerencia ? `💡 Sugerido: <strong>${escapeHtml(sugerencia.tema.titulo)}</strong>. ${escapeHtml(sugerencia.motivo)}` : ""}
        ${evaluadas ? ` · Evaluados: ${evaluadas}/${grupo.length}` : pasada ? " · ⚠ Falta evaluar" : ""}</p>
      <div class="form-grid">
        <div class="field"><label>Tema</label><select data-pc="tema">${opcionesTemas(temaSel)}</select></div>
        <div class="field"><label>Formato</label><select data-pc="formato">${opcionesFormatos(formatoSel)}</select></div>
        <div class="field"><label>Duración</label><select data-pc="minutos">${opcionesDuracion(minutosSel)}</select></div>
      </div>
      <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:8px;">
        <button class="btn btn-primary btn-small" type="button" data-pc="ver">Ver plan</button>
        <button class="btn btn-outline btn-small" type="button" data-pc="guardar">Guardar plan en la clase</button>
        <button class="btn btn-outline btn-small" type="button" data-pc="evaluar">Evaluar rendimiento</button>
      </div>
      <p class="form-msg" data-pc="msg"></p>
      <div data-pc="eval" hidden></div>
    </div>`;

  const sel = (n) => card.querySelector(`[data-pc="${n}"]`);
  const msg = sel("msg");

  sel("ver").addEventListener("click", () => {
    abrirEnVisor(sel("tema").value, sel("formato").value, sel("minutos").value);
  });

  sel("guardar").addEventListener("click", async () => {
    const plan = { temaId: sel("tema").value, formatoId: sel("formato").value, minutos: Number(sel("minutos").value), asignadoEn: new Date().toISOString() };
    try {
      await Promise.all(grupo.map((r) => updateDoc(doc(db, "reservas", r.id), { plan })));
      msg.textContent = "Plan guardado en la clase.";
      msg.className = "form-msg ok";
    } catch (err) {
      msg.textContent = "No se pudo guardar: " + err.message;
      msg.className = "form-msg error";
    }
  });

  const evalWrap = sel("eval");
  const abrirEval = () => {
    card.dataset.evalAbierta = "1";
    evalWrap.hidden = false;
    pintarFormEvaluacion(evalWrap, grupo, sel("tema").value, sel("formato").value, Number(sel("minutos").value), msg);
  };
  sel("evaluar").addEventListener("click", () => {
    if (!evalWrap.hidden) { evalWrap.hidden = true; delete card.dataset.evalAbierta; return; }
    abrirEval();
  });
  sel("tema").addEventListener("change", () => { if (!evalWrap.hidden) abrirEval(); });
  if (abiertas && abiertas.has(clave)) abrirEval();
  return card;
}

function pintarFormEvaluacion(wrap, grupo, temaId, formatoId, minutos, msg) {
  const tema = temaPorId(temaId);
  if (!tema) { wrap.innerHTML = ""; return; }
  wrap.innerHTML = `
    <div class="pc-eval">
      <p class="field-hint">Escala del manual: no se avanza hasta el 80%. Primero <strong>control</strong> (8 de 10 adentro), después <strong>dirección</strong> (8 de 10 a la zona) y recién ahí <strong>velocidad</strong>. Si contás el canasto, la nota de control se completa sola.</p>
      <p class="field-hint">Medición del tema: ${escapeHtml(tema.canasto)}</p>
      ${grupo.map((r) => {
        const ev = r.evaluacion && r.evaluacion.temaId === temaId ? r.evaluacion : null;
        return `
        <div class="pc-eval-alumno" data-reserva="${r.id}">
          <p class="request-title">${escapeHtml(nombreAlumno(r))}</p>
          <label class="avail-slot" style="display:inline-flex; margin:4px 0;"><input type="checkbox" data-campo="falto" ${r.asistio === false ? "checked" : ""}> No vino (no se evalúa)</label>
          ${tema.golpes.map((gp) => {
            const g = ev?.golpes?.[gp] || {};
            return `
            <div class="form-grid pc-eval-golpe" data-golpe="${escapeHtml(gp)}">
              <div class="field"><label>${escapeHtml(gp)}</label><select data-campo="nota">${opcionesEscala(g.nota ?? 0)}</select></div>
              <div class="field"><label>Canasto: adentro / total (opcional)</label>
                <div style="display:flex; gap:6px; align-items:center;">
                  <input type="number" min="0" data-campo="adentro" value="${g.adentro ?? ""}" style="max-width:80px;"> /
                  <input type="number" min="1" data-campo="total" value="${g.total ?? ""}" style="max-width:80px;">
                </div>
              </div>
            </div>`;
          }).join("")}
          <div class="field field-full"><label>Nota de la clase (qué mejorar la próxima)</label>
            <input type="text" data-campo="nota-texto" value="${escapeHtml(ev?.nota || "")}" placeholder="Ej: llega de frente al revés, trabajar pasos de ajuste"></div>
        </div>`;
      }).join("")}
      <button class="btn btn-primary btn-small" type="button" data-pc-guardar-eval style="margin-top:8px;">Guardar evaluación</button>
      <p class="field-hint">Para cerrar la clase (asistencia y feedback que ve el alumno) seguí en Hoy → ③ Clases por cerrar.</p>
    </div>`;

  // El conteo completa la nota de control si todavía está en 0 o 1.
  wrap.querySelectorAll(".pc-eval-golpe").forEach((fila) => {
    const recalcular = () => {
      const sugerida = notaPorConteo(fila.querySelector('[data-campo="adentro"]').value, fila.querySelector('[data-campo="total"]').value);
      const selNota = fila.querySelector('[data-campo="nota"]');
      if (sugerida !== null && Number(selNota.value) <= 1) selNota.value = String(sugerida);
    };
    fila.querySelectorAll('input[type="number"]').forEach((i) => i.addEventListener("input", recalcular));
  });

  wrap.querySelector("[data-pc-guardar-eval]").addEventListener("click", async () => {
    const tareas = [];
    wrap.querySelectorAll(".pc-eval-alumno").forEach((bloque) => {
      if (bloque.querySelector('[data-campo="falto"]').checked) return;
      const golpes = {};
      bloque.querySelectorAll(".pc-eval-golpe").forEach((fila) => {
        const adentro = fila.querySelector('[data-campo="adentro"]').value;
        const total = fila.querySelector('[data-campo="total"]').value;
        const g = { nota: Number(fila.querySelector('[data-campo="nota"]').value) || 0 };
        if (adentro !== "" && total !== "") { g.adentro = Number(adentro); g.total = Number(total); }
        golpes[fila.dataset.golpe] = g;
      });
      const notaTexto = bloque.querySelector('[data-campo="nota-texto"]').value.trim();
      // Sin ninguna nota ni comentario: ese alumno no se evaluó (no pisa nada).
      if (!notaTexto && Object.values(golpes).every((g) => !g.nota)) return;
      const evaluacion = {
        temaId, formatoId, golpes,
        nota: notaTexto,
        evaluadoEn: serverTimestamp()
      };
      tareas.push(updateDoc(doc(db, "reservas", bloque.dataset.reserva), { evaluacion, plan: { temaId, formatoId, minutos, asignadoEn: new Date().toISOString() } }));
    });
    try {
      await Promise.all(tareas);
      msg.textContent = tareas.length ? `Evaluación guardada (${tareas.length} ${tareas.length === 1 ? "alumno" : "alumnos"}).` : "No había nadie para evaluar.";
      msg.className = "form-msg ok";
    } catch (err) {
      msg.textContent = "No se pudo guardar: " + err.message;
      msg.className = "form-msg error";
    }
  });
}

// ---------- 2) Visor del plan ----------
function pintarSelectoresVisor() {
  $("pc-v-tema").innerHTML = opcionesTemas(temasDelNivel(1)[0].id);
  $("pc-v-formato").innerHTML = opcionesFormatos("particular");
  $("pc-v-minutos").innerHTML = opcionesDuracion(60);
  $("pc-v-minutos").addEventListener("change", pintarVisor);
  $("pc-v-tema").addEventListener("change", pintarVisor);
  $("pc-v-formato").addEventListener("change", pintarVisor);
  $("pc-v-grande").addEventListener("change", (e) => $("pc-plan").classList.toggle("pc-plan-grande", e.target.checked));
  $("pc-v-imprimir").addEventListener("click", () => {
    document.body.classList.add("imprimiendo-plan");
    window.print();
    setTimeout(() => document.body.classList.remove("imprimiendo-plan"), 500);
  });
  pintarVisor();
}

function abrirEnVisor(temaId, formatoId, minutos = 60) {
  $("pc-v-tema").value = temaId;
  $("pc-v-formato").value = formatoId;
  $("pc-v-minutos").value = String(duracionValida(minutos));
  pintarVisor();
  $("pc-visor-card").scrollIntoView({ behavior: "smooth", block: "start" });
}

function pintarVisor() {
  const plan = armarPlan($("pc-v-tema").value, $("pc-v-formato").value, $("pc-v-minutos").value);
  const wrap = $("pc-plan");
  if (!plan) { wrap.innerHTML = `<p class="empty-state">Elegí un tema y un formato.</p>`; return; }
  const esJornada = plan.formato.id === "jornada";
  let minuto = 0;
  wrap.innerHTML = `
    <h3 style="margin-top:0;">${escapeHtml(plan.titulo)}</h3>
    <p class="field-hint">${esJornada ? "" : `Nivel ${plan.nivel.n} · ${escapeHtml(plan.nivel.nombre)} · `}${escapeHtml(plan.formato.nombre)} (${escapeHtml(plan.formato.personas)}) · ${plan.minutos} min · Foco: ${escapeHtml(plan.foco)}</p>
    <p><strong>Objetivo:</strong> ${escapeHtml(plan.objetivo)}</p>
    <p class="field-hint">${escapeHtml(plan.formato.enfoque)}</p>
    ${esJornada ? `<p class="field-hint">La jornada tiene su propio guion: el tema elegido no cambia los bloques.</p>` : ""}
    ${plan.claves.length ? `<h4>Claves técnicas</h4><ul>${plan.claves.map((c) => `<li>${escapeHtml(c)}</li>`).join("")}</ul>` : ""}
    <h4>La clase, minuto a minuto</h4>
    <ol class="pc-bloques">${plan.bloques.map((b) => {
      const ini = minuto; minuto += b.min;
      return `<li><p class="pc-bloque-titulo"><span class="badge">${ini}–${minuto}′</span> ${escapeHtml(b.titulo)}</p>
        ${b.lineas.map((l) => `<p class="pc-linea">${escapeHtml(l)}</p>`).join("")}
        ${b.subtitulo ? `<p class="pc-linea pc-medir">📏 ${escapeHtml(b.subtitulo)}</p>` : ""}</li>`;
    }).join("")}</ol>
    ${plan.correcciones.length ? `<h4>Si aparece este error → corrección</h4>
      <table class="detalle-table"><thead><tr><th>Error</th><th>Corrección</th></tr></thead><tbody>
      ${plan.correcciones.map(([e, c]) => `<tr><td>${escapeHtml(e)}</td><td>${escapeHtml(c)}</td></tr>`).join("")}</tbody></table>` : ""}
    ${plan.canasto ? `<h4>Cómo medir el rendimiento</h4><p>${escapeHtml(plan.canasto)}</p>` : ""}
    <p class="field-hint">Recordá: corregí un solo error a la vez, mostrá antes de explicar, y no avances de etapa hasta el 80%.</p>`;
}

// ---------- 3) Evolución por alumno ----------
function pintarSelectorAlumnos() {
  const sel = $("pc-alumno");
  const actual = sel.value;
  const ids = new Set(reservasCache.map((r) => r.alumnoId).filter(Boolean));
  const lista = Array.from(ids).map((id) => ({ id, nombre: alumnosPorId[id]?.nombre || reservasCache.find((r) => r.alumnoId === id)?.alumnoNombre || "Alumno" }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  sel.innerHTML = `<option value="">Elegí un alumno…</option>` + lista.map((a) => `<option value="${a.id}" ${a.id === actual ? "selected" : ""}>${escapeHtml(a.nombre)}</option>`).join("");
  if (!sel.dataset.wired) {
    sel.dataset.wired = "1";
    sel.addEventListener("change", pintarEvolucion);
  }
}

function pintarEvolucion() {
  const wrap = $("pc-evolucion");
  const alumnoId = $("pc-alumno").value;
  if (!alumnoId) { wrap.innerHTML = ""; return; }
  const historial = historialAlumno(alumnoId);
  const nivel = nivelAlumno(alumnoId);
  const notas = ultimasNotas(historial);
  const estado = estadoTemas(historial);
  const sug = sugerirSiguiente(nivel, historial);
  const evaluadas = historial.filter((r) => r.evaluacion).sort((a, b) => (b.fecha + (b.hora || "")).localeCompare(a.fecha + (a.hora || "")));

  wrap.innerHTML = `
    <div class="form-grid">
      <div class="field"><label>Nivel del alumno</label>
        <select id="pc-nivel-alumno">${NIVELES_PLAN.map((n) => `<option value="${n.n}" ${n.n === nivel ? "selected" : ""}>${n.n} · ${escapeHtml(n.nombre)}</option>`).join("")}</select>
        <p class="field-hint">${escapeHtml(nivelPorN(nivel).resumen)}</p>
      </div>
    </div>
    <p class="form-msg" id="pc-nivel-msg"></p>
    <div class="pc-sugerencia">
      <p><strong>Próxima clase sugerida:</strong> ${escapeHtml(sug.tema.titulo)} (nivel ${sug.tema.nivel})</p>
      <p class="field-hint">${escapeHtml(sug.motivo)}</p>
      <button class="btn btn-outline btn-small" type="button" id="pc-ver-sugerido">Ver ese plan</button>
    </div>
    <h4>Temas del nivel ${nivel}</h4>
    <ul class="pc-temas-estado">${temasDelNivel(nivel).map((t) => {
      const e = estado[t.id];
      const txt = !e ? "⬜ Pendiente" : e.superado ? "✅ Superado" : `🟨 En curso (${e.veces} ${e.veces === 1 ? "clase" : "clases"}, nota mínima ${e.ultimaMin})`;
      return `<li>${nivel}.${t.orden} ${escapeHtml(t.titulo)} — ${txt}</li>`;
    }).join("")}</ul>
    <h4>Golpes: última nota</h4>
    ${Object.keys(notas).length ? `<table class="detalle-table"><thead><tr><th>Golpe</th><th>Nota</th><th>Antes</th><th>Fecha</th></tr></thead><tbody>
      ${Object.entries(notas).sort((a, b) => a[0].localeCompare(b[0], "es")).map(([g, n]) => {
        const flecha = n.anterior === null ? "" : n.nota > n.anterior ? " ↑" : n.nota < n.anterior ? " ↓" : " =";
        return `<tr><td>${escapeHtml(g)}</td><td>${n.nota} · ${escapeHtml(nombreNota(n.nota))}${flecha}</td><td>${n.anterior === null ? "—" : n.anterior}</td><td>${formatearFecha(n.fecha)}</td></tr>`;
      }).join("")}</tbody></table>` : `<p class="empty-state">Todavía no tiene clases evaluadas.</p>`}
    <h4>Clases con plan</h4>
    ${evaluadas.length ? `<ul>${evaluadas.map((r) => {
      const t = temaPorId(r.evaluacion.temaId);
      const g = Object.entries(r.evaluacion.golpes || {}).map(([k, v]) => `${k} ${v.nota}${v.total ? ` (${v.adentro}/${v.total})` : ""}`).join(", ");
      return `<li>${formatearFecha(r.fecha)} — ${escapeHtml(t ? t.titulo : r.evaluacion.temaId)}: ${escapeHtml(g)}${r.evaluacion.nota ? ` · <em>${escapeHtml(r.evaluacion.nota)}</em>` : ""}</li>`;
    }).join("")}</ul>` : `<p class="empty-state">Sin clases evaluadas todavía.</p>`}`;

  $("pc-ver-sugerido").addEventListener("click", () => abrirEnVisor(sug.tema.id, "particular"));
  $("pc-nivel-alumno").addEventListener("change", async (e) => {
    const m = $("pc-nivel-msg");
    try {
      await updateDoc(doc(db, "usuarios", alumnoId), { nivelPlan: Number(e.target.value) });
      alumnosPorId[alumnoId] = { ...(alumnosPorId[alumnoId] || {}), nivelPlan: Number(e.target.value) };
      pintarEvolucion();
      pintarSesiones();
    } catch (err) {
      m.textContent = "No se pudo guardar el nivel: " + err.message;
      m.className = "form-msg error";
    }
  });
}

// ---------- 4) Biblioteca ----------
function pintarBiblioteca() {
  $("pc-biblioteca").innerHTML = NIVELES_PLAN.map((nv) => `
    <details class="pc-nivel" ${nv.n === 1 ? "open" : ""}>
      <summary><strong>Nivel ${nv.n} · ${escapeHtml(nv.nombre)}</strong> — <span class="field-hint">${escapeHtml(nv.resumen)}</span></summary>
      <ul>${temasDelNivel(nv.n).map((t) => `<li><button class="btn-link" type="button" data-pc-abrir="${t.id}">${nv.n}.${t.orden} ${escapeHtml(t.titulo)}</button> <span class="field-hint">(${escapeHtml(t.foco)} · ${escapeHtml(t.golpes.join(", "))})</span></li>`).join("")}</ul>
    </details>`).join("") +
    `<p class="field-hint">Jornada de principiantes: elegí el formato «Jornada de principiantes» en el visor.</p>`;
  $("pc-biblioteca").querySelectorAll("[data-pc-abrir]").forEach((b) => b.addEventListener("click", () => {
    const t = temaPorId(b.dataset.pcAbrir);
    abrirEnVisor(t.id, t.foco === "Táctica" ? "pareja" : "particular");
  }));
}
