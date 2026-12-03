// audio.js — all sound is synthesized with WebAudio: engine hum, skid,
// nitro whoosh, collision thud, countdown beeps and a small bass loop.
// No audio files are loaded, so the game stays fully offline.
function AudioEngine() {
  this.ctx = null;
  this.muted = false;
  this.engineOsc = null;
  this.engineOsc2 = null;
  this.engineGain = null;
  this.skidGain = null;
  this.musicTimer = null;
  this.musicStep = 0;
}

AudioEngine.prototype.init = function () {
  if (this.ctx) return;
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    this.ctx = new AC();
    // Engine: two detuned sawtooths through a lowpass.
    this.engineGain = this.ctx.createGain();
    this.engineGain.gain.value = 0;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 900;
    this.engineOsc = this.ctx.createOscillator();
    this.engineOsc.type = 'sawtooth';
    this.engineOsc.frequency.value = 60;
    this.engineOsc2 = this.ctx.createOscillator();
    this.engineOsc2.type = 'square';
    this.engineOsc2.frequency.value = 90;
    const g2 = this.ctx.createGain();
    g2.gain.value = 0.4;
    this.engineOsc.connect(filter);
    this.engineOsc2.connect(g2);
    g2.connect(filter);
    filter.connect(this.engineGain);
    this.engineGain.connect(this.ctx.destination);
    this.engineOsc.start();
    this.engineOsc2.start();
    // Skid: looped noise through a bandpass.
    const noiseLen = this.ctx.sampleRate * 1;
    const noiseBuf = this.ctx.createBuffer(1, noiseLen, this.ctx.sampleRate);
    const data = noiseBuf.getChannelData(0);
    let seed = 12345;
    for (let i = 0; i < noiseLen; i++) {
      seed = (seed * 16807) % 2147483647;
      data[i] = (seed / 2147483647) * 2 - 1;
    }
    const noise = this.ctx.createBufferSource();
    noise.buffer = noiseBuf;
    noise.loop = true;
    const band = this.ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = 1100;
    this.skidGain = this.ctx.createGain();
    this.skidGain.gain.value = 0;
    noise.connect(band);
    band.connect(this.skidGain);
    this.skidGain.connect(this.ctx.destination);
    noise.start();
  } catch (e) {
    this.ctx = null;
  }
};

AudioEngine.prototype.resume = function () {
  if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume();
};

// Engine pitch follows speed; skid noise follows drifting.
AudioEngine.prototype.setEngine = function (speed, topSpeed, drifting, nitroOn) {
  if (!this.ctx || this.muted) return;
  const t = this.ctx.currentTime;
  const ratio = Math.max(0, Math.min(1, speed / topSpeed));
  const freq = 55 + ratio * 165 + (nitroOn ? 40 : 0);
  this.engineOsc.frequency.setTargetAtTime(freq, t, 0.05);
  this.engineOsc2.frequency.setTargetAtTime(freq * 1.5, t, 0.05);
  this.engineGain.gain.setTargetAtTime(0.05 + ratio * 0.05, t, 0.08);
  this.skidGain.gain.setTargetAtTime(drifting ? 0.06 : 0, t, 0.05);
};

AudioEngine.prototype.beep = function (freq, dur, vol) {
  if (!this.ctx || this.muted) return;
  const t = this.ctx.currentTime;
  const osc = this.ctx.createOscillator();
  const gain = this.ctx.createGain();
  osc.type = 'sine';
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(vol || 0.18, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(gain);
  gain.connect(this.ctx.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
};

AudioEngine.prototype.thud = function () {
  if (!this.ctx || this.muted) return;
  const t = this.ctx.currentTime;
  const osc = this.ctx.createOscillator();
  const gain = this.ctx.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(120, t);
  osc.frequency.exponentialRampToValueAtTime(45, t + 0.18);
  gain.gain.setValueAtTime(0.3, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
  osc.connect(gain);
  gain.connect(this.ctx.destination);
  osc.start(t);
  osc.stop(t + 0.22);
};

AudioEngine.prototype.whoosh = function () {
  if (!this.ctx || this.muted) return;
  const t = this.ctx.currentTime;
  const len = this.ctx.sampleRate * 0.5;
  const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
  const d = buf.getChannelData(0);
  let seed = 999;
  for (let i = 0; i < len; i++) {
    seed = (seed * 16807) % 2147483647;
    d[i] = (seed / 2147483647) * 2 - 1;
  }
  const src = this.ctx.createBufferSource();
  src.buffer = buf;
  const filter = this.ctx.createBiquadFilter();
  filter.type = 'highpass';
  filter.frequency.setValueAtTime(400, t);
  filter.frequency.exponentialRampToValueAtTime(3000, t + 0.4);
  const gain = this.ctx.createGain();
  gain.gain.setValueAtTime(0.22, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.45);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(this.ctx.destination);
  src.start(t);
};

// A tiny 8-step bass + lead loop (Am - F - C - G), scheduled ahead.
AudioEngine.prototype.startMusic = function () {
  if (!this.ctx || this.musicTimer) return;
  const bassNotes = [55, 55, 43.65, 43.65, 65.41, 65.41, 49, 49];
  const leadNotes = [220, 261.63, 329.63, 440, 329.63, 261.63, 220, 196];
  const stepDur = 60 / 116 / 2;
  const self = this;
  this.musicTimer = setInterval(function () {
    if (!self.ctx || self.muted) return;
    const t = self.ctx.currentTime + 0.05;
    const i = self.musicStep % 8;
    const bass = self.ctx.createOscillator();
    const bg = self.ctx.createGain();
    bass.type = 'triangle';
    bass.frequency.value = bassNotes[i];
    bg.gain.setValueAtTime(0.09, t);
    bg.gain.exponentialRampToValueAtTime(0.001, t + stepDur);
    bass.connect(bg);
    bg.connect(self.ctx.destination);
    bass.start(t);
    bass.stop(t + stepDur);
    if (i % 2 === 0) {
      const lead = self.ctx.createOscillator();
      const lg = self.ctx.createGain();
      lead.type = 'square';
      lead.frequency.value = leadNotes[i];
      lg.gain.setValueAtTime(0.03, t);
      lg.gain.exponentialRampToValueAtTime(0.001, t + stepDur * 1.8);
      lead.connect(lg);
      lg.connect(self.ctx.destination);
      lead.start(t);
      lead.stop(t + stepDur * 1.8);
    }
    self.musicStep += 1;
  }, stepDur * 1000);
};

AudioEngine.prototype.toggleMute = function () {
  this.muted = !this.muted;
  if (this.ctx) {
    const t = this.ctx.currentTime;
    if (this.engineGain) this.engineGain.gain.setTargetAtTime(this.muted ? 0 : 0.08, t, 0.05);
    if (this.skidGain) this.skidGain.gain.setTargetAtTime(0, t, 0.05);
  }
  return this.muted;
};
