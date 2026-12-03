// physics.js — car movement, walls, collisions and lap detection.
// Speeds are px/s, angles in radians. A car keeps a forward speed plus a
// small lateral velocity, so drifting and sliding read on screen.

const CAR_HALF_LEN = 17;
const CAR_HALF_WID = 9;

function makeCar(x, y, angle, def) {
  return {
    x: x, y: y, angle: angle,
    speed: 0, latVel: 0,
    def: def,
    nitro: 55, nitroOn: false, nitroTimer: 0,
    drifting: false, driftTime: 0,
    offTrack: false, scraping: false,
    progress: 0, progressUnwrapped: 0,
    lap: 1, lapStartTime: 0, lastLapTime: 0, bestLapTime: 0,
    currentLapTime: 0,
    checkpoints: [false, false, false],
    finished: false, finishTime: 0,
    nearestIdx: 0,
    raceTime: 0,
    wrongWay: false, wrongWayTimer: 0,
  };
}

// Angle difference wrapped to [-PI, PI].
function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= 2 * Math.PI;
  while (d < -Math.PI) d += 2 * Math.PI;
  return d;
}

// One fixed step of driving. input: {throttle, brake, steer, nitro}.
function stepCar(car, input, track, dt) {
  const def = car.def;
  const halfW = track.width / 2;
  const onRoad = car.nearestIdx !== undefined;

  // --- longitudinal ---
  let topSpeed = def.topSpeed * (car.topSpeedScale || 1);
  if (car.offTrack) topSpeed *= 0.55;
  if (car.nitroOn && car.nitro > 0) topSpeed *= 1.32;
  if (input.throttle) {
    const accel = def.accel * (car.nitroOn && car.nitro > 0 ? 1.5 : 1);
    car.speed += accel * dt;
  }
  if (input.brake) car.speed -= 620 * dt;
  if (!input.throttle && !input.brake) car.speed -= 90 * dt; // coast drag
  // Rolling drag grows with speed; grass drags much harder.
  car.speed -= car.speed * (car.offTrack ? 0.55 : 0.12) * dt;
  if (car.speed < 0) car.speed = Math.max(car.speed, -90);
  if (car.speed > topSpeed) car.speed = topSpeed;

  // --- steering & drift ---
  const spd = Math.abs(car.speed);
  const steerAuthority = Math.min(1, spd / 120) * def.handling;
  // Drift needs a hard steer, not just a steering correction: a
  // proportional AI steer must not slide the car all the time.
  const wantDrift = Math.abs(input.steer) > 0.75 && spd > 300 && input.throttle;
  car.drifting = wantDrift;
  if (car.drifting) car.driftTime += dt; else car.driftTime = 0;
  const turnRate = input.steer * 3.4 * steerAuthority * (car.drifting ? 1.3 : 1);
  car.angle += turnRate * dt * (car.speed < 0 ? -1 : 1);

  // --- velocity: forward speed + lateral slide ---
  const fx = Math.cos(car.angle);
  const fy = Math.sin(car.angle);
  const grip = car.offTrack ? 2.2 : (car.drifting ? 3.2 : 9.0);
  // Lateral velocity decays toward zero at the grip rate.
  car.latVel *= Math.exp(-grip * dt);
  if (car.drifting) {
    // A drift kicks the tail out: feed lateral velocity from the turn.
    car.latVel += -turnRate * spd * 0.22 * dt * 60 * 0.016;
  }
  const vx = fx * car.speed + -fy * car.latVel;
  const vy = fy * car.speed + fx * car.latVel;
  car.x += vx * dt;
  car.y += vy * dt;

  // --- track bounds: wall push-back + scrape ---
  const near = nearestOnTrack(track, car.x, car.y, car.nearestIdx);
  car.nearestIdx = near.index;
  const lat = lateralOffset(track, near.index, car.x, car.y);
  car.offTrack = Math.abs(lat) > halfW - 4;
  const maxLat = halfW - CAR_HALF_WID;
  if (Math.abs(lat) > maxLat) {
    // Push the car back inside the wall and bleed speed.
    const over = Math.abs(lat) - maxLat;
    const pts = track.points;
    const count = pts.length;
    const a = pts[near.index];
    const b = pts[(near.index + 1) % count];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const len = Math.sqrt(dx * dx + dy * dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    const sign = lat > 0 ? -1 : 1;
    car.x += nx * over * sign;
    car.y += ny * over * sign;
    if (Math.abs(car.speed) > 120) {
      // One hard loss on first contact, then a gentle grind while the
      // car slides along the wall: a per-step 10% cut pins a car at
      // walking pace forever.
      if (!car.wasScraping) car.speed *= 0.85;
      else car.speed *= 0.995;
      car.scraping = true;
    } else {
      car.scraping = false;
    }
    car.latVel *= 0.4;
    car.wasScraping = car.scraping;
  } else {
    car.scraping = false;
    car.wasScraping = false;
  }

  // --- nitro ---
  if (input.nitro && car.nitro > 0 && car.speed > 60) {
    car.nitroOn = true;
    car.nitro -= 34 * dt;
    car.nitroTimer += dt;
  } else {
    car.nitroOn = false;
  }
  car.nitro += (car.drifting ? 9 : 3.5) * def.nitroGain * dt;
  if (car.nitro > 100) car.nitro = 100;
  if (car.nitro < 0) car.nitro = 0;

  return onRoad;
}

// Update lap progress. Returns 'lap' when a lap completes, 'finish'
// when the race distance is done, null otherwise.
function updateProgress(car, track, raceTime) {
  const count = track.points.length;
  const idx = car.nearestIdx;
  const prev = car.progress;
  car.progress = track.cum[idx];
  let delta = car.progress - prev;
  if (delta > track.total / 2) delta -= track.total;
  if (delta < -track.total / 2) delta += track.total;
  car.progressUnwrapped += delta;
  car.raceTime = raceTime;

  // Wrong-way detection: sustained backward progress.
  if (delta < -2) {
    car.wrongWayTimer += 1 / 60;
  } else {
    car.wrongWayTimer = 0;
  }
  car.wrongWay = car.wrongWayTimer > 1.2;

  // Checkpoints at 25% / 50% / 75% of the lap.
  const lapDist = ((car.progressUnwrapped % track.total) + track.total) % track.total;
  if (lapDist > track.total * 0.25) car.checkpoints[0] = true;
  if (lapDist > track.total * 0.5) car.checkpoints[1] = true;
  if (lapDist > track.total * 0.75) car.checkpoints[2] = true;

  // Crossed the start line after all checkpoints: a lap is done.
  if (car.progressUnwrapped >= track.total * car.lap &&
      car.checkpoints[0] && car.checkpoints[1] && car.checkpoints[2]) {
    const lapTime = raceTime - car.lapStartTime;
    car.lastLapTime = lapTime;
    if (car.bestLapTime === 0 || lapTime < car.bestLapTime) car.bestLapTime = lapTime;
    car.lapStartTime = raceTime;
    car.checkpoints = [false, false, false];
    car.lap += 1;
    if (car.lap > track.laps) {
      car.finished = true;
      car.finishTime = raceTime;
      return 'finish';
    }
    return 'lap';
  }
  car.currentLapTime = raceTime - car.lapStartTime;
  return null;
}

// Circle-vs-circle collisions between cars: push apart, trade speed.
function resolveCarCollisions(cars) {
  const radius = 20;
  for (let i = 0; i < cars.length; i++) {
    for (let j = i + 1; j < cars.length; j++) {
      const a = cars[i];
      const b = cars[j];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      const minD = radius * 2;
      if (d2 > 0 && d2 < minD * minD) {
        const d = Math.sqrt(d2);
        const nx = dx / d;
        const ny = dy / d;
        const overlap = (minD - d) / 2;
        a.x -= nx * overlap;
        a.y -= ny * overlap;
        b.x += nx * overlap;
        b.y += ny * overlap;
        // Exchange a slice of forward speed along the impact normal.
        const rel = (b.speed - a.speed) * 0.25;
        a.speed += rel;
        b.speed -= rel;
        a.latVel += -nx * 30;
        b.latVel += nx * 30;
      }
    }
  }
}

// Race position of a car among all cars: laps first, then progress.
function racePosition(car, cars) {
  let pos = 1;
  for (let i = 0; i < cars.length; i++) {
    const other = cars[i];
    if (other === car) continue;
    if (other.finished && !car.finished) { pos += 1; continue; }
    if (!other.finished && car.finished) continue;
    if (other.finished && car.finished) {
      if (other.finishTime < car.finishTime) pos += 1;
      continue;
    }
    const myScore = (car.lap - 1) * 1000000 + car.progressUnwrapped;
    const otScore = (other.lap - 1) * 1000000 + other.progressUnwrapped;
    if (otScore > myScore) pos += 1;
  }
  return pos;
}
