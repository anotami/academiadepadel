// Reserva por sede, arriba de la página principal (index.html, sección #agenda).
// Pasos: sede → precio → horario y disponibilidad → datos → WhatsApp.
//
// De dónde salen los cupos: se leen en vivo de turnos_grupales, la misma
// colección que usa el widget del inicio y que se administra desde
// profesor.html (Convocatorias). Lugares libres = cupoTotal - cupoUsado.
//
// Sede de cada turno: el campo `sede` si existe (x3, once, benavides, molina).
// Si no, se busca el nombre de la sede en el nombre o el horario del turno
// (por ejemplo "Sábado · Nivel Inicial · X3"). Un turno sin sede aparece
// como "sede a coordinar".
//
// Al tocar "Reservar por WhatsApp" se registra el interesado (interesados_grupo)
// y se suma 1 a cupoUsado, igual que el formulario del inicio. Si la persona no
// termina escribiendo, el lugar se libera a mano en el panel ("Ya ocupados").
//
// <html data-cupos="…"> expone los turnos cargados (solo datos públicos) para
// que la tarea de historias pueda leerlos desde el navegador.
import { auth, db, onAuthStateChanged, signInAnonymously, collection, query, where, getDocs, addDoc, updateDoc, doc, increment, serverTimestamp } from "./firebase-app.js?v=18";
import { DIAS as DIAS_GRILLA, FRANJAS, construirGrillaDisponibilidad } from "./portal-common.js?v=32";
import { registrarReferidoSiHay, adoptarCodigoManual } from "./referidos-registro.js?v=2";
import { textoRef } from "./referidos-config.js?v=1";

const L = window.L;
const WA = "51957085531";
const OTRA = "Si la pista de esta sede pasa los S/ 60 por hora, la diferencia corre por tu cuenta. Te avisamos el monto antes de confirmar.";
// Colores y entorno de cada cancha tomados de las fotos de cada club.
const SEDES = [
  { id: "x3", c: "X3", n: "Club adidas X3", d: "Miraflores", a: "Av. Paseo de la República 5840, Miraflores", ll: [-12.1244571, -77.0247473], foto: "club-adidas-x3", lado: 1,
    t: "Sede principal: la tarifa incluye el 100% de la pista y la luz.", k: ["x3", "adidas"],
    cancha: { turf: ["#c55b41", "#a7442f"], marco: "#2a2d31", suelo: "#a4a9a9", piso: "concreto", techo: false } },
  { id: "once", c: "La Once", n: "Club Pádel Lima (La Once)", d: "Surquillo", a: "Av. Tomás Marsano 630 - A, Surquillo", ll: [-12.112028, -77.0127948], foto: "club-padel-lima-la-once", lado: 1,
    t: OTRA, k: ["la once", "la 11", "padel lima", "marsano"],
    cancha: { turf: ["#3c81d3", "#2b64ae"], marco: "#2f6fdc", suelo: "#6b9947", piso: "pasto", techo: false } },
  { id: "benavides", c: "Benavides", n: "Peru Padel Center - Benavides", d: "Miraflores", a: "Av. Alfredo Benavides 347 (Expocentro), Miraflores", ll: [-12.1240013, -77.0299145], foto: "peru-padel-center-benavides", lado: -1,
    t: OTRA, k: ["benavides", "peru padel", "expocentro"],
    cancha: { turf: ["#3e89d9", "#2d6cb8"], marco: "#1e2124", suelo: "#609441", piso: "pasto", techo: true } },
  { id: "molina", c: "La Molina", n: "Top Padel La Molina", d: "La Molina", a: "Av. Melgarejo 147, La Molina", ll: [-12.0747344, -76.9362765], foto: "top-padel-la-molina", lado: -1,
    t: OTRA, k: ["molina", "top padel"],
    cancha: { turf: ["#377ac9", "#285fa6"], marco: "#1c1f22", suelo: "#9b978b", piso: "concreto", techo: false } }
];
const GEN = { id: "gen", cancha: { turf: ["#3c81d3", "#2b64ae"], marco: "#2a2d31", suelo: "#8f9496", piso: "concreto", techo: false } };
const BY = Object.fromEntries(SEDES.map((s) => [s.id, s]));
// Precios: los mismos de la tabla "Planes y Tarifas" de index.html.
const PLANES = {
  grupo: { n: "Grupo", s: "3 o 4 alumnos", u: "por persona", p: [["Clase suelta", 75, ""], ["4 clases", 260, "S/ 65 por clase"], ["8 clases", 480, "S/ 60 por clase"]] },
  duo: { n: "Dúo", s: "2 alumnos", u: "por persona", p: [["Clase suelta", 90, ""], ["4 clases", 320, "S/ 80 por clase"], ["8 clases", 600, "S/ 75 por clase"]] },
  part: { n: "Particular", s: "1 a 1", u: "en total", p: [["Clase suelta", 120, ""], ["4 clases", 460, "S/ 115 por clase"], ["8 clases", 880, "S/ 110 por clase"]] }
};
const DIAS = ["domingo", "lunes", "martes", "miercoles", "jueves", "viernes", "sabado"];
const DL = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const $ = (q) => document.querySelector(q);
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const norm = (s) => String(s || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const cap1 = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

// Hoy y la hora en Lima (sin toISOString: entre las 19:00 y las 24:00 de Lima, UTC ya es mañana).
const PT = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "America/Lima", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
  .formatToParts(new Date()).map((p) => [p.type, p.value]));
const HOY = Date.UTC(+PT.year, +PT.month - 1, +PT.day);
const HOY_DOW = new Date(HOY).getUTCDay();
const AHORA = (+PT.hour % 24) * 60 + +PT.minute;
// Sin clases hasta esta fecha: la "próxima clase" se calcula desde acá.
const REINICIO = [2027, 1, 15];
const DESDE = Math.max(0, Math.round((Date.UTC(REINICIO[0], REINICIO[1] - 1, REINICIO[2]) - HOY) / 864e5));

const hm = (m) => { const h = Math.floor(m / 60) % 24, mi = m % 60; return { t: `${((h + 11) % 12) + 1}:${String(mi).padStart(2, "0")}`, s: h < 12 ? "am" : "pm" }; };
const rango = (a, b) => { const x = hm(a), y = hm(b); return x.s === y.s ? `${x.t} a ${y.t} ${y.s}` : `${x.t} ${x.s} a ${y.t} ${y.s}`; };
const fechaTxt = (p) => (p.i === 0 ? "hoy, " : p.i === 1 ? "mañana, " : "") + `${DL[p.dow]} ${p.d}/${p.m}`;

// "Martes, 6:00 – 8:00 pm" -> [1080, 1200]; "Viernes 16hs" -> [960, 1020]
function horas(s) {
  const out = [];
  const re = /(\d{1,2})(?:[:.](\d{2}))?\s*(a\.?\s?m\.?|p\.?\s?m\.?|hs\b|h\b)?/g;
  let m;
  while ((m = re.exec(s)) && out.length < 2) {
    if (!m[2] && !m[3]) continue;
    const h = +m[1], mi = +(m[2] || 0);
    if (h > 23 || mi > 59) continue;
    out.push({ h, mi, suf: m[3] ? (m[3][0] === "a" ? "am" : m[3][0] === "p" ? "pm" : "h") : "" });
  }
  if (!out.length) return [null, null];
  const [a, b] = out;
  if (b && !a.suf && (b.suf === "am" || b.suf === "pm")) a.suf = b.suf;
  const min = (x) => { let h = x.h; if (x.suf === "pm" && h < 12) h += 12; if (x.suf === "am" && h === 12) h = 0; return h * 60 + x.mi; };
  let ini = min(a);
  let fin = b ? min(b) : ini + 60;
  if (b && fin <= ini && a.suf === "pm") ini -= 720;
  if (fin <= ini) fin = ini + 60;
  return [ini, fin];
}
function proxima(fecha, dow, ini) {
  let i;
  if (fecha) {
    const [y, m, d] = String(fecha).split("-").map(Number);
    if (!y || !m || !d) return null;
    i = Math.round((Date.UTC(y, m - 1, d) - HOY) / 864e5);
  } else if (dow >= 0) {
    i = DESDE + ((dow - (HOY_DOW + DESDE) % 7 + 7) % 7);
    if (i === 0 && ini != null && ini <= AHORA) i = 7;
  } else return null;
  const t = new Date(HOY + i * 864e5);
  return { i, dow: t.getUTCDay(), d: t.getUTCDate(), m: t.getUTCMonth() + 1 };
}
function leer(t) {
  const txt = norm(`${t.sede || ""} ${t.nombre || ""} ${t.horarioTexto || ""}`);
  const k = norm(t.sede);
  const sede = BY[k] ? k : (SEDES.find((s) => s.k.some((w) => txt.includes(w))) || {}).id || null;
  let dow = -1;
  if (t.fecha) { const p = proxima(t.fecha, -1, null); dow = p ? p.dow : -1; }
  else dow = DIAS.findIndex((d) => new RegExp(`(^|[^a-z])${d}([^a-z]|$)`).test(txt));
  const [ini, fin] = horas(norm(t.horarioTexto || t.nombre));
  const cap = Math.max(1, Math.round(Number(t.cupoTotal) || 1));
  const usado = Math.min(cap, Math.max(0, Math.round(Number(t.cupoUsado) || 0)));
  const prox = proxima(t.fecha, dow, ini);
  const pasado = !!t.fecha && (!prox || prox.i < DESDE || (prox.i === 0 && ini != null && ini <= AHORA));
  return { id: String(t.id), nombre: String(t.nombre || "Turno grupal"), horarioTexto: String(t.horarioTexto || ""), tipo: String(t.tipo || ""),
    sede, dow, ini, fin, cap, usado, libres: cap - usado, prox, pasado };
}
const orden = (a, b) => (a.prox ? a.prox.i : 99) - (b.prox ? b.prox.i : 99) || (a.ini ?? 9999) - (b.ini ?? 9999);
const titulo = (t) => (t.dow >= 0 && t.ini != null ? `${cap1(DL[t.dow])} · ${rango(t.ini, t.fin)}` : t.horarioTexto || t.nombre);

// ---- Canchas dibujadas desde arriba (sol desde arriba a la izquierda) ----
function textura(tipo) {
  const c = document.createElement("canvas");
  c.width = c.height = 64;
  const g = c.getContext("2d");
  let s = 1234 + tipo.length * 97;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const n = tipo === "pasto" ? 1400 : tipo === "cesped" ? 1100 : 900;
  for (let i = 0; i < n; i++) {
    const x = r() * 64, y = r() * 64, v = r();
    g.fillStyle = v > 0.5 ? `rgba(255,255,255,${((v - 0.5) * (tipo === "concreto" ? 0.34 : 0.24)).toFixed(3)})` : `rgba(0,0,0,${(v * (tipo === "pasto" ? 0.36 : 0.22)).toFixed(3)})`;
    if (tipo === "pasto") g.fillRect(x, y, 0.9, 2.2); else g.fillRect(x, y, 1, 1);
  }
  return c.toDataURL("image/png");
}
const TEX = { cesped: textura("cesped"), pasto: textura("pasto"), concreto: textura("concreto") };

// 1 m = 12 unidades. Pista de 10 x 20 m (120 x 240) con 1,5 m de pasillo alrededor.
function simbolo(s) {
  const c = s.cancha, id = s.id, M = c.marco, sol = !c.techo;
  const pos = [];
  for (let x = 18; x <= 138; x += 24) pos.push([x, 18], [x, 258]);
  for (let y = 42; y < 258; y += 24) pos.push([18, y], [138, y]);
  const postes = pos.map(([x, y]) => `<rect x="${x - 1.6}" y="${y - 1.6}" width="3.2" height="3.2" fill="${M}"/>`).join("");
  const focos = sol ? [[8, 66], [8, 210], [148, 66], [148, 210]].map(([x, y]) =>
    `<path d="M${x} ${y}l16 27" stroke="#000" stroke-opacity=".2" stroke-width="1.5"/><rect x="${x - 2}" y="${y - 2}" width="4" height="4" fill="#5d666d"/><rect x="${x < 78 ? x + 2 : x - 8}" y="${y - 1.5}" width="6" height="3" rx="1" fill="#eef3f4"/>`).join("") : "";
  const luz = c.techo
    ? [[48, 78], [108, 78], [48, 198], [108, 198]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="40" ry="44" fill="url(#wr-${id})"/>`).join("")
    : `<ellipse cx="78" cy="42" rx="36" ry="17" fill="url(#wr-${id})"/><ellipse cx="78" cy="234" rx="36" ry="17" fill="url(#wr-${id})"/><ellipse cx="78" cy="138" rx="44" ry="22" fill="url(#wr-${id})"/>`;
  const sombras = sol
    ? `<rect x="18" y="18" width="120" height="24" fill="url(#sv-${id})"/><rect x="18" y="18" width="22" height="48" fill="url(#sh-${id})"/><rect x="18" y="210" width="22" height="48" fill="url(#sh-${id})"/><rect x="18" y="66" width="20" height="144" fill="url(#ms-${id})"/><rect x="18" y="138.8" width="120" height="7" fill="url(#sv-${id})"/>`
    : "";
  return `<symbol id="ct-${id}" viewBox="0 0 156 276">
<defs>
<linearGradient id="tf-${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c.turf[0]}"/><stop offset="1" stop-color="${c.turf[1]}"/></linearGradient>
<pattern id="rb-${id}" width="24" height="24" patternUnits="userSpaceOnUse"><rect width="24" height="12" fill="#fff" fill-opacity=".045"/></pattern>
<pattern id="tx-${id}" width="64" height="64" patternUnits="userSpaceOnUse"><image href="${TEX.cesped}" width="64" height="64"/></pattern>
<pattern id="sx-${id}" width="64" height="64" patternUnits="userSpaceOnUse"><image href="${TEX[c.piso]}" width="64" height="64"/></pattern>
<pattern id="ms-${id}" width="3" height="3" patternUnits="userSpaceOnUse"><path d="M0 0L3 3M3 0L0 3" stroke="#000" stroke-width=".3" stroke-opacity=".3"/></pattern>
<linearGradient id="sv-${id}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#000" stop-opacity=".24"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>
<linearGradient id="sh-${id}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#000" stop-opacity=".2"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>
<radialGradient id="wr-${id}"><stop offset="0" stop-color="#fff" stop-opacity="${c.techo ? 0.16 : 0.12}"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient>
</defs>
<rect width="156" height="276" fill="${c.suelo}"/><rect width="156" height="276" fill="url(#sx-${id})"/>
${sol ? '<path d="M138 21L157 33V277H33L21 258H138Z" fill="#000" fill-opacity=".2"/>' : '<rect x="15" y="15" width="126" height="246" fill="#000" fill-opacity=".14"/>'}
<rect x="18" y="18" width="120" height="240" fill="url(#tf-${id})"/><rect x="18" y="18" width="120" height="240" fill="url(#rb-${id})"/><rect x="18" y="18" width="120" height="240" fill="url(#tx-${id})"/>
${luz}
<path d="M18 54.6H138M18 221.4H138M78 52.2V223.8" stroke="#f4f7f7" stroke-width="1.1" stroke-opacity=".93" fill="none"/>
${sombras}
<path d="M15 138H141" stroke="#22262a" stroke-width="1.7" stroke-opacity=".88"/><path d="M15 137.2H141" stroke="#f7f9f9" stroke-width=".8"/>
<path d="M18 18H138M18 258H138M18 18V66M138 18V66M18 210V258M138 210V258" stroke="#e2f5fa" stroke-width="2.2" stroke-opacity=".85" fill="none"/>
<path d="M18 66V120M18 132V144M18 156V210M138 66V120M138 132V144M138 156V210" stroke="${M}" stroke-width="1.3" fill="none"/>
${postes}<rect x="13" y="136" width="4" height="4" fill="${M}"/><rect x="139" y="136" width="4" height="4" fill="${M}"/>
${focos}
<ellipse cx="53.4" cy="197.6" rx="2.2" ry="1.5" fill="#000" fill-opacity=".28"/><circle cx="52.4" cy="196.6" r="1.8" fill="#d9f24e"/>
</symbol>`;
}
// Luces de noche: velo oscuro alrededor, charcos de luz cálida sobre la pista y los focos prendidos.
const LUZ = `<radialGradient id="lzP"><stop offset="0" stop-color="#fff6dc" stop-opacity=".5"/><stop offset=".5" stop-color="#fff6dc" stop-opacity=".18"/><stop offset="1" stop-color="#fff6dc" stop-opacity="0"/></radialGradient>
<radialGradient id="lzF"><stop offset="0" stop-color="#fff" stop-opacity="1"/><stop offset=".3" stop-color="#fffbe6" stop-opacity=".85"/><stop offset="1" stop-color="#fff2c4" stop-opacity="0"/></radialGradient>`;
function capas(s) {
  const techo = s.cancha.techo;
  const charcos = techo
    ? [[48, 60], [108, 60], [48, 138], [108, 138], [48, 216], [108, 216]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="46" ry="50" fill="url(#lzP)"/>`).join("")
    : [[44, 80], [112, 80], [44, 196], [112, 196]].map(([x, y]) => `<ellipse cx="${x}" cy="${y}" rx="60" ry="72" fill="url(#lzP)"/>`).join("");
  const focos = techo
    ? [[48, 60], [108, 60], [48, 138], [108, 138], [48, 216], [108, 216]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="11" fill="url(#lzF)"/><rect x="${x - 6}" y="${y - 1.5}" width="12" height="3" rx="1.5" fill="#fff"/>`).join("")
    : [[11, 66], [11, 210], [145, 66], [145, 210]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="12" fill="url(#lzF)"/><circle cx="${x}" cy="${y}" r="2.4" fill="#fff"/>`).join("");
  return `<g class="noche"><rect width="156" height="276" fill="#04121a" fill-opacity=".58"/></g><g class="luz"><path d="M0 0H156V276H0ZM18 18V258H138V18Z" fill="#04121a" fill-opacity=".42" fill-rule="evenodd"/>${charcos}${focos}</g>`;
}
$("#defs").innerHTML = `<defs>${LUZ}</defs>` + [...SEDES, GEN].map(simbolo).join("");

// Cancha chica horizontal con los lugares del turno (ocupado, libre, el tuyo).
const SP4 = [[66, 48], [66, 108], [210, 48], [210, 108]];
const SP2 = [[66, 78], [210, 78]];
function mini(t, vos) {
  let lugares = "";
  if (t.cap <= 4) {
    let marcado = false;
    lugares = (t.cap <= 2 ? SP2 : SP4).slice(0, t.cap).map((p, i) => {
      const at = `transform="translate(${p[0]} ${p[1]})"`;
      if (i < t.usado) return `<g ${at}><circle r="13" fill="#1b2126" fill-opacity=".85" stroke="#fff" stroke-width="2"/></g>`;
      if (vos && !marcado) {
        marcado = true;
        return `<g ${at}><circle r="21" fill="#c8e94c" stroke="#0f1e2e" stroke-width="2"/><text y="6.5" text-anchor="middle" font-family="Manrope,sans-serif" font-weight="800" font-size="18" fill="#0f1e2e">Vos</text></g>`;
      }
      return `<g ${at}><circle r="13" fill="#c8e94c" fill-opacity=".18" stroke="#c8e94c" stroke-width="2" stroke-dasharray="4 3"/><path d="M-5 0H5M0-5V5" stroke="#c8e94c" stroke-width="2.4" stroke-linecap="round"/></g>`;
    }).join("");
  }
  return `<svg viewBox="0 0 276 156" aria-hidden="true"><g transform="translate(0 156) rotate(-90)"><use href="#ct-${t.sede || "gen"}" width="156" height="276"/>${capas(BY[t.sede] || GEN)}</g>${lugares}</svg>`;
}

// ---- Estado ----
let TURNOS = null;
let ERR = false;
const st = { sede: null, turno: null, fmt: "grupo", plan: null };
let autoCelda = null; // bloque que se marcó solo al elegir un turno
const grilla = construirGrillaDisponibilidad($("#disp"));
const plan = () => (st.plan == null ? null : { f: PLANES[st.fmt], p: PLANES[st.fmt].p[st.plan] });
const planTxt = () => { const x = plan(); return x ? `${x.f.n} (${x.f.s}) · ${x.p[0]} · S/ ${x.p[1]} ${x.f.u}` : ""; };
const dispTxt = () => {
  const porDia = new Map();
  grilla.obtenerSeleccion().forEach((d) => porDia.set(d.dia, [...(porDia.get(d.dia) || []), d.franja]));
  return DIAS_GRILLA.filter((d) => porDia.has(d)).map((d) => `${d} ${porDia.get(d).join(", ")}`).join("; ");
};
const sede = () => BY[st.sede];
const turnoSel = () => (TURNOS && st.turno ? TURNOS.find((t) => t.id === st.turno) : null);

// ---- Las cuatro canchas de arriba ----
$("#club").innerHTML = SEDES.map((s) => `<button class="ct" type="button" data-id="${s.id}" aria-pressed="false"><svg viewBox="0 0 156 276" aria-hidden="true"><use href="#ct-${s.id}" width="156" height="276"/>${capas(s)}</svg><b>${esc(s.c)}</b><small>${esc(s.d)}</small><em class="no">…</em></button>`).join("");
function chipDe(id) {
  if (ERR) return ["Consultá", true];
  if (!TURNOS) return ["…", true];
  const ts = TURNOS.filter((t) => t.sede === id);
  if (!ts.length) return ["Consultá", true];
  const n = ts.reduce((a, t) => a + t.libres, 0);
  return n ? [`${n} ${n === 1 ? "libre" : "libres"}`, false] : ["Lleno", true];
}
function pintarChips() {
  document.querySelectorAll(".ct").forEach((b) => {
    const s = BY[b.dataset.id], [txt, no] = chipDe(s.id), em = b.querySelector("em");
    em.textContent = txt;
    em.className = no ? "no" : "";
    b.setAttribute("aria-label", `${s.n}, ${s.d}: ${txt === "…" ? "cargando lugares" : txt}`);
  });
}

// ---- Mapa real (OpenStreetMap) y satélite (Google) ----
const PIN = '<svg viewBox="-12 -33 24 33" aria-hidden="true"><path class="pb" d="M0 0C-5-7-11-12-11-19a11 11 0 1 1 22 0C11-12 5-7 0 0z"/><circle class="pc" cy="-19" r="4.5"/></svg>';
const icono = (s, on) => L.divIcon({ className: "pinI" + (on ? " on" : "") + (s.lado < 0 ? " l" : ""), html: `${PIN}<span>${esc(s.c)}</span>`, iconSize: [28, 38], iconAnchor: [14, 38] });
const mapa = L.map("map", { zoomControl: false, scrollWheelZoom: false, dragging: !L.Browser.mobile, tap: false });
L.control.zoom({ position: "bottomright" }).addTo(mapa);
L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", { maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' }).addTo(mapa);
const LIM = L.latLngBounds(SEDES.map((s) => s.ll));
const general = () => mapa.fitBounds(LIM, { paddingTopLeft: [110, 56], paddingBottomRight: [36, 24], maxZoom: 14, animate: false });
general();
const MK = Object.fromEntries(SEDES.map((s) => [s.id, L.marker(s.ll, { icon: icono(s, false), title: s.n, keyboard: true }).addTo(mapa).on("click", () => elegir(s.id, false))]));
function marcarPin(id) {
  SEDES.forEach((s) => { MK[s.id].setIcon(icono(s, s.id === id)); MK[s.id].setZIndexOffset(s.id === id ? 1000 : 0); });
}
let modo = "mapa";
function setModo(m) {
  modo = m;
  document.querySelectorAll("#seg button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.m === m)));
  const s = sede(), f = $("#sat");
  if (m === "sat" && s) {
    const u = `https://www.google.com/maps?q=${s.ll[0]},${s.ll[1]}&ll=${s.ll[0]},${s.ll[1]}&t=k&z=19&output=embed`;
    if (f.getAttribute("src") !== u) f.src = u;
    f.title = "Vista satelital de " + s.n;
    f.hidden = false;
  } else f.hidden = true;
}

// ---- Pasos ----
const listo = () => !!st.sede && !!plan() && grilla.obtenerSeleccion().length > 0;
function puede(n) { return n === 0 || (n === 1 && !!st.sede) || (n === 2 && !!st.sede && !!plan()) || (n === 3 && listo()); }
let paso = 0;
function marcarPasos() {
  document.querySelectorAll("#steps button").forEach((b) => {
    const i = +b.dataset.s;
    if (i === paso) b.setAttribute("aria-current", "step"); else b.removeAttribute("aria-current");
    b.disabled = !puede(i);
    b.classList.toggle("done", puede(i));
  });
}
function mostrar(n) {
  if (n && n !== paso && typeof gtag === "function") gtag("event", "reserva_paso", { paso: ["sede", "precio", "horario", "datos"][n], sede: st.sede });
  paso = n;
  $("#paso").textContent = n ? `Paso ${n + 1} de 4` : "";
  ["#s0", "#s1", "#s2", "#s3"].forEach((q, i) => { $(q).hidden = i !== n; });
  marcarPasos();
  if (n === 0) setTimeout(() => mapa.invalidateSize(), 0);
}
function arriba() { $("#flow").scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" }); }

function elegir(id, scroll) {
  if (st.sede !== id) st.turno = null;
  st.sede = id;
  const s = sede();
  $("#club").classList.add("sel");
  document.querySelectorAll(".ct").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.id === id)));
  marcarPin(id);
  $("#s0t").textContent = s.n;
  $("#s0m").textContent = s.d;
  $("#sdF").src = `assets/img/${s.foto}.webp`;
  $("#sdF").alt = "Pistas de " + s.n;
  $("#sdA").textContent = s.a;
  $("#sdT").textContent = s.t;
  $("#sdG").href = "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(`${s.n}, ${s.a}, Lima`);
  $("#goH").textContent = "Ver precios en " + s.c;
  $("#sd").hidden = false;
  $("#seg").hidden = false;
  mostrar(0);
  if (modo === "sat") setModo("sat");
  if (reduce) mapa.setView(s.ll, 16); else mapa.flyTo(s.ll, 16, { duration: 0.9 });
  if (scroll) arriba();
}

function tarjeta(t) {
  const on = st.turno === t.id, lib = t.libres;
  const cupo = lib ? (t.cap > 4 ? `Quedan ${lib} de ${t.cap}` : t.usado === 0 ? "Grupo nuevo, anotate primero" : lib === 1 ? "Queda 1 lugar" : `Quedan ${lib} lugares`) : "Lleno: anotate en espera";
  const prox = t.prox ? `<small>Próxima clase: ${esc(fechaTxt(t.prox))}</small>` : "";
  const sub = t.nombre !== titulo(t) ? `<span>${esc(t.nombre)}</span>` : "";
  return `<button type="button" class="slot${lib ? "" : " full"}" data-t="${esc(t.id)}" aria-pressed="${on}">${mini(t, on)}<div><b>${esc(titulo(t))}</b>${sub}<em>${cupo}</em>${prox}</div></button>`;
}
function pintarPrecios() {
  const s = sede(), f = PLANES[st.fmt];
  $("#s1t").textContent = "¿Cuánto sale en " + s.c + "?";
  $("#fmt").innerHTML = Object.entries(PLANES).map(([id, x]) => `<button type="button" data-f="${id}" aria-pressed="${st.fmt === id}">${x.n}<small>${x.s}</small></button>`).join("");
  $("#precios-rs").innerHTML = f.p.map(([n, precio, detalle], i) => `<button type="button" class="precio" data-p="${i}" aria-pressed="${st.plan === i}"><b>${n}</b><strong>S/ ${precio}</strong><span>${detalle ? detalle + " · " : ""}${f.u}</span></button>`).join("");
  const notas = [s.id === "x3" ? "La tarifa incluye la pista y la luz." : "Si la pista pasa los S/ 60 por hora, la diferencia la pagás vos. Te avisamos antes de confirmar."];
  if (st.fmt === "grupo") notas.push("Con 2 inscritos la clase arranca igual, con tarifa dúo hasta que se sume un tercero.");
  if (st.fmt === "part") notas.push("Los paquetes particulares con descuento son de lunes a viernes, de 6 am a 5 pm.");
  $("#notas").innerHTML = notas.map((t) => `<li>${t}</li>`).join("");
}
function pintarHorarios() {
  const s = sede(), box = $("#slots");
  $("#s2t").textContent = "¿Cuándo podés ir a " + s.c + "?";
  $("#turnosBox").hidden = st.fmt === "part";
  if (ERR) box.innerHTML = '<p class="aviso">No pudimos cargar los grupos. Marcá tu disponibilidad y te escribimos.</p>';
  else if (!TURNOS) box.innerHTML = '<p class="aviso">Cargando horarios…</p>';
  else {
    const mios = TURNOS.filter((t) => t.sede === s.id).sort(orden);
    const otros = TURNOS.filter((t) => !t.sede).sort(orden);
    let h = mios.length ? mios.map(tarjeta).join("") : `<p class="aviso">Todavía no hay grupos abiertos en ${esc(s.c)}. Marcá cuándo podés y armamos uno.</p>`;
    if (otros.length) h += `<h3 class="sub">Grupos con sede a coordinar</h3>${otros.map(tarjeta).join("")}`;
    box.innerHTML = h;
  }
  const hayGrupos = st.fmt !== "part" && !!box.querySelector(".slot");
  $("#ninguno").hidden = !hayGrupos || verGrilla;
  $("#grilla").hidden = hayGrupos && !verGrilla;
  seguir();
}
function seguir() {
  const ok = grilla.obtenerSeleccion().length > 0;
  $("#goD").disabled = !ok;
  $("#hintD").hidden = ok;
  marcarPasos();
}
// Marca en la grilla el bloque del turno elegido (y saca el que se había marcado solo).
function marcarTurno(t) {
  if (autoCelda && autoCelda.classList.contains("on")) autoCelda.click();
  autoCelda = null;
  if (!t || t.dow < 0 || t.ini == null) return;
  const franja = FRANJAS[Math.floor((t.ini / 60 - 6) / 2)];
  const celda = franja && $("#disp").querySelector(`.disp-toggle[data-dia="${DIAS_GRILLA[(t.dow + 6) % 7]}"][data-franja="${franja}"]`);
  if (celda && !celda.classList.contains("on")) { celda.click(); autoCelda = celda; }
}
function pintarDatos() {
  const s = sede(), t = turnoSel();
  const lugar = t && t.sede ? BY[t.sede].n : s.n;
  const fila = (k, v) => `<div><dt>${k}</dt><dd>${esc(v)}</dd></div>`;
  $("#tk").innerHTML = `<dl>${fila("Sede", lugar)}${fila("Plan", planTxt())}${t ? fila("Turno", titulo(t)) : ""}${t && t.prox ? fila("Primera clase", fechaTxt(t.prox)) : ""}${fila("Podés", dispTxt())}</dl>`
    + (t ? mini(t, true) : `<svg viewBox="0 0 276 156" aria-hidden="true"><g transform="translate(0 156) rotate(-90)"><use href="#ct-${s.id}" width="156" height="276"/></g></svg>`);
  actualizar();
}
function mensaje(nom, tel) {
  const s = sede(), t = turnoSel();
  const lugar = t && t.sede ? BY[t.sede] : s;
  const l = ["Hola Gabo, quiero reservar:", `• Sede: ${lugar.n} (${lugar.a})`, `• Plan: ${planTxt()}`];
  if (t) l.push(`• Grupo: ${t.nombre} (${t.horarioTexto})${t.prox ? ", desde el " + fechaTxt(t.prox) : ""}`);
  l.push(`• Puedo: ${dispTxt()}`);
  l.push(`• Mi nivel: ${$("#niv").selectedOptions[0].textContent.toLowerCase()}`);
  l.push(`• Pala: ${$("#pala").checked ? "necesito que me presten una" : "llevo la mía"}`);
  if (t && !t.libres) l.push("• El grupo figura lleno: me anoto en espera");
  l.push(`Soy ${nom}, mi WhatsApp es ${tel}.`);
  return l.join("\n") + textoRef();
}
function actualizar() {
  const nom = $("#nom").value.trim(), tel = $("#tel").value.trim();
  const ok = listo() && nom.length > 1 && tel.replace(/\D/g, "").length >= 9 && !!$("#niv").value;
  const a = $("#wa");
  a.href = ok ? `https://wa.me/${WA}?text=${encodeURIComponent(mensaje(nom, tel))}` : "#";
  a.setAttribute("aria-disabled", String(!ok));
  a.style.opacity = ok ? "1" : ".55";
  $("#hint").hidden = ok;
}

// ---- Eventos ----
let verGrilla = false;
$("#ninguno").addEventListener("click", () => { verGrilla = true; pintarHorarios(); });
$("#vercod").addEventListener("click", () => { $("#codBox").hidden = false; $("#vercod").hidden = true; $("#cod").focus(); });
$("#vermapa").addEventListener("click", () => { mostrar(0); arriba(); if (st.sede) setTimeout(() => mapa.flyTo(sede().ll, 16, { duration: reduce ? 0 : 0.6 }), 0); });
// Botones de la tabla de precios: llegan al flujo con el formato ya elegido.
document.querySelectorAll("a[data-fmt]").forEach((a) => a.addEventListener("click", () => {
  st.fmt = a.dataset.fmt; st.plan = null;
  if (st.fmt === "part") { st.turno = null; marcarTurno(null); }
  if (st.sede) { pintarPrecios(); mostrar(1); } else mostrar(0);
}));
// Al tocar una pista se queda arriba un momento para que se vea la luz prendida
// y después pasa sola a los precios. El mapa y la dirección siguen en el paso "Sede".
let irAPrecios = 0;
function tocarPista(id) {
  elegir(id, false);
  clearTimeout(irAPrecios);
  irAPrecios = setTimeout(() => { pintarPrecios(); mostrar(1); arriba(); }, reduce ? 0 : 1100);
}
$("#club").addEventListener("click", (e) => {
  const b = e.target.closest(".ct"); if (!b) return;
  tocarPista(b.dataset.id);
});
$("#flow").addEventListener("click", () => clearTimeout(irAPrecios), true);
$("#seg").addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) setModo(b.dataset.m); });
$("#goH").addEventListener("click", () => { pintarPrecios(); mostrar(1); arriba(); });
$("#fmt").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b) return;
  st.fmt = b.dataset.f; st.plan = null;
  if (st.fmt === "part") { st.turno = null; marcarTurno(null); }
  pintarPrecios(); marcarPasos();
});
$("#precios-rs").addEventListener("click", (e) => {
  const b = e.target.closest(".precio"); if (!b) return;
  st.plan = +b.dataset.p;
  pintarPrecios();
  setTimeout(() => { pintarHorarios(); mostrar(2); arriba(); }, reduce ? 0 : 220);
});
$("#slots").addEventListener("click", (e) => {
  const b = e.target.closest(".slot"); if (!b) return;
  st.turno = st.turno === b.dataset.t ? null : b.dataset.t;
  marcarTurno(turnoSel());
  pintarHorarios();
});
$("#disp").addEventListener("click", (e) => { if (e.target.closest(".disp-toggle")) seguir(); });
$("#goD").addEventListener("click", () => { pintarDatos(); mostrar(3); arriba(); });
$("#fm").addEventListener("input", actualizar);
$("#fm").addEventListener("change", actualizar);
$("#fm").addEventListener("submit", (e) => e.preventDefault());
$("#cod").addEventListener("change", async () => {
  const m = $("#codMsg"), v = $("#cod").value.trim();
  const r = v ? await adoptarCodigoManual(v) : "vacio";
  m.hidden = r !== "invalido" && r !== "ok";
  m.textContent = r === "ok" ? "Código aplicado: 10% en tu primer paquete." : "Ese código no existe. Revisalo o dejalo en blanco.";
  actualizar();
});
$("#wa").addEventListener("click", (e) => {
  if ($("#wa").getAttribute("aria-disabled") === "true") {
    e.preventDefault();
    ($("#nom").value.trim().length < 2 ? $("#nom") : $("#tel").value.replace(/\D/g, "").length < 9 ? $("#tel") : $("#niv")).focus();
    return;
  }
  $("#ok").hidden = false;
  if (typeof gtag === "function") gtag("event", "grupo_interes", { nivel: $("#niv").value, turno: turnoSel()?.nombre || "sin turno" });
  registrar();
});

const anotados = new Set();
async function registrar() {
  const t = turnoSel(), s = sede(), nombre = $("#nom").value.trim().slice(0, 60), whatsapp = $("#tel").value.trim().slice(0, 20);
  const clave = `${t ? t.id : s.id}|${whatsapp.replace(/\D/g, "")}`;
  if (anotados.has(clave)) return;
  anotados.add(clave);
  try {
    await addDoc(collection(db, "interesados_grupo"), {
      nombre, whatsapp, email: "", nivel: $("#niv").value,
      turnoId: t ? t.id : "", turnoNombre: t ? t.nombre.slice(0, 100) : "",
      disponibilidad: grilla.obtenerSeleccion(), canchaInteresada: `${s.n} — ${s.d}`.slice(0, 100),
      notas: `Plan: ${planTxt()}`, estado: "nuevo", origen: "widget", creadoEn: serverTimestamp()
    });
  } catch {
    anotados.delete(clave); // El mensaje de WhatsApp sale igual.
    return;
  }
  try { await registrarReferidoSiHay({ nombre, whatsapp, origen: "widget" }); } catch { /* el referido no frena la reserva */ }
  if (!t || !t.libres) return; // Sin turno o en espera: no descuenta lugar.
  try {
    await updateDoc(doc(db, "turnos_grupales", t.id), { cupoUsado: increment(1) });
    t.usado += 1;
    t.libres -= 1;
    publicar();
    pintarChips();
  } catch { /* el contador no frena la reserva */ }
}
$("#steps").addEventListener("click", (e) => {
  const b = e.target.closest("button"); if (!b || b.disabled) return;
  const n = +b.dataset.s;
  if (n === 0) { mostrar(0); if (st.sede) setTimeout(() => mapa.flyTo(sede().ll, 16, { duration: reduce ? 0 : 0.6 }), 0); }
  else if (n === 1) { pintarPrecios(); mostrar(1); }
  else if (n === 2) { pintarHorarios(); mostrar(2); }
  else { pintarDatos(); mostrar(3); }
});
mostrar(0);
// Las páginas de sede enlazan a /?sede=x3#agenda: se entra con esa pista ya prendida.
const pedida = new URLSearchParams(location.search).get("sede");
if (pedida && BY[pedida]) { $("#agenda").scrollIntoView({ block: "start" }); tocarPista(pedida); }
if (DESDE) {
  $("#vuelta").textContent = `Las clases vuelven el ${DL[new Date(HOY + DESDE * 864e5).getUTCDay()]} ${REINICIO[2]}/${REINICIO[1]}`;
  $("#vuelta").hidden = false;
}

// ---- Cupos en vivo (turnos_grupales) ----
function publicar() {
  if (!TURNOS) return;
  document.documentElement.dataset.cupos = JSON.stringify(TURNOS.map((t) => ({ sede: t.sede, dia: t.dow, inicio: t.ini, fin: t.fin, libres: t.libres, total: t.cap, nombre: t.nombre })));
}
function refrescar() {
  publicar();
  pintarChips();
  if (!$("#s2").hidden) pintarHorarios();
}
const corte = setTimeout(() => { if (!TURNOS) { ERR = true; refrescar(); } }, 12000);
onAuthStateChanged(auth, async (user) => {
  if (!user) {
    try { await signInAnonymously(auth); } catch { ERR = true; clearTimeout(corte); refrescar(); }
    return;
  }
  if (TURNOS) return;
  try {
    const snap = await getDocs(query(collection(db, "turnos_grupales"), where("activo", "==", true)));
    let ts = snap.docs.map((d) => leer({ id: d.id, ...d.data() })).filter((t) => !t.pasado);
    // Igual que el inicio: de las clínicas con fecha, solo la más próxima.
    const clin = ts.filter((t) => t.tipo === "clinica-gratuita").sort(orden);
    ts = ts.filter((t) => t.tipo !== "clinica-gratuita").concat(clin.slice(0, 1));
    TURNOS = ts;
    ERR = false;
  } catch {
    ERR = true;
  }
  clearTimeout(corte);
  refrescar();
});
