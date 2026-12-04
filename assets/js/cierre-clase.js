// Cerrar una clase (asistencia + feedback) con la lógica de paquetes.
// Movido desde profesor-portal.js para que también lo use planes-clase.js.
import { db, doc, getDoc, updateDoc, collection, query, where, getDocs } from "./firebase-app.js?v=18";
import { esProgramaRegular } from "./portal-common.js?v=32";

// Guarda asistencia + feedback de UNA reserva. Si el alumno NO asistió, la
// clase no se le cuenta ni se le cobra: se le devuelve la clase del paquete
// (queda anotado en paqueteDevuelto por si después se corrige a "asistió").
// Lee la reserva fresca para no devolver dos veces si se guarda dos veces.
export async function guardarAsistencia(r, asistio, feedback) {
  const ref = doc(db, "reservas", r.id);
  const fresca = await getDoc(ref);
  const actual = fresca.exists() ? { id: r.id, ...fresca.data() } : r;
  const cambios = { registrada: true, asistio, feedback };
  await updateDoc(ref, cambios);
  if (asistio === false) {
    if (actual.paqueteId) {
      const pref = doc(db, "paquetes", actual.paqueteId);
      const psnap = await getDoc(pref);
      if (psnap.exists()) await updateDoc(pref, { clasesUsadas: Math.max(0, (psnap.data().clasesUsadas || 0) - 1) });
      await updateDoc(ref, { paqueteId: null, paqueteDevuelto: actual.paqueteId });
    }
    return;
  }
  if (actual.paqueteDevuelto && !actual.paqueteId) {
    const pref = doc(db, "paquetes", actual.paqueteDevuelto);
    const psnap = await getDoc(pref);
    if (psnap.exists() && (psnap.data().clasesUsadas || 0) < (psnap.data().clasesTotales || 0)) {
      await updateDoc(pref, { clasesUsadas: (psnap.data().clasesUsadas || 0) + 1 });
      await updateDoc(ref, { paqueteId: actual.paqueteDevuelto, paqueteDevuelto: null });
      return;
    }
    await updateDoc(ref, { paqueteDevuelto: null });
  }
  await vincularAPaqueteSiCorresponde({ ...actual, asistio });
}

async function vincularAPaqueteSiCorresponde(r) {
  if (!r.grupoId || r.paqueteId || !esProgramaRegular(r.tipoClase)) return;
  const snap = await getDocs(query(collection(db, "paquetes"), where("alumnoId", "==", r.alumnoId)));
  const activos = snap.docs
    .map((d) => ({ id: d.id, ...d.data() }))
    .filter((p) => p.clasesUsadas < p.clasesTotales)
    .sort((a, b) => (a.creadoEn?.seconds || 0) - (b.creadoEn?.seconds || 0));
  if (activos.length === 0) return;

  const paquete = activos[0];
  await updateDoc(doc(db, "paquetes", paquete.id), { clasesUsadas: paquete.clasesUsadas + 1 });
  await updateDoc(doc(db, "reservas", r.id), { paqueteId: paquete.id, montoCobrado: null });
}

