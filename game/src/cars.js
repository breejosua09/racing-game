// cars.js — the six cars of Velocity Drift.
// Every car trades top speed, acceleration and handling against the
// others, so the choice changes how each track has to be driven.
const CARS = [
  {
    id: 'comet-gt',
    name: 'Comet GT',
    color: '#ff4757',
    dark: '#c0392b',
    topSpeed: 690,
    accel: 460,
    handling: 1.0,
    nitroGain: 1.0,
    blurb: 'Balanced all-rounder',
  },
  {
    id: 'falcon-s',
    name: 'Falcon S',
    color: '#2ed573',
    dark: '#1e8e4e',
    topSpeed: 760,
    accel: 380,
    handling: 0.92,
    nitroGain: 0.9,
    blurb: 'Fastest on the straights',
  },
  {
    id: 'aero-fox',
    name: 'Aero Fox',
    color: '#ffa502',
    dark: '#cc8400',
    topSpeed: 660,
    accel: 520,
    handling: 1.12,
    nitroGain: 1.1,
    blurb: 'Quick off the line, sharp turn-in',
  },
  {
    id: 'iron-bull',
    name: 'Iron Bull',
    color: '#5352ed',
    dark: '#3730a3',
    topSpeed: 640,
    accel: 480,
    handling: 1.22,
    nitroGain: 1.0,
    blurb: 'Grips the hairpins',
  },
  {
    id: 'swift-kite',
    name: 'Swift Kite',
    color: '#1e90ff',
    dark: '#1565c0',
    topSpeed: 710,
    accel: 430,
    handling: 1.05,
    nitroGain: 1.25,
    blurb: 'Nitro charges fastest',
  },
  {
    id: 'ember-x',
    name: 'Ember X',
    color: '#eccc68',
    dark: '#b8860b',
    topSpeed: 730,
    accel: 410,
    handling: 0.88,
    nitroGain: 1.05,
    blurb: 'Wild top speed, loose tail',
  },
];

// AI rival names and colours. Rivals reuse the six car bodies with their
// own liveries so every car on track is told apart at a glance.
const RIVALS = [
  { name: 'Mara', color: '#ff6b81', dark: '#c0392b', car: 1 },
  { name: 'Juno', color: '#7bed9f', dark: '#1e8e4e', car: 2 },
  { name: 'Kip', color: '#eccc68', dark: '#b8860b', car: 3 },
  { name: 'Rhea', color: '#70a1ff', dark: '#3730a3', car: 4 },
  { name: 'Dax', color: '#ff7f50', dark: '#cc4400', car: 5 },
  { name: 'Lena', color: '#a55eea', dark: '#6c3483', car: 0 },
  { name: 'Otto', color: '#2bcbba', dark: '#0e7c74', car: 2 },
];

// Championship points for places 1..8.
const CHAMP_POINTS = [10, 8, 6, 5, 4, 3, 2, 1];
