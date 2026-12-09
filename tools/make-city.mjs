// Generates src/data/zones/neon-delta.json: a big open city laid out in code.
// node tools/make-city.mjs > src/data/zones/neon-delta.json
//
// Ground kinds (layer "ground"): the car drives on everything except buildings and water.
const ROAD = 0, BUILDING = 1, SIDEWALK = 2, GRASS = 3, WATER = 4, YARD = 5, PLAZA = 6, HOUSE = 7, SHED = 8, MIDRISE = 9, CONTAINER = 10;
const SOLID = new Set([BUILDING, WATER, HOUSE, SHED, MIDRISE, CONTAINER]);
const W = 140, H = 96, T = 32;
// Four districts west of the port: downtown (north), the old quarter and the central plaza
// (middle), the park and the lake (south). The port fills x 90..121 and the sea the rest.
const CITY_W = 92, SEA_X = 122;
const g = new Array(W * H).fill(ROAD);
const set = (x0, y0, x1, y1, v) => {
  for (let y = Math.max(0, y0); y <= Math.min(H - 1, y1); y++) for (let x = Math.max(0, x0); x <= Math.min(W - 1, x1); x++) g[y * W + x] = v;
};
const get = (x, y) => g[y * W + x];

// Deterministic random so the map only changes when this file does.
let seed = 20261206;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const between = (a, b) => a + Math.floor(rnd() * (b - a + 1));

// Outer wall of buildings; beyond it the renderer draws the far skyline.
set(0, 0, W - 1, H - 1, BUILDING);
// Ring road, 4 tiles wide (it used to be 6 and felt empty), and two 6-tile avenues each way.
set(4, 4, W - 5, H - 5, ROAD);
const avenuesX = [[44, 49], [84, 89]];
const avenuesY = [[36, 41], [62, 67]];
const colsD = [[8, 43], [50, 83]];
const rowsD = [[8, 35], [42, 61], [68, H - 9]];

/** @type {{ x0: number, y0: number, x1: number, y1: number, style: string }[]} */
const lots = [];

/** A lot: 1 tile of sidewalk all round, then a building, or a house with a yard. */
function lot(x0, y0, x1, y1, style) {
  lots.push({ x0, y0, x1, y1, style });
  set(x0, y0, x1, y1, SIDEWALK);
  const ix0 = x0 + 1, iy0 = y0 + 1, ix1 = x1 - 1, iy1 = y1 - 1;
  if (ix1 < ix0 || iy1 < iy0) return;
  if (style === 'house') {
    set(ix0, iy0, ix1, iy1, YARD);
    // House in the middle of its yard, leaving yard on at least two sides.
    const w = Math.max(1, Math.min(4, ix1 - ix0)), h = Math.max(1, Math.min(4, iy1 - iy0));
    const hx = between(ix0, Math.max(ix0, ix1 - w + 1)), hy = between(iy0, Math.max(iy0, iy1 - h + 1));
    set(hx, hy, hx + w - 1, hy + h - 1, HOUSE);
  } else {
    set(ix0, iy0, ix1, iy1, style === 'shed' ? SHED : style === 'block' ? MIDRISE : BUILDING);
  }
}

/**
 * Splits a district with streets until lots are small enough. Some splits are
 * one-tile alleys: tight shortcuts that patrol cars hate.
 */
function split(x0, y0, x1, y1, maxLot, style, depth = 0) {
  const w = x1 - x0 + 1, h = y1 - y0 + 1;
  const minLot = Math.max(4, Math.floor(maxLot / 2));
  const vertical = w > h ? true : h > w ? false : rnd() < 0.5;
  const span = vertical ? w : h;
  const alley = style !== 'house' && rnd() < 0.35;
  const street = alley ? 1 : style === 'house' ? 2 : 3;
  if ((w <= maxLot && h <= maxLot) || span < minLot * 2 + street) return lot(x0, y0, x1, y1, style);
  const at = minLot + Math.floor(rnd() * (span - street - minLot * 2 + 1));
  if (vertical) {
    split(x0, y0, x0 + at - 1, y1, maxLot, style, depth + 1);
    set(x0 + at, y0, x0 + at + street - 1, y1, alley ? SIDEWALK : ROAD);
    split(x0 + at + street, y0, x1, y1, maxLot, style, depth + 1);
  } else {
    split(x0, y0, x1, y0 + at - 1, maxLot, style, depth + 1);
    set(x0, y0 + at, x1, y0 + at + street - 1, alley ? SIDEWALK : ROAD);
    split(x0, y0 + at + street, x1, y1, maxLot, style, depth + 1);
  }
}

const [A, B] = colsD;
const [r1, r2, r3] = rowsD;
// Row 1: downtown towers.
split(A[0], r1[0], A[1], r1[1], 11, 'tower');
split(B[0], r1[0], B[1], r1[1], 12, 'tower');
// Row 2: the old quarter (small blocks) and the central plaza.
split(A[0], r2[0], A[1], r2[1], 12, 'block');
set(B[0], r2[0], B[1], r2[1], PLAZA);
set(B[0] + 13, r2[0] + 7, B[0] + 20, r2[0] + 12, BUILDING); // monument / station in the middle
lot(B[0] + 1, r2[0] + 1, B[0] + 7, r2[0] + 6, 'tower');
lot(B[1] - 7, r2[1] - 6, B[1] - 1, r2[1] - 1, 'tower');
// Row 3: the lake and the park, one green district along the south.
set(A[0], r3[0], A[1], r3[1], GRASS);
set(A[0] + 2, r3[0] + 2, A[1] - 2, r3[1] - 2, WATER);      // lake
set(A[0], r3[0] + 8, A[1], r3[0] + 10, ROAD);              // bridge across it (road over water)
set(B[0], r3[0], B[1], r3[1], GRASS);
set(B[0], r3[0] + 8, B[1], r3[0] + 9, SIDEWALK);           // park paths
set(B[0] + 16, r3[0], B[0] + 17, r3[1], SIDEWALK);
set(B[0] + 22, r3[0] + 12, B[0] + 30, r3[1] - 2, WATER);   // pond
const bridge = { x0: A[0] + 2, y0: r3[0] + 8, x1: A[1] - 2, y1: r3[0] + 10 };

// Wider throat where avenues meet the ring, so the map reads as open, not a box.
for (const [x0, x1] of avenuesX) set(x0, 4, x1, H - 5, ROAD);
for (const [y0, y1] of avenuesY) set(4, y0, SEA_X - 1, y1, ROAD);

// Shops on the ground floor of buildings that face a road. The side facing the
// widest road wins, so restaurants line the avenues.
const roadRun = (x, y, dx, dy) => {
  let n = 0;
  while (x >= 0 && y >= 0 && x < W && y < H && get(x, y) === ROAD) { n++; x += dx; y += dy; }
  return n;
};
const facing = (l) => {
  const mx = Math.floor((l.x0 + l.x1) / 2), my = Math.floor((l.y0 + l.y1) / 2);
  const sides = [
    ['north', roadRun(mx, l.y0 - 1, 0, -1)],
    ['south', roadRun(mx, l.y1 + 1, 0, 1)],
    ['west', roadRun(l.x0 - 1, my, -1, 0)],
    ['east', roadRun(l.x1 + 1, my, 1, 0)],
  ].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  return sides[0]?.[0];
};
const shopKinds = ['club', 'ramen', 'italian', 'bar', 'ramen', 'bar', 'italian', 'bar', 'ramen', 'bar', 'noodle', 'arcade'];
const candidates = lots
  .filter((l) => (l.style === 'block' || l.style === 'tower') && l.x1 - l.x0 >= 4 && l.y1 - l.y0 >= 4 && facing(l))
  .map((l) => ({ l, k: rnd() }))
  .sort((a, b) => a.k - b.k)
  .map(({ l }) => l);
// The club wants a big lot with room for the queue outside.
candidates.sort((a, b) => (shopKinds[0] === 'club' ? (b.x1 - b.x0) * (b.y1 - b.y0) - (a.x1 - a.x0) * (a.y1 - a.y0) : 0));
const club = candidates.shift();
const rest = candidates.filter((_, i) => i % 2 === 0);
const shops = [club, ...rest].slice(0, shopKinds.length).map((l, i) => ({ kind: shopKinds[i], l, side: facing(l) }));

// Landmarks: places you can recognise and steer by. Each takes a whole lot.
// Some keep a building on all of it; others open up a forecourt you can drive across.
const used = new Set(shops.map((sh) => sh.l));
const free = lots.filter((l) => !used.has(l) && l.style !== 'house' && l.x1 - l.x0 >= 6 && l.y1 - l.y0 >= 6 && facing(l));
const area = (l) => (l.x1 - l.x0 + 1) * (l.y1 - l.y0 + 1);
const near = (l, px, py) => Math.hypot((l.x0 + l.x1) / 2 - px, (l.y0 + l.y1) / 2 - py);
/** Takes the free lot closest to (px, py), so each landmark lands in its own part of town. */
const take = (px, py) => {
  free.sort((a, b) => near(a, px, py) - near(b, px, py));
  return free.shift();
};
const landmarkPlan = [
  ['hospital', 24, 50], ['police', 66, 20], ['hotel', 30, 14], ['cinema', 70, 30],
  ['market', 36, 58], ['gym', 12, 44], ['temple', 30, 26], ['station', 76, 10],
];
const landmarks = landmarkPlan.map(([kind, px, py]) => ({ kind, l: take(px, py) })).filter((m) => m.l);
for (const m of landmarks) {
  const { l } = m;
  m.side = facing(l);
  const ix0 = l.x0 + 1, iy0 = l.y0 + 1, ix1 = l.x1 - 1, iy1 = l.y1 - 1;
  // "Back" = the half away from the street the landmark faces.
  const back = (share) => {
    const w = ix1 - ix0 + 1, h = iy1 - iy0 + 1;
    if (m.side === 'north') return [ix0, iy1 - Math.ceil(h * share) + 1, ix1, iy1];
    if (m.side === 'south') return [ix0, iy0, ix1, iy0 + Math.ceil(h * share) - 1];
    if (m.side === 'west') return [ix1 - Math.ceil(w * share) + 1, iy0, ix1, iy1];
    return [ix0, iy0, ix0 + Math.ceil(w * share) - 1, iy1];
  };
  if (m.kind === 'market' || m.kind === 'station' || m.kind === 'temple') {
    set(ix0, iy0, ix1, iy1, PLAZA);
    if (m.kind === 'market') set(...back(0.5), BUILDING);
    else if (m.kind === 'station') set(...back(0.25), BUILDING);
    else {
      const cx = Math.floor((ix0 + ix1) / 2), cy = Math.floor((iy0 + iy1) / 2);
      set(cx - 1, cy - 1, cx + 1, cy + 1, BUILDING);
    }
  } else {
    set(ix0, iy0, ix1, iy1, BUILDING);
  }
}
process.stderr.write(landmarks.map((m) => `${m.kind} ${m.l.x0},${m.l.y0}-${m.l.x1},${m.l.y1} ${m.side}`).join('\n') + '\n');

// The port, east of the old ring road (now an avenue): warehouses at the north end,
// a container yard with long rows you can weave through, a quay with cranes, piers and the sea.
// Laid out by hand with fixed numbers, after everything else, so the old city stays exactly as it was.
const P0 = CITY_W - 2, P1 = SEA_X - 1; // 126..157
set(P0, 8, P0 + 23, 20, SHED);               // two big warehouses
set(P0 + 2, 10, P0 + 10, 18, SHED);
set(P0 + 11, 10, P0 + 11, 18, ROAD);
set(P0, 8, P0 + 23, 9, SIDEWALK);
// Container yard: rows two tiles deep and eight long, lanes three wide in between.
for (const [y0, y1] of [[24, 33], [44, 59], [70, 87]]) {
  for (let y = y0; y + 1 <= y1; y += 4) {
    for (let x = P0 + 1; x + 7 <= P0 + 23; x += 11) {
      // A gap here and there, so the yard has shortcuts.
      if (((x * 7 + y * 3) % 5) === 0) continue;
      set(x, y, x + 7, y + 1, CONTAINER);
    }
  }
}
set(P0 + 24, 4, P1, H - 5, PLAZA);           // the quay: open concrete where the cranes stand
set(SEA_X, 0, W - 1, H - 1, WATER);          // the sea, to the edge of the map
for (const y of [16, 46, 76]) set(SEA_X, y, SEA_X + 12, y + 2, PLAZA); // piers
// Tidy the corners where the old outer wall met the new ground.
set(P0, 0, SEA_X - 1, 3, BUILDING);
set(P0, H - 4, SEA_X - 1, H - 1, BUILDING);
const cranes = [12, 26, 40, 54, 68, 82].map((y) => ({ x: P0 + 28, y }));
const ships = [{ x: SEA_X + 3, y: 22, len: 14 }, { x: SEA_X + 3, y: 52, len: 18 }, { x: SEA_X + 4, y: 82, len: 10 }];

// Highway exit: the east avenue runs on through the north wall, up a ramp and out of town.
const exit = { x0: avenuesX[1][0], y0: 0, x1: avenuesX[1][1], y1: 3 };
set(exit.x0, exit.y0, exit.x1, exit.y1, ROAD);

const walls = g.map((k) => (SOLID.has(k) ? 1 : 0));
const ctr = (t) => t * T + T / 2;
const poly = (pts) => pts.map(([x, y]) => ({ x: (x - pts[0][0]) * T, y: (y - pts[0][1]) * T }));
const obj = (id, name, type, x, y, extra = {}) => ({ id, name, type, x, y, width: 0, height: 0, rotation: 0, visible: true, ...extra });
// Tunnels: the west avenue dives under downtown, and the east cross avenue runs
// under the industrial blocks. Drones lose you inside; police cars don't.
const tunnels = [
  { x0: avenuesX[0][0], y0: 18, x1: avenuesX[0][1], y1: 31 },
  { x0: 54, y0: avenuesY[0][0], x1: 78, y1: avenuesY[0][1] },
  { x0: exit.x0, y0: 0, x1: exit.x1, y1: 5 },   // the mouth of the highway
];

// Drones patrol the avenues and the ring, where their routes never cross a building.
const drones = [
  [[46, 5], [46, 64], [86, 64], [86, 5]],
  [[5, 38], [86, 38]],
  [[5, 5], [5, 90], [86, 90], [86, 5]],
  [[58, 44], [58, 90]],
];
const map = {
  type: 'map', version: '1.10', tiledversion: '1.11.0', orientation: 'orthogonal', renderorder: 'right-down',
  width: W, height: H, tilewidth: T, tileheight: T, infinite: false, nextlayerid: 4, nextobjectid: 100,
  properties: [
    { name: 'title', type: 'string', value: 'Neon Delta' },
    { name: 'bridge', type: 'string', value: [bridge.x0, bridge.y0, bridge.x1, bridge.y1].join(',') },
    { name: 'cranes', type: 'string', value: cranes.map((c) => `${c.x},${c.y}`).join(';') },
    { name: 'ships', type: 'string', value: ships.map((c) => `${c.x},${c.y},${c.len}`).join(';') },
    { name: 'exit', type: 'string', value: [exit.x0, exit.y0, exit.x1, exit.y1].join(',') },
    { name: 'tunnels', type: 'string', value: tunnels.map((r) => [r.x0, r.y0, r.x1, r.y1].join(',')).join(';') },
  ],
  layers: [
    { id: 1, name: 'walls', type: 'tilelayer', width: W, height: H, x: 0, y: 0, opacity: 1, visible: true, data: walls },
    { id: 2, name: 'ground', type: 'tilelayer', width: W, height: H, x: 0, y: 0, opacity: 1, visible: true, data: g },
    { id: 3, name: 'entities', type: 'objectgroup', draworder: 'topdown', x: 0, y: 0, opacity: 1, visible: true, objects: [
      obj(1, 'garage', 'spawn', ctr(10), ctr(5), { point: true, properties: [{ name: 'angle', type: 'float', value: 0 }] }),
      obj(2, 'node', 'node', ctr(66), ctr(39), { point: true }),
      ...landmarks.map((m, i) => obj(60 + i, m.kind, 'landmark', m.l.x0 * T, m.l.y0 * T, {
        width: (m.l.x1 - m.l.x0 + 1) * T, height: (m.l.y1 - m.l.y0 + 1) * T,
        properties: [{ name: 'facing', type: 'string', value: m.side }],
      })),
      ...shops.map((sh, i) => obj(10 + drones.length + i, sh.kind, 'shop', sh.l.x0 * T, sh.l.y0 * T, {
        width: (sh.l.x1 - sh.l.x0 + 1) * T, height: (sh.l.y1 - sh.l.y0 + 1) * T,
        properties: [{ name: 'facing', type: 'string', value: sh.side }],
      })),
      ...drones.map((d, i) => obj(3 + i, `drone-${i + 1}`, 'drone', ctr(d[0][0]), ctr(d[0][1]), d.length > 2 && i !== 1 && i !== 3 ? { polygon: poly(d) } : { polyline: poly(d) })),
    ] },
  ],
  tilesets: [{ firstgid: 1, name: 'walls', tilewidth: T, tileheight: T, tilecount: 1, columns: 1, margin: 0, spacing: 0, image: 'walls.png', imagewidth: 32, imageheight: 32 }],
};
const rows = (data) => '[\n' + Array.from({ length: H }, (_, y) => '  ' + data.slice(y * W, y * W + W).join(',')).join(',\n') + '\n ]';
let n = 0;
const json = JSON.stringify(map, null, 1).replace(/"data": \[[\s\S]*?\]/g, () => '"data": ' + rows(n++ === 0 ? walls : g));
process.stdout.write(json + '\n');
process.stderr.write(shops.map((sh) => `${sh.kind} ${sh.l.x0},${sh.l.y0}-${sh.l.x1},${sh.l.y1} ${sh.side}`).join('\n') + '\n');
const ch = ['.', '#', ':', '"', '~', ',', '+', 'h', 's', 'm', 'c'];
for (let y = 0; y < H; y++) process.stderr.write(g.slice(y * W, y * W + W).map((v) => ch[v]).join('') + '\n');
