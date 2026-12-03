// ai.js — rival drivers and the autopilot used for screenshots.
// A rival steers proportionally toward a point ahead on the centreline,
// brakes only for corners it cannot take flat, steers around slower
// cars ahead, and gets a small rubber-band plus a per-car skill factor
// so the field stays close for the whole race instead of spreading out.

function clamp(v, lo, hi) {
  return v < lo ? lo : (v > hi ? hi : v);
}

// cars: the full field (array) or null. player: the player's car, for
// the rubber-band; null when driving the player itself.
function aiDrive(car, track, cars, player, dt) {
  const count = track.points.length;
  const idx = car.nearestIdx;
  const speed = Math.abs(car.speed);

  // Look ahead further the faster the car goes.
  const lookDist = 200 + speed * 0.8;
  const targetDist = track.cum[idx] + lookDist;
  const target = pointAtDistance(track, targetDist);
  // Each rival holds its own lane offset so cars do not stack up.
  let lane = car.laneOffset || 0;

  // Overtaking: if a slower car sits ahead in our lane, swing around it.
  if (cars) {
    const fx = Math.cos(car.angle);
    const fy = Math.sin(car.angle);
    for (let i = 0; i < cars.length; i++) {
      const other = cars[i];
      if (other === car || other.finished) continue;
      const dx = other.x - car.x;
      const dy = other.y - car.y;
      const ahead = dx * fx + dy * fy;
      if (ahead > 10 && ahead < 150) {
        const side = dx * -fy + dy * fx;
        if (Math.abs(side) < 42 && Math.abs(other.speed) < speed + 60) {
          lane += side >= 0 ? -46 : 46;
        }
      }
    }
  }
  lane = clamp(lane, -track.width / 2 + 24, track.width / 2 - 24);
  const tx = target.x + Math.cos(target.angle + Math.PI / 2) * lane;
  const ty = target.y + Math.sin(target.angle + Math.PI / 2) * lane;
  const wantAngle = Math.atan2(ty - car.y, tx - car.x);
  const steerErr = angleDiff(wantAngle, car.angle);
  // Proportional steering: hard lock only for a big error, gentle
  // corrections otherwise, so the car stops oscillating into walls.
  // Capped below the drift threshold: rivals corner on grip, they
  // never slide, so they never bleed speed into the wall.
  // Lateral correction: a car riding the wall aims back at the
  // centreline, because a far-ahead target alone leaves a parallel
  // car parked against the wall.
  const lat = lateralOffset(track, idx, car.x, car.y);
  let steer = clamp(steerErr * 4, -0.72, 0.72) + clamp(-lat * 0.012, -0.45, 0.45);
  steer = clamp(steer, -0.72, 0.72);

  // Brake when the road ahead bends too much for the current speed.
  // The bend is measured over a long window so S-curves do not trigger
  // a brake on every single bend.
  let brake = false;
  const ahead = pointAtDistance(track, track.cum[idx] + 500 + speed * 0.6);
  const turnAhead = Math.abs(angleDiff(ahead.angle, target.angle));
  let safeSpeed = 9999;
  if (turnAhead > 0.9) safeSpeed = 420;
  else if (turnAhead > 0.5) safeSpeed = 560;
  else if (turnAhead > 0.28) safeSpeed = 640;
  if (speed > safeSpeed) brake = true;

  // Rubber-band: a rival far behind the player runs a little faster,
  // one far ahead eases off, so the pack never strings out. Each rival
  // also carries its own skill factor for variety.
  let boost = 1;
  if (player && player !== car) {
    const gap = player.progressUnwrapped - car.progressUnwrapped;
    if (gap > 500) boost = 1.07;
    else if (gap < -600) boost = 0.94;
  }
  car.topSpeedScale = (car.skill || 1) * boost;
  const throttle = !brake;

  // Rivals use nitro on long straights when the meter is full.
  let nitro = false;
  if (car.nitro > 85 && turnAhead < 0.15 && speed > 380) nitro = true;

  return { throttle: throttle, brake: brake, steer: steer, nitro: nitro };
}

// Steer/throttle the player car automatically (screenshot mode only).
// It is the same racing-line logic, driving the player's car.
function autopilotDrive(car, track, cars, dt) {
  return aiDrive(car, track, cars, null, dt);
}
