// Referencia histórica del script que se corrió UNA VEZ en la carpeta local
// de admin (junto a clave.json), para dejar habilitadas solo X3, La Once y
// Top Padel La Molina y bloquear el resto.
// No se ejecuta como parte del sitio. No incluye costos: esos viven solo en
// Firestore (costos_pistas) y los lee el profesor.
const { initializeApp, cert } = require("firebase-admin/app");
const { getFirestore } = require("firebase-admin/firestore");

const app = initializeApp({ credential: cert(require("./clave.json")) });
const db = getFirestore(app);

const FRANJAS = ["6:00–8:00", "8:00–10:00", "10:00–12:00", "12:00–14:00", "14:00–16:00", "16:00–18:00", "18:00–20:00", "20:00–22:00"];
const DIAS = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes", "Sábado", "Domingo"];
const DIAS_SEMANA = ["Lunes", "Martes", "Miércoles", "Jueves", "Viernes"];
const FIN_DE_SEMANA = ["Sábado", "Domingo"];

function grilla(dias, franjas, tarifa) {
  return dias.flatMap((dia) => franjas.map((franja) => ({ dia, franja, tarifa })));
}

const X3 = {
  estadoPista: "Habilitada",
  horario: "Lunes a Domingo, 7:30 – 18:00",
  notas: "No se juega de noche.",
  disponibilidad: grilla(DIAS, ["6:00–8:00", "8:00–10:00", "10:00–12:00", "12:00–14:00", "14:00–16:00", "16:00–18:00"], "sin-luz")
};

const LA_ONCE = {
  estadoPista: "Habilitada",
  horario: "Lunes a Viernes 6:00-8:00 y 16:00-23:00 · Sábado y domingo 6:00-22:00",
  notas: "",
  disponibilidad: [
    ...grilla(DIAS_SEMANA, ["6:00–8:00", "16:00–18:00"], "sin-luz"),
    ...grilla(DIAS_SEMANA, ["18:00–20:00", "20:00–22:00"], "con-luz"),
    ...grilla(FIN_DE_SEMANA, ["6:00–8:00", "8:00–10:00", "10:00–12:00", "12:00–14:00", "14:00–16:00", "16:00–18:00"], "sin-luz"),
    ...grilla(FIN_DE_SEMANA, ["18:00–20:00", "20:00–22:00"], "con-luz")
  ]
};

const TOP_PADEL = {
  estadoPista: "Habilitada",
  horario: "Sábado y domingo, 8:00 – 20:00",
  precio: "",
  notas: "Solo sábados y domingos, de 8:00 a 20:00.",
  disponibilidad: grilla(FIN_DE_SEMANA, ["8:00–10:00", "10:00–12:00", "12:00–14:00", "14:00–16:00", "16:00–18:00", "18:00–20:00"], "sin-luz")
};

(async () => {
  const snap = await db.collection("pistas").get();
  console.log(`Encontradas ${snap.size} pistas.`);
  const batch = db.batch();
  let actualizadas = 0, bloqueadas = 0;

  snap.forEach((docSnap) => {
    const data = docSnap.data();
    const nombre = (data.nombre || "").toLowerCase();
    const cancha = (data.cancha || "").toLowerCase();
    const esX3 = nombre.includes("x3");
    const esLaOnce = nombre.includes("once") || cancha.includes("11");
    const esTopPadel = nombre.includes("top padel");

    if (esX3) {
      batch.update(docSnap.ref, X3);
      console.log("✔ X3 ->", data.nombre);
      actualizadas++;
    } else if (esLaOnce) {
      batch.update(docSnap.ref, LA_ONCE);
      console.log("✔ La Once ->", data.nombre);
      actualizadas++;
    } else if (esTopPadel) {
      batch.update(docSnap.ref, TOP_PADEL);
      console.log("✔ Top Padel ->", data.nombre);
      actualizadas++;
    } else {
      batch.update(docSnap.ref, { estadoPista: "Bloqueada" });
      bloqueadas++;
    }
  });

  await batch.commit();
  console.log(`Listo. ${actualizadas} actualizadas (X3/La Once/Top Padel), ${bloqueadas} bloqueadas.`);
  process.exit(0);
})();
