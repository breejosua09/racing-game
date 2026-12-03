// shots.js — deterministic screenshot scenes for Velocity Drift.
// ?shot=start  main menu with the track preview
// ?shot=play   mid-race, lap 2, nitro lit, rivals in frame
// ?shot=end    results table after a finished race
// ?shot=podium championship standings after three races
// Every scene is produced by the game's own code with a fixed seed and a
// fixed number of physics steps, so the same URL renders the same pixels.

function readShotParams() {
  const q = new URLSearchParams(window.location.search);
  return {
    shot: q.get('shot') || '',
    seed: parseInt(q.get('seed') || '1', 10) || 1,
  };
}

// Drive the player car with the racing-line AI (screenshot mode only).
function autopilotStep(race, dt) {
  const player = race.cars[0];
  const input = aiDrive(player, race.track, race.cars, null, dt);
  // Keep the nitro lit for the hero shot.
  if (race.shotNitro && player.nitro > 20) input.nitro = true;
  return input;
}

// Run a race forward in fixed steps without rendering, until the player
// finishes or the step budget runs out.
function simulateRace(state, maxSeconds) {
  const race = state.race;
  const steps = Math.floor(maxSeconds * 60);
  const dt = 1 / 60;
  for (let s = 0; s < steps; s++) {
    if (race.cars[0].finished && race.cars.every(function (c) { return c.finished; })) break;
    if (race.countdown > 0) {
      race.countdown -= dt;
      continue;
    }
    race.time += dt;
    // Player: autopilot in shot mode, real input otherwise.
    const playerInput = state.shotMode ? autopilotStep(race, dt) : readPlayerInput(state);
    race.cars.forEach(function (car, i) {
      if (car.finished) return;
      const input = i === 0 ? playerInput : aiDrive(car, race.track, race.cars, race.cars[0], dt);
      stepCar(car, input, race.track, dt);
      const ev = updateProgress(car, race.track, race.time);
      if (ev === 'finish' && i === 0) state.flashMessage = '';
    });
    resolveCarCollisions(race.cars);
    updateParticles(state, dt);
    // Keep rivals near the player so the frame stays busy.
    if (state.shotMode) herdRivals(state);
  }
}

// In shot mode, gently keep the pack within camera range of the player:
// a rival that falls too far behind gets a nudge forward along the line.
function herdRivals(state) {
  const race = state.race;
  const player = race.cars[0];
  race.cars.forEach(function (car, i) {
    if (i === 0 || car.finished) return;
    const gap = player.progressUnwrapped - car.progressUnwrapped;
    if (gap > 1500) {
      // Teleport the straggler near the player, spread out: some ahead,
      // some behind, so the frame stays busy without a pile-up.
      const offset = (i % 2 === 0 ? 1 : -1) * (280 + i * 70);
      const spot = pointAtDistance(race.track, player.progressUnwrapped + offset);
      car.x = spot.x;
      car.y = spot.y;
      car.angle = spot.angle;
      car.speed = Math.max(car.speed, 420);
      car.progressUnwrapped = player.progressUnwrapped + offset;
      car.progress = race.track.cum[spot.index];
      car.nearestIdx = spot.index;
    }
  });
}

// Place the grid on the start straight: two columns behind the line.
function placeGrid(race, rng) {
  const track = race.track;
  const start = pointAtDistance(track, 0);
  const nx = Math.cos(start.angle + Math.PI / 2);
  const ny = Math.sin(start.angle + Math.PI / 2);
  const bx = Math.cos(start.angle);
  const by = Math.sin(start.angle);
  race.cars.forEach(function (car, i) {
    const row = Math.floor(i / 2);
    const col = i % 2 === 0 ? -1 : 1;
    const back = 40 + row * 52;
    car.x = start.x - bx * back + nx * col * 26;
    car.y = start.y - by * back + ny * col * 26;
    car.angle = start.angle;
    car.speed = 0;
    car.latVel = 0;
    car.nearestIdx = nearestOnTrack(track, car.x, car.y, 0).index;
    car.progress = track.cum[car.nearestIdx];
    car.progressUnwrapped = car.progress - track.total;
    car.lap = 1;
    car.lapStartTime = 0;
    car.checkpoints = [false, false, false];
    car.finished = false;
    car.laneOffset = rng.range(-26, 26);
  });
}

// Build a shot scene and return true when one was applied.
function applyShot(state, params) {
  const shot = params.shot;
  if (!shot) return false;
  state.shotMode = true;
  const rng = makeRng(params.seed * 7919 + 13);

  if (shot === 'start') {
    state.screen = 'menu';
    state.selectedTrack = 1;
    state.selectedCar = 1;
    state.mode = 'champ';
    state.shotDone = true;
    return true;
  }

  if (shot === 'play') {
    state.selectedTrack = 1;
    state.selectedCar = 1;
    state.mode = 'single';
    startRace(state, rng);
    state.race.shotNitro = true;
    simulateRace(state, 26);
    // Freeze the hero frame: lap 2, nitro lit, rivals in view.
    const player = state.race.cars[0];
    player.nitroOn = true;
    player.nitro = 68;
    state.screen = 'race';
    state.paused = false;
    state.shotDone = true;
    return true;
  }

  if (shot === 'end') {
    state.selectedTrack = 3;
    state.selectedCar = 0;
    state.mode = 'single';
    startRace(state, rng);
    simulateRace(state, 300);
    state.screen = 'results';
    state.shotDone = true;
    return true;
  }

  if (shot === 'podium') {
    state.selectedCar = 2;
    state.mode = 'champ';
    state.championship = newChampionship(state);
    const order = [1, 3, 0];
    order.forEach(function (trackIdx) {
      state.selectedTrack = trackIdx;
      startRace(state, rng);
      simulateRace(state, 300);
      awardRacePoints(state);
    });
    state.screen = 'standings';
    state.shotDone = true;
    return true;
  }

  return false;
}
