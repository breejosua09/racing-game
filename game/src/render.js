// render.js — everything the player sees: track, cars, particles, HUD,
// menus and results. The camera follows the player; the minimap shows
// the whole circuit so the track shape reads in a single screenshot.

const VIEW_W = 1280;
const VIEW_H = 720;

function formatTime(seconds) {
  if (!seconds || seconds <= 0 || !isFinite(seconds)) return '--:--.---';
  const m = Math.floor(seconds / 60);
  const s = seconds - m * 60;
  const whole = Math.floor(s);
  const ms = Math.floor((s - whole) * 1000);
  return (m > 0 ? m + ':' : '') +
    (m > 0 && whole < 10 ? '0' : '') + whole + '.' +
    ('00' + ms).slice(-3);
}

function formatGap(seconds) {
  if (!seconds || seconds <= 0) return '';
  return '+' + seconds.toFixed(1) + 's';
}

// Pre-render the static ground (grass, trees, kerbs, start line) once per
// track into an offscreen canvas, so the frame loop only draws cars.
function buildGroundCanvas(track, rng) {
  const pad = 160;
  const w = Math.ceil(track.bounds.maxX - track.bounds.minX + pad * 2);
  const h = Math.ceil(track.bounds.maxY - track.bounds.minY + pad * 2);
  const ox = track.bounds.minX - pad;
  const oy = track.bounds.minY - pad;
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  const c = cv.getContext('2d');
  // Grass.
  c.fillStyle = '#2d6a33';
  c.fillRect(0, 0, w, h);
  // Grass speckles, seeded so they never move between runs.
  for (let i = 0; i < 2600; i++) {
    const gx = rng.range(0, w);
    const gy = rng.range(0, h);
    c.fillStyle = rng.pick(['#2a6230', '#33783a', '#285e2e', '#3a8540']);
    c.fillRect(gx, gy, 3, 3);
  }
  // Trees and bushes outside the road.
  for (let i = 0; i < 90; i++) {
    const tx = rng.range(0, w);
    const ty = rng.range(0, h);
    const wx = tx + ox;
    const wy = ty + oy;
    const near = nearestOnTrack(track, wx, wy, 0);
    if (near.dist < track.width / 2 + 60) continue;
    const r = rng.range(10, 22);
    c.fillStyle = '#1d4d24';
    c.beginPath(); c.arc(tx + 3, ty + 4, r, 0, Math.PI * 2); c.fill();
    c.fillStyle = rng.pick(['#2f7d32', '#388e3c', '#43a047']);
    c.beginPath(); c.arc(tx, ty, r, 0, Math.PI * 2); c.fill();
  }
  // Grandstand block beside the start line, clear of the road.
  const start = pointAtDistance(track, 0);
  const sa = start.angle;
  const gx = start.x - ox + Math.cos(sa + Math.PI / 2) * (track.width / 2 + 150);
  const gy = start.y - oy + Math.sin(sa + Math.PI / 2) * (track.width / 2 + 150);
  c.save();
  c.translate(gx, gy);
  c.rotate(sa);
  c.fillStyle = '#37474f';
  c.fillRect(-90, -34, 180, 68);
  c.fillStyle = '#ff7043';
  c.fillRect(-90, -34, 180, 12);
  c.fillStyle = '#eceff1';
  for (let i = 0; i < 8; i++) c.fillRect(-82 + i * 21, -16, 14, 10);
  c.restore();

  // Asphalt: wide dark stroke under the road.
  c.lineJoin = 'round';
  c.lineCap = 'round';
  c.beginPath();
  track.points.forEach(function (p, i) {
    const px = p.x - ox;
    const py = p.y - oy;
    if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
  });
  c.closePath();
  c.strokeStyle = '#22252c';
  c.lineWidth = track.width + 14;
  c.stroke();
  c.strokeStyle = '#3a3f4a';
  c.lineWidth = track.width;
  c.stroke();
  // Red/white kerbs on the outside of sharp corners.
  const count = track.points.length;
  for (let i = 0; i < count; i += 2) {
    if (Math.abs(track.curve[i]) < 0.16) continue;
    const a = track.points[i];
    const b = track.points[(i + 2) % count];
    const ang = Math.atan2(b.y - a.y, b.x - a.x);
    const nx = Math.cos(ang + Math.PI / 2);
    const ny = Math.sin(ang + Math.PI / 2);
    const side = track.curve[i] > 0 ? 1 : -1;
    c.strokeStyle = (Math.floor(i / 4) % 2 === 0) ? '#e53935' : '#f5f5f5';
    c.lineWidth = 9;
    c.beginPath();
    c.moveTo(a.x - ox + nx * (track.width / 2 + 2) * side, a.y - oy + ny * (track.width / 2 + 2) * side);
    c.lineTo(b.x - ox + nx * (track.width / 2 + 2) * side, b.y - oy + ny * (track.width / 2 + 2) * side);
    c.stroke();
  }
  // Centre dashed line.
  c.setLineDash([26, 30]);
  c.beginPath();
  track.points.forEach(function (p, i) {
    const px = p.x - ox;
    const py = p.y - oy;
    if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
  });
  c.closePath();
  c.strokeStyle = 'rgba(255,255,255,0.55)';
  c.lineWidth = 3;
  c.stroke();
  c.setLineDash([]);
  // Start / finish: checkered band across the road.
  const s = pointAtDistance(track, 0);
  const nx2 = Math.cos(s.angle + Math.PI / 2);
  const ny2 = Math.sin(s.angle + Math.PI / 2);
  const half = track.width / 2;
  const cell = track.width / 8;
  for (let r = 0; r < 2; r++) {
    for (let k = 0; k < 8; k++) {
      c.fillStyle = (r + k) % 2 === 0 ? '#ffffff' : '#111111';
      const bx = s.x + nx2 * (-half + k * cell) + Math.cos(s.angle) * (r * 11 - 11);
      const by = s.y + ny2 * (-half + k * cell) + Math.sin(s.angle) * (r * 11 - 11);
      c.save();
      c.translate(bx, by);
      c.rotate(s.angle);
      c.fillRect(0, 0, 11, cell);
      c.restore();
    }
  }
  return { canvas: cv, ox: ox, oy: oy, w: w, h: h };
}

function drawCarShape(c, x, y, angle, color, dark, isPlayer, number, nitroOn, flicker) {
  c.save();
  c.translate(x, y);
  c.rotate(angle);
  if (nitroOn) {
    // Nitro flame behind the car. flicker is race time, so screenshots
    // stay deterministic.
    const flick = 14 + Math.sin(flicker * 22) * 5;
    c.fillStyle = '#ff9f43';
    c.beginPath();
    c.moveTo(-16, -7); c.lineTo(-16 - flick, 0); c.lineTo(-16, 7);
    c.closePath(); c.fill();
    c.fillStyle = '#feca57';
    c.beginPath();
    c.moveTo(-16, -4); c.lineTo(-16 - flick * 0.6, 0); c.lineTo(-16, 4);
    c.closePath(); c.fill();
  }
  // Body.
  c.fillStyle = dark;
  roundRect(c, -19, -11, 38, 22, 6);
  c.fill();
  c.fillStyle = color;
  roundRect(c, -17, -9, 34, 18, 5);
  c.fill();
  // Nose stripe.
  c.fillStyle = 'rgba(255,255,255,0.75)';
  c.fillRect(8, -9, 4, 18);
  // Windshield + rear window.
  c.fillStyle = '#1a2733';
  roundRect(c, -4, -7, 10, 14, 3);
  c.fill();
  roundRect(c, -13, -7, 5, 14, 2);
  c.fill();
  // Spoiler.
  c.fillStyle = dark;
  c.fillRect(-20, -11, 4, 22);
  // Wheels.
  c.fillStyle = '#111111';
  c.fillRect(-12, -12, 8, 4);
  c.fillRect(-12, 8, 8, 4);
  c.fillRect(6, -12, 8, 4);
  c.fillRect(6, 8, 8, 4);
  // Number roundel on the roof.
  c.fillStyle = '#ffffff';
  c.beginPath(); c.arc(-8, 0, 6, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#111111';
  c.font = 'bold 8px sans-serif';
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.fillText(String(number), -8, 0.5);
  if (isPlayer) {
    c.strokeStyle = '#ffffff';
    c.lineWidth = 2.5;
    roundRect(c, -21, -13, 42, 26, 7);
    c.stroke();
  }
  c.restore();
}

function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}

// ---- HUD ----

function drawHud(c, state) {
  const race = state.race;
  const player = race.cars[0];
  const pos = racePosition(player, race.cars);
  const total = race.cars.length;
  c.textBaseline = 'alphabetic';

  // Top-left panel: lap + position.
  panel(c, 16, 14, 250, 84);
  c.fillStyle = '#ffffff';
  c.font = 'bold 26px sans-serif';
  c.textAlign = 'left';
  c.fillText('LAP ' + Math.min(player.lap, race.track.laps) + '/' + race.track.laps,
    30, 48);
  c.font = 'bold 22px sans-serif';
  c.fillStyle = pos === 1 ? '#ffd32a' : '#ffffff';
  c.fillText('P' + pos + ' / ' + total, 30, 78);
  if (player.lap === race.track.laps && !player.finished) {
    c.fillStyle = '#ffd32a';
    c.font = 'bold 15px sans-serif';
    c.fillText('FINAL LAP', 150, 48);
  }

  // Top-centre panel: times.
  panel(c, VIEW_W / 2 - 170, 14, 340, 84);
  c.textAlign = 'center';
  c.fillStyle = '#b2bec3';
  c.font = '13px sans-serif';
  c.fillText('RACE TIME', VIEW_W / 2 - 85, 36);
  c.fillText('LAP', VIEW_W / 2 + 10, 36);
  c.fillText('BEST', VIEW_W / 2 + 95, 36);
  c.fillStyle = '#ffffff';
  c.font = 'bold 20px sans-serif';
  c.fillText(formatTime(race.time), VIEW_W / 2 - 85, 66);
  c.fillText(formatTime(player.currentLapTime), VIEW_W / 2 + 10, 66);
  c.fillStyle = '#2ed573';
  c.fillText(formatTime(player.bestLapTime), VIEW_W / 2 + 95, 66);
  c.textAlign = 'left';

  // Minimap top-right.
  drawMinimap(c, state, VIEW_W - 226, 14, 210, 140);

  // Bottom-right: speed + nitro.
  panel(c, VIEW_W - 236, VIEW_H - 108, 220, 92);
  const kmh = Math.round(Math.abs(player.speed) * 0.42);
  c.fillStyle = '#ffffff';
  c.font = 'bold 40px sans-serif';
  c.textAlign = 'right';
  c.fillText(String(kmh), VIEW_W - 66, VIEW_H - 46);
  c.font = '15px sans-serif';
  c.fillStyle = '#b2bec3';
  c.fillText('km/h', VIEW_W - 30, VIEW_H - 46);
  // Nitro bar.
  c.fillStyle = '#2f3542';
  c.fillRect(VIEW_W - 220, VIEW_H - 36, 188, 12);
  c.fillStyle = player.nitroOn ? '#ff9f43' : '#1e90ff';
  c.fillRect(VIEW_W - 220, VIEW_H - 36, 188 * (player.nitro / 100), 12);
  c.fillStyle = '#ffffff';
  c.font = 'bold 11px sans-serif';
  c.textAlign = 'left';
  c.fillText('NITRO  [SPACE]', VIEW_W - 220, VIEW_H - 42);
  c.textAlign = 'left';

  // Bottom-left: track + mode.
  c.fillStyle = 'rgba(0,0,0,0.45)';
  c.fillRect(16, VIEW_H - 62, 320, 46);
  c.fillStyle = '#ffffff';
  c.font = 'bold 17px sans-serif';
  c.fillText(race.track.name + '  ·  ' + race.modeLabel, 28, VIEW_H - 42);
  c.fillStyle = '#b2bec3';
  c.font = '13px sans-serif';
  const raceLabel = state.championship ?
    'CHAMPIONSHIP RACE ' + state.championship.round + '/3' : 'SINGLE RACE';
  c.fillText(raceLabel + '   —   P pause   ·   M mute', 28, VIEW_H - 24);

  if (player.wrongWay) {
    c.fillStyle = '#ff4757';
    c.font = 'bold 30px sans-serif';
    c.textAlign = 'center';
    c.fillText('WRONG WAY!', VIEW_W / 2, 170);
    c.textAlign = 'left';
  }
  if (race.countdown > 0) {
    const n = Math.ceil(race.countdown);
    c.fillStyle = n === 0 ? '#2ed573' : '#ffffff';
    c.font = 'bold 110px sans-serif';
    c.textAlign = 'center';
    c.fillText(race.countdown <= 0.6 ? 'GO!' : String(n), VIEW_W / 2, VIEW_H / 2 - 40);
    c.textAlign = 'left';
  }
  if (state.flashMessage) {
    c.fillStyle = '#ffd32a';
    c.font = 'bold 26px sans-serif';
    c.textAlign = 'center';
    c.fillText(state.flashMessage, VIEW_W / 2, 210);
    c.textAlign = 'left';
  }
}

function panel(c, x, y, w, h) {
  c.fillStyle = 'rgba(10,14,20,0.62)';
  roundRect(c, x, y, w, h, 10);
  c.fill();
  c.strokeStyle = 'rgba(255,255,255,0.18)';
  c.lineWidth = 1;
  roundRect(c, x, y, w, h, 10);
  c.stroke();
}

function drawMinimap(c, state, x, y, w, h) {
  const track = state.race.track;
  panel(c, x, y, w, h);
  const pad = 14;
  const sx = (w - pad * 2) / (track.bounds.maxX - track.bounds.minX);
  const sy = (h - pad * 2) / (track.bounds.maxY - track.bounds.minY);
  const s = Math.min(sx, sy);
  const ox = x + pad + ((w - pad * 2) - (track.bounds.maxX - track.bounds.minX) * s) / 2;
  const oy = y + pad + ((h - pad * 2) - (track.bounds.maxY - track.bounds.minY) * s) / 2;
  c.strokeStyle = '#dfe4ea';
  c.lineWidth = 4;
  c.lineJoin = 'round';
  c.beginPath();
  track.points.forEach(function (p, i) {
    const px = ox + (p.x - track.bounds.minX) * s;
    const py = oy + (p.y - track.bounds.minY) * s;
    if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
  });
  c.closePath();
  c.stroke();
  // Start line tick.
  const st = pointAtDistance(track, 0);
  c.fillStyle = '#ffd32a';
  c.beginPath();
  c.arc(ox + (st.x - track.bounds.minX) * s, oy + (st.y - track.bounds.minY) * s, 4, 0, Math.PI * 2);
  c.fill();
  // Cars.
  state.race.cars.forEach(function (car, i) {
    c.fillStyle = i === 0 ? '#ffffff' : car.color;
    c.beginPath();
    c.arc(ox + (car.x - track.bounds.minX) * s, oy + (car.y - track.bounds.minY) * s,
      i === 0 ? 5 : 3.5, 0, Math.PI * 2);
    c.fill();
  });
}

// ---- Screens ----

function drawMenu(c, state) {
  const track = state.tracks[state.selectedTrack];
  // Track preview: draw the ground canvas scaled into the right panel.
  c.fillStyle = '#10141c';
  c.fillRect(0, 0, VIEW_W, VIEW_H);
  const ground = state.groundCanvases[state.selectedTrack];
  const pw = 560;
  const ph = 430;
  const px = VIEW_W - pw - 40;
  const py = 150;
  c.save();
  c.beginPath();
  roundRect(c, px - 8, py - 8, pw + 16, ph + 16, 12);
  c.clip();
  const gs = Math.min(pw / ground.w, ph / ground.h);
  const gx = px + (pw - ground.w * gs) / 2;
  const gy = py + (ph - ground.h * gs) / 2;
  c.drawImage(ground.canvas, gx, gy, ground.w * gs, ground.h * gs);
  c.restore();
  c.strokeStyle = 'rgba(255,255,255,0.25)';
  c.lineWidth = 1;
  roundRect(c, px - 8, py - 8, pw + 16, ph + 16, 12);
  c.stroke();

  // Title block.
  c.fillStyle = '#ffd32a';
  c.font = 'bold 64px sans-serif';
  c.textAlign = 'left';
  c.fillText('VELOCITY', 48, 110);
  c.fillStyle = '#ffffff';
  c.fillText('DRIFT', 48, 172);
  c.fillStyle = '#b2bec3';
  c.font = '18px sans-serif';
  c.fillText('5 tracks  ·  6 cars  ·  7 rivals  ·  nitro + drift', 48, 206);
  c.fillStyle = '#2ed573';
  c.font = 'bold 16px sans-serif';
  c.fillText('★  Top-down arcade racer — championship & time trial', 48, 232);

  // Mode buttons.
  state.menuButtons = [];
  menuButton(c, state, 48, 260, 300, 52, 'CHAMPIONSHIP', 'champ',
    state.mode === 'champ');
  menuButton(c, state, 48, 322, 300, 52, 'TIME TRIAL', 'trial',
    state.mode === 'trial');
  menuButton(c, state, 48, 384, 300, 52, 'SINGLE RACE', 'single',
    state.mode === 'single');
  // Track picker.
  c.fillStyle = '#ffffff';
  c.font = 'bold 16px sans-serif';
  c.fillText('TRACK', 48, 478);
  state.trackButtons = [];
  state.tracks.forEach(function (t, i) {
    const bx = 48 + (i % 3) * 190;
    const by = 492 + Math.floor(i / 3) * 46;
    const selected = state.selectedTrack === i;
    c.fillStyle = selected ? '#ffd32a' : 'rgba(255,255,255,0.12)';
    roundRect(c, bx, by, 178, 38, 8);
    c.fill();
    c.fillStyle = selected ? '#111111' : '#ffffff';
    c.font = 'bold 14px sans-serif';
    c.fillText((i + 1) + '. ' + t.name, bx + 12, by + 24);
    state.trackButtons.push({ x: bx, y: by, w: 178, h: 38, track: i });
  });
  // Car picker.
  c.fillStyle = '#ffffff';
  c.font = 'bold 16px sans-serif';
  c.fillText('CAR', 48, 620);
  state.carButtons = [];
  CARS.forEach(function (car, i) {
    const bx = 48 + i * 96;
    const by = 632;
    const selected = state.selectedCar === i;
    c.fillStyle = car.color;
    roundRect(c, bx, by, 84, 44, 8);
    c.fill();
    if (selected) {
      c.strokeStyle = '#ffffff';
      c.lineWidth = 3;
      roundRect(c, bx - 2, by - 2, 88, 48, 9);
      c.stroke();
    }
    c.fillStyle = '#ffffff';
    c.font = 'bold 12px sans-serif';
    c.textAlign = 'center';
    c.fillText(car.name, bx + 42, by + 27);
    c.textAlign = 'left';
    state.carButtons.push({ x: bx, y: by, w: 84, h: 44, car: i });
  });
  // Start hint + controls footer.
  c.fillStyle = '#ffd32a';
  c.font = 'bold 20px sans-serif';
  c.fillText('Press ENTER or click START to race', 48, 700);
  state.startButton = { x: 380, y: 260, w: 220, h: 166 };
  c.fillStyle = '#2ed573';
  roundRect(c, 380, 260, 220, 166, 12);
  c.fill();
  c.fillStyle = '#06281a';
  c.font = 'bold 34px sans-serif';
  c.textAlign = 'center';
  c.fillText('START', 490, 322);
  c.font = '15px sans-serif';
  c.fillText('3 laps · 8 cars', 490, 352);
  c.fillText('Arrows / WASD drive', 490, 378);
  c.fillText('SPACE nitro · P pause', 490, 402);
  c.textAlign = 'left';
  // Track tagline under preview.
  c.fillStyle = '#ffffff';
  c.font = 'bold 18px sans-serif';
  c.textAlign = 'center';
  c.fillText(track.name + ' — ' + track.tagline, px + pw / 2, py + ph + 34);
  c.textAlign = 'left';
}

function menuButton(c, state, x, y, w, h, label, mode, selected) {
  c.fillStyle = selected ? '#1e90ff' : 'rgba(255,255,255,0.12)';
  roundRect(c, x, y, w, h, 10);
  c.fill();
  c.fillStyle = '#ffffff';
  c.font = 'bold 19px sans-serif';
  c.textAlign = 'left';
  c.fillText(label, x + 18, y + 33);
  state.menuButtons.push({ x: x, y: y, w: w, h: h, mode: mode });
}

function drawPause(c, state) {
  c.fillStyle = 'rgba(5,8,14,0.72)';
  c.fillRect(0, 0, VIEW_W, VIEW_H);
  c.fillStyle = '#ffffff';
  c.font = 'bold 54px sans-serif';
  c.textAlign = 'center';
  c.fillText('PAUSED', VIEW_W / 2, 300);
  c.font = '20px sans-serif';
  c.fillStyle = '#b2bec3';
  c.fillText('P / Esc — resume      R — restart race      Q — quit to menu', VIEW_W / 2, 350);
  c.textAlign = 'left';
}

function drawResults(c, state) {
  const race = state.race;
  c.fillStyle = 'rgba(5,8,14,0.78)';
  c.fillRect(0, 0, VIEW_W, VIEW_H);
  const px = 300;
  const py = 90;
  const pw = 680;
  const ph = 520;
  panel(c, px, py, pw, ph);
  c.fillStyle = '#ffd32a';
  c.font = 'bold 34px sans-serif';
  c.textAlign = 'center';
  const playerPos = racePosition(race.cars[0], race.cars);
  c.fillText(playerPos === 1 ? 'YOU WIN!' : 'RACE RESULTS', VIEW_W / 2, py + 52);
  c.textAlign = 'left';
  c.fillStyle = '#b2bec3';
  c.font = '15px sans-serif';
  c.fillText(race.track.name + '  ·  ' + race.modeLabel + '  ·  ' +
    race.track.laps + ' laps', px + 30, py + 84);
  // Table header.
  c.fillStyle = '#ffffff';
  c.font = 'bold 16px sans-serif';
  c.fillText('POS', px + 30, py + 118);
  c.fillText('DRIVER', px + 100, py + 118);
  c.fillText('CAR', px + 300, py + 118);
  c.fillText('BEST LAP', px + 450, py + 118);
  c.fillText('TIME / GAP', px + 570, py + 118);
  c.strokeStyle = 'rgba(255,255,255,0.25)';
  c.beginPath(); c.moveTo(px + 30, py + 128); c.lineTo(px + pw - 30, py + 128); c.stroke();
  const order = race.cars.slice().sort(function (a, b) {
    if (a.finished && b.finished) return a.finishTime - b.finishTime;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return (b.lap * 1000000 + b.progressUnwrapped) - (a.lap * 1000000 + a.progressUnwrapped);
  });
  const winnerTime = order[0].finishTime || race.time;
  order.forEach(function (car, i) {
    const y = py + 156 + i * 38;
    const isPlayer = car === race.cars[0];
    if (isPlayer) {
      c.fillStyle = 'rgba(255,211,42,0.16)';
      c.fillRect(px + 16, y - 22, pw - 32, 34);
    }
    c.fillStyle = i === 0 ? '#ffd32a' : '#ffffff';
    c.font = 'bold 17px sans-serif';
    c.fillText(String(i + 1), px + 30, y);
    c.fillStyle = isPlayer ? '#ffd32a' : '#ffffff';
    c.fillText(car.driverName, px + 100, y);
    c.fillStyle = car.color;
    c.fillRect(px + 300, y - 13, 16, 16);
    c.fillStyle = '#ffffff';
    c.font = '16px sans-serif';
    c.fillText(car.carName, px + 322, y);
    c.fillText(formatTime(car.bestLapTime), px + 450, y);
    const gap = car.finished ? car.finishTime - winnerTime : 0;
    c.fillText(car.finished ? (i === 0 ? formatTime(car.finishTime) : formatGap(gap)) : 'DNF',
      px + 570, y);
  });
  c.fillStyle = '#b2bec3';
  c.font = '16px sans-serif';
  c.textAlign = 'center';
  const next = state.championship ?
    (state.championship.round < 3 ? 'ENTER — next race' : 'ENTER — championship standings') :
    'ENTER — back to menu';
  c.fillText(next + '      R — race again', VIEW_W / 2, py + ph - 22);
  c.textAlign = 'left';
}

function drawStandings(c, state) {
  const champ = state.championship;
  c.fillStyle = 'rgba(5,8,14,0.82)';
  c.fillRect(0, 0, VIEW_W, VIEW_H);
  const px = 300;
  const py = 80;
  const pw = 680;
  const ph = 540;
  panel(c, px, py, pw, ph);
  c.fillStyle = '#ffd32a';
  c.font = 'bold 34px sans-serif';
  c.textAlign = 'center';
  c.fillText('CHAMPIONSHIP STANDINGS', VIEW_W / 2, py + 52);
  c.textAlign = 'left';
  c.fillStyle = '#b2bec3';
  c.font = '15px sans-serif';
  c.fillText('3 races  ·  points 10-8-6-5-4-3-2-1  ·  Velocity Drift Championship',
    px + 30, py + 84);
  c.fillStyle = '#ffffff';
  c.font = 'bold 16px sans-serif';
  c.fillText('POS', px + 30, py + 118);
  c.fillText('DRIVER', px + 100, py + 118);
  c.fillText('WINS', px + 380, py + 118);
  c.fillText('BEST LAP', px + 470, py + 118);
  c.fillText('POINTS', px + 580, py + 118);
  c.strokeStyle = 'rgba(255,255,255,0.25)';
  c.beginPath(); c.moveTo(px + 30, py + 128); c.lineTo(px + pw - 30, py + 128); c.stroke();
  const order = champ.table.slice().sort(function (a, b) { return b.points - a.points; });
  order.forEach(function (row, i) {
    const y = py + 156 + i * 44;
    const isPlayer = row.isPlayer;
    if (isPlayer) {
      c.fillStyle = 'rgba(255,211,42,0.16)';
      c.fillRect(px + 16, y - 24, pw - 32, 38);
    }
    c.fillStyle = i === 0 ? '#ffd32a' : '#ffffff';
    c.font = 'bold 19px sans-serif';
    c.fillText(String(i + 1), px + 30, y);
    c.fillStyle = isPlayer ? '#ffd32a' : '#ffffff';
    c.fillText(row.name, px + 100, y);
    c.fillStyle = '#ffffff';
    c.font = '17px sans-serif';
    c.fillText(String(row.wins), px + 380, y);
    c.fillText(formatTime(row.bestLap), px + 470, y);
    c.font = 'bold 19px sans-serif';
    c.fillText(String(row.points), px + 580, y);
  });
  c.fillStyle = '#b2bec3';
  c.font = '16px sans-serif';
  c.textAlign = 'center';
  c.fillText('ENTER — back to menu      R — run the championship again', VIEW_W / 2, py + ph - 22);
  c.textAlign = 'left';
}
