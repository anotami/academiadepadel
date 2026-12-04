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
{
  const { DIFICULTADES } = await import("../../assets/js/planes-clase-data.js?v=3");
  DIFICULTADES.forEach((d) => d.temas.forEach((t) => assert(L.temaPorId(t), "tema inexistente " + t)));
  // Pidió revés, nivel 2: va al tema de nivel 2 que trabaja el revés.
  const s = L.sugerirSiguiente(2, [], ["reves"]);
  assert.equal(s.tema.id, "n2-desplazamientos"); assert(s.porPedido);
  // Pidió víbora siendo nivel 1: demasiado arriba, sigue el currículum.
  assert.equal(L.sugerirSiguiente(1, [], ["vibora"]).tema.id, "n1-drive");
  assert.equal(L.sugerirSiguiente(3, [], ["vibora"]).tema.id, "n4-vibora");
  // Grupo: gana la dificultad más votada.
  const g = L.sugerirParaSesion([{ nivel: 2, historial: [], dificultades: ["globo"] }, { nivel: 2, historial: [], dificultades: ["bandeja", "globo"] }]);
  assert.equal(g.tema.id, "n3-globos");
  assert.deepEqual(L.idsDesdeNumeros("2, 5 y 14"), ["reves", "pared", "cabeza"]);
  const dif = L.dificultadesActuales({ dificultades: { ids: ["drive"], fecha: "2026-11-01" } }, [{ fecha: "2026-11-20", encuesta: { cuesta: ["volea"] } }]);
  assert.deepEqual(dif.ids, ["volea"]);
  const hist = Array.from({ length: 4 }, (_, i) => ({ fecha: "2026-11-2" + i, registrada: true }));
  assert(L.tocaPreguntar(dif, hist).toca === false);
  assert(L.tocaPreguntar({ ids: ["x"], fecha: "2026-11-01" }, hist).toca === true);
  assert(L.tocaPreguntar(null, []).toca);
  console.log(L.mensajePreguntaDificultades("Lucía Pérez", true).split("\n").slice(0, 5).join(" | "));
  console.log("grupo:", g.tema.id, g.motivo);
  console.log("OK3");
}
