import { TEMAS, FORMATOS } from "../../assets/js/planes-clase-data.js";
import * as L from "../../assets/js/planes-clase-logica.js";
import assert from "node:assert";
const ids = new Set();
for (const t of TEMAS) { assert(!ids.has(t.id), "dup "+t.id); ids.add(t.id);
  for (const k of ["progresion","canasto","correcciones","situacion","fisico","tactica","competencia","claves","golpes","objetivo"]) assert(t[k] && t[k].length, t.id+" falta "+k);
  for (const f of FORMATOS) for (const m of [60,90]) { const p = L.armarPlan(t.id, f.id, m); assert(p && p.minutos === m, t.id+f.id+m+" min "+p?.minutos); p.bloques.forEach(b=>assert(b.lineas.length && b.lineas.every(Boolean), t.id+f.id+b.titulo)); } }
console.log("temas", TEMAS.length, [1,2,3,4].map(n=>L.temasDelNivel(n).length));
assert(L.armarPlan(null,"jornada").minutos===60 && L.armarPlan(null,"jornada",90).minutos===90);
assert.equal(L.sugerirSiguiente(1, []).tema.id, "n1-drive");
const h = [{fecha:"2026-12-01",hora:"10:00",evaluacion:{temaId:"n1-drive",golpes:{Empuñadura:{nota:3},Drive:{nota:3}}}}];
assert.equal(L.sugerirSiguiente(1,h).tema.id,"n1-reves");
const h2 = [{fecha:"2026-12-01",hora:"10:00",evaluacion:{temaId:"n1-drive",golpes:{Empuñadura:{nota:3},Drive:{nota:1}}}}];
const s=L.sugerirSiguiente(1,h2); assert.equal(s.tema.id,"n1-drive"); console.log(s.motivo);
const all = L.temasDelNivel(1).map((t,i)=>({fecha:"2026-11-"+(10+i),evaluacion:{temaId:t.id,golpes:Object.fromEntries(t.golpes.map(g=>[g,{nota:3}]))}}));
const s3=L.sugerirSiguiente(1,all); assert(s3.subirNivel && s3.tema.id==="n2-desplazamientos"); console.log(s3.motivo);
console.log(L.ultimasNotas(h2), L.notaPorConteo(8,10), L.notaPorConteo(7,10));
console.log("OK");
{
  const hist = [
    { id: "a", fecha: "2026-11-20", hora: "10:00", evaluacion: { temaId: "n1-drive", golpes: { Drive: { nota: 1, adentro: 6, total: 10 } } } },
    { id: "b", fecha: "2026-11-27", hora: "10:00", evaluacion: { temaId: "n1-drive", golpes: { Drive: { nota: 2, adentro: 8, total: 10 }, "Empuñadura": { nota: 2 } }, nota: "llegar de costado" } }
  ];
  const ant = L.notasAnteriores(hist, hist[1]);
  assert.equal(ant.Drive.adentro, 6);
  const msg = L.mensajeFeedback({ nombre: "Lucía Pérez", tema: L.temaPorId("n1-drive"), evaluacion: hist[1].evaluacion, anteriores: ant, siguiente: L.sugerirSiguiente(1, hist) });
  assert(msg.includes("8 de 10") && msg.includes("6 de 10") && msg.includes("Bien ahí"));
  console.log(msg);
  assert.equal(L.seriePorGolpe(hist).Drive.length, 2);
  assert.equal(L.telefonoWhatsapp("987 654 321"), "51987654321");
  console.log("OK2");
}
