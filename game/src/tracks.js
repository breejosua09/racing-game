// tracks.js — the five circuits of Velocity Drift.
// Each track is a closed loop of control points smoothed with Catmull-Rom
// into a dense centreline. The centreline is the single source of truth
// for rendering, AI racing lines, wall checks and lap detection.
const TRACK_DEFS = [
  {
    id: 'ember-oval',
    name: 'Ember Oval',
    tagline: 'Flat-out speedway with a late kink',
    width: 120,
    laps: 3,
    difficulty: 1,
    control: [
      [480, 420], [900, 290], [1500, 270], [2000, 360], [2260, 620],
      [2160, 1020], [1800, 1320], [1200, 1360], [600, 1260], [340, 900], [370, 600],
    ],
  },
  {
    id: 'serpent-pass',
    name: 'Serpent Pass',
    tagline: 'Flowing S-curves that reward rhythm',
    width: 110,
    laps: 3,
    difficulty: 2,
    control: [
      [420, 520], [820, 360], [1320, 460], [1620, 310], [2020, 460],
      [2260, 760], [2000, 1120], [1500, 1260], [1200, 1010], [900, 1260],
      [500, 1160], [310, 820],
    ],
  },
  {
    id: 'hairpin-ridge',
    name: 'Hairpin Ridge',
    tagline: 'Brake late, turn tight, survive the hairpins',
    width: 105,
    laps: 3,
    difficulty: 3,
    control: [
      [520, 620], [1010, 310], [1610, 300], [2110, 510], [2260, 910],
      [1910, 1310], [1510, 1110], [1400, 710], [1010, 810], [710, 1210], [360, 1010],
    ],
  },
  {
    id: 'harbor-loop',
    name: 'Harbor Loop',
    tagline: 'Docks chicane, long straight, late braking',
    width: 115,
    laps: 3,
    difficulty: 2,
    control: [
      [400, 410], [1210, 300], [2010, 350], [2310, 700], [2110, 1110],
      [1610, 1310], [1410, 910], [1010, 960], [810, 1360], [410, 1210], [300, 760],
    ],
  },
  {
    id: 'canyon-rush',
    name: 'Canyon Rush',
    tagline: 'High-speed straights into blind hairpins',
    width: 110,
    laps: 3,
    difficulty: 4,
    control: [
      [360, 810], [710, 360], [1410, 300], [2010, 410], [2310, 810],
      [2110, 1260], [1610, 1410], [1110, 1210], [910, 860], [610, 1110], [350, 1010],
    ],
  },
];

// Smooth a closed loop of control points into a dense polyline.
function smoothLoop(control, samplesPerSegment) {
  const pts = [];
  const n = control.length;
  for (let i = 0; i < n; i++) {
    const p0 = control[(i - 1 + n) % n];
    const p1 = control[i];
    const p2 = control[(i + 1) % n];
    const p3 = control[(i + 2) % n];
    for (let s = 0; s < samplesPerSegment; s++) {
      const t = s / samplesPerSegment;
      const t2 = t * t;
      const t3 = t2 * t;
      const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t +
        (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 +
        (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t +
        (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 +
        (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      pts.push({ x: x, y: y });
    }
  }
  return pts;
}

// Build a race-ready track: dense points, cumulative lengths, bounds,
// and a per-point curvature estimate used for kerbs and AI braking.
function buildTrack(def) {
  const points = smoothLoop(def.control, 28);
  const count = points.length;
  const cum = new Array(count + 1);
  cum[0] = 0;
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (let i = 0; i < count; i++) {
    const a = points[i];
    const b = points[(i + 1) % count];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    cum[i + 1] = cum[i] + Math.sqrt(dx * dx + dy * dy);
    if (a.x < minX) minX = a.x;
    if (a.y < minY) minY = a.y;
    if (a.x > maxX) maxX = a.x;
    if (a.y > maxY) maxY = a.y;
  }
  const total = cum[count];
  // Curvature: angle change between tangents 12 samples apart.
  const curve = new Array(count);
  for (let i = 0; i < count; i++) {
    const a = points[(i - 12 + count) % count];
    const b = points[(i + 12) % count];
    const angA = Math.atan2(points[(i + 1) % count].y - points[(i - 1 + count) % count].y,
      points[(i + 1) % count].x - points[(i - 1 + count) % count].x);
    const angB = Math.atan2(b.y - a.y, b.x - a.x);
    let d = angB - angA;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    curve[i] = d;
  }
  return {
    id: def.id,
    name: def.name,
    tagline: def.tagline,
    width: def.width,
    laps: def.laps,
    difficulty: def.difficulty,
    points: points,
    cum: cum,
    total: total,
    curve: curve,
    bounds: { minX: minX, minY: minY, maxX: maxX, maxY: maxY },
  };
}

// Point on the centreline at a given distance along the loop.
function pointAtDistance(track, dist) {
  const total = track.total;
  let d = ((dist % total) + total) % total;
  const cum = track.cum;
  const pts = track.points;
  const count = pts.length;
  let lo = 0, hi = count;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (cum[mid + 1] < d) lo = mid + 1; else hi = mid;
  }
  const i = lo % count;
  const j = (i + 1) % count;
  const segLen = cum[i + 1] - cum[i] || 1;
  const t = (d - cum[i]) / segLen;
  return {
    x: pts[i].x + (pts[j].x - pts[i].x) * t,
    y: pts[i].y + (pts[j].y - pts[i].y) * t,
    angle: Math.atan2(pts[j].y - pts[i].y, pts[j].x - pts[i].x),
    index: i,
  };
}

// Nearest centreline sample to a world point, searching around a hint
// index so the lookup is cheap and never jumps across the track.
function nearestOnTrack(track, x, y, hint) {
  const pts = track.points;
  const count = pts.length;
  const window = 48;
  let best = hint || 0;
  let bestD2 = Infinity;
  for (let k = -window; k <= window; k++) {
    const i = (((hint || 0) + k) % count + count) % count;
    const dx = pts[i].x - x;
    const dy = pts[i].y - y;
    const d2 = dx * dx + dy * dy;
    if (d2 < bestD2) { bestD2 = d2; best = i; }
  }
  // If the hint was stale (teleport / first frame), fall back to a full scan.
  if (bestD2 > track.width * track.width) {
    for (let i = 0; i < count; i++) {
      const dx = pts[i].x - x;
      const dy = pts[i].y - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) { bestD2 = d2; best = i; }
    }
  }
  return { index: best, dist: Math.sqrt(bestD2) };
}

// Signed lateral offset of a point from the centreline at a sample.
function lateralOffset(track, index, x, y) {
  const pts = track.points;
  const count = pts.length;
  const a = pts[index];
  const b = pts[(index + 1) % count];
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.sqrt(dx * dx + dy * dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  return (x - a.x) * nx + (y - a.y) * ny;
}
