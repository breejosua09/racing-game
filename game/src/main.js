// main.js — Velocity Drift: state machine, input, fixed-step loop,
// race setup, championship bookkeeping and particles.
// Screens: menu, race, pause, results, standings.

const DT = 1 / 60;

const state = {
  screen: 'menu',
  mode: 'champ',
  selectedTrack: 0,
  selectedCar: 0,
  tracks: [],
  groundCanvases: [],
  race: null,
  championship: null,
  paused: false,
  flashMessage: '',
  flashUntil: 0,
  particles: [],
  sparkSeed: 1234567,
  audio: new AudioEngine(),
  keys: {},
  mouse: { x: 0, y: 0, clicked: false },
  menuButtons: [],
  trackButtons: [],
  carButtons: [],
  startButton: null,
  shotMode: false,
  shotDone: false,
  lastBeep: 4,
};

function newChampionship(st) {
  const table = [];
  table.push({ name: 'You', isPlayer: true, points: 0, wins: 0, bestLap: 0 });
  RIVALS.forEach(function (r) {
    table.push({ name: r.name, isPlayer: false, points: 0, wins: 0, bestLap: 0 });
  });
  return { round: 1, table: table };
}

function modeLabel(mode) {
  if (mode === 'champ') return 'Championship';
  if (mode === 'trial') return 'Time Trial';
  return 'Single Race';
}

// Championship rounds run on tracks 0, 2 and 4.
function championshipTrackIndex(round) {
  return [0, 2, 4][(round - 1) % 3];
}

function startRace(st, rng) {
  const trackIdx = st.mode === 'champ' && st.championship ?
    championshipTrackIndex(st.championship.round) : st.selectedTrack;
  const track = st.tracks[trackIdx];
  const carDef = CARS[st.selectedCar];
  const cars = [];
  const player = makeCar(0, 0, 0, carDef);
  player.driverName = 'You';
  player.carName = carDef.name;
  player.color = carDef.color;
  player.dark = carDef.dark;
  player.number = 1;
  cars.push(player);
  if (st.mode !== 'trial') {
    const rivalOrder = rng.shuffle(RIVALS.slice());
    for (let i = 0; i < 7; i++) {
      const r = rivalOrder[i];
      const def = CARS[r.car];
      const car = makeCar(0, 0, 0, def);
      car.driverName = r.name;
      car.carName = def.name;
      car.color = r.color;
      car.dark = r.dark;
      car.number = i + 2;
      // Per-rival skill spread: the field stays mixed, not identical.
      car.skill = 0.94 + (i % 7) * 0.018;
      cars.push(car);
    }
  }
  st.race = {
    track: track,
    cars: cars,
    time: 0,
    countdown: 3.4,
    modeLabel: modeLabel(st.mode),
    mode: st.mode,
    shotNitro: false,
    finishedCount: 0,
  };
  placeGrid(st.race, rng);
  st.particles = [];
  st.flashMessage = '';
  st.screen = 'race';
  st.paused = false;
  st.lastBeep = 4;
}

function awardRacePoints(st) {
  const race = st.race;
  const champ = st.championship;
  if (!champ) return;
  const order = race.cars.slice().sort(function (a, b) {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return (b.lap * 1000000 + b.progressUnwrapped) - (a.lap * 1000000 + a.progressUnwrapped);
  });
  order.forEach(function (car, i) {
    const row = champ.table.find(function (r) { return r.name === car.driverName; });
    if (!row) return;
    row.points += CHAMP_POINTS[i] || 0;
    if (i === 0) row.wins += 1;
    if (car.bestLapTime > 0 && (row.bestLap === 0 || car.bestLapTime < row.bestLap)) {
      row.bestLap = car.bestLapTime;
    }
  });
  champ.round += 1;
}

function readPlayerInput(st) {
  const k = st.keys;
  return {
    throttle: !!(k['ArrowUp'] || k['KeyW']),
    brake: !!(k['ArrowDown'] || k['KeyS']),
    steer: (k['ArrowLeft'] || k['KeyA'] ? -1 : 0) + (k['ArrowRight'] || k['KeyD'] ? 1 : 0),
    nitro: !!k['Space'],
  };
}

// ---- particles ----

function spawnParticles(st, car) {
  const p = st.particles;
  if (car.drifting && Math.abs(car.speed) > 200) {
    p.push({ x: car.x, y: car.y, vx: 0, vy: 0, life: 0.6, max: 0.6,
      size: 9, color: 'rgba(200,200,200,0.5)', kind: 'smoke' });
  }
  if (car.scraping) {
    // Deterministic spark spray: a tiny LCG held on the state, never
    // Math.random(), so screenshots stay reproducible.
    for (let i = 0; i < 2; i++) {
      st.sparkSeed = (st.sparkSeed * 16807) % 2147483647;
      const rx = (st.sparkSeed / 2147483647) * 2 - 1;
      st.sparkSeed = (st.sparkSeed * 16807) % 2147483647;
      const ry = (st.sparkSeed / 2147483647) * 2 - 1;
      p.push({ x: car.x, y: car.y, vx: rx * 120, vy: ry * 120,
        life: 0.3, max: 0.3, size: 3, color: '#ff9f43', kind: 'spark' });
    }
  }
  if (car.nitroOn) {
    p.push({ x: car.x - Math.cos(car.angle) * 20, y: car.y - Math.sin(car.angle) * 20,
      vx: -Math.cos(car.angle) * 120, vy: -Math.sin(car.angle) * 120,
      life: 0.25, max: 0.25, size: 6, color: '#ff9f43', kind: 'flame' });
  }
}

function updateParticles(st, dt) {
  const p = st.particles;
  for (let i = p.length - 1; i >= 0; i--) {
    p[i].life -= dt;
    p[i].x += p[i].vx * dt;
    p[i].y += p[i].vy * dt;
    if (p[i].life <= 0) p.splice(i, 1);
  }
  if (p.length > 400) p.splice(0, p.length - 400);
}

// ---- simulation step ----

function stepRace(st, dt) {
  const race = st.race;
  if (race.countdown > 0) {
    const prev = Math.ceil(race.countdown);
    race.countdown -= dt;
    const now = Math.ceil(race.countdown);
    if (now !== prev && now >= 1 && now <= 3) {
      st.audio.beep(440, 0.15, 0.2);
    }
    if (race.countdown <= 0) {
      race.countdown = 0;
      st.audio.beep(880, 0.35, 0.25);
      st.audio.startMusic();
    }
    return;
  }
  race.time += dt;
  const playerInput = readPlayerInput(st);
  race.cars.forEach(function (car, i) {
    if (car.finished) return;
    const input = i === 0 ? playerInput : aiDrive(car, race.track, race.cars, race.cars[0], dt);
    const wasNitro = car.nitroOn;
    stepCar(car, input, race.track, dt);
    if (car.nitroOn && !wasNitro) st.audio.whoosh();
    if (car.scraping && !car._scraped) st.audio.thud();
    car._scraped = car.scraping;
    const ev = updateProgress(car, race.track, race.time);
    if (ev === 'lap' && i === 0) {
      st.flashMessage = car.lap === race.track.laps ? 'FINAL LAP!' : 'LAP ' + car.lap;
      st.flashUntil = race.time + 2;
      st.audio.beep(660, 0.12, 0.15);
    }
    if (ev === 'finish') {
      race.finishedCount += 1;
      if (i === 0) {
        st.flashMessage = 'FINISH!';
        st.flashUntil = race.time + 3;
        st.audio.beep(880, 0.3, 0.2);
      }
    }
    spawnParticles(st, car);
  });
  resolveCarCollisions(race.cars);
  updateParticles(st, dt);
  if (race.time > st.flashUntil) st.flashMessage = '';
  const player = race.cars[0];
  st.audio.setEngine(player.speed, player.def.topSpeed, player.drifting, player.nitroOn);
  // All cars done (or player done + 6s): show results.
  if (player.finished && race.time > player.finishTime + 5) {
    finishRace(st);
  } else if (race.cars.every(function (c) { return c.finished; })) {
    finishRace(st);
  }
}

function finishRace(st) {
  const race = st.race;
  if (st.championship && st.mode === 'champ') {
    awardRacePoints(st);
  }
  st.screen = 'results';
}

// ---- rendering ----

function render(st, ctx) {
  ctx.clearRect(0, 0, VIEW_W, VIEW_H);
  if (st.screen === 'menu') {
    drawMenu(ctx, st);
    return;
  }
  const race = st.race;
  const player = race.cars[0];
  // Grass under everything: the camera often shows ground beyond the
  // pre-rendered track canvas, and that must read as grass, not void.
  ctx.fillStyle = '#2d6a33';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // Camera: follow the player, zoom out a touch on nitro.
  const zoom = player.nitroOn ? 0.52 : 0.58;
  const camX = player.x - VIEW_W / 2 / zoom;
  const camY = player.y - VIEW_H / 2 / zoom;
  ctx.save();
  ctx.scale(zoom, zoom);
  ctx.translate(-camX, -camY);
  const ground = st.groundCanvases[st.tracks.indexOf(race.track)];
  ctx.drawImage(ground.canvas, ground.ox, ground.oy);
  // Particles under cars.
  st.particles.forEach(function (p) {
    ctx.globalAlpha = Math.max(0, p.life / p.max);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size * (1 + (1 - p.life / p.max)), 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;
  // Cars sorted so the player draws last (on top).
  const drawOrder = race.cars.slice().sort(function (a, b) {
    return (a === player ? 1 : 0) - (b === player ? 1 : 0);
  });
  drawOrder.forEach(function (car) {
    drawCarShape(ctx, car.x, car.y, car.angle, car.color, car.dark,
      car === player, car.number, car.nitroOn, race.time);
    if (car === player) {
      // Position marker above the player car.
      ctx.fillStyle = '#ffd32a';
      ctx.beginPath();
      const ax = car.x + Math.cos(car.angle - Math.PI / 2) * 0;
      const ay = car.y - 30;
      ctx.moveTo(ax, ay + 8);
      ctx.lineTo(ax - 8, ay - 4);
      ctx.lineTo(ax + 8, ay - 4);
      ctx.closePath();
      ctx.fill();
    }
  });
  ctx.restore();
  if (st.screen === 'race' || st.screen === 'pause') {
    drawHud(ctx, st);
  }
  if (st.screen === 'pause') drawPause(ctx, st);
  if (st.screen === 'results') drawResults(ctx, st);
  if (st.screen === 'standings') drawStandings(ctx, st);
}

// ---- input ----

function hitButton(list, x, y) {
  if (!list) return null;
  for (let i = 0; i < list.length; i++) {
    const b = list[i];
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b;
  }
  return null;
}

function handleMenuClick(st, x, y) {
  const modeBtn = hitButton(st.menuButtons, x, y);
  if (modeBtn) { st.mode = modeBtn.mode; return; }
  const trackBtn = hitButton(st.trackButtons, x, y);
  if (trackBtn) { st.selectedTrack = trackBtn.track; return; }
  const carBtn = hitButton(st.carButtons, x, y);
  if (carBtn) { st.selectedCar = carBtn.car; return; }
  if (st.startButton && x >= st.startButton.x && x <= st.startButton.x + st.startButton.w &&
      y >= st.startButton.y && y <= st.startButton.y + st.startButton.h) {
    beginRace(st);
  }
}

function beginRace(st) {
  const rng = makeRng((Date.now() % 2147483647) ^ 0x5f3a);
  if (st.mode === 'champ') st.championship = newChampionship(st);
  else st.championship = null;
  st.audio.init();
  st.audio.resume();
  startRace(st, rng);
}

function handleKey(st, code, down) {
  st.keys[code] = down;
  if (!down) return;
  if (code === 'KeyM') {
    const muted = st.audio.toggleMute();
    st.flashMessage = muted ? 'SOUND OFF' : 'SOUND ON';
    st.flashUntil = (st.race ? st.race.time : 0) + 2;
  }
  if (st.screen === 'menu') {
    if (code === 'Enter') beginRace(st);
    if (code === 'ArrowLeft') st.selectedTrack = (st.selectedTrack + 4) % 5;
    if (code === 'ArrowRight') st.selectedTrack = (st.selectedTrack + 1) % 5;
    if (code === 'ArrowUp') st.selectedCar = (st.selectedCar + 5) % 6;
    if (code === 'ArrowDown') st.selectedCar = (st.selectedCar + 1) % 6;
    return;
  }
  if (st.screen === 'race') {
    if (code === 'KeyP' || code === 'Escape') { st.screen = 'pause'; st.paused = true; }
    return;
  }
  if (st.screen === 'pause') {
    if (code === 'KeyP' || code === 'Escape') { st.screen = 'race'; st.paused = false; }
    if (code === 'KeyR') beginRace(st);
    if (code === 'KeyQ') { st.screen = 'menu'; st.race = null; }
    return;
  }
  if (st.screen === 'results') {
    if (code === 'Enter') {
      if (st.championship && st.championship.round <= 3) {
        startRace(st, makeRng((Date.now() % 2147483647) ^ 0x77aa));
      } else if (st.championship) {
        st.screen = 'standings';
      } else {
        st.screen = 'menu';
      }
    }
    if (code === 'KeyR') beginRace(st);
    return;
  }
  if (st.screen === 'standings') {
    if (code === 'Enter' || code === 'KeyR') {
      st.screen = 'menu';
      st.championship = null;
    }
  }
}

// ---- boot ----

function boot() {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d');
  // Build the five tracks and their static ground layers.
  state.tracks = TRACK_DEFS.map(function (def) { return buildTrack(def); });
  state.tracks.forEach(function (track, i) {
    state.groundCanvases.push(buildGroundCanvas(track, makeRng(1000 + i * 97)));
  });

  const params = readShotParams();
  const isShot = applyShot(state, params);
  if (isShot) {
    render(state, ctx);
    window.__shotReady = true;
    return;
  }
  // Debug handle for play-testing: lets an automated check read the
  // live race state (screen, lap, position, speed) without guessing
  // from pixels.
  window.VelocityDriftDebug = state;

  window.addEventListener('keydown', function (e) {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].indexOf(e.code) >= 0) {
      e.preventDefault();
    }
    handleKey(state, e.code, true);
  });
  window.addEventListener('keyup', function (e) {
    handleKey(state, e.code, false);
  });
  canvas.addEventListener('click', function (e) {
    const rect = canvas.getBoundingClientRect();
    const x = (e.clientX - rect.left) * (VIEW_W / rect.width);
    const y = (e.clientY - rect.top) * (VIEW_H / rect.height);
    state.audio.init();
    state.audio.resume();
    if (state.screen === 'menu') handleMenuClick(state, x, y);
    else if (state.screen === 'results' || state.screen === 'standings') {
      handleKey(state, 'Enter', true);
    }
  });

  let last = performance.now();
  let acc = 0;
  function frame(now) {
    requestAnimationFrame(frame);
    let elapsed = (now - last) / 1000;
    last = now;
    if (elapsed > 0.25) elapsed = 0.25;
    if (state.screen === 'race' && !state.paused) {
      acc += elapsed;
      let steps = 0;
      while (acc >= DT && steps < 5) {
        stepRace(state, DT);
        acc -= DT;
        steps += 1;
        if (state.screen !== 'race') break;
      }
      if (steps === 5) acc = 0;
    }
    render(state, ctx);
  }
  requestAnimationFrame(frame);
}

document.addEventListener('DOMContentLoaded', boot);
