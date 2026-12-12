# Zero Day

Un arcade de persecuciones en 3D que hago en mis ratos libres. Vas en un coche por una ciudad cyberpunk y la policía robot te persigue hasta que te pillan. Cuanto más aguantas, más puntos.

**Jugar:** https://davidpomaresp.github.io/Zero-Day/

![Persecución](docs/persecucion.gif)

## Controles

- **Flechas / WASD**: conducir
- **Espacio**: derrapar
- **X**: disparar
- **Shift**: nitro
- **R**: reiniciar

En el móvil salen botones en pantalla (pon el móvil en horizontal).

Las estrellas van subiendo con el tiempo y cada vez llegan más patrullas, robots en patinete y en moto, controles con vallas y, al final, un helicóptero. Por la ciudad hay túneles para despistar a los drones y kits para reparar el coche.

## Arrancarlo

```bash
npm install
npm run dev
npm test
```

## Cómo está hecho

Está hecho con JavaScript, Vite y Three.js. Lo que más me gusta es que el juego en realidad se simula en 2D (`src/core`), sin depender de Three.js, y lo 3D (`src/game`) solo lo dibuja. Así pude pasar de un prototipo 2D a 3D sin tocar la lógica ni sus tests.

Las patrullas no buscan un camino cada una: hago una sola búsqueda en anchura desde tu posición y cada coche va "cuesta abajo" hacia ti. El mapa también está hecho en código (`tools/make-city.mjs`), así que cambiar una avenida es cambiar un número.

Los tests usan Vitest y Playwright, y los tipos se comprueban con JSDoc.
