// Planes de clase pre armados del panel del profesor (pestaña "Plan de clase").
//
// Base: el manual del curso de profesor de Gabriel (resumido en los docs del
// proyecto "manual-profesor-padel*.md"): pirámide de golpes, partes del golpe,
// progresiones, tablas de corrección, estructura de clase por tipo, criterio
// de avance (control → ubicación → velocidad con 80% de efectividad),
// enseñanza de la defensa y tácticas básicas y avanzadas. Redactado con
// nuestras palabras, en formato de clase lista para seguir en la cancha.
//
// Cómo se arma un plan: TEMA (qué se enseña, por nivel) + FORMATO (cómo se
// reparte la hora). planes-clase-logica.js combina los dos.

// ---------- Niveles (4) ----------
export const NIVELES_PLAN = [
  { n: 1, id: "iniciacion", nombre: "Iniciación", resumen: "Golpes básicos, golpe plano, empuñadura continental. Mando directo: el profe corrige y repite." },
  { n: 2, id: "basico", nombre: "Básico", resumen: "Desplazamientos y pasos de ajuste, regularidad desde el fondo, primeras posiciones de ataque y defensa." },
  { n: 3, id: "intermedio", nombre: "Intermedio", resumen: "Golpes especiales, efectos, defensa a dos paredes, transición y lectura del semáforo." },
  { n: 4, id: "avanzado", nombre: "Avanzado / Competición", resumen: "Definición, contraataques de pareja, saque táctico y juego bajo presión." }
];

// ---------- Escala de rendimiento (criterio del manual) ----------
// No se pasa de etapa hasta llegar al 80%: primero control, después
// ubicación (dirección) y recién ahí velocidad.
export const ESCALA = [
  { v: 0, corto: "—", nombre: "No trabajado", detalle: "No se trabajó en esta clase." },
  { v: 1, corto: "Técnica", nombre: "En construcción", detalle: "Todavía no sostiene el gesto. Seguir con progresión y corrección." },
  { v: 2, corto: "Control", nombre: "Control", detalle: "Pone 8 de cada 10 adentro en el canasto (≥80%)." },
  { v: 3, corto: "Dirección", nombre: "Dirección", detalle: "Manda 8 de cada 10 a la zona que le pedís (≥80%)." },
  { v: 4, corto: "Velocidad", nombre: "Velocidad", detalle: "Sube el ritmo sin perder control ni dirección." }
];
// Nota mínima en todos los golpes del tema para darlo por superado.
export const NOTA_SUPERADO = 3;

// ---------- Entrada en calor (movilidad → activación → potenciación) ----------
// El peloteo suave no alcanza como entrada en calor: primero el cuerpo.
export const CALENTAMIENTO = {
  movilidad: ["Círculos de tobillo y rodilla", "Aperturas de cadera caminando", "Rotaciones de tronco con la pala en los hombros", "Círculos de hombro adelante y atrás"],
  activacion: ["Plancha frontal 20 s", "Puente de glúteo 10 repeticiones", "Estocadas alternas 6 por pierna", "Rotadores de hombro con banda o isométrico contra la pared 15 s"],
  potenciacion: ["10 split step con salida corta a la derecha y a la izquierda", "Arranque y freno en 3 m (3 series)", "Lanzar la pelota por encima de la cabeza, gesto de smash sin pala (6)", "Cambios de dirección entre dos conos (20 s)"]
};

// ---------- Formatos (cómo se reparte la hora) ----------
// Duración habitual: 60 min ("min"). La de 90 es opcional ("min90"):
// se estiran los bloques de trabajo, no la entrada en calor.
export const DURACIONES = [60, 90];
// "fuente" de cada bloque:
//   "calor"  → CALENTAMIENTO
//   "tema.X" → campo X del tema (progresion, canasto, situacion, tactica, fisico, competencia)
//   "texto"  → bloque fijo, con el texto en "detalle"
export const FORMATOS = [
  {
    id: "particular", nombre: "Particular", personas: "1 alumno",
    enfoque: "Técnica. Mando directo: vos marcás qué y cómo, corregís un error a la vez.",
    bloques: [
      { min: 10, min90: 10, titulo: "Entrada en calor", fuente: "calor" },
      { min: 10, min90: 15, titulo: "Peloteo de control desde el fondo", fuente: "texto", detalle: "Peloteo cruzado a ritmo cómodo. Objetivo: que la bola pase alta sobre la red y caiga profunda. Contá cuántas seguidas sin error y anotá el récord." },
      { min: 25, min90: 35, titulo: "Canasto con desplazamiento del golpe", fuente: "tema.progresion", extra: "tema.canasto" },
      { min: 15, min90: 30, titulo: "Situación de juego con el golpe trabajado", fuente: "tema.situacion" }
    ]
  },
  {
    id: "pareja", nombre: "Pareja", personas: "2 alumnos (una pareja)",
    enfoque: "Táctica y decisiones, poca técnica. Ideal antes de un torneo. Trabajá lo mental: regla de los 16 segundos entre puntos.",
    bloques: [
      { min: 10, min90: 10, titulo: "Entrada en calor", fuente: "calor" },
      { min: 15, min90: 20, titulo: "Peloteo de control con teoría del centro", fuente: "texto", detalle: "Vos de un lado, la pareja del otro. Todo al centro y cruzado. Cuando la bola cambia de lado, la pareja se mueve en horizontal: el que cubría el centro pasa a cubrir su paralela y el otro pasa al centro." },
      { min: 15, min90: 25, titulo: "Trabajo táctico específico", fuente: "tema.tactica" },
      { min: 20, min90: 35, titulo: "Competencia", fuente: "tema.competencia" }
    ]
  },
  {
    id: "grupal", nombre: "Grupal (3-4)", personas: "3 a 4 alumnos de nivel parecido",
    enfoque: "Físico-técnico y situaciones de competencia, con objetivos del grupo. Mando indirecto: que el grupo encuentre la solución.",
    bloques: [
      { min: 10, min90: 10, titulo: "Entrada en calor", fuente: "calor" },
      { min: 20, min90: 30, titulo: "Físico-técnico con el golpe", fuente: "tema.fisico" },
      { min: 10, min90: 15, titulo: "Peloteo intenso todo por abajo", fuente: "texto", detalle: "Dos contra dos (o rotando el cuarto): nada de globos, todo por abajo y con intensidad. El que se equivoca rota." },
      { min: 20, min90: 35, titulo: "Competencia con restricción o premio", fuente: "tema.competencia" }
    ]
  },
  {
    id: "jornada", nombre: "Jornada de principiantes", personas: "Hasta 8, primera vez",
    enfoque: "Que se diviertan y se vayan pegándole. Mucha pelota, poca explicación: mostrá antes de explicar.",
    bloques: [
      { min: 5, min90: 5, titulo: "Bienvenida", fuente: "texto", detalle: "Nombres, quién jugó alguna vez. Reglas básicas en un minuto: se saca por abajo, pica una vez, vale la pared después del pique." },
      { min: 10, min90: 10, titulo: "Entrada en calor", fuente: "calor" },
      { min: 5, min90: 10, titulo: "Empuñadura continental y posición de espera", fuente: "texto", detalle: "Dar la mano a la pala (la V entre pulgar e índice sobre el canto). Posición de espera: peso en las puntas, piernas flexionadas, pala a la altura del pecho. Jueguito de controlar la bola hacia arriba con la pala (en parejas)." },
      { min: 30, min90: 45, titulo: "Tres estaciones (rotan en parejas)", fuente: "texto", detalle: "1) Drive: vos tirás con la mano, frenan la bola delante del cuerpo y después empujan hacia adelante.\n2) Revés: lo mismo del lado izquierdo, la mano libre en el corazón de la pala.\n3) Volea: cerca de la red, pala con las dos manos como un volante, frenar la bola antes de que pique.\nSe rota cada tercio del bloque (10 min en la jornada de 60, 15 en la de 90) cuando hay dos profes o un alumno que ayude. Si estás solo: las tres estaciones seguidas con todo el grupo en fila." },
      { min: 10, min90: 20, titulo: "Mini partido", fuente: "texto", detalle: "Partidos cortos de 2 contra 2 a 5 puntos, saque por abajo sin falta. Rotan las parejas. Cerrá invitándolos a la próxima clase." }
    ]
  }
];

// Sugerencia de formato por cantidad de alumnos de la sesión.
export function formatoPorCantidad(cantidad, tipoClase = "") {
  if (/jornada/i.test(tipoClase)) return "jornada";
  if (cantidad <= 1) return "particular";
  if (cantidad === 2) return "pareja";
  return "grupal";
}

// ---------- Temas (el currículum) ----------
// Campos: id, nivel, orden, titulo, foco, golpes (los que se evalúan),
// objetivo, claves (armado/impacto/terminación), progresion (pasos),
// canasto (cómo medir el 80%), correcciones [error, corrección],
// situacion (particular), fisico (grupal), tactica (pareja), competencia.
export const TEMAS = [
  // ===================== NIVEL 1 — INICIACIÓN =====================
  {
    id: "n1-drive", nivel: 1, orden: 1, foco: "Técnica",
    titulo: "Empuñadura continental, posición de espera y drive",
    golpes: ["Empuñadura", "Drive"],
    objetivo: "Agarrar bien la pala, esperar bien parado y pegar un drive plano, de frente a la red y sin muñeca.",
    claves: [
      "Empuñadura: dar la mano a la pala, la V entre pulgar e índice sobre el canto de arriba.",
      "Armado: de costado, pala atrás a la altura de la cintura. Armado corto para tener control.",
      "Impacto: delante del pie adelantado, a la altura de la cintura, muñeca firme. Ahí se decide la dirección.",
      "Terminación: la pala sigue hacia adelante y termina a la altura del pecho, apuntando al rival. Ahí se decide la profundidad."
    ],
    progresion: [
      "De frente en el medio de la cancha: le tirás con la mano a su derecha y la frena delante del cuerpo después del pique.",
      "De costado: le tirás y empuja la bola hacia adelante.",
      "Igual, con un armado corto (pala hacia atrás) antes de empujar.",
      "Bola a un costado: se desplaza con pasitos cortos y golpea.",
      "Desde el fondo, de frente: a tu señal se desplaza y hace el golpe completo."
    ],
    canasto: "10 bolas desde el fondo, al cuadro cruzado. Contá cuántas entran: 8 o más = Control.",
    correcciones: [
      ["Empuñadura incorrecta", "Marcá el grip con una lapicera donde va la V."],
      ["Punto de contacto incorrecto", "Que atrape la bola con la mano en el punto de impacto y después la frene con la pala ahí mismo."],
      ["Codo arriba al preparar", "Una pelota debajo de la axila hasta terminar el golpe."],
      ["Pierde el equilibrio después", "Que se quede congelado 3 segundos al terminar."]
    ],
    situacion: "Peloteo de drive cruzado con vos: el que hace 10 seguidas adentro gana. Si erra, empieza de cero.",
    fisico: "Circuito en fila: sale de la posición de espera, pasitos de ajuste, drive al cuadro cruzado y vuelve al final de la fila trotando. 3 rondas de 8 bolas.",
    tactica: "Peloteo cruzado de drive buscando altura sobre la red y profundidad. Explicales por qué el cruzado tiene más margen.",
    competencia: "Partido a 7 puntos donde solo vale el drive desde el fondo. Premio: punto doble si la bola pica en el último metro."
  },
  {
    id: "n1-reves", nivel: 1, orden: 2, foco: "Técnica",
    titulo: "Revés",
    golpes: ["Revés"],
    objetivo: "Que deje de esquivar el revés: golpe de control y regularidad, no de velocidad.",
    claves: [
      "Armado: de costado, la pala hacia atrás como enfundando una espada, la mano libre sostiene el corazón de la pala.",
      "Impacto: recto y apenas ascendente, delante de la pierna adelantada, a la altura de la cintura. Sin muñeca.",
      "La mano libre suelta la pala cuando giran los hombros y va hacia atrás para equilibrar.",
      "Terminación: la mano a la altura del pecho, la punta de la pala apuntando al rival, el talón de atrás se levanta."
    ],
    progresion: [
      "De frente: le tirás con la mano a su izquierda y la frena delante del cuerpo después del pique.",
      "De costado: impacta y empuja bien hacia adelante.",
      "Con un armado corto (pala al bolsillo izquierdo).",
      "Bola a un costado: pasitos cortos y golpe.",
      "Desde el fondo, de frente: a tu señal se desplaza y hace el movimiento completo."
    ],
    canasto: "10 reveses al cuadro cruzado. 8 o más adentro = Control.",
    correcciones: [
      ["Empuñadura incorrecta", "El pulgar detrás del grip."],
      ["Golpea de frente", "Jugale la bola un poco lejos para que gire los hombros: la barbilla toca el hombro."],
      ["Se dobla hacia adelante", "Que golpee con algo apoyado en la cabeza."],
      ["Mano libre abraza el cuerpo", "La mano libre al bolsillo o señalando la bola."],
      ["Pega muy fuerte", "Que el golpe dure varios segundos, lento."]
    ],
    situacion: "Peloteo de revés contra revés en diagonal. A 10 seguidas cambian a paralelo.",
    fisico: "Fila en la izquierda: split step, pasitos, revés y vuelve. Cada tercera bola se la tirás más lejos para que se desplace.",
    tactica: "Peloteo revés-revés: buscar el centro de la cancha y altura sobre la red.",
    competencia: "Mini partido en la mitad izquierda de la cancha a 7 puntos. Premio: punto doble por revés ganador."
  },
  {
    id: "n1-volea-drive", nivel: 1, orden: 3, foco: "Técnica",
    titulo: "Volea de derecha",
    golpes: ["Volea"],
    objetivo: "Volear de derecha corto, delante del cuerpo y con la cabeza de la pala arriba.",
    claves: [
      "Posición: a metro y medio de la red, en espera, con split step antes de cada volea.",
      "Armado corto: giro de hombros rápido, sin llevar la pala atrás.",
      "Impacto en el plano del hombro izquierdo, con paso adelante de la pierna izquierda (V hacia la derecha).",
      "La cabeza de la pala siempre por encima del impacto, de arriba hacia abajo, cortando apenas."
    ],
    progresion: [
      "Cerca de la red, pala con las dos manos como un volante: frena las bolas que le tirás antes de que piquen.",
      "Pala tomada del corazón: frena con la cara derecha.",
      "De costado, tomada del mango: impacta y empuja.",
      "De frente: carga en la pierna derecha y golpea cruzando la izquierda hacia adelante.",
      "Volea-volea con vos."
    ],
    canasto: "10 voleas de derecha al fondo del cuadro. 8 o más adentro = Control.",
    correcciones: [
      ["Muñequea", "Bloquear: que la bola rebote sola en la pala."],
      ["Prepara muy atrás", "Que volee de espaldas al alambrado."],
      ["Mal trabajo de pies", "Marcá en el suelo la V que tienen que pisar los pies."],
      ["Volea por debajo de la red", "Pegarse a la red."],
      ["Baja la punta de la pala", "Jugale bolas cada vez más bajas."]
    ],
    situacion: "Vos en el fondo, el alumno en la red: volea-volea. 5 voleas seguidas al fondo = punto.",
    fisico: "Fila en la red: split step, volea de derecha, retrocede 2 pasos y vuelve a entrar. 3 rondas.",
    tactica: "Ambos en la red, vos tirando desde el fondo. Que cada uno cubra su paralela y el centro.",
    competencia: "Partido red contra fondo a 7 puntos. Los de la red solo pueden volear. Premio: punto doble si la volea pica en el último metro."
  },
  {
    id: "n1-volea-reves", nivel: 1, orden: 4, foco: "Técnica",
    titulo: "Volea de revés",
    golpes: ["Volea"],
    objetivo: "Volear de revés con la misma calidad que de derecha.",
    claves: [
      "Armado corto: giro de hombros con el peso en el pie izquierdo.",
      "Impacto en el plano del hombro derecho, con paso adelante de la pierna derecha (V hacia la izquierda).",
      "La mano izquierda suelta la pala al empezar el golpe y se queda a esa altura para equilibrar.",
      "Cabeza de la pala arriba, de arriba hacia abajo, con un leve cortado."
    ],
    progresion: [
      "Pala con las dos manos como un volante: frenar las bolas antes del pique.",
      "Tomada del corazón: frena con la cara izquierda.",
      "De costado, tomada del mango: impacta y empuja.",
      "De frente: carga en la izquierda y golpea cruzando la derecha.",
      "Volea-volea con vos alternando derecha y revés."
    ],
    canasto: "10 voleas de revés al fondo. 8 o más adentro = Control.",
    correcciones: [
      ["Volea siempre de derecha", "Marcá cada cara de la pala, o que volee primero con la palma y el dorso de la mano."],
      ["Golpea de frente", "Dibujá un reloj en el suelo: llegar a las 9 para el revés."],
      ["Volea lejos del cuerpo", "Que golpee con la pala y la cara cerca."],
      ["Pega muy fuerte", "Que amortigüe y la bola te llegue con tres piques."]
    ],
    situacion: "Volea-volea alternando: vos marcás derecha o revés con la voz antes de tirar.",
    fisico: "Fila en la red: volea de revés, desplazamiento lateral sin cruzar los pies y volea de derecha. 3 rondas.",
    tactica: "Los dos en la red: practicar quién toma la bola del centro (la toma el que la tiene de derecha, salvo que se acuerde otra cosa).",
    competencia: "Red contra fondo a 7 puntos. Premio: punto doble por volea de revés ganadora."
  },
  {
    id: "n1-globo", nivel: 1, orden: 5, foco: "Técnica",
    titulo: "Globo",
    golpes: ["Globo"],
    objetivo: "Tirar un globo alto y profundo empujando con las piernas: el golpe que da tiempo y saca a los rivales de la red.",
    claves: [
      "Armado: cuerpo de costado, piernas flexionadas, pala abajo con la cara mirando al cielo. Se baja con las rodillas, no con la espalda.",
      "Impacto: meterse debajo de la bola y subir hacia adelante con las piernas, como un resorte.",
      "Terminación larga, hacia arriba y adelante. La bola se empuja, no se le pega: que haga poco ruido."
    ],
    progresion: [
      "Lanzar la bola con la mano, de abajo hacia arriba.",
      "Igual de costado, acompañando con las piernas.",
      "Buscando que la bola vaya alta y profunda al otro campo.",
      "Le tirás bolas cortas y golpea hacia arriba con la pala.",
      "Igual, arrancando con las piernas flexionadas y la pala debajo de la bola.",
      "Movimiento completo arrancando de frente."
    ],
    canasto: "10 globos desde el fondo: cuentan los que pasan por encima de tu pala estirada y caen en los últimos 3 m. 8 o más = Control.",
    correcciones: [
      ["Prepara con el borde abajo", "La pala debajo de la bola, como una cuchara."],
      ["Mal trabajo de piernas", "Pies separados, piernas flexionadas, golpear estirando el cuerpo hacia arriba."],
      ["Armado muy grande", "Que arranque con la pala tocando el piso."],
      ["Terminación corta", "Terminar con la pala apuntando al cielo."]
    ],
    situacion: "Vos en la red, el alumno en el fondo: 3 bolas por abajo y a la cuarta, globo. Si lo podés rematar, punto tuyo.",
    fisico: "Fila: bola baja al fondo, globo y sube corriendo a la red a tocar la red con la pala. Vuelve trotando.",
    tactica: "Pareja en el fondo contra vos en la red: globo y suben juntos a la red.",
    competencia: "Partido donde la pareja de fondo gana el punto si después del globo los de la red tienen que dejarla pasar."
  },
  {
    id: "n1-saque-resto", nivel: 1, orden: 6, foco: "Técnica",
    titulo: "Saque y resto básicos",
    golpes: ["Saque"],
    objetivo: "Sacar adentro siempre (el saque empieza el punto, no lo gana) y devolver el primer saque por abajo.",
    claves: [
      "Saque: a un metro de la T, de costado, la pala preparada antes de soltar la bola, pique al costado del cuerpo.",
      "Impacto a la altura de la cintura o un poco más abajo (no más arriba), apenas cortado, y avanzar a la red.",
      "Resto: dos pasos detrás de la línea de saque, más cerca de la pared lateral.",
      "Regla de oro: el primer saque se devuelve por abajo; el globo queda para el segundo."
    ],
    progresion: [
      "Soltar la bola y dejarla picar al costado, sin pegarle (repetir hasta que pique siempre en el mismo lugar).",
      "Saque sin red: empujar la bola hacia adelante.",
      "Saque al cuadro, sin buscar velocidad.",
      "Saque y avanzar dos pasos hacia la red.",
      "Resto: devolver por abajo, cruzado, a los pies del que sube."
    ],
    canasto: "10 saques al cuadro. 8 o más adentro = Control. Después 10 restos por abajo: 8 o más adentro.",
    correcciones: [
      ["Le pega con top spin desde abajo", "Pegarle apenas de arriba hacia abajo, cortado."],
      ["Lanza la bola muy cerca o muy lejos", "Practicar solo el pique hasta que caiga siempre en el mismo lugar."],
      ["Camina durante el saque", "Pies quietos hasta pegarle."],
      ["Resto con globo ante un saque rápido", "Primer saque: siempre por abajo."]
    ],
    situacion: "Juegos de saque: saca, sube y juega el punto contra vos. 5 saques por lado.",
    fisico: "Saque y sube hasta la línea de ataque con split step; vos le tirás una volea de control.",
    tactica: "Saque y resto en pareja: el que saca sube, el compañero ya está en la red. El que resta devuelve al que sube.",
    competencia: "Partido a 1 game: si el saque es falta, punto para el que resta (premio a la regularidad)."
  },
  {
    id: "n1-pared", nivel: 1, orden: 7, foco: "Técnica",
    titulo: "Primera salida de pared (fondo)",
    golpes: ["Salida de pared"],
    objetivo: "Dejar pasar la bola, esperar que vuelva de la pared y empujarla hacia adelante.",
    claves: [
      "Ponerse de costado, con los hombros paralelos a la pared lateral, sin pegarse a la pared de fondo.",
      "Paleta atrás y arriba, sin dejar caer la punta.",
      "Pegarle cuando la bola queda adelante y en su punto muerto (cuando deja de subir).",
      "Terminación hacia adelante, con el peso en la pierna de adelante."
    ],
    progresion: [
      "Cerca de la pared de fondo: atrapar con la mano las bolas que le tirás con rebote, antes del segundo pique.",
      "Con la pala apuntando a la pared: bolas con poco rebote, golpear adelante.",
      "Lo mismo a un solo pique.",
      "Bolas a distintas alturas, golpeando después del rebote.",
      "De frente: dejar pasar poniéndose de lado y preparar antes de golpear.",
      "Movimiento completo."
    ],
    canasto: "10 bolas a la pared de fondo: cuenta la que pasa la red y cae adentro. 8 o más = Control.",
    correcciones: [
      ["Se pega mucho a la pared", "Marcá con un cono la distancia (un paso y medio de la pared)."],
      ["Piernas juntas y sin flexionar", "Pies separados al ancho de los hombros, pararse sobre las piernas."],
      ["Se cae hacia atrás", "Que termine dando un paso hacia adelante."],
      ["Termina hacia abajo", "Terminar con la pala apuntando al otro campo."]
    ],
    situacion: "Peloteo con vos jugando largo: el alumno tiene que dejar pasar y salir de pared.",
    fisico: "Fila en el fondo: bola a la pared, salida de pared y sube tres pasos. 3 rondas.",
    tactica: "Los dos en el fondo: cada uno sale de pared de su lado, siempre cruzado.",
    competencia: "Mini partido desde el fondo: punto doble si se gana con salida de pared."
  },

  // ===================== NIVEL 2 — BÁSICO =====================
  {
    id: "n2-desplazamientos", nivel: 2, orden: 1, foco: "Técnica",
    titulo: "Desplazamientos y pasos de ajuste",
    golpes: ["Drive", "Revés"],
    objetivo: "Llegar a la bola con los pies: pasos largos de lejos y pasos cortos de ajuste cerca, golpeando de costado.",
    claves: [
      "Lejos de la bola, pasos largos; cerca, pasos cortos de ajuste.",
      "Lateral: sin cruzar los pies y con el centro de gravedad bajo.",
      "Frontal: para bolas cortas y después del saque. Frenar con split step.",
      "Pivot y preparación de la pala mientras se desplaza: se llega de costado y con tiempo."
    ],
    progresion: [
      "Sin bola: desplazamiento lateral entre conos, sin cruzar los pies.",
      "Desplazamiento con frenado y preparación de la pala, sin golpe.",
      "Canasto: drive con desplazamiento de 3 m.",
      "Canasto: revés con desplazamiento de 3 m.",
      "Alternando drive y revés sin orden fijo."
    ],
    canasto: "20 bolas alternadas drive-revés con desplazamiento. 16 o más adentro (80%) = Control. Después pedí dirección: cruzado o paralelo a tu voz.",
    correcciones: [
      ["Llega de frente", "Que toque el cono del costado con la pala antes de pegarle."],
      ["Cruza los pies (crossover)", "Conos cortos: pasos laterales sin cruzar."],
      ["Gira todo el cuerpo (rollover)", "Que solo giren los hombros; las caderas acompañan."],
      ["Llega encima de la bola", "Marcá la distancia con un cono: un brazo y la pala."]
    ],
    situacion: "Peloteo con vos moviéndolo: dos bolas a un lado y una al otro. 8 seguidas adentro = punto.",
    fisico: "Circuito: drive con desplazamiento, vuelta al centro con split step, revés con desplazamiento. 4 series de 30 s.",
    tactica: "Peloteo de fondo con la pareja: después de cada golpe, volver a la posición de espera en su lado.",
    competencia: "Partido desde el fondo: si un jugador golpea sin llegar de costado, punto para el rival (lo marcás vos)."
  },
  {
    id: "n2-pared", nivel: 2, orden: 2, foco: "Técnica",
    titulo: "Salida de pared completa",
    golpes: ["Salida de pared"],
    objetivo: "Salir de pared a distintas alturas, tomando la bola lo más arriba posible y con dirección.",
    claves: [
      "Agarrar la bola en el punto más alto: más altura, más potencia.",
      "Es el golpe que más tiempo da a los dos: pegás más cómodo, pero el rival está mejor parado.",
      "Paleta atrás y arriba, de costado, y aceleración de arriba hacia adelante.",
      "El peso pasa de la pierna de atrás a la de adelante."
    ],
    progresion: [
      "Bolas a distintas alturas después del rebote en el fondo.",
      "Bolas que rebotan en el fondo y después en la lateral.",
      "Salida de pared cruzada a tu voz, después paralela a tu voz.",
      "Peloteo con vos jugando largo."
    ],
    canasto: "10 salidas de pared: 8 adentro = Control. Otras 10 a la zona que marcás con conos (cruzado o paralelo): 8 = Dirección.",
    correcciones: [
      ["Se pega a la pared", "Dejarle un paso y medio de distancia con un cono."],
      ["Pierde precisión por pegar fuerte", "Velocidad al 60%, primero que entre."],
      ["Termina hacia abajo", "Terminar con la pala hacia el otro campo."],
      ["Deja caer la punta de la pala", "Paleta arriba desde el giro, sin que baje la punta."]
    ],
    situacion: "Vos jugás largo al fondo: el alumno sale de pared y sube a la red en la siguiente.",
    fisico: "Fila: salida de pared, sube a la línea de saque con split step y volea de control.",
    tactica: "Los dos en el fondo: salida de pared cruzada y subir juntos a la red.",
    competencia: "Partido desde el fondo con premio: punto doble si después de una salida de pared se gana la red."
  },
  {
    id: "n2-bandeja", nivel: 2, orden: 3, foco: "Técnica",
    titulo: "Bandeja",
    golpes: ["Bandeja"],
    objetivo: "Responder el globo con bandeja cortada para no perder la red, con poco riesgo.",
    claves: [
      "Mismo movimiento de pies que el smash: de costado y retrocediendo.",
      "La pala mira al cielo como una bandeja de mozo. Se forma una W entre el brazo izquierdo, la cabeza y el brazo derecho.",
      "La mano libre señala la bola. Impacto un poco adelante y a la derecha, de las 2 a las 6 del reloj (cortado).",
      "Terminación en semicírculo a la altura del impacto. Volver a la red."
    ],
    progresion: [
      "Le tirás globos cortos y la frena con la mano derecha, a su derecha.",
      "Igual, parando la bola con la pala.",
      "Ante el mismo globo, frenar y empujar hacia adelante.",
      "De costado: tomar la bola con la mano libre a la derecha del cuerpo.",
      "De frente: medio giro atrás y tomarla con la izquierda a la derecha del cuerpo.",
      "Golpear con la pala en el mismo lugar donde la tomaba con la mano.",
      "Globo más pasado: retroceder y golpear de afuera hacia adentro por la derecha de la bola.",
      "Igual, acompañando con todo el cuerpo."
    ],
    canasto: "10 globos: 8 bandejas adentro = Control. Otras 10 a la reja cruzada, al fondo: 8 = Dirección.",
    correcciones: [
      ["Mala preparación", "Que retroceda con la pala suelta en la mano, como una bandeja de mozo."],
      ["Se para debajo de la bola", "Que la señale con la izquierda y la tome delante y a la derecha."],
      ["Golpea de frente", "Que mire la bola por encima del hombro izquierdo."],
      ["Impacto muy por debajo", "Reloj imaginario: golpear entre las 2 y las 5."],
      ["Terminación corta", "Acompañar la bola más tiempo con el cuerpo."]
    ],
    situacion: "El alumno en la red: volea, volea y globo. Bandeja y vuelve a cerrar la red.",
    fisico: "Circuito volea, bandeja, volea: 6 bolas seguidas, 3 series.",
    tactica: "Pareja en la red: globo cruzado, bandeja cruzada. El que la ejecuta cierra el centro y el compañero la paralela.",
    competencia: "Partido red contra fondo: los de fondo solo pueden tirar globo, los de la red ganan un punto si sostienen 3 bandejas seguidas."
  },
  {
    id: "n2-defensa", nivel: 2, orden: 4, foco: "Técnica",
    titulo: "Defensa desde el fondo",
    golpes: ["Defensa"],
    objetivo: "Defender con control: posición de espera con split, apoyos y volver a la espera después de cada golpe.",
    claves: [
      "Posición de espera: peso adelante, talones apenas levantados, split step antes de cada bola.",
      "Defensa a unos 50 cm detrás de la línea de saque (más adelante cuanto más nivel).",
      "Bola fácil: globo. Bola difícil: por abajo, al cuerpo del rival.",
      "Defender al centro y cruzado: la red es 4 cm más baja en el centro, la diagonal más larga y el rival tiene menos ángulo."
    ],
    progresion: [
      "A 1,5 m detrás de la línea de saque: una bola a cada lado y la devuelve lenta y controlada a tu mano.",
      "Igual, sin orden fijo: foco en los apoyos y la vuelta a la posición de espera.",
      "Después de la segunda bola, una corta adelante para salir rápido sin frenar.",
      "Las tres bolas mezcladas."
    ],
    canasto: "Series de 12 bolas mezcladas. 10 devueltas con control = Control (80%). Después, al centro y cruzado: 10 de 12 = Dirección.",
    correcciones: [
      ["No hace split", "Palmada tuya en cada golpe: a la palmada, saltito."],
      ["No vuelve a la espera", "Cono en la posición de espera: tocarlo con el pie después de cada golpe."],
      ["Golpea con los pies cruzados", "Apoyos laterales sin cruzar, impacto un poco delante del cuerpo."]
    ],
    situacion: "Vos en la red atacando suave: el alumno defiende hasta que pueda tirar un globo bueno.",
    fisico: "Defensa en fila: 3 bolas (derecha, revés, corta) y rota. 4 rondas.",
    tactica: "La pareja defiende contra vos en la red: todo al centro y cruzado. Globo solo con la bola fácil.",
    competencia: "Ataque contra defensa: la pareja que defiende tiene solo 2 globos por punto. Gana el punto si aguanta 8 bolas."
  },
  {
    id: "n2-red", nivel: 2, orden: 5, foco: "Técnica",
    titulo: "Volea en la red: la V y la posición de ataque",
    golpes: ["Volea"],
    objetivo: "Ocupar la posición de ataque (a unos 2 m de la red) y volear con pasos de ajuste en V, sin volear corriendo.",
    claves: [
      "Antes de cada volea, split step: nunca volear corriendo hacia adelante.",
      "Pasos cortos de ajuste y un último paso cruzado de apoyo, siguiendo la V.",
      "Tomar la bola lo más adelante posible.",
      "En la red se cubre la paralela y el centro. El cruzado a la reja queda descubierto."
    ],
    progresion: [
      "Marcá la V en el piso: volea de derecha y de revés pisando la V.",
      "Subir desde la línea de saque, split y volea.",
      "Volea-volea con vos alternando lados.",
      "Volea al centro y volea a la paralela a tu voz."
    ],
    canasto: "12 voleas alternadas: 10 adentro = Control. Después 10 al centro o a la paralela según tu voz: 8 = Dirección.",
    correcciones: [
      ["Volea corriendo", "Cono en la posición de ataque: llegar, split y recién ahí volear."],
      ["Juega lejos de la red y con mucha fuerza", "Que la volea pique en el último metro sin buscar velocidad."],
      ["Mal trabajo de pies", "La V marcada en el piso."]
    ],
    situacion: "Subida a la red desde el fondo: bola corta, approach, volea y volea.",
    fisico: "Circuito: desde la línea de saque sube, split, volea de derecha, volea de revés y vuelve de espaldas. 4 series.",
    tactica: "Pareja en la red: movimiento horizontal según dónde está la bola (teoría del centro).",
    competencia: "Partido red contra fondo: los de la red solo pueden volear al centro o a la paralela. Punto doble si se gana sin tirar a la reja."
  },
  {
    id: "n2-saque-resto", nivel: 2, orden: 6, foco: "Táctica",
    titulo: "Saque y devolución con intención",
    golpes: ["Saque", "Defensa"],
    objetivo: "Sacar adentro y con intención, devolver al que sube y entender la diferencia entre el primer y el segundo saque.",
    claves: [
      "Saque a un metro de la T: llega al centro y a la lateral, y quedás cerca de la red.",
      "Primer saque con precisión y regularidad, no con riesgo. Variar al centro.",
      "Resto al primer saque: por abajo, a los pies del que sube. Si el saque da pared por profundidad, se puede tirar globo.",
      "Resto al segundo saque: un paso adelante y más presión."
    ],
    progresion: [
      "10 saques al centro y 10 a la lateral.",
      "Saque y volea: saca, sube y volea una bola tuya.",
      "Resto cruzado por abajo al que sube.",
      "Resto con globo cuando el saque da pared."
    ],
    canasto: "Saque: 10 al lugar que pedís (centro o lateral). 8 = Dirección. Resto: 10 restos a los pies del que sube, 8 = Dirección.",
    correcciones: [
      ["Saca muy pegado a la lateral", "Cono a un metro de la T."],
      ["Resta con globo el primer saque rápido", "Primer saque por abajo, siempre."],
      ["Tira el peso atrás al restar", "Terminar el resto con un paso adelante."]
    ],
    situacion: "Juegos de saque contra vos: saca, sube y juega el punto. Vos restás alternando abajo y globo.",
    fisico: "Saque, subida con split y dos voleas; rota el que resta. Series de 4 saques.",
    tactica: "Pareja: saque al centro y el compañero de red atento a la devolución. Resto al que sube.",
    competencia: "Games de saque: si el primer saque entra y el sacador gana la red, punto doble."
  },
  {
    id: "n2-centro", nivel: 2, orden: 7, foco: "Táctica",
    titulo: "Teoría del centro: cómo cubrir en pareja",
    golpes: ["Táctica"],
    objetivo: "Que la pareja se mueva como un bloque: en ataque cubre paralela y centro, en defensa cubre el fondo y juega al centro.",
    claves: [
      "En la red: cada uno cubre su paralela y el centro. Si cambia la dirección, se mueven en horizontal.",
      "Ante un globo cruzado: bandeja cruzada, el que la tira cierra el centro y el compañero la paralela.",
      "En el fondo: defender al centro y cruzado. Le quitás ángulo al rival y le generás duda de quién la toma.",
      "Bolas bajas: cambiar el juego al rival cruzado, con profundidad."
    ],
    progresion: [
      "Sin bola: vos marcás dónde está la bola y la pareja se acomoda.",
      "Peloteo lento al centro con desplazamiento horizontal.",
      "Globo y bandeja con el cierre de la pareja.",
      "Juego libre con pausa cuando se abre un hueco (congelar y corregir)."
    ],
    canasto: "Series de 10 bolas mezcladas: contá las veces que la pareja queda bien ubicada. 8 = Dirección.",
    correcciones: [
      ["Los dos van a la misma bola", "Regla fija: la del centro la toma el que la tiene de derecha (o la que acuerden)."],
      ["Se abre la paralela", "Que la pareja se mueva atada con una soga imaginaria de 3 m."],
      ["Abre el ángulo desde el fondo", "Todo al centro y cruzado hasta que haya bola fácil."]
    ],
    situacion: "Vos jugás desde el fondo moviendo la bola: el alumno cubre su paralela y el centro en la red.",
    fisico: "Dos en la red, dos en el fondo: desplazamientos horizontales de la pareja al ritmo de la bola.",
    tactica: "Ataque contra defensa: al detener el juego, cada uno dice qué cubre. Repetir hasta que salga solo.",
    competencia: "Partido normal: si te pasan por la paralela o por el medio entre los dos, ese punto vale doble para el rival."
  },

  // ===================== NIVEL 3 — INTERMEDIO =====================
  {
    id: "n3-dos-paredes", nivel: 3, orden: 1, foco: "Técnica",
    titulo: "Defensa a dos paredes y giros",
    golpes: ["Defensa", "Pared lateral"],
    objetivo: "Defender las bolas que tocan fondo y lateral sin abrir espacio, con pivot y giro.",
    claves: [
      "Rebote en dos paredes: pivot de retroceso con los hombros y el peso bien puestos.",
      "Giro ante el ataque cruzado: pivot con la pierna izquierda siguiendo la bola sin perderla de vista, después otro pivot con la derecha y, por último, medio pivot para quedar de lado.",
      "Leer de qué lado viene la bola (geometría) antes de elegir el golpe.",
      "No alejarse de la lateral: si no, se abre todo el espacio."
    ],
    progresion: [
      "Rebote simple en dos paredes, sin giro.",
      "Rebote en la reja: más desplazamiento vertical y en avance.",
      "Bolas a la línea del cuerpo: esquivar leyendo de qué lado vienen y elegir el golpe después de la pared.",
      "Giros en dos paredes.",
      "Todo lo anterior con control de bola hacia el otro campo."
    ],
    canasto: "12 bolas a dos paredes: 10 devueltas = Control. Después al centro y cruzado: 10 = Dirección.",
    correcciones: [
      ["Se aleja de la lateral", "Cono pegado a la lateral: no puede pasarlo."],
      ["Pierde la bola de vista en el giro", "Que diga «ya» en voz alta cuando la bola toca la segunda pared."],
      ["Golpea apurado", "Esperar a que la bola baje: punto muerto."]
    ],
    situacion: "Vos en la red atacando a las dos paredes: el alumno defiende y devuelve al centro.",
    fisico: "Circuito de defensa de 6 bolas: derecha, revés, dos paredes, giro, corta y globo. 3 series.",
    tactica: "La pareja defiende contra vos: todo cruzado al centro, nada de abrir ángulos.",
    competencia: "Ataque contra defensa: la defensa gana punto doble si gana el punto después de un giro."
  },
  {
    id: "n3-voleas", nivel: 3, orden: 2, foco: "Táctica",
    titulo: "Volea plana o con efecto, y voleas sin repetir",
    golpes: ["Volea"],
    objetivo: "Elegir bien la volea: al centro con slice, al cuerpo plana y rápida, y mover al rival sin repetir el lugar.",
    claves: [
      "El slice solo sirve si la bola llega al cristal de fondo. Más efecto, menos velocidad.",
      "Volea al centro: con slice (ahí nunca hay un rival, llega al fondo).",
      "Volea al cuerpo: plana y rápida.",
      "Cinco conos en la defensa rival: nunca dos voleas seguidas al mismo cono."
    ],
    progresion: [
      "Volea con slice al centro hasta que llegue al fondo.",
      "Volea plana al cuerpo (a vos) desde media cancha.",
      "Cinco conos: volea a cada cono sin repetir.",
      "Vos decís «centro» o «cuerpo» justo antes de tirar."
    ],
    canasto: "10 voleas al centro con slice que llegan al fondo: 8 = Dirección. 10 a los conos sin repetir: 8 = Dirección. Con ritmo alto, 8 = Velocidad.",
    correcciones: [
      ["Slice corto que no llega al fondo", "Menos efecto, más profundidad."],
      ["Siempre al mismo lugar", "Que diga en voz alta el cono antes de volear."],
      ["Volea al cuerpo lenta", "Plana, golpe corto y firme."]
    ],
    situacion: "Volea-volea contra vos en el fondo moviéndote: el alumno trata de que no llegues a dos seguidas.",
    fisico: "Volea a los cinco conos en serie de 10, con desplazamiento lateral entre cada una.",
    tactica: "Pareja en la red contra vos en el fondo: voleas sin repetir buscando el espacio libre.",
    competencia: "Partido red contra fondo: el punto vale doble si la volea ganadora va al centro con slice o al cuerpo plana."
  },
  {
    id: "n3-smash", nivel: 3, orden: 3, foco: "Técnica",
    titulo: "Smash plano y bandeja: cuándo cada uno",
    golpes: ["Smash", "Bandeja"],
    objetivo: "Rematar plano hacia adelante el globo corto y bandejear el profundo, sin regalar la red.",
    claves: [
      "Smash: pies rápidos, de perfil, codo a la altura del hombro, pala detrás de la cabeza, brazo libre señalando.",
      "Impacto como un látigo (pierna, tronco, hombro, codo, muñeca), arriba y delante, a la una del reloj.",
      "Terminación hacia adelante y abajo, y volver a la red.",
      "Globo corto: smash. Globo profundo: bandeja."
    ],
    progresion: [
      "De frente, atrapar la bola en el punto más alto.",
      "De perfil, dejar picar y atrapar con la izquierda arriba.",
      "Arco y flecha con un pique, atrapando con la derecha arriba.",
      "Igual sin pique.",
      "Arco y flecha con la pala y golpe.",
      "Secuencia completa: de frente, perfil, arco y flecha, desplazamiento y golpe.",
      "Globos mezclados: corto = smash, profundo = bandeja."
    ],
    canasto: "10 globos mezclados: 8 decisiones correctas y adentro = Control. 8 a la zona pedida = Dirección.",
    correcciones: [
      ["Golpea de frente", "Que apunte la bola con la mano libre."],
      ["Pala lejos de la cabeza", "Que se toque la nuca cuando le tirás la bola."],
      ["No se pone debajo de la bola", "Prepararse como para cabecear."],
      ["Mala terminación", "Terminar el golpe abrazándose."]
    ],
    situacion: "Alumno en la red: vos tirás globos de distinta profundidad y tiene que elegir.",
    fisico: "Circuito: volea, retrocede, smash o bandeja, vuelve a la red. 6 bolas, 3 series.",
    tactica: "Pareja en la red contra globos: elegir smash o bandeja y cerrar la red en conjunto.",
    competencia: "Red contra fondo: punto doble para la red si gana con smash a un globo corto; si remata un globo profundo y pierde el punto, punto doble para el fondo."
  },
  {
    id: "n3-globos", nivel: 3, orden: 4, foco: "Táctica",
    titulo: "Globo llovido y globo rápido",
    golpes: ["Globo"],
    objetivo: "Usar el globo para ganar la red: el llovido para ganar tiempo, el rápido para sorprender.",
    claves: [
      "El objetivo del globo es ganar la red o al menos alejar al rival.",
      "Llovido (defensivo): alto y por ángulo. Al aire libre, al bajar pesa más y neutraliza.",
      "Rápido (ofensivo): más bajo, cuando el rival no lo espera. Paralelo o al centro, al hombro izquierdo del rival.",
      "Error típico: tirarla arriba cuando te aprietan y que el rival defina."
    ],
    progresion: [
      "Globo llovido desde el fondo con bola cómoda.",
      "Globo llovido después de dos paredes.",
      "Globo rápido por encima del hombro izquierdo (vos en la red).",
      "Mezclar: vos ponés la bola, el alumno decide cuál."
    ],
    canasto: "10 llovidos que caen en los últimos 3 m: 8 = Dirección. 10 rápidos que te pasan por la izquierda: 8 = Velocidad.",
    correcciones: [
      ["Globo corto", "Terminación más larga, empujar con las piernas."],
      ["Globo rápido que se va afuera", "Menos fuerza, más altura: que pase justo por encima de la pala del rival."],
      ["Tira globo con la bola apretada", "Bola difícil: por abajo, al cuerpo."]
    ],
    situacion: "Vos en la red: después del globo el alumno tiene que subir. Si llega a la red, punto.",
    fisico: "Globo y sube a la red, retrocede, otro globo y sube. 4 series.",
    tactica: "Pareja en el fondo: globo llovido y suben los dos. Globo rápido sorpresa a tu señal.",
    competencia: "Partido donde la pareja de fondo suma un punto extra cada vez que gana la red con un globo."
  },
  {
    id: "n3-transicion", nivel: 3, orden: 5, foco: "Táctica",
    titulo: "Semáforo, sobrepique y contragolpe",
    golpes: ["Defensa", "Volea"],
    objetivo: "Saber dónde estoy (verde, amarilla, roja) y salir de la zona de transición contragolpeando.",
    claves: [
      "Verde (hasta 2 m de la red): ataque, armar el punto y definir.",
      "Amarilla (2 a 7 m, el pantano): transición. Desde defensa, salir rápido de ahí.",
      "Roja (últimos 3 m): defensa.",
      "Sobrepique: pararse un metro más adelante y tomar la bola apenas pica. Es la puerta al contragolpe."
    ],
    progresion: [
      "Bolas a los pies parado un metro más adelante de lo habitual: sobrepique al centro.",
      "Sobrepique y avanzar: volea desde el pantano hacia la red.",
      "Jugadas desde el fondo hasta la posición de ataque, combinando todo."
    ],
    canasto: "10 sobrepiques al centro: 8 = Control. 10 sobrepique + avance + volea: 8 terminados en la zona verde = Dirección.",
    correcciones: [
      ["Se queda en el pantano", "Después de cada golpe, preguntale de qué color está parado."],
      ["Sobrepique muy fuerte", "Bloqueo corto al centro, sin armado."],
      ["Avanza sin frenar", "Split step antes de cada volea."]
    ],
    situacion: "Vos atacás con voleas suaves a los pies: el alumno toma de sobrepique y sube.",
    fisico: "Fondo, sobrepique, pantano, volea, verde, volea: 3 series de 5 jugadas.",
    tactica: "La pareja defiende sobre la línea de saque y busca el contragolpe juntos.",
    competencia: "Ataque contra defensa: la bola puede picar una sola vez por punto (obliga al sobrepique y al contragolpe)."
  },
  {
    id: "n3-ritmo", nivel: 3, orden: 6, foco: "Táctica",
    titulo: "Chiquita y cambios de ritmo",
    golpes: ["Chiquita"],
    objetivo: "Cambiar el ritmo para fabricar la bola siguiente: chiquita en defensa, volea drop en ataque.",
    claves: [
      "Cambio de ritmo = pasar de tu velocidad normal a una más lenta o más rápida, no arriesgar.",
      "Se acuerda antes con el compañero, para que no lo sorprenda también a él.",
      "Chiquita: bola lenta, cerca de la red, a los pies del rival o picando delante de él. Que el rival esté detrás de la línea de ataque.",
      "No buscarla demasiado fina, y siempre subir después."
    ],
    progresion: [
      "Chiquita desde el fondo a un aro o cono a los pies del rival.",
      "Chiquita y subir a la red.",
      "Volea drop desde la red.",
      "Mezclar ritmo normal y cambio a tu señal."
    ],
    canasto: "10 chiquitas que pican antes de la línea de saque rival: 8 = Dirección.",
    correcciones: [
      ["Chiquita al filo de la red", "Margen de un palmo sobre la red."],
      ["Hace la chiquita y no sube", "Regla: después de la chiquita, dos pasos adelante sí o sí."],
      ["La juega con el rival bien parado en la red", "Solo cuando el rival está detrás de la línea de ataque."]
    ],
    situacion: "Peloteo de fondo contra vos: a tu señal, cambio de ritmo con chiquita y subida.",
    fisico: "Chiquita, subida, volea, volea. 4 series.",
    tactica: "Pareja: chiquita y subir en cuña. Se acuerda antes quién la tira y quién toma la siguiente.",
    competencia: "Partido: punto doble si se gana la red después de una chiquita."
  },
  {
    id: "n3-freeze", nivel: 3, orden: 7, foco: "Táctica",
    titulo: "Leer al rival: freeze, paralelo y cruzado",
    golpes: ["Táctica"],
    objetivo: "Elegir a quién jugarle: congelar al rival peligroso y saber cuándo jugar cruzado o paralelo.",
    claves: [
      "Orden para pensar el partido: primero mi juego, después el del rival.",
      "Freeze: que el rival con tiros letales toque la menor cantidad de bolas.",
      "Para pasarle el juego al compañero: devolución paralela alta, globo alto paralelo o chiquita paralela.",
      "Para recibir y mantener el juego: siempre cruzado."
    ],
    progresion: [
      "Peloteo 2 contra 1 (vos): todo al mismo jugador.",
      "Cambio de dirección con la paralela para darle juego al compañero.",
      "Juego libre con un rival «congelado» marcado por vos."
    ],
    canasto: "Series de 10 bolas: cuántas van al jugador elegido. 8 = Dirección.",
    correcciones: [
      ["Juega paralelo demasiado profundo", "La paralela no tiene que rebotar en el cristal de fondo: si no, le das una bola fácil."],
      ["Se olvida del freeze a los dos minutos", "Recordalo en cada cambio de lado (regla de los 16 segundos)."]
    ],
    situacion: "Contra vos y un sparring: el alumno juega todo al sparring y vos no podés tocar la bola.",
    fisico: "2 contra 2 con un jugador congelado: el que congela tiene que moverse más para lograrlo.",
    tactica: "Antes de cada game, la pareja decide a quién congelar y lo dice en voz alta.",
    competencia: "Partido donde cada bola que toca el jugador congelado es un punto para él."
  },

  // ===================== NIVEL 4 — AVANZADO / COMPETICIÓN =====================
  {
    id: "n4-vibora", nivel: 4, orden: 1, foco: "Técnica",
    titulo: "Víbora",
    golpes: ["Víbora"],
    objetivo: "Forzar el error o fabricar la bola fácil desde la zona amarilla, con víbora cruzada a la unión de lateral y fondo.",
    claves: [
      "Remate intermedio entre el smash y la bandeja, desde la zona de transición.",
      "Medio giro con la pierna derecha atrás, pala detrás de la cabeza, mano no hábil marcando la bola.",
      "El secreto: dejar caer la bola para pegarle recto. Contacto a las 5 del reloj, de adentro hacia afuera.",
      "Dirección cruzada, a la arista entre lateral y fondo. Volver a la red."
    ],
    progresion: [
      "La misma progresión que la bandeja, con un punto de contacto más bajo y la pala detrás de la cabeza.",
      "Víbora a la arista cruzada desde un globo cómodo.",
      "Pasar a empuñadura este de revés para salir de adentro hacia afuera.",
      "Víbora y cierre de red."
    ],
    canasto: "10 víboras: 8 adentro = Control. 8 a la arista cruzada = Dirección. 8 que le cuesten al rival = Velocidad.",
    correcciones: [
      ["Suelta mucho la muñeca y pega plano", "Brazo firme, cortado de adentro hacia afuera."],
      ["Impacto muy alto", "Dejar caer la bola más."],
      ["Se pone debajo de la bola", "Que la bola quede a su costado, a la altura de la cabeza."],
      ["No acompaña con el cuerpo", "El peso pasa de atrás hacia adelante con el hombro."]
    ],
    situacion: "Alumno en la red, vos tirás globos medios: víbora y volea de definición.",
    fisico: "Volea, víbora, volea a la red: 6 bolas, 3 series a máxima intensidad.",
    tactica: "Pareja: víbora cruzada y el compañero se cierra a la paralela esperando la devolución.",
    competencia: "Red contra fondo: punto doble si la víbora provoca el error directo."
  },
  {
    id: "n4-x3", nivel: 4, orden: 2, foco: "Técnica",
    titulo: "Smash por 3",
    golpes: ["Smash", "Remate"],
    objetivo: "Sacar la bola por la reja lateral con efecto liftado, para quien ya está en competición.",
    claves: [
      "Para nivel avanzado o competición: perdió protagonismo porque hoy salen de la pista a buscarla.",
      "Empuñadura: este de revés (los pros agarran largo para ganar alcance y efecto).",
      "Dejar que la bola pase por fuera y detrás del cuerpo, pala detrás de la nuca, pies apenas separados.",
      "Impacto de adentro hacia afuera, detrás de la línea del cuerpo. Que pique cerca de la pared de fondo y con efecto, para que suba."
    ],
    progresion: [
      "Del mismo lado, frente a la pared de fondo: solo con muñeca y flexión de brazo, buscando el punto de impacto.",
      "Alejarse y que la bola se la tiren de frente.",
      "Pasar de continental a este de revés."
    ],
    canasto: "10 remates: cuenta los que salen por 3. 8 = Dirección.",
    correcciones: [
      ["Le pega delante de la cabeza", "Dejar pasar la bola más: el impacto va detrás de la línea del cuerpo."],
      ["Pies muy separados", "Pies juntos, todo el centro de gravedad en un punto."],
      ["Brazo rígido", "Velocidad de antebrazo y muñeca, no fuerza."],
      ["Pique cerca de uno mismo", "Que pique cerca de la pared de fondo."]
    ],
    situacion: "Globos cortos al centro-derecha: elegir entre por 3 y bandeja.",
    fisico: "Series de 6 remates por 3 con recuperación de red entre cada uno.",
    tactica: "Pareja en la red: quién remata y quién cubre la salida de pista del rival.",
    competencia: "Partido donde el remate por 3 vale doble, pero si el rival la saca de pista y gana, vale doble para él."
  },
  {
    id: "n4-pared-agresiva", nivel: 4, orden: 3, foco: "Táctica",
    titulo: "Salida de pared agresiva o bandeja",
    golpes: ["Salida de pared", "Bandeja"],
    objetivo: "Ante el globo profundo, dejar pasar y salir de pared agresivo para contraatacar, en vez de bandejear sin ventaja.",
    claves: [
      "Antes: bandeja a media velocidad para conservar la red.",
      "Hoy: dejar pasar el globo profundo y salir de pared agresivo desde el fondo para contraatacar.",
      "Zona de bandeja: la mitad de atrás del cuadro. Zona de salida agresiva: el fondo, detrás de la línea.",
      "Tomar la bola alta y salir hacia adelante, buscando la red."
    ],
    progresion: [
      "Globos profundos: decidir dejar pasar.",
      "Salida de pared agresiva al cuerpo o a la paralela.",
      "Salida agresiva y subir a la red.",
      "Mezcla: globo medio = bandeja, globo profundo = salida agresiva."
    ],
    canasto: "10 globos mezclados: 8 decisiones correctas = Dirección. 8 salidas agresivas que te complican = Velocidad.",
    correcciones: [
      ["Bandejea todos los globos", "Marcá con conos la zona de bandeja: detrás, se deja pasar."],
      ["Salida agresiva sin subir", "Después de la salida, tres pasos adelante."]
    ],
    situacion: "Vos en la red tirando globos profundos: el alumno elige y contraataca.",
    fisico: "Globo profundo, salida agresiva, subida y volea: 3 series de 5.",
    tactica: "Pareja: uno sale agresivo y el compañero acompaña la subida.",
    competencia: "Partido: punto doble si después de un globo profundo la pareja termina ganando la red."
  },
  {
    id: "n4-contraataque", nivel: 4, orden: 4, foco: "Táctica",
    titulo: "Contraataques en pareja: globo y cuña, globo paralelo y rulo",
    golpes: ["Globo", "Volea"],
    objetivo: "Contraatacar en pareja con jugadas acordadas.",
    claves: [
      "Globo y avance en cuña: globo alto al centro, subir juntos en cuña e interceptar la bandeja rival de volea.",
      "Si el globo queda corto y suben apurados, llegan mal. Evitar el globo paralelo o muy angulado en esta jugada.",
      "Globo paralelo, rulo y achique: el smash rival sale cruzado y descendente; el compañero se para en la reja y lo intercepta de sobrepique, cruzado.",
      "Dos globos seguidos a contrapierna: el segundo rápido, cuando el rival vuelve a la red."
    ],
    progresion: [
      "Globo al centro y subida en cuña (vos rematás bandejas).",
      "Interceptar la bandeja con volea.",
      "Globo paralelo y achique del compañero.",
      "Dos globos seguidos al mismo rival."
    ],
    canasto: "10 jugadas de cuña: cuántas terminan con la pareja en la red. 8 = Dirección.",
    correcciones: [
      ["Suben antes de ver el globo", "Primero ver que el globo pasó al rival y recién ahí salir."],
      ["El compañero no achica", "Acordar la jugada antes del punto (regla de los 16 segundos)."]
    ],
    situacion: "Pareja contra vos en la red: jugadas de contraataque pactadas.",
    fisico: "Globo, cuña y volea: 4 series a máxima intensidad.",
    tactica: "Antes de cada punto la pareja elige la jugada en voz alta (16 segundos: 4 encontrarse, 4 hablar del punto, 4 planificar, 4 posicionarse).",
    competencia: "Partido: punto doble cuando ganan la red con una de las jugadas pactadas."
  },
  {
    id: "n4-resto-avanzado", nivel: 4, orden: 5, foco: "Táctica",
    titulo: "Devolución alta paralela, achique y pescar el sobrepique",
    golpes: ["Defensa", "Volea"],
    objetivo: "Neutralizar el saque rival y robar la red con jugadas de pareja.",
    claves: [
      "Devolución alta en paralelo al revés del que volea: su volea sale corta y angulada, y la pareja gana metros.",
      "La jugan los dos: uno ejecuta y el otro recibe. Se pacta el momento.",
      "Pescar el sobrepique: cuando el rival lleva atrás a tu compañero, hacé el «parabrisas» hacia su lado y volea paralela.",
      "No pescar nunca si tu compañero bandejea paralelo: abrís toda la cancha."
    ],
    progresion: [
      "Devolución alta paralela contra tu saque.",
      "La misma devolución con el compañero achicando.",
      "Movimiento de parabrisas sin bola.",
      "Pescar la defensa cruzada con volea paralela."
    ],
    canasto: "10 devoluciones altas paralelas que te obligan a volear de revés: 8 = Dirección.",
    correcciones: [
      ["Devolución paralela baja", "Más altura: que pase por encima de la pala del que está en la red."],
      ["Pesca sin leer", "Solo cuando el compañero bandejea cruzado."]
    ],
    situacion: "Juegos de saque: vos sacás y la pareja prueba la jugada.",
    fisico: "Resto, achique y volea: 4 series.",
    tactica: "Pareja: practicar el pacto antes del punto (quién ejecuta, quién recibe).",
    competencia: "Partido al resto: punto doble para la pareja que gana la red en las dos primeras bolas después del saque."
  },
  {
    id: "n4-presion", nivel: 4, orden: 6, foco: "Táctica",
    titulo: "Saque táctico y puntos bajo presión",
    golpes: ["Saque", "Táctica"],
    objetivo: "Ganar los puntos importantes tomando la iniciativa, sin esperar el error del rival.",
    claves: [
      "Saque al límite de la cintura, a un metro de la línea media, cerca de la zona verde.",
      "Primer saque con precisión y regularidad. Al centro asegura una devolución por abajo y una volea.",
      "En 30-30, 30-40 o punto de oro: no arriesgar el primer saque. Saque al cuerpo del rival, que está tenso.",
      "Bajo presión no hay que «cuidar la bola»: usar los tiros más letales con buena activación."
    ],
    progresion: [
      "Saques al centro, a la lateral y al cuerpo, a tu voz.",
      "Saque al cuerpo en situación de 30-40.",
      "Puntos que arrancan en 30-40 o punto de oro.",
      "Regla de los 16 segundos entre puntos."
    ],
    canasto: "10 saques al cuerpo: 8 = Dirección. 10 puntos de oro jugados: cuántos se ganan con iniciativa propia.",
    correcciones: [
      ["Saque arriba de la cintura", "Marcá la altura con la pala del compañero: es antirreglamentario."],
      ["Cuida la bola en el punto importante", "Premio doble al punto ganado con un tiro propio."]
    ],
    situacion: "Games que arrancan 30-40: el alumno saca y juega el punto.",
    fisico: "Final de cada ejercicio al máximo: 5 puntos seguidos a máxima intensidad.",
    tactica: "Pareja: rutina de 16 segundos y saque al cuerpo en los puntos clave.",
    competencia: "Tie-break donde todos los puntos son de oro. Gana el que llegue a 7."
  },
  {
    id: "n4-desgaste", nivel: 4, orden: 7, foco: "Táctica",
    titulo: "Desgaste: control todo por abajo y una arriba, una abajo",
    golpes: ["Defensa", "Táctica"],
    objetivo: "Desgastar al rival desde la defensa y sostener la intensidad todo el partido: piernas rápidas, brazos lentos.",
    claves: [
      "Control todo por abajo: obliga al rival a volear todo y a pegarse a la red. Ahí aparece el espacio para el globo.",
      "Una arriba y una abajo: mucho volumen de juego desde la defensa. Ser una pared que devuelve todo.",
      "Conocer tu velocidad de rally: la más rápida a la que jugás sin errores.",
      "Ojo con el «no alerta» después de ganar el primer set o quebrar: subir la activación."
    ],
    progresion: [
      "Peloteo todo por abajo a velocidad controlada.",
      "Achicar espacios desde la línea defensiva y buscar el globo cuando el rival se pega.",
      "Alternar una arriba y una abajo.",
      "Cortar el juego con un golpe sorpresa cuando todas las bolas vienen a uno."
    ],
    canasto: "Rally de control: récord de bolas seguidas sin error a tu velocidad de rally. Anotá el récord de cada clase.",
    correcciones: [
      ["Se apura y define mal", "Juego de porcentajes: pocos errores no forzados."],
      ["Baja la activación", "Split step en cada golpe del rival, aunque la bola no sea suya."]
    ],
    situacion: "Peloteo largo contra vos: el alumno gana solo si el punto dura más de 15 bolas.",
    fisico: "Rally de desgaste de 90 s y 30 s de pausa. 4 series.",
    tactica: "Pareja: todo por abajo y globo solo cuando el rival se pega a la red.",
    competencia: "Partido donde la defensa solo puede tirar 2 globos por punto y el ataque no puede definir antes de la quinta bola."
  }
];

// ---------- ¿Qué te cuesta más? (lo que pide el alumno) ----------
// Cada opción apunta a los temas del currículum que la trabajan, de menor a
// mayor nivel. La clase se arma con el tema de esa lista que corresponde al
// nivel del alumno (y que todavía no superó).
export const DIFICULTADES = [
  { id: "drive", label: "El drive (derecha)", temas: ["n1-drive", "n2-desplazamientos"] },
  { id: "reves", label: "El revés", temas: ["n1-reves", "n2-desplazamientos"] },
  { id: "volea", label: "La volea", temas: ["n1-volea-drive", "n1-volea-reves", "n2-red", "n3-voleas"] },
  { id: "moverme", label: "Moverme y llegar bien a la bola", temas: ["n2-desplazamientos"] },
  { id: "pared", label: "Salir de la pared", temas: ["n1-pared", "n2-pared", "n4-pared-agresiva"] },
  { id: "globo", label: "El globo", temas: ["n1-globo", "n3-globos", "n4-contraataque"] },
  { id: "saque", label: "El saque y el resto", temas: ["n1-saque-resto", "n2-saque-resto", "n4-presion"] },
  { id: "bandeja", label: "La bandeja", temas: ["n2-bandeja", "n3-smash"] },
  { id: "remate", label: "El remate / smash", temas: ["n3-smash", "n4-x3"] },
  { id: "vibora", label: "La víbora", temas: ["n4-vibora"] },
  { id: "defensa", label: "Defender (bolas a dos paredes, bolas rápidas)", temas: ["n2-defensa", "n3-dos-paredes", "n3-transicion"] },
  { id: "ubicacion", label: "Saber dónde pararme con mi compañero", temas: ["n2-centro", "n3-transicion", "n3-freeze"] },
  { id: "ritmo", label: "Cambiar el ritmo (chiquita, bajar la bola)", temas: ["n3-ritmo"] },
  { id: "cabeza", label: "Los puntos importantes / la cabeza", temas: ["n4-presion", "n4-desgaste"] }
];

// Cada cuántas clases conviene volver a preguntarle qué le cuesta
// (la primera vez, apenas arranca; después, a mitad de camino).
export const PREGUNTAR_CADA = 4;
