# Zero Day

Un arcade de persecuciones en 3D en una ciudad futurista controlada por una IA, AXIOM. Conduces un coche que también dispara, y la policía robot de AXIOM va a por ti cada vez con más fuerza.

El modo de juego es una huida sin fin: aguantas todo lo que puedas mientras suben las estrellas de busca y captura y llegan más patrullas, cada vez más rápidas.

La ciudad, Neon Delta, tiene una circunvalación, avenidas de seis carriles, un centro de rascacielos, un barrio viejo de bloques llenos de carteles y murales, una plaza, y al sur un parque junto a un lago con puente. Al este está el puerto, con naves, un patio de contenedores por el que se puede zigzaguear, grúas en el muelle y barcos amarrados. Por encima de las avenidas pasa un tren elevado. Al norte, siguiendo los carteles verdes de la avenida del este, sales de la ciudad por la Autopista 26. Por las calles hay un ramen, un italiano, varios bares y una discoteca con cola de robots en la puerta, y sitios para orientarse: el hospital, la comisaría central de AXIOM, un hotel, un cine, un súper, un gimnasio, un templo y una electrolinera.

![Persecución](docs/persecucion.gif)

## Cómo se juega

- **Flechas / WASD**: acelerar, frenar, girar
- **Espacio**: freno de mano (derrapa)
- **X**: disparo de energía
- **R**: reiniciar

Los puntos suben cada segundo que sigues libre, y más rápido cuantas más estrellas tienes. Las estrellas suben solas con el tiempo y también cuando te defiendes: cada patrulla que destrozas da muchos puntos pero trae más policía. Con cada estrella hay más coches a la vez y van más rápido; con cinco van casi tan rápido como tú.

Las patrullas te embisten y cada golpe quita chasis. Con una estrella aparecen robots policía en patinete eléctrico que te siguen; con dos montan controles a pie delante de ti y te disparan, y con tres llegan en motos que casi te igualan en velocidad. Con cuatro llega un helicóptero que te persigue y de vez en cuando te busca con un foco pequeño: mientras te ilumina, las patrullas van más rápido. Nada en pantalla parpadea más de unas tres veces por segundo; las luces se encienden y se apagan suavemente. En los túneles te pierde, y se puede derribar a tiros. Tres disparos dejan una fuera de juego, y si la embistes tú de frente y a fondo también. Por encima vuelan drones que te persiguen y te dan descargas si se te pegan. La partida acaba si te quedas sin chasis o si te paras con dos patrullas encima unos segundos. El récord se guarda en el navegador.

Puedes salirte de la carretera: las farolas, las vallas de los jardines, los bancos y las papeleras salen volando y apenas te frenan. Dos tramos de avenida van cubiertos, como túneles: dentro los drones te pierden de vista y las estrellas dejan de subir, pero los coches patrulla te siguen igual. La ciudad tiene ciclo de día y noche, aunque casi siempre es de noche.

### La autopista

Si sales por el norte cambias de mundo: unos 35 segundos a fondo por una autopista entre bosques de abetos, con cielo gris, llovizna y música tranquila. El trazado está colocado a mano: sales de las últimas naves de la ciudad, bajas por curvas enlazadas a una garganta con un río y una cascada, cruzas un puente de celosía, subes entre paredes de basalto y entras en un túnel bajo la montaña, con un volcán nevado al fondo casi todo el camino. Hay tráfico que cambia de carril poniendo el intermitente, camiones de troncos y coches en sentido contrario.

Si tenías estrellas, te siguen patrullas y motos. Son un poco más rápidas que tú, así que la forma de quitártelas de encima es meterte entre el tráfico: no siempre lo esquivan. Al final del túnel está la próxima ciudad, que todavía no existe, así que de momento vuelves a Neon Delta sin estrellas.

Repartidos por las aceras hay kits de reparación: una cruz verde con un haz de luz que se ve desde lejos. Si vas tocado y pasas por encima, recuperas chasis; el kit tarda un rato en volver a aparecer.

## Arrancarlo

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # tests de la lógica (Vitest)
npm run typecheck  # JSDoc + checkJs
npm run e2e        # test de humo en navegador (Playwright)
```

## Cómo está hecho

Lo que más me gusta de la arquitectura es que el juego se simula en 2D aunque se vea en 3D. Todas las reglas viven en `src/core`, en JavaScript sin dependencias: el coche, los drones y los disparos se mueven sobre el plano del suelo. [Three.js](https://threejs.org/) (`src/game`) solo coloca ese plano en una ciudad 3D, pone la cámara, la luz y el sonido. Gracias a eso pude pasar de un prototipo 2D a 3D sin tocar una línea de la lógica ni de sus tests.

- [`src/core/car.js`](src/core/car.js): física arcade del coche. Separo la velocidad en una parte hacia delante (motor, frenos) y otra lateral (agarre). Con poco agarre, derrapa.
- [`src/core/grid.js`](src/core/grid.js): una rejilla que sirve para las colisiones, para la línea de visión de los drones y para que la cámara no atraviese edificios.
- [`src/core/escape.js`](src/core/escape.js): las reglas de la huida: oleadas, daño, choques entre coches, puntuación y fin de partida. Usa una semilla, así que la misma semilla juega exactamente la misma partida (muy útil para los tests).
- [`src/core/cop.js`](src/core/cop.js) y [`src/core/flow.js`](src/core/flow.js): la IA de las patrullas. En vez de buscar un camino para cada coche, hago una sola búsqueda en anchura desde tu posición y guardo la distancia de cada casilla de calle hasta ti. Cada patrulla solo tiene que ir "cuesta abajo" en ese mapa, y lo recalculo solo cuando cambias de casilla. Si te ve, deja el mapa y apunta a donde vas a estar.
- [`src/core/drone.js`](src/core/drone.js): máquina de estados de los drones (patrulla, sospecha, persecución, derribado).
- [`src/core/alert.js`](src/core/alert.js): el nivel de busca y captura.
- [`src/core/props.js`](src/core/props.js): el mobiliario urbano que se rompe. Lo guardo repartido por casillas, así cada coche solo mira los objetos de su casilla y las de al lado, no los 500 del mapa.
- [`src/core/troopers.js`](src/core/troopers.js) y [`src/core/heli.js`](src/core/heli.js): la policía a pie, en patinete y en moto, y el helicóptero. Los controles se colocan en el mapa de distancias que ya usan las patrullas, en casillas que quedan delante de ti según hacia dónde vas; los que van montados siguen ese mismo mapa y luego se te ponen al lado.
- [`src/game/troopers3d.js`](src/game/troopers3d.js): los robots policía son esqueletos sencillos (cadera, rodillas, hombros, cabeza), así que caminan, respiran, levantan el arma y se inclinan en las curvas.
- [`src/core/highway.js`](src/core/highway.js): la autopista no usa la rejilla. Es una curva (Catmull-Rom) por puntos que coloqué a mano, y todo lo que va por ella se describe con dos números: cuánto ha avanzado y a qué distancia está del centro. Así el tráfico, los carriles y los quitamiedos son sumas y restas. Tu coche sigue usando la misma física de siempre.
- [`src/game/highwayView.js`](src/game/highwayView.js) y [`src/game/music.js`](src/game/music.js): el paisaje sale de la propia curva (el terreno se aplana donde pasa la carretera y se hunde donde pasa el río), y la música es una guitarra sintetizada con Karplus-Strong, sin archivos de audio.
- [`src/core/pickups.js`](src/core/pickups.js): los kits de reparación. Hay uno como mucho por cada trozo de 12×12 casillas, siempre en el mismo sitio, para que acabes aprendiéndote dónde están.
- [`src/core/daylight.js`](src/core/daylight.js): la hora del día como una función pura del tiempo. El render solo la traduce a cielo, niebla, luces y cuánto brillan las ventanas.
- [`tools/make-city.mjs`](tools/make-city.mjs): el mapa está hecho a mano, pero en código: coloco las avenidas y los distritos y el script reparte las parcelas, los callejones y las tiendas. Siempre sale la misma ciudad. Lo prefiero a dibujarlo casilla a casilla en Tiled porque cambiar el ancho de una avenida es cambiar un número.
- Los edificios se dibujan fusionados en unas pocas mallas, una por tipo de fachada. Una ciudad cuatro veces más grande cuesta casi lo mismo de dibujar.
- [`src/core/zone.js`](src/core/zone.js): carga los mapas de [Tiled](https://www.mapeditor.org/) y los valida. Si un mapa tiene zonas inaccesibles o una ruta de dron que atraviesa un edificio, fallan los tests en vez de fallar el juego.
- [`src/game/chaseCamera.js`](src/game/chaseCamera.js): cámara de persecución que se aleja y abre el ángulo con la velocidad.
- La simulación avanza con paso fijo (`src/core/clock.js`), así que va igual a 30 o a 144 Hz.
