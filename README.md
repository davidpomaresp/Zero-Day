# Zero Day

Un juego de conducción top-down en una ciudad que controla una IA. Te cuelas con tu coche, llegas a un nodo de la red, lo hackeas y vuelves al garaje con los datos sin llevarte a la policía detrás.

Ahora mismo es un prototipo: una sola zona de calles, dos drones de policía y el bucle mínimo de ir al nodo y volver. Lo voy ampliando por hitos.

![Persecución](docs/persecucion.gif)

## Cómo se juega

- **Flechas / WASD**: acelerar, frenar, girar
- **Espacio**: freno de mano (derrapa)
- **R**: reiniciar

Los drones patrullan con un cono de visión. Si te ven un rato se les llena el indicador y empiezan a perseguirte. Son más lentos que tu coche a tope, así que te escapas conduciendo bien y rompiendo la línea de visión con los edificios. Si te pillan, vuelves al garaje y pierdes lo que llevabas. Tampoco puedes entregar los datos con la policía encima.

## Arrancarlo

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # tests de la lógica (Vitest)
npm run typecheck  # JSDoc + checkJs
npm run e2e        # test de humo en navegador (Playwright)
```

## Cómo está hecho

He separado las reglas del juego del motor. Todo lo que decide qué pasa vive en `src/core` y es JavaScript sin Phaser, así que se prueba sin abrir el navegador. Phaser (`src/game`) solo dibuja y lee el teclado.

- [`src/core/car.js`](src/core/car.js): física arcade del coche. Separo la velocidad en una parte hacia delante (motor, frenos) y otra lateral (agarre). Con poco agarre, derrapa.
- [`src/core/grid.js`](src/core/grid.js): una rejilla que sirve a la vez para las colisiones y para la línea de visión de los drones. Una sola fuente de verdad.
- [`src/core/drone.js`](src/core/drone.js): máquina de estados de la policía (patrulla, sospecha, persecución).
- [`src/core/zone.js`](src/core/zone.js): carga los mapas de [Tiled](https://www.mapeditor.org/) y los valida. Si un mapa tiene el nodo inaccesible o una ruta de dron que atraviesa un edificio, fallan los tests en vez de fallar el juego.
- La simulación avanza con paso fijo (`src/core/clock.js`), así que va igual a 30 o a 144 Hz.
