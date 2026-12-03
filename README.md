# Zero Day

Un arcade de persecuciones en 3D en una ciudad futurista controlada por una IA, AXIOM. Conduces un coche que también dispara, y la policía robot de AXIOM va a por ti cada vez con más fuerza.

Ahora mismo es un prototipo: una zona de la ciudad, drones policía que patrullan, te ven, te persiguen y se pueden derribar, y un objetivo de ir a un nodo y volver. El modo de huida sin fin con puntuación es lo siguiente que voy a hacer.

![Persecución](docs/persecucion.gif)

## Cómo se juega

- **Flechas / WASD**: acelerar, frenar, girar
- **Espacio**: freno de mano (derrapa)
- **X**: disparo de energía
- **R**: reiniciar

Los drones patrullan con un cono de visión. Si te ven un rato se les llena el indicador y empiezan a perseguirte. Puedes dispararles: tres impactos dejan a uno fuera de juego unos segundos. Pero hace ruido. Cada alarma y cada dron derribado suben la alerta de AXIOM (de 0 a 5), y con más alerta los drones ven más lejos y vuelan más rápido. A tope te alcanzan aunque vayas a fondo.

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
- [`src/core/drone.js`](src/core/drone.js): máquina de estados de la policía (patrulla, sospecha, persecución, derribado).
- [`src/core/alert.js`](src/core/alert.js): la alerta global que endurece a la policía.
- [`src/core/zone.js`](src/core/zone.js): carga los mapas de [Tiled](https://www.mapeditor.org/) y los valida. Si un mapa tiene el objetivo inaccesible o una ruta de dron que atraviesa un edificio, fallan los tests en vez de fallar el juego.
- [`src/game/chaseCamera.js`](src/game/chaseCamera.js): cámara de persecución que se aleja y abre el ángulo con la velocidad.
- La simulación avanza con paso fijo (`src/core/clock.js`), así que va igual a 30 o a 144 Hz.
