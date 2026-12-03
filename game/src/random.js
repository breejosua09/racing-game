// random.js — seeded random numbers for Velocity Drift.
// Every random choice in gameplay and screenshots comes from here, so a
// race with the same seed always plays out the same way. No Math.random()
// is used anywhere on the gameplay or screenshot path.
function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeRng(seed) {
  const next = mulberry32(seed);
  return {
    next: next,
    range: function (min, max) { return min + next() * (max - min); },
    int: function (min, max) { return Math.floor(min + next() * (max - min + 1)); },
    pick: function (arr) { return arr[Math.floor(next() * arr.length)]; },
    // Fisher-Yates shuffle driven by this rng only.
    shuffle: function (arr) {
      const out = arr.slice();
      for (let i = out.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        const tmp = out[i]; out[i] = out[j]; out[j] = tmp;
      }
      return out;
    },
  };
}
