// Pruebas sin conexión: node autotest.mjs
import { planificar, numerosParaCreadas, claveClase, codigoClase, telefonoValido } from "./logica.mjs";

const base = () => ({
  profesor: { id: "prof", nombre: "Gabriel" },
  alumnos: [
    { id: "a1", nombre: "Karla Pereda", telefono: "999111222" }, { id: "a2", nombre: "Nicolás Danilo Iglesias Parra", telefono: "987051137" },
    { id: "a3", nombre: "Bryan Yataco" }, { id: "a4", nombre: "José Alfonso Jara" }, { id: "a5", nombre: "José Luis Ramos" }
  ],
  pistas: [
    { id: "p1", nombre: "Club Pádel Lima (La Once)", distrito: "Surquillo", estadoPista: "Habilitada" },
    { id: "p2", nombre: "Club adidas X3", distrito: "Miraflores", estadoPista: "Habilitada" },
    { id: "p3", nombre: "Bohemia Pádel Club", distrito: "San Borja", estadoPista: "Bloqueada" }
  ],
  paquetes: [
    { id: "pq1", alumnoId: "a1", tipo: "4 clases", clasesTotales: 4, clasesUsadas: 2, creadoEnSeg: 1 },
    { id: "pq2", alumnoId: "a2", tipo: "4 clases", clasesTotales: 4, clasesUsadas: 4, creadoEnSeg: 1 }
  ],
  reservas: [
    { id: "r1", alumnoId: "a1", alumnoNombre: "Karla Pereda", pistaId: "p1", pistaNombre: "Club Pádel Lima (La Once) — Surquillo", fecha: "2026-11-10", hora: "16:00", estado: "confirmada", tipoClase: "Clase grupal", paqueteId: "pq1", montoCobrado: null },
    { id: "r2", alumnoId: "a3", alumnoNombre: "Bryan Yataco", pistaId: "p1", pistaNombre: "Club Pádel Lima (La Once) — Surquillo", fecha: "2026-11-10", hora: "16:00", estado: "confirmada", tipoClase: "Clase grupal", montoCobrado: 75, grupoId: "g1" }
  ]
});

let fallos = 0;
const ok = (cond, nombre, detalle = "") => { console.log(`${cond ? "PASS" : "FAIL"}  ${nombre}${cond ? "" : "  → " + detalle}`); if (!cond) fallos++; };
const plan = (lote, e = base()) => planificar(e, lote);
const acc = (p, col, tipo) => p.acciones.filter((a) => a.col === col && a.tipo === tipo);

// alumnos
let p = plan([{ op: "alumno.crear", nombre: "María López", telefono: "987654321", nivel: "Inicial", programa: "Clase individual" }]);
ok(!p.errores.length && acc(p, "usuarios", "crear").length === 1, "alumno.crear crea 1 alumno", p.errores.join());
p = plan([{ op: "alumno.crear", nombre: "karla pereda" }]);
ok(p.errores.length === 1 && /ya existe/i.test(p.errores[0]), "alumno.crear rechaza duplicado por nombre", p.errores.join());
p = plan([{ op: "alumno.crear", nombre: "Otro", telefono: "999 111 222" }]);
ok(p.errores.length === 1, "alumno.crear rechaza duplicado por teléfono", p.errores.join());
p = plan([{ op: "alumno.crear", nombre: "Pepe", nivel: "Avanzado" }]);
ok(p.errores.length === 1, "alumno.crear rechaza nivel inválido");
p = plan([{ op: "alumno.modificar", alumno: "Karla", cambios: { telefono: "999000111", nivel: "Intermedio" } }]);
ok(!p.errores.length && p.acciones[0].antes.telefono === "999111222", "alumno.modificar cambia y guarda el valor anterior", p.errores.join());
p = plan([{ op: "alumno.modificar", alumno: "Karla", cambios: { rol: "profesor" } }]);
ok(p.errores.length === 1, "alumno.modificar no deja cambiar el rol");
p = plan([{ op: "alumno.modificar", alumno: "José", cambios: { nivel: "Inicial" } }]);
ok(p.errores.length === 1 && /ambiguo/i.test(p.errores[0]), "nombre ambiguo se rechaza, no se adivina", p.errores.join());

p = plan([{ op: "alumno.crear", nombre: "Mito Prueba", telefono: "+1 626 825 6871", programa: "Clase individual" }]);
ok(!p.errores.length && !/⚠/.test(p.lineas[0]), "alumno.crear acepta un teléfono extranjero con +código de país sin avisar", p.lineas.join());
ok(telefonoValido("987 654 321") && telefonoValido("+51 987654321") && telefonoValido("+34 612 345 678") && telefonoValido("+1 (626) 825-6871"), "teléfonos válidos: peruano con o sin +51 e internacionales");
ok(!telefonoValido("12345") && !telefonoValido("6268256871") && !telefonoValido("+0 123456789"), "teléfonos inválidos: corto, extranjero sin + o código de país 0");

p = plan([{ op: "alumno.modificar", alumno: "Karla", cambios: { programa: "Clínica de Iniciación · noviembre 2026" } }]);
ok(p.errores.length === 1, "alumno.modificar rechaza un programa fuera de la lista");
p = plan([{ op: "alumno.modificar", alumno: "Karla", programaLibre: true, cambios: { programa: "Clínica de Iniciación · noviembre 2026" } }]);
ok(!p.errores.length && p.acciones[0].cambios.programa === "Clínica de Iniciación · noviembre 2026", "…salvo con programaLibre: true", p.errores.join());

// clases
p = plan([{ op: "clase.crear", alumnos: ["Karla"], pista: "La Once", fecha: "2026-11-15", hora: "07:00", tipoClase: "Clase individual", modalidad: "Particular" }]);
let r = acc(p, "reservas", "crear")[0];
ok(!p.errores.length && r && r.datos.paqueteId === "pq1" && r.datos.montoCobrado === null && r.datos.canchaBeelup === "2", "clase.crear usa el paquete activo y marca cancha Beelup", p.errores.join());
ok(acc(p, "paquetes", "actualizar")[0]?.cambios.clasesUsadas === 3, "…y sube el contador del paquete (2→3)");
p = plan([{ op: "clase.crear", alumnos: ["Nicolás", "Bryan"], pista: "X3", fecha: "2026-11-16", hora: "08:00", tipoClase: "Clase grupal", costoCanchaTotal: 80 }]);
const rs = acc(p, "reservas", "crear");
ok(!p.errores.length && rs.length === 2 && rs.every((x) => x.datos.costoCanchaPagado === undefined) && acc(p, "costos_reservas", "crear").length === 2 && acc(p, "costos_reservas", "crear").every((x) => x.datos.costoCanchaPagado === 40), "clase grupal reparte la cancha (80 → 40 c/u) y la guarda PRIVADA, no en la reserva", p.errores.join());
ok(rs.every((x) => x.datos.montoCobrado === 75 && x.datos.modalidad === "Grupal (2-4 personas)"), "…cobro suelto de grupal (S/75) si el paquete está agotado");
p = plan([{ op: "clase.crear", alumnos: ["Bryan"], pista: "La Once", fecha: "2026-11-10", hora: "16:00", tipoClase: "Clase grupal" }]);
ok(p.errores.length === 1 && /ya tiene esa clase/i.test(p.errores[0]), "clase.crear no duplica una clase existente", p.errores.join());
p = plan([
  { op: "clase.crear", alumnos: ["Bryan"], pista: "X3", fecha: "2026-11-20", hora: "09:00", tipoClase: "Clase individual" },
  { op: "clase.crear", alumnos: ["Bryan"], pista: "X3", fecha: "2026-11-20", hora: "09:00", tipoClase: "Clase individual" }]);
ok(p.errores.length === 1 && acc(p, "reservas", "crear").length === 1, "duplicado dentro del mismo lote: la segunda falla y la primera queda");
// error a mitad no deja medias acciones (Karla usa paquete, Bryan duplicado)
p = plan([{ op: "clase.crear", alumnos: ["Karla", "Bryan"], pista: "La Once", fecha: "2026-11-10", hora: "16:00", tipoClase: "Clase grupal" }]);
ok(p.errores.length === 1 && p.acciones.length === 0, "una operación que falla no deja acciones a medias", JSON.stringify(p.acciones));
p = plan([
  { op: "clase.crear", alumnos: ["Karla", "Bryan"], pista: "La Once", fecha: "2026-11-10", hora: "16:00", tipoClase: "Clase grupal" },
  { op: "clase.crear", alumnos: ["Karla"], pista: "X3", fecha: "2026-11-18", hora: "07:00", tipoClase: "Clase individual" }]);
ok(acc(p, "paquetes", "actualizar").length === 1 && acc(p, "paquetes", "actualizar")[0].cambios.clasesUsadas === 3, "…y la operación siguiente parte del estado correcto (paquete 2→3, no 2→4)", JSON.stringify(acc(p, "paquetes", "actualizar")));
p = plan([{ op: "clase.crear", alumnos: ["Karla"], pista: "X3", fecha: "2026-11-20", hora: "25:00", tipoClase: "Clase individual" }]);
ok(p.errores.length === 1, "clase.crear valida la hora");
p = plan([{ op: "clase.crear", alumnos: ["Karla"], pista: "Bohemia", fecha: "2026-11-20", hora: "07:00", tipoClase: "Clase individual" }]);
ok(!p.errores.length && /Bloqueada/.test(p.lineas[0]), "pista bloqueada: avisa pero deja decidir");

// modificar / borrar / cerrar
p = plan([{ op: "clase.modificar", alumno: "Bryan", fecha: "2026-11-10", cambios: { fecha: "2026-11-11", hora: "17:00" } }]);
ok(!p.errores.length && p.acciones[0].cambios.fecha === "2026-11-11" && /Grupo fijo/.test(p.lineas[0]), "clase.modificar mueve de día y avisa si viene de un Grupo fijo", p.errores.join());
p = plan([{ op: "clase.modificar", alumno: "Karla", fecha: "2026-11-10", cambios: { estado: "cancelada" } }]);
ok(acc(p, "paquetes", "actualizar")[0]?.cambios.clasesUsadas === 1, "cancelar una clase de paquete devuelve la clase (2→1)", JSON.stringify(p.acciones));
p = plan([{ op: "clase.modificar", alumno: "Karla", fecha: "2026-11-10", cambios: { montoCobrado: 50 } }]);
ok(p.errores.length === 1, "no se puede poner monto a una clase ya cobrada en paquete");
p = plan([{ op: "clase.borrar", alumno: "Karla", fecha: "2026-11-10" }]);
ok(p.borra && acc(p, "reservas", "borrar").length === 1 && acc(p, "paquetes", "actualizar")[0]?.cambios.clasesUsadas === 1, "clase.borrar devuelve la clase al paquete y se marca como borrado", JSON.stringify(p.acciones));
p = plan([{ op: "clase.borrar", alumno: "Karla", fecha: "2026-12-31" }]);
ok(p.errores.length === 1, "borrar una clase que no existe da error");
p = plan([{ op: "clase.cerrar", alumno: "Bryan", fecha: "2026-11-10", asistio: true, comentario: "Buen saque", nivelTrabajado: "Intermedio" }]);
ok(!p.errores.length && p.acciones[0].cambios.registrada === true, "clase.cerrar marca asistencia y feedback", p.errores.join());
const e2 = base(); e2.paquetes.push({ id: "pq3", alumnoId: "a3", tipo: "4 clases", clasesTotales: 4, clasesUsadas: 0, creadoEnSeg: 1 });
p = plan([{ op: "clase.cerrar", alumno: "Bryan", fecha: "2026-11-10", asistio: true }], e2);
ok(acc(p, "paquetes", "actualizar")[0]?.cambios.clasesUsadas === 1, "cerrar una clase de Grupo fijo descuenta del paquete (como el panel)");
p = plan([{ op: "clase.cerrar", alumno: "Bryan", fecha: "2026-11-10", asistio: false }], e2);
ok(acc(p, "paquetes", "actualizar").length === 0, "si no asistió, no descuenta del paquete");
p = plan([{ op: "clase.cerrar", alumno: "Karla", fecha: "2026-11-10", asistio: false }]);
ok(acc(p, "paquetes", "actualizar")[0]?.cambios.clasesUsadas === 1 && acc(p, "reservas", "actualizar").some((a) => a.cambios.paqueteId === null && a.cambios.paqueteDevuelto === "pq1"), "no asistió: devuelve la clase del paquete y lo anota", JSON.stringify(p.acciones));
p = plan([{ op: "alumno.crear", nombre: "Pedro Nuevo", telefono: "123", pendiente: "Pedirle su DNI" }]);
ok(p.pendientes.length === 2 && p.pendientes[0].titulo === "Pedirle su DNI" && p.pendientes[1].titulo.startsWith("Revisar:") && p.pendientes[0].destino === "alumnos", "pendientes: los explícitos y los avisos ⚠ quedan listos para el panel", JSON.stringify(p.pendientes));
p = plan([{ op: "clase.modificar", alumno: "Karla", fecha: "2026-11-10", cambios: { costoCanchaPagado: 55 } }]);
ok(!p.errores.length && acc(p, "costos_reservas", "crear")[0]?.datos.costoCanchaPagado === 55 && !acc(p, "reservas", "actualizar").some((a) => "costoCanchaPagado" in a.cambios && a.cambios.costoCanchaPagado !== null), "modificar el costo de cancha va a la colección privada", p.errores.join());
p = plan([{ op: "inventada" }]);
ok(p.errores.length === 1, "operación desconocida se rechaza");

// crear paquete y ligarle clases existentes
p = plan([{ op: "paquete.crear", alumno: "Karla", clases: 4, monto: 170, ligar: [{ fecha: "2026-11-17" }] }], conPaqueteParaCrear());
ok(!p.errores.length && acc(p, "paquetes", "crear")[0]?.datos.monto === 170 && acc(p, "paquetes", "crear")[0]?.datos.clasesTotales === 4 && acc(p, "paquetes", "actualizar").at(-1)?.cambios.clasesUsadas === 1 && acc(p, "reservas", "actualizar")[0]?.cambios.montoCobrado === null, "paquete.crear crea el paquete y liga la clase (0→1, quita el cobro suelto)", p.errores.join() + JSON.stringify(p.acciones));
p = plan([{ op: "paquete.crear", alumno: "Karla", clases: 1, monto: 50, ligar: [{ fecha: "2026-11-17" }, { fecha: "2026-11-10" }] }], conPaqueteParaCrear());
ok(p.errores.length === 1 && !p.acciones.length, "paquete.crear no liga más clases que las del paquete y no deja nada a medias", p.errores.join());

function conPaqueteParaCrear() { const e = base(); e.reservas.push({ id: "r9", alumnoId: "a1", alumnoNombre: "Karla Pereda", pistaId: "p1", fecha: "2026-11-17", hora: "16:00", estado: "confirmada", tipoClase: "Clase grupal", montoCobrado: 0 }); return e; }

// quitar de grupo
const conGrupo = () => { const e = base(); e.alumnos[2].grupoId = "g1"; e.alumnos[2].grupoNombre = "Viernes"; e.grupos = [{ id: "g1", nombre: "Viernes", miembroIds: ["a3", "a1"] }]; return e; };
p = plan([{ op: "alumno.quitarDeGrupo", alumno: "Bryan" }], conGrupo());
ok(!p.errores.length && acc(p, "grupos", "actualizar")[0]?.cambios.miembroIds.join() === "a1" && acc(p, "usuarios", "actualizar")[0]?.cambios.grupoId === null, "quitarDeGrupo lo saca de miembroIds y borra el grupo de su ficha", p.errores.join());
ok(/⚠ le quedan 1 clases/.test(p.lineas[0]), "…y avisa si le quedan clases del grupo sin dar", p.lineas.join());
p = plan([{ op: "alumno.quitarDeGrupo", alumno: "Nicolás" }], conGrupo());
ok(p.errores.length === 1 && /ningún grupo/.test(p.errores[0]), "quitarDeGrupo: alumno sin grupo da error", p.errores.join());

// vincular clase a paquete / ajustar contador
const conPaq = () => { const e = base(); e.paquetes.push({ id: "pq3", alumnoId: "a1", tipo: "4 clases", clasesTotales: 4, clasesUsadas: 1, creadoEnSeg: 2 });
  e.reservas.push({ id: "r3", alumnoId: "a1", alumnoNombre: "Karla Pereda", pistaId: "p1", fecha: "2026-11-17", hora: "16:00", estado: "confirmada", tipoClase: "Clase grupal", montoCobrado: 75, grupoId: "g1" }); return e; };
p = plan([{ op: "clase.vincularPaquete", alumno: "Karla", fecha: "2026-11-17", paquete: { id: "pq3" } }], conPaq());
ok(!p.errores.length && acc(p, "paquetes", "actualizar")[0]?.cambios.clasesUsadas === 2 && acc(p, "reservas", "actualizar")[0]?.cambios.paqueteId === "pq3" && acc(p, "reservas", "actualizar")[0]?.cambios.montoCobrado === null, "vincularPaquete liga, descuenta (1→2) y quita el cobro suelto", p.errores.join());
p = plan([{ op: "clase.vincularPaquete", alumno: "Karla", fecha: "2026-11-10", paquete: { id: "pq3" } }], conPaq());
ok(!p.errores.length && acc(p, "paquetes", "actualizar").map((a) => `${a.id}:${a.cambios.clasesUsadas}`).join() === "pq1:1,pq3:2", "vincularPaquete mueve de un paquete a otro (devuelve 2→1, descuenta 1→2)", JSON.stringify(p.acciones));
p = plan([{ op: "clase.vincularPaquete", alumno: "Nicolás", fecha: "2026-11-10", paquete: { id: "pq2" } }], conPaq());
ok(p.errores.length === 1, "vincularPaquete: alumno sin esa clase da error");
p = plan([{ op: "clase.vincularPaquete", alumno: "Karla", fecha: "2026-11-17", paquete: { id: "pq2" } }], conPaq());
ok(p.errores.length === 1 && /no es de/.test(p.errores[0]), "vincularPaquete no liga a un paquete de otro alumno", p.errores.join());
p = plan([{ op: "paquete.ajustar", paquete: { id: "pq3" }, clasesUsadas: 4 }, { op: "clase.vincularPaquete", alumno: "Karla", fecha: "2026-11-17", paquete: { id: "pq3" } }], conPaq());
ok(p.errores.length === 1 && /completo/.test(p.errores[0]), "vincularPaquete no pasa el tope del paquete", p.errores.join());
p = plan([{ op: "paquete.ajustar", paquete: { id: "pq3" }, clasesUsadas: "recalcular" }, { op: "clase.vincularPaquete", alumno: "Karla", fecha: "2026-11-17", paquete: { id: "pq3" } }], conPaq());
ok(!p.errores.length && acc(p, "paquetes", "actualizar").map((a) => a.cambios.clasesUsadas).join() === "0,1", "ajustar recalcular cuenta las clases ligadas (1→0) y el lote sigue desde ahí", p.errores.join());
p = plan([{ op: "paquete.ajustar", paquete: { id: "pq1" }, clasesUsadas: 4 }], conPaq());
ok(!p.errores.length && /⚠/.test(p.lineas[0]), "ajustar a un número distinto de las ligadas avisa", p.lineas.join());
p = plan([{ op: "paquete.ajustar", paquete: { id: "pq1" }, clasesUsadas: 5 }], conPaq());
ok(p.errores.length === 1, "ajustar no deja pasar el total del paquete");

// numeración de clases (C-0001)
const cr = (id, o = {}) => ({ tipo: "crear", col: "reservas", id, datos: { pistaId: "p1", fecha: "2026-12-01", hora: "07:00", ...o } });
let nm = numerosParaCreadas([], [cr("a"), cr("b"), cr("c", { hora: "09:00" })], 10);
ok(nm.cantidad === 2 && nm.porClave[claveClase(cr("a").datos)] === 10 && nm.porClave[claveClase(cr("c", { hora: "09:00" }).datos)] === 11, "numeración: 3 reservas en 2 clases = 2 números (los de un grupo comparten)", JSON.stringify(nm));
nm = numerosParaCreadas([{ pistaId: "p1", fecha: "2026-12-01", hora: "07:00", claseNum: 7, estado: "confirmada" }], [cr("a")], 50);
ok(nm.cantidad === 0 && nm.porClave[claveClase(cr("a").datos)] === 7, "numeración: un alumno agregado a una clase ya numerada hereda su número y no gasta uno nuevo", JSON.stringify(nm));
nm = numerosParaCreadas([{ pistaId: "p1", fecha: "2026-12-01", hora: "07:00", claseNum: 7, estado: "cancelada" }], [cr("a")], 50);
ok(nm.cantidad === 1 && nm.porClave[claveClase(cr("a").datos)] === 50, "numeración: una clase cancelada no cuenta como la misma clase");
nm = numerosParaCreadas([], [cr("x", { fecha: "2026-12-05" }), cr("y", { fecha: "2026-12-02" })], 1);
ok(nm.porClave[claveClase(cr("y", { fecha: "2026-12-02" }).datos)] === 1, "numeración: de la clase más vieja a la más nueva");
ok(codigoClase(3) === "C-0003" && codigoClase(1520) === "C-1520", "numeración: formato C-0001");

// interesados
const conInt = () => ({ ...conPaq(), interesados: [{ id: "i1", nombre: "Ana Belén", estado: "nuevo" }, { id: "i2", nombre: "Luis", estado: "nuevo" }, { id: "i3", nombre: "Rosa", estado: "descartado" }] });
p = plan([{ op: "interesado.estado", todos: "nuevo", estado: "contactado" }], conInt());
ok(!p.errores.length && acc(p, "interesados_grupo", "actualizar").map((a) => a.id).join() === "i1,i2", "interesado.estado todos los nuevos → contactado (no toca descartados)", p.errores.join());
p = plan([{ op: "interesado.estado", interesado: "ana belen", estado: "descartado" }], conInt());
ok(!p.errores.length && acc(p, "interesados_grupo", "actualizar")[0]?.id === "i1", "interesado.estado por nombre", p.errores.join());
p = plan([{ op: "interesado.estado", interesado: "Rosa", estado: "descartado" }], conInt());
ok(p.errores.length === 1, "interesado.estado sin cambio da error");
p = plan([{ op: "interesado.estado", todos: "nuevo", estado: "listo" }], conInt());
ok(p.errores.length === 1, "interesado.estado rechaza estados inválidos");

p = plan([{ op: "interesado.borrar", interesado: { id: "i2" } }], conInt());
ok(!p.errores.length && p.borra && acc(p, "interesados_grupo", "borrar")[0]?.id === "i2", "interesado.borrar por id", p.errores.join());
p = plan([{ op: "interesado.borrar", interesado: "Luis" }], conInt());
ok(p.errores.length === 1, "interesado.borrar exige id");

// regla: individuales solo en X3
{
  const base1 = { op: "clase.crear", alumno: "Karla", fecha: "2026-12-20", hora: "08:00", tipoClase: "Clase individual", paquete: "ninguno", monto: 120 };
  let q = plan([{ ...base1, pista: "La Once" }]);
  ok(!q.errores.length && /fuera de X3/.test(q.lineas[0]), "individual fuera de X3 avisa", q.errores.join() + q.lineas.join());
  q = plan([{ ...base1, pista: "X3" }]);
  ok(!q.errores.length && !/fuera de X3/.test(q.lineas[0]), "individual en X3 no avisa", q.errores.join() + q.lineas.join());
  q = plan([{ ...base1, alumno: undefined, alumnos: ["Karla", "Bryan"], tipoClase: "Clase grupal", pista: "La Once" }]);
  ok(!q.errores.length && !/fuera de X3/.test(q.lineas[0]), "grupal fuera de X3 no avisa", q.errores.join() + q.lineas.join());
}

// turnos
{
  const conT = () => ({ ...base(), turnos: [{ id: "t1", nombre: "Clínica", fecha: "2026-12-05", cupoUsado: 2 }, { id: "t2", nombre: "Clínica", fecha: "2027-01-02", cupoUsado: 0 }] });
  let q = plan([{ op: "turno.borrar", turno: { id: "t1" } }], conT());
  ok(!q.errores.length && q.borra && /2 cupos usados/.test(q.lineas[0]), "turno.borrar muestra los cupos usados", q.errores.join());
  q = plan([{ op: "turno.borrar", turno: { id: "zz" } }], conT());
  ok(q.errores.length === 1, "turno.borrar con id inexistente da error");
}

// costo de pista
{
  const conC = () => ({ ...base(), costosPistas: { p2: { costoHoraSinLuz: 70, costoHoraConLuz: 0 } } });
  let q = plan([{ op: "pista.costo", pista: "X3", costoHoraSinLuz: 60 }], conC());
  ok(!q.errores.length && acc(q, "costos_pistas", "actualizar")[0]?.cambios.costoHoraSinLuz === 60, "pista.costo actualiza el costo", q.errores.join());
  q = plan([{ op: "pista.costo", pista: "X3", costoHoraSinLuz: 70 }], conC());
  ok(q.errores.length === 1, "pista.costo sin cambio da error");
  q = plan([{ op: "pista.costo", pista: "La Once", costoHoraSinLuz: 80 }], conC());
  ok(!q.errores.length && acc(q, "costos_pistas", "crear").length === 1, "pista.costo crea el costo si no existía", q.errores.join());
}

// control de agenda
{
  const conClase = () => { const e = base(); e.reservas.push({ id: "rx1", alumnoId: "a3", alumnoNombre: "Bryan Yataco", pistaId: "p1", pistaNombre: "Club Pádel Lima (La Once) — Surquillo", fecha: "2026-12-20", hora: "08:00", duracionMin: 60, estado: "confirmada", claseCodigo: "C-0099" }); return e; };
  const op1 = { op: "clase.crear", tipoClase: "Clase grupal", fecha: "2026-12-20", paquete: "ninguno", monto: 75 };
  let q = plan([{ ...op1, alumnos: ["Karla", "Nicolás"], pista: "X3", hora: "08:00" }], conClase());
  ok(q.errores.length === 1 && /CHOQUE DE HORARIO/.test(q.errores[0]) && /C-0099/.test(q.errores[0]), "agenda: otra pista a la misma hora es choque", q.errores.join());
  q = plan([{ ...op1, alumnos: ["Karla", "Nicolás"], pista: "X3", hora: "08:30" }], conClase());
  ok(q.errores.length === 1 && /CHOQUE/.test(q.errores[0]), "agenda: se pisa aunque empiece 30 min después", q.errores.join());
  q = plan([{ ...op1, alumnos: ["Karla", "Nicolás"], pista: "X3", hora: "09:00" }], conClase());
  ok(!q.errores.length, "agenda: justo a continuación no es choque", q.errores.join());
  q = plan([{ ...op1, alumnos: ["Karla", "Nicolás"], pista: "X3", hora: "08:00", permitirCruce: true }], conClase());
  ok(!q.errores.length && /CHOQUE/.test(q.lineas[0]), "agenda: permitirCruce crea con aviso", q.errores.join());
  q = plan([{ ...op1, alumnos: ["Karla"], pista: "La Once", hora: "08:00" }], conClase());
  ok(!q.errores.length && /se suma a la clase que ya existe/.test(q.lineas[0]) && /queda de 2/.test(q.lineas[0]), "agenda: sumar a una clase existente avisa", q.errores.join() + q.lineas.join());
  q = plan([{ ...op1, alumnos: ["Karla", "Nicolás", "José Alfonso", "José Luis"], pista: "La Once", hora: "08:00" }], conClase());
  ok(!q.errores.length && /más de 4/.test(q.lineas[0]), "agenda: más de 4 alumnos avisa", q.errores.join() + q.lineas.join());
}

// fusionar y grupo.estado
{
  const e0 = () => { const e = conPaq(); e.grupos = [{ id: "g1", nombre: "Viernes", activo: true, miembroIds: ["a3", "a4"] }]; return e; };
  let q = plan([{ op: "alumno.fusionar", alumno: "Bryan", duplicado: "José Alfonso" }], e0());
  ok(!q.errores.length && q.borra && acc(q, "usuarios", "borrar")[0]?.id === "a4" && acc(q, "grupos", "actualizar")[0]?.cambios.miembroIds.join() === "a3", "fusionar mueve y borra el duplicado", q.errores.join());
  q = plan([{ op: "alumno.fusionar", alumno: "Karla", duplicado: "Karla" }], e0());
  ok(q.errores.length === 1, "fusionar consigo mismo da error");
  q = plan([{ op: "grupo.estado", grupo: "Viernes", activo: false }], e0());
  ok(!q.errores.length && acc(q, "grupos", "actualizar")[0]?.cambios.activo === false, "grupo.estado desactiva", q.errores.join());
}

console.log(fallos ? `\n${fallos} FALLOS` : "\nTodas las pruebas pasan.");
process.exit(fallos ? 1 : 0);
