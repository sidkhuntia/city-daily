// Builds Edinburgh route lines from cached OpenStreetMap data (ODbL).
// Inputs (Overpass API responses): cache/trams.json, cache/oldtown-ways.json
// Output: cache/routes.json
import { readFileSync, writeFileSync } from "node:fs";

const read = (f) => JSON.parse(readFileSync(new URL(`./cache/${f}`, import.meta.url), "utf8"));
const metres = (a, b) => {
  const k = Math.PI / 180;
  const x = (b[0] - a[0]) * k * Math.cos(((a[1] + b[1]) / 2) * k);
  const y = (b[1] - a[1]) * k;
  return Math.hypot(x, y) * 6371000;
};

// Douglas-Peucker, tolerance in metres.
function simplify(line, tol) {
  if (line.length < 3) return line;
  const [a, b] = [line[0], line.at(-1)];
  const k = Math.cos((a[1] * Math.PI) / 180);
  const P = (p) => [(p[0] - a[0]) * k * 111320, (p[1] - a[1]) * 111320];
  const [bx, by] = P(b);
  let max = 0;
  let index = 0;
  for (let i = 1; i < line.length - 1; i++) {
    const [px, py] = P(line[i]);
    const len = bx * bx + by * by;
    const t = len ? Math.max(0, Math.min(1, (px * bx + py * by) / len)) : 0;
    const d = Math.hypot(px - t * bx, py - t * by);
    if (d > max) [max, index] = [d, i];
  }
  if (max <= tol) return [a, b];
  return [...simplify(line.slice(0, index + 1), tol).slice(0, -1), ...simplify(line.slice(index), tol)];
}
const round = (line) => line.map((p) => [Number(p[0].toFixed(6)), Number(p[1].toFixed(6))]);

/* Tram: stitch the Airport -> Newhaven relation in member order. */
const trams = read("trams.json").elements;
const ways = new Map(trams.filter((e) => e.type === "way").map((w) => [w.id, w]));
const relation = trams.find((e) => e.type === "relation" && e.id === 4116776);
let tram = [];
for (const m of relation.members) {
  if (m.type !== "way" || m.role !== "") continue;
  let line = ways.get(m.ref).geometry.map((p) => [p.lon, p.lat]);
  if (tram.length === 0) {
    tram = line;
    continue;
  }
  const end = tram.at(-1);
  if (metres(end, line.at(-1)) < metres(end, line[0])) line = line.reverse();
  // The first way may be stored back to front.
  if (metres(tram[0], line[0]) < metres(end, line[0])) tram.reverse();
  tram = tram.concat(line.slice(metres(tram.at(-1), line[0]) < 1 ? 1 : 0));
}
const gaps = tram.slice(1).map((p, i) => metres(tram[i], p)).filter((d) => d > 250);
const stop = (id) => trams.find((e) => e.type === "node" && e.id === id);
const nearest = (id) => {
  const s = stop(id);
  return tram.reduce((best, p, i) => (metres(p, [s.lon, s.lat]) < metres(tram[best], [s.lon, s.lat]) ? i : best), 0);
};
const westEnd = nearest(2892442824);
const picardy = nearest(8071098687);

/* Procession: shortest path through the streets drawn on the official 2026 route map. */
const streets = read("oldtown-ways.json").elements;
const listed = ["Middle Meadow Walk", "Forrest Road", "George IV Bridge", "Lawnmarket", "Castlehill", "Johnston Terrace", "Castle Terrace"];
const graph = new Map();
const points = new Map();
const link = (a, b, w) => (graph.get(a) ?? graph.set(a, []).get(a)).push([b, w]);
for (const w of streets) {
  const penalty = listed.includes(w.tags.name) ? 1 : 8;
  w.geometry.forEach((p, i) => {
    const id = `${p.lon},${p.lat}`;
    points.set(id, [p.lon, p.lat]);
    if (!i) return;
    const q = w.geometry[i - 1];
    const prev = `${q.lon},${q.lat}`;
    const d = metres([q.lon, q.lat], [p.lon, p.lat]) * penalty;
    link(id, prev, d);
    link(prev, id, d);
  });
}
const nodesOf = (name) =>
  streets.filter((w) => w.tags.name === name).flatMap((w) => w.geometry.map((p) => `${p.lon},${p.lat}`));
const closest = (name, target) =>
  nodesOf(name).reduce((a, b) => (metres(points.get(a), target) <= metres(points.get(b), target) ? a : b));
const waypoints = [
  closest("Middle Meadow Walk", [-3.1925, 55.9405]), // south end, The Meadows
  closest("Middle Meadow Walk", [-3.1915, 55.9446]), // north end, Lauriston Place
  closest("George IV Bridge", [-3.1925, 55.9496]), // Lawnmarket junction
  closest("Johnston Terrace", [-3.1955, 55.9489]), // top of Johnston Terrace
  closest("Castle Terrace", [-3.2008, 55.9473]), // foot of Johnston Terrace
  closest("Castle Terrace", [-3.2035, 55.9482]), // finish, beneath the castle
];
function path(from, to) {
  const dist = new Map([[from, 0]]);
  const prev = new Map();
  const queue = new Set([from]);
  while (queue.size) {
    let u;
    for (const q of queue) if (u === undefined || dist.get(q) < dist.get(u)) u = q;
    queue.delete(u);
    if (u === to) break;
    for (const [v, w] of graph.get(u) ?? []) {
      const d = dist.get(u) + w;
      if (d < (dist.get(v) ?? Infinity)) {
        dist.set(v, d);
        prev.set(v, u);
        queue.add(v);
      }
    }
  }
  const out = [to];
  while (out[0] !== from) {
    if (!prev.has(out[0])) throw new Error(`no path ${from} -> ${to}`);
    out.unshift(prev.get(out[0]));
  }
  return out.map((id) => points.get(id));
}
const procession = waypoints.slice(1).flatMap((to, i) => path(waypoints[i], to).slice(i ? 1 : 0));

const length = (l) => Math.round(l.slice(1).reduce((s, p, i) => s + metres(l[i], p), 0));
const out = {
  tramOperatingWest: round(simplify(tram.slice(0, westEnd + 1), 5)),
  tramNotServed: round(simplify(tram.slice(westEnd, picardy + 1), 4)),
  tramOperatingNorth: round(simplify(tram.slice(picardy), 5)),
  // Drop a short spur into the Lindsay Place junction that the path search picks up.
  procession: round(simplify(procession, 4)).filter((p) => !(p[0] === -3.19065 && p[1] === 55.946458)),
};
writeFileSync(new URL("./cache/routes.json", import.meta.url), JSON.stringify(out));
console.log("tram gaps > 250 m:", gaps);
for (const [k, v] of Object.entries(out)) console.log(k, v.length, "points,", length(v), "m", JSON.stringify(v[0]), "->", JSON.stringify(v.at(-1)));
