'use strict';
/* ============================================================================
   AURORA FREIGHT: 14 Fjords, 42 Sky-Gates, 6 Blizzards, 4 Ice Runways
   ----------------------------------------------------------------------------
   A hand-written Canvas 2D pseudo-3D flight game. No libraries, no network,
   no build step: open index.html and fly. You pilot a red twin-prop ski-plane
   hauling freight between 14 named fjord outposts under the aurora borealis.

   SCOPE, IN NUMBERS
   - 3 missions (Aurora Night, Polar Dawn, Blizzard Dusk), 14 sky-gates each
     = 42 numbered glowing ring gates, flown in order, gold beacon on the next.
   - 14 named fjord outposts with lit cabins, pine forest, icebergs, a
     lighthouse with a sweeping beam, wheeling snow owls and falling snow.
   - 6 blizzard cells (3 per storm mission): white-out snow, turbulence that
     shakes the airframe, hull damage, and a risk bonus for every second inside.
   - 4 ice runways with edge lights, approach strobes, PAPI lights and a
     windsock; every landing is graded GREASED IT / SMOOTH / FIRM / CRASHED.
   - 2 cameras: a big chase view (the ski-plane fills the frame, banking,
     props spinning, nav lights blinking) and a cockpit (key C) with 6 lit
     gauges, a moving yoke, throttle quadrant and STALL/BLIZZARD/GEAR/FREIGHT
     annunciators. HUD: altitude / speed / heading tapes, compass ribbon,
     gate pips, combo multiplier, fuel, hull, target arrow and a sweeping
     radar map of all 14 fjords.
   - Flight model: bank-and-turn, pitch, throttle, stall below 62 kt, fuel
     burn, hull damage, combo scoring, synthesized WebAudio (engine, wind,
     gate chime, blizzard roar, landing thump). Keyboard + mouse, pause,
     restart, mute.
   - Deterministic screenshot modes (?shot=cover|runway|storm|cockpit&seed=N)
     render the densest gameplay scenes with a seeded RNG and a frozen clock,
     no input needed — the store screenshots are real frames of this code.
   ============================================================================ */

// ---------------------------------------------------------------- constants
const VIEW_W = 1280, VIEW_H = 480;          // internal render resolution
const FOCAL = 620;                          // perspective focal length (px)
const WORLD_RADIUS = 5200;                  // playable disc radius (metres)
const GATE_RADIUS = 46;                     // sky-gate ring radius (metres)
const GATES_PER_MISSION = 14;               // 3 missions x 14 = 42 sky-gates
const STALL_SPEED_KT = 62;                  // below this the wing stalls
const MAX_SPEED_KT = 215;
const MISSIONS = [
  { name: 'MISSION 1 · AURORA NIGHT',  skyTop: '#04142e', skyMid: '#0a2c52', skyLow: '#17557e',
    groundSnow: '#cfe6f4', groundIce: '#9fd0e8', water: '#0d3a5e', aurora: 1.0,  blizzards: 2, sun: 0 },
  { name: 'MISSION 2 · POLAR DAWN',    skyTop: '#1c2f5e', skyMid: '#7a4a7e', skyLow: '#ff9a5c',
    groundSnow: '#f2e4ee', groundIce: '#c9cdea', water: '#274a7a', aurora: 0.45, blizzards: 2, sun: 1 },
  { name: 'MISSION 3 · BLIZZARD DUSK', skyTop: '#0a1a33', skyMid: '#16324f', skyLow: '#2c5a7a',
    groundSnow: '#dcecf6', groundIce: '#a8cfe4', water: '#0a3050', aurora: 0.7,  blizzards: 2, sun: 0 },
];                                          // 2 + 2 + 2 = 6 blizzard cells
const FJORD_NAMES = ['TROMS HAVEN', 'LYNGEN', 'SENJA', 'ALTA FJORD', 'HAMMERFEST', 'KIRKENES',
  'VARDØ', 'NORDKAPP', 'SØRØYA', 'LOFOTEN', 'VESTERÅLEN', 'FINNMARK', 'PORSANGER', 'TANA'];
const RUNWAY_NAMES = ['TROMS HAVEN ICE', 'ALTA FJORD ICE', 'NORDKAPP ICE', 'LOFOTEN ICE'];

// ------------------------------------------------------------ seeded random
function makeSeededRng(seed) {              // mulberry32: same world every load
  let a = seed >>> 0;
  return function rng() {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;
const wrapAngle = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const dist2d = (ax, az, bx, bz) => Math.hypot(ax - bx, az - bz);

// ------------------------------------------------------------------- canvas
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
function fitCanvasToWindow() {
  const s = Math.min(window.innerWidth / VIEW_W, window.innerHeight / VIEW_H);
  canvas.style.width = Math.floor(VIEW_W * s) + 'px';
  canvas.style.height = Math.floor(VIEW_H * s) + 'px';
}
window.addEventListener('resize', fitCanvasToWindow);
fitCanvasToWindow();

// -------------------------------------------------------------- world build
// One fixed arctic world (seeded): 14 fjord outposts ringed by snowy peaks,
// pine forest, icebergs on dark fjord water, 4 ice runways, a lighthouse.
const worldRng = makeSeededRng(20261220);
const fjords = FJORD_NAMES.map((name, i) => {
  const ang = (i / FJORD_NAMES.length) * Math.PI * 2 + worldRng() * 0.3;
  const rad = 850 + worldRng() * 1850;
  return { name, x: Math.cos(ang) * rad, z: Math.sin(ang) * rad,
           peakH: 210 + worldRng() * 300, cabins: 3 + Math.floor(worldRng() * 6),
           seed: Math.floor(worldRng() * 1e9) };
});
const runways = [0, 3, 7, 9].map((fjordIdx, i) => {   // 4 ice runways
  const f = fjords[fjordIdx];
  return { name: RUNWAY_NAMES[i], x: f.x + 420, z: f.z + 260,
           heading: worldRng() * Math.PI * 2, length: 620, width: 64 };
});
const lighthouse = { x: fjords[9].x - 520, z: fjords[9].z - 380, h: 120 };
const pineTrees = [];                        // scattered spruce forest
for (let i = 0; i < 900; i++) {
  const a = worldRng() * Math.PI * 2, r = Math.sqrt(worldRng()) * WORLD_RADIUS;
  pineTrees.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, h: 22 + worldRng() * 30 });
}
const icebergs = [];
for (let i = 0; i < 130; i++) {
  const a = worldRng() * Math.PI * 2, r = Math.sqrt(worldRng()) * WORLD_RADIUS;
  icebergs.push({ x: Math.cos(a) * r, z: Math.sin(a) * r, w: 40 + worldRng() * 130, h: 14 + worldRng() * 42 });
}
const snowOwls = [];
for (let i = 0; i < 26; i++) {
  snowOwls.push({ cx: (worldRng() - 0.5) * 6000, cz: (worldRng() - 0.5) * 6000,
                  r: 120 + worldRng() * 260, h: 120 + worldRng() * 220,
                  phase: worldRng() * Math.PI * 2, speed: 0.15 + worldRng() * 0.25 });
}
const stars = [];
for (let i = 0; i < 340; i++) stars.push({ x: worldRng(), y: worldRng() * 0.62, r: worldRng() * 1.6 + 0.4, tw: worldRng() * 9 });

// ------------------------------------------------------------- mission plan
// Each mission: a chain of 14 gates hopping fjord to fjord, 2 blizzard cells
// parked on the route, then a landing on the nearest ice runway.
function buildMission(missionIndex) {
  const rng = makeSeededRng(7700 + missionIndex * 131);
  const order = fjords.map((_, i) => i);
  for (let i = order.length - 1; i > 0; i--) {           // seeded shuffle
    const j = Math.floor(rng() * (i + 1));
    [order[i], order[j]] = [order[j], order[i]];
  }
  const gates = [];
  for (let g = 0; g < GATES_PER_MISSION; g++) {
    const f = fjords[order[g]];
    gates.push({ x: f.x + (rng() - 0.5) * 500, z: f.z + (rng() - 0.5) * 500,
                 alt: 240 + rng() * 480, fjord: f.name, done: false });
  }
  const blizzards = [];
  for (let b = 0; b < MISSIONS[missionIndex].blizzards; b++) {
    const g = gates[3 + b * 6];
    blizzards.push({ x: g.x + (rng() - 0.5) * 700, z: g.z + (rng() - 0.5) * 700,
                     radius: 620 + rng() * 260, seed: Math.floor(rng() * 1e9) });
  }
  let runway = runways[0], best = 1e18;
  for (const r of runways) {
    const d = dist2d(gates[GATES_PER_MISSION - 1].x, gates[GATES_PER_MISSION - 1].z, r.x, r.z);
    if (d < best) { best = d; runway = r; }
  }
  return { gates, blizzards, runway };
}

// ---------------------------------------------------------------- game state
const plane = { x: 0, z: -2600, alt: 420, heading: 0, bank: 0, pitch: 0,
                speedKt: 128, throttle: 0.62, vy: 0 };
const game = {
  mode: 'title',            // title | flying | landing | debrief | crashed
  missionIndex: 0, mission: null, nextGate: 0, camera: 'chase',
  score: 0, combo: 1, comboTimer: 0, fuel: 100, hull: 100,
  timeSec: 0, clock: 0, paused: false, muted: false, message: '', messageTimer: 0,
  landingGrade: '', inBlizzard: false, stalled: false, shake: 0, flash: 0,
  gatesClearedTotal: 0, blizzardSeconds: 0,
};
const keys = {};
let mouseSteer = null;      // {x:-1..1, y:-1..1} while the mouse is held/moved

function startMission(missionIndex) {
  game.missionIndex = missionIndex;
  game.mission = buildMission(missionIndex);
  game.nextGate = 0;
  game.fuel = 100; game.hull = 100; game.combo = 1; game.comboTimer = 0;
  game.mode = 'flying'; game.landingGrade = '';
  const g0 = game.mission.gates[0];
  plane.x = g0.x - Math.sin(0) * 0; plane.z = g0.z - 1500;
  plane.alt = g0.alt; plane.heading = Math.atan2(g0.x - plane.x, g0.z - plane.z);
  plane.bank = 0; plane.pitch = 0; plane.speedKt = 132; plane.throttle = 0.66; plane.vy = 0;
  showMessage(MISSIONS[missionIndex].name + ' — thread 14 sky-gates, then land on ' + game.mission.runway.name);
}
function showMessage(text) { game.message = text; game.messageTimer = 4.2; }

// ------------------------------------------------- synthesized WebAudio SFX
// No audio files: engine drone, wind, gate chime, blizzard roar, thump.
const audio = { ctx: null, engineOsc: null, engineGain: null, windGain: null, roarGain: null };
function initAudio() {
  if (audio.ctx || typeof AudioContext === 'undefined') return;
  try {
    const ac = new AudioContext();
    audio.ctx = ac;
    const master = ac.createGain(); master.gain.value = 0.5; master.connect(ac.destination);
    audio.master = master;
    audio.engineOsc = ac.createOscillator(); audio.engineOsc.type = 'sawtooth';
    const engineFilter = ac.createBiquadFilter(); engineFilter.type = 'lowpass'; engineFilter.frequency.value = 420;
    audio.engineGain = ac.createGain(); audio.engineGain.gain.value = 0.0;
    audio.engineOsc.connect(engineFilter).connect(audio.engineGain).connect(master);
    audio.engineOsc.start();
    const noiseBuffer = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const makeNoise = (freq, type) => {
      const src = ac.createBufferSource(); src.buffer = noiseBuffer; src.loop = true;
      const filter = ac.createBiquadFilter(); filter.type = type; filter.frequency.value = freq;
      const gain = ac.createGain(); gain.gain.value = 0;
      src.connect(filter).connect(gain).connect(master); src.start();
      return gain;
    };
    audio.windGain = makeNoise(900, 'bandpass');
    audio.roarGain = makeNoise(240, 'lowpass');
  } catch (e) { audio.ctx = null; }
}
function playChime(combo) {
  if (!audio.ctx || game.muted) return;
  const ac = audio.ctx, t = ac.currentTime;
  [880, 1320].forEach((freq, i) => {
    const osc = ac.createOscillator(), gain = ac.createGain();
    osc.type = 'sine'; osc.frequency.value = freq * (1 + combo * 0.03);
    gain.gain.setValueAtTime(0.22, t + i * 0.09);
    gain.gain.exponentialRampToValueAtTime(0.001, t + i * 0.09 + 0.5);
    osc.connect(gain).connect(audio.master); osc.start(t + i * 0.09); osc.stop(t + i * 0.09 + 0.55);
  });
}
function playThump(hard) {
  if (!audio.ctx || game.muted) return;
  const ac = audio.ctx, t = ac.currentTime;
  const osc = ac.createOscillator(), gain = ac.createGain();
  osc.type = 'sine';
  osc.frequency.setValueAtTime(hard ? 90 : 65, t);
  osc.frequency.exponentialRampToValueAtTime(32, t + 0.35);
  gain.gain.setValueAtTime(hard ? 0.6 : 0.35, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
  osc.connect(gain).connect(audio.master); osc.start(t); osc.stop(t + 0.45);
}
function updateAudio() {
  if (!audio.ctx) return;
  const on = !game.muted && (game.mode === 'flying' || game.mode === 'landing');
  audio.engineGain.gain.value = on ? 0.05 + plane.throttle * 0.06 : 0;
  audio.engineOsc.frequency.value = 55 + plane.throttle * 85;
  audio.windGain.gain.value = on ? clamp(plane.speedKt / MAX_SPEED_KT, 0, 1) * 0.10 : 0;
  audio.roarGain.gain.value = on && game.inBlizzard ? 0.30 : 0;
}

// --------------------------------------------------------------------- input
window.addEventListener('keydown', (e) => {
  keys[e.key.toLowerCase()] = true;
  initAudio();
  if (e.key.toLowerCase() === 'c') game.camera = game.camera === 'chase' ? 'cockpit' : 'chase';
  if (e.key.toLowerCase() === 'p') game.paused = !game.paused;
  if (e.key.toLowerCase() === 'm') game.muted = !game.muted;
  if (e.key.toLowerCase() === 'r' && game.mode !== 'title') startMission(game.missionIndex);
  if (e.key === 'Enter') advanceGameFlow();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(e.key.toLowerCase())) e.preventDefault();
});
window.addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });
canvas.addEventListener('mousemove', (e) => {
  const rect = canvas.getBoundingClientRect();
  mouseSteer = { x: clamp(((e.clientX - rect.left) / rect.width) * 2 - 1, -1, 1),
                 y: clamp(((e.clientY - rect.top) / rect.height) * 2 - 1, -1, 1) };
});
canvas.addEventListener('mouseleave', () => { mouseSteer = null; });
canvas.addEventListener('click', () => { initAudio(); if (game.mode !== 'flying') advanceGameFlow(); });

function advanceGameFlow() {
  if (game.mode === 'title') startMission(0);
  else if (game.mode === 'debrief') {
    if (game.missionIndex < MISSIONS.length - 1) startMission(game.missionIndex + 1);
    else { game.score = 0; game.gatesClearedTotal = 0; startMission(0); }
  } else if (game.mode === 'crashed') startMission(game.missionIndex);
}

// ------------------------------------------------------------- flight model
function updateFlight(dt) {
  if (game.mode !== 'flying' && game.mode !== 'landing') return;
  // --- controls: bank to turn, pitch to climb, shift/ctrl throttle
  let bankInput = 0, pitchInput = 0;
  if (keys['arrowleft'] || keys['a']) bankInput -= 1;
  if (keys['arrowright'] || keys['d']) bankInput += 1;
  if (keys['arrowup'] || keys['w']) pitchInput += 1;
  if (keys['arrowdown'] || keys['s']) pitchInput -= 1;
  if (mouseSteer && bankInput === 0 && pitchInput === 0) {
    bankInput = clamp(mouseSteer.x * 1.6, -1, 1);
    pitchInput = clamp(-mouseSteer.y * 1.4, -1, 1);
  }
  if (keys['shift']) plane.throttle = clamp(plane.throttle + dt * 0.55, 0, 1);
  if (keys['control']) plane.throttle = clamp(plane.throttle - dt * 0.55, 0, 1);

  // --- blizzard turbulence shakes the controls and chews the hull
  game.inBlizzard = game.mission.blizzards.some(
    (b) => dist2d(plane.x, plane.z, b.x, b.z) < b.radius && plane.alt < 950);
  const turbulence = game.inBlizzard ? Math.sin(game.clock * 13.7) * 0.35 + Math.sin(game.clock * 7.1) * 0.25 : 0;
  game.shake = lerp(game.shake, game.inBlizzard ? 7 : 0, dt * 3);
  if (game.inBlizzard) {
    game.hull = Math.max(0, game.hull - dt * 2.6);
    game.blizzardSeconds += dt;
    game.score += dt * 14 * game.combo;                    // risk bonus
  }

  plane.bank = lerp(plane.bank, bankInput * 0.95 + turbulence * 0.4, dt * 4.5);
  plane.pitch = lerp(plane.pitch, pitchInput * 0.42 + turbulence * 0.16, dt * 3.5);
  plane.heading += Math.sin(plane.bank) * dt * 0.85;        // bank-and-turn

  // --- speed, stall, climb
  const targetSpeed = 42 + plane.throttle * (MAX_SPEED_KT - 42) - plane.pitch * 46;
  plane.speedKt = lerp(plane.speedKt, targetSpeed, dt * 0.55);
  game.stalled = plane.speedKt < STALL_SPEED_KT && plane.alt > 26;
  const lift = game.stalled ? -26 : Math.sin(plane.pitch) * plane.speedKt * 0.62;
  plane.vy = lerp(plane.vy, lift, dt * 2.2);
  plane.alt += plane.vy * dt;
  const speedMs = plane.speedKt * 0.514;
  plane.x += Math.sin(plane.heading) * speedMs * dt;
  plane.z += Math.cos(plane.heading) * speedMs * dt;
  const fromCentre = Math.hypot(plane.x, plane.z);
  if (fromCentre > WORLD_RADIUS) {                          // gentle turn-back wall
    plane.x *= WORLD_RADIUS / fromCentre; plane.z *= WORLD_RADIUS / fromCentre;
    showMessage('Edge of the fjords — turn back, freight waits for no one');
  }
  game.fuel = Math.max(0, game.fuel - dt * (0.045 + plane.throttle * 0.085));  // ~11 min endurance
  if (game.fuel <= 0) plane.throttle = Math.max(0, plane.throttle - dt * 0.4);
  if (game.comboTimer > 0) { game.comboTimer -= dt; if (game.comboTimer <= 0) game.combo = 1; }

  checkGatePassage();
  checkGroundContact();
  if (game.hull <= 0) crashPlane('The blizzard shook the airframe apart');
}

function checkGatePassage() {
  if (game.mode !== 'flying' || game.nextGate >= GATES_PER_MISSION) return;
  const gate = game.mission.gates[game.nextGate];
  const d = dist2d(plane.x, plane.z, gate.x, gate.z);
  if (d < GATE_RADIUS + 14 && Math.abs(plane.alt - gate.alt) < GATE_RADIUS + 10) {
    gate.done = true;
    game.nextGate++;
    game.gatesClearedTotal++;
    game.combo = Math.min(8, game.combo + (game.comboTimer > 0 ? 1 : 0));
    game.comboTimer = 14;
    const centred = 1 - clamp(Math.hypot(d, plane.alt - gate.alt) / GATE_RADIUS, 0, 1);
    const points = Math.round((300 + centred * 400) * game.combo);
    game.score += points;
    game.flash = 0.35;
    playChime(game.combo);
    if (game.nextGate >= GATES_PER_MISSION) {
      game.mode = 'landing';
      showMessage('All 14 sky-gates clear! Land on ' + game.mission.runway.name + ' — slow, flat, gentle');
    } else {
      showMessage('Gate ' + game.nextGate + '/14 · ' + gate.fjord + ' · +' + points + ' pts · combo x' + game.combo);
    }
  }
}

function checkGroundContact() {
  if (plane.alt > 14) return;
  const r = game.mission.runway;
  const along = (plane.x - r.x) * Math.sin(r.heading) + (plane.z - r.z) * Math.cos(r.heading);
  const across = (plane.x - r.x) * Math.cos(r.heading) - (plane.z - r.z) * Math.sin(r.heading);
  const onRunway = Math.abs(along) < r.length / 2 && Math.abs(across) < r.width / 2;
  if (game.mode === 'landing' && onRunway) {
    const sink = -plane.vy;
    let grade, points;
    if (sink < 3.2 && plane.speedKt < 105) { grade = 'GREASED IT'; points = 2500; }
    else if (sink < 6.5 && plane.speedKt < 130) { grade = 'SMOOTH'; points = 1500; }
    else if (sink < 11 && plane.speedKt < 160) { grade = 'FIRM'; points = 700; }
    else { crashPlane('Came in too hot and too steep — the ice wins'); return; }
    game.landingGrade = grade;
    game.score += points;
    game.mode = 'debrief';
    playThump(grade === 'FIRM');
    showMessage(grade + ' · +' + points + ' pts');
  } else if (plane.alt <= 8) {
    crashPlane(onRunway ? 'Touched down before the gates were done' : 'Into the fjord ice at ' + Math.round(plane.speedKt) + ' kt');
  }
}
function crashPlane(reason) {
  game.mode = 'crashed';
  game.landingGrade = 'CRASHED';
  playThump(true);
  showMessage(reason + ' — press ENTER to refly the mission');
}

// ---------------------------------------------------------- 3D projection
// Camera sits behind/above the plane (chase) or at the pilot's eyes
// (cockpit). project() maps a world point to screen space; null = behind.
function cameraPose() {
  if (game.camera === 'cockpit') {
    return { x: plane.x, z: plane.z, alt: plane.alt + 6, heading: plane.heading, pitch: plane.pitch * 0.8 };
  }
  const back = 95;
  return { x: plane.x - Math.sin(plane.heading) * back,
           z: plane.z - Math.cos(plane.heading) * back,
           alt: plane.alt + 30, heading: plane.heading, pitch: plane.pitch * 0.55 - 0.06 };
}
let cam = cameraPose();
const horizonY = () => VIEW_H * 0.46 + cam.pitch * 260;
function project(wx, wz, walt) {
  const dx = wx - cam.x, dz = wz - cam.z;
  const sinH = Math.sin(cam.heading), cosH = Math.cos(cam.heading);
  const forward = dx * sinH + dz * cosH;
  const right = dx * cosH - dz * sinH;
  if (forward < 8) return null;
  const scale = FOCAL / forward;
  return { x: VIEW_W / 2 + right * scale,
           y: horizonY() - (walt - cam.alt) * scale,
           scale, forward };
}

// ------------------------------------------------------------------ the sky
function drawSky(mission) {
  const grad = ctx.createLinearGradient(0, 0, 0, horizonY() + 60);
  grad.addColorStop(0, mission.skyTop);
  grad.addColorStop(0.55, mission.skyMid);
  grad.addColorStop(1, mission.skyLow);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  // stars (fade out at polar dawn)
  const starAlpha = clamp(1 - mission.sun * 1.4, 0, 1);
  if (starAlpha > 0.02) {
    for (const s of stars) {
      const sx = ((s.x - cam.heading / (Math.PI * 2)) % 1 + 1) % 1 * VIEW_W;
      ctx.globalAlpha = starAlpha * (0.45 + 0.55 * Math.abs(Math.sin(game.clock * 1.7 + s.tw)));
      ctx.fillStyle = '#eaf6ff';
      ctx.fillRect(sx, s.y * VIEW_H, s.r, s.r);
    }
    ctx.globalAlpha = 1;
  }
  drawAuroraBorealis(mission);
  // moon (night) or low polar sun (dawn)
  const bodyX = VIEW_W * 0.80 - wrapAngle(cam.heading - 0.7) * 300;
  const bodyY = mission.sun ? horizonY() - 46 : 74;
  const glow = ctx.createRadialGradient(bodyX, bodyY, 4, bodyX, bodyY, mission.sun ? 190 : 90);
  glow.addColorStop(0, mission.sun ? 'rgba(255,190,110,0.95)' : 'rgba(230,242,255,0.9)');
  glow.addColorStop(0.25, mission.sun ? 'rgba(255,140,70,0.45)' : 'rgba(180,215,255,0.28)');
  glow.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(bodyX - 200, bodyY - 200, 400, 400);
  ctx.fillStyle = mission.sun ? '#ffd9a0' : '#f4f9ff';
  ctx.beginPath(); ctx.arc(bodyX, bodyY, mission.sun ? 30 : 21, 0, Math.PI * 2); ctx.fill();
  if (!mission.sun) { ctx.fillStyle = 'rgba(190,210,230,0.55)';
    ctx.beginPath(); ctx.arc(bodyX - 7, bodyY - 4, 4.5, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(bodyX + 6, bodyY + 8, 3.2, 0, Math.PI * 2); ctx.fill(); }
}

// Three rippling aurora curtains: green body, violet fringe, ray striations.
function drawAuroraBorealis(mission) {
  if (mission.aurora <= 0.02) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (let band = 0; band < 3; band++) {
    const baseY = 34 + band * 44;
    const amp = 26 + band * 12;
    const phase = game.clock * (0.22 + band * 0.07) + band * 2.1 - cam.heading * 1.4;
    ctx.beginPath();
    for (let x = -40; x <= VIEW_W + 40; x += 16) {
      const y = baseY + Math.sin(x * 0.0042 + phase) * amp + Math.sin(x * 0.011 - phase * 1.6) * amp * 0.4;
      x === -40 ? ctx.moveTo(x, y) : ctx.lineTo(x, y);
    }
    for (let x = VIEW_W + 40; x >= -40; x -= 16) {
      const y = baseY + 118 + band * 30 + Math.sin(x * 0.0042 + phase) * amp;
      ctx.lineTo(x, y);
    }
    ctx.closePath();
    const grad = ctx.createLinearGradient(0, baseY - 30, 0, baseY + 170);
    grad.addColorStop(0, 'rgba(150,90,255,0)');
    grad.addColorStop(0.3, 'rgba(120,255,170,' + (0.30 * mission.aurora) + ')');
    grad.addColorStop(0.62, 'rgba(40,255,190,' + (0.20 * mission.aurora) + ')');
    grad.addColorStop(1, 'rgba(40,200,255,0)');
    ctx.fillStyle = grad;
    ctx.fill();
    // vertical rays
    ctx.globalAlpha = 0.10 * mission.aurora;
    ctx.strokeStyle = '#8affc8'; ctx.lineWidth = 2;
    for (let x = 0; x < VIEW_W; x += 26) {
      const topY = baseY + Math.sin(x * 0.0042 + phase) * amp;
      ctx.beginPath(); ctx.moveTo(x, topY); ctx.lineTo(x + 8, topY + 96 + band * 22); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  ctx.restore();
}

// ------------------------------------------------- ground: snow, ice, water
// Perspective ground rows; each cell is snow, frozen ice or dark fjord water
// by a seeded value-noise field, so fjords carve real channels to fly over.
function groundNoise(wx, wz) {
  const xi = Math.floor(wx / 620), zi = Math.floor(wz / 620);
  const xf = wx / 620 - xi, zf = wz / 620 - zi;
  const hash = (i, j) => {
    let h = Math.imul(i, 374761393) + Math.imul(j, 668265263);
    h = Math.imul(h ^ (h >>> 13), 1274126177);
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
  };
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  return lerp(lerp(hash(xi, zi), hash(xi + 1, zi), u), lerp(hash(xi, zi + 1), hash(xi + 1, zi + 1), u), v);
}
function drawGround(mission) {
  const hy = horizonY();
  const sinH = Math.sin(cam.heading), cosH = Math.cos(cam.heading);
  const rows = 72;
  for (let row = rows - 1; row >= 0; row--) {
    const t0 = row / rows, t1 = (row + 1) / rows;
    const y0 = hy + Math.pow(t0, 2.1) * (VIEW_H - hy + 40);
    const y1 = hy + Math.pow(t1, 2.1) * (VIEW_H - hy + 40);
    if (y1 < hy) continue;
    const forward = (FOCAL * Math.max(cam.alt, 18)) / Math.max(y0 - hy, 2);
    if (forward > 9000) continue;
    const halfWidth = (VIEW_W / 2) * forward / FOCAL;
    const cols = 64;
    for (let col = 0; col < cols; col++) {
      const right = -halfWidth + (col / cols) * halfWidth * 2;
      const wx = cam.x + sinH * forward + cosH * right;
      const wz = cam.z + cosH * forward - sinH * right;
      const n = groundNoise(wx, wz);
      const fog = clamp(forward / 5200, 0, 0.82);
      let colour = n < 0.36 ? mission.water : (n < 0.52 ? mission.groundIce : mission.groundSnow);
      ctx.fillStyle = shadeColour(colour, 1 - fog * 0.55);
      const x0 = (col / cols) * VIEW_W;
      ctx.fillRect(x0 - 1, y0, VIEW_W / cols + 2, y1 - y0 + 1.5);
    }
  }
}
function shadeColour(hex, factor) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.round(((n >> 16) & 255) * factor);
  const g = Math.round(((n >> 8) & 255) * factor);
  const b = Math.round((n & 255) * factor);
  return 'rgb(' + r + ',' + g + ',' + b + ')';
}

// ------------------------------------------- fjord outposts & set dressing
function drawFjordPeaksAndCabins(mission) {
  const items = [];
  for (const f of fjords) {
    const p = project(f.x, f.z, 0);
    if (p && p.forward < 8200) items.push({ p, f });
  }
  items.sort((a, b) => b.p.forward - a.p.forward);          // painter's order
  for (const { p, f } of items) {
    const rng = makeSeededRng(f.seed);
    const fog = clamp(p.forward / 6400, 0, 0.8);
    // twin snowy peaks flanking the fjord mouth
    for (const side of [-1, 1]) {
      const peakX = p.x + side * 300 * p.scale * 2.2;
      const peakW = 500 * p.scale, peakH = f.peakH * 0.82 * p.scale * (side < 0 ? 1 : 0.78);
      if (peakW < 6) continue;
      ctx.fillStyle = shadeColour('#5d7d99', 1 - fog * 0.4);
      ctx.beginPath();
      ctx.moveTo(peakX - peakW / 2, p.y);
      ctx.lineTo(peakX - peakW * 0.12, p.y - peakH * 0.72);
      ctx.lineTo(peakX, p.y - peakH);
      ctx.lineTo(peakX + peakW * 0.16, p.y - peakH * 0.66);
      ctx.lineTo(peakX + peakW / 2, p.y);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = shadeColour('#ffffff', 1 - fog * 0.35);   // snow cap
      ctx.beginPath();
      ctx.moveTo(peakX - peakW * 0.13, p.y - peakH * 0.74);
      ctx.lineTo(peakX, p.y - peakH);
      ctx.lineTo(peakX + peakW * 0.15, p.y - peakH * 0.68);
      ctx.lineTo(peakX + peakW * 0.05, p.y - peakH * 0.80);
      ctx.lineTo(peakX - peakW * 0.04, p.y - peakH * 0.84);
      ctx.closePath(); ctx.fill();
    }
    // lit cabins along the shore — warm windows against the blue dark
    for (let c = 0; c < f.cabins; c++) {
      const cx = p.x + (rng() - 0.5) * 560 * p.scale;
      const cw = Math.max(3, 46 * p.scale), ch = cw * 0.62;
      if (cw < 3.5) continue;
      ctx.fillStyle = shadeColour('#7a3b2e', 1 - fog * 0.4);
      ctx.fillRect(cx - cw / 2, p.y - ch, cw, ch);
      ctx.fillStyle = shadeColour('#e8f2fa', 1 - fog * 0.3);    // snowy roof
      ctx.beginPath();
      ctx.moveTo(cx - cw * 0.62, p.y - ch);
      ctx.lineTo(cx, p.y - ch * 1.75);
      ctx.lineTo(cx + cw * 0.62, p.y - ch);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#ffd98a';                                // lit windows
      const win = Math.max(1.4, cw * 0.16);
      ctx.fillRect(cx - cw * 0.30, p.y - ch * 0.68, win, win);
      ctx.fillRect(cx + cw * 0.14, p.y - ch * 0.68, win, win);
    }
    if (p.forward < 2600 && p.y < VIEW_H - 118) {               // outpost name
      ctx.font = 'bold ' + clamp(30 * p.scale, 10, 19) + 'px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillStyle = 'rgba(4,20,38,0.55)';
      const label = f.name;
      const w = ctx.measureText(label).width + 16;
      const labelX = clamp(p.x, w / 2 + 6, VIEW_W - w / 2 - 6);
      ctx.fillRect(labelX - w / 2, p.y + 8, w, 22);
      ctx.fillStyle = '#cfeeff';
      ctx.fillText(label, labelX, p.y + 24);
    }
  }
}

function drawForestAndIcebergs() {
  const sprites = [];
  for (const t of pineTrees) {
    const p = project(t.x, t.z, 0);
    if (p && p.forward < 2400) sprites.push({ p, h: t.h, kind: 'pine' });
  }
  for (const b of icebergs) {
    const p = project(b.x, b.z, 0);
    if (p && p.forward < 3200) sprites.push({ p, h: b.h, w: b.w, kind: 'berg' });
  }
  sprites.sort((a, b) => b.p.forward - a.p.forward);
  for (const s of sprites) {
    const fog = clamp(s.p.forward / 3200, 0, 0.75);
    if (s.kind === 'pine') {
      const h = s.h * s.p.scale, w = h * 0.42;
      if (h < 3) continue;
      ctx.fillStyle = shadeColour('#14402e', 1 - fog * 0.35);
      for (let tier = 0; tier < 3; tier++) {
        const ty = s.p.y - h * (tier / 3), tw = w * (1 - tier * 0.26);
        ctx.beginPath();
        ctx.moveTo(s.p.x - tw / 2, ty);
        ctx.lineTo(s.p.x, ty - h * 0.46);
        ctx.lineTo(s.p.x + tw / 2, ty);
        ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = 'rgba(240,250,255,' + (0.85 - fog * 0.5) + ')';  // snow tip
      ctx.beginPath(); ctx.arc(s.p.x, s.p.y - h * 0.98, Math.max(1, h * 0.05), 0, Math.PI * 2); ctx.fill();
    } else {
      const w = s.w * s.p.scale, h = s.h * s.p.scale;
      if (w < 4) continue;
      ctx.fillStyle = shadeColour('#dff3fd', 1 - fog * 0.3);
      ctx.beginPath();
      ctx.moveTo(s.p.x - w / 2, s.p.y);
      ctx.lineTo(s.p.x - w * 0.22, s.p.y - h);
      ctx.lineTo(s.p.x + w * 0.18, s.p.y - h * 0.8);
      ctx.lineTo(s.p.x + w / 2, s.p.y);
      ctx.closePath(); ctx.fill();
      ctx.fillStyle = shadeColour('#9fd4ee', 1 - fog * 0.3);
      ctx.beginPath();
      ctx.moveTo(s.p.x - w * 0.22, s.p.y - h);
      ctx.lineTo(s.p.x + w * 0.18, s.p.y - h * 0.8);
      ctx.lineTo(s.p.x + w * 0.1, s.p.y);
      ctx.lineTo(s.p.x - w * 0.18, s.p.y);
      ctx.closePath(); ctx.fill();
    }
  }
}

function drawLighthouseAndOwls() {
  const p = project(lighthouse.x, lighthouse.z, 0);
  if (p && p.forward < 5200) {
    const h = lighthouse.h * p.scale, w = Math.max(3, 20 * p.scale);
    // sweeping beam first, under the tower
    const beamAngle = game.clock * 0.55;
    const beamLen = 900 * p.scale;
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const grad = ctx.createLinearGradient(p.x, p.y - h, p.x + Math.cos(beamAngle) * beamLen, p.y - h + Math.sin(beamAngle) * beamLen * 0.3);
    grad.addColorStop(0, 'rgba(255,240,180,0.5)');
    grad.addColorStop(1, 'rgba(255,240,180,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y - h);
    ctx.lineTo(p.x + Math.cos(beamAngle - 0.05) * beamLen, p.y - h + Math.sin(beamAngle - 0.05) * beamLen * 0.3);
    ctx.lineTo(p.x + Math.cos(beamAngle + 0.05) * beamLen, p.y - h + Math.sin(beamAngle + 0.05) * beamLen * 0.3);
    ctx.closePath(); ctx.fill();
    ctx.restore();
    for (let band = 0; band < 4; band++) {                       // red/white bands
      ctx.fillStyle = band % 2 ? '#f2f6fa' : '#d8402e';
      const bw = w * (1 - band * 0.13);
      ctx.fillRect(p.x - bw / 2, p.y - h * (band + 1) / 4, bw, h / 4 + 1);
    }
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath(); ctx.arc(p.x, p.y - h - w * 0.3, Math.max(2, w * 0.42), 0, Math.PI * 2); ctx.fill();
  }
  // wheeling snow owls: white bodies, flapping wings
  ctx.strokeStyle = 'rgba(245,250,255,0.9)';
  for (const owl of snowOwls) {
    const a = owl.phase + game.clock * owl.speed;
    const p2 = project(owl.cx + Math.cos(a) * owl.r, owl.cz + Math.sin(a) * owl.r, owl.h + Math.sin(game.clock * 2 + owl.phase) * 9);
    if (!p2 || p2.forward > 1500) continue;
    const wing = clamp(26 * p2.scale, 2, 17);
    const flap = Math.sin(game.clock * 9 + owl.phase * 3) * wing * 0.55;
    ctx.lineWidth = Math.max(1, wing * 0.16);
    ctx.beginPath();
    ctx.moveTo(p2.x - wing, p2.y - flap);
    ctx.quadraticCurveTo(p2.x, p2.y + wing * 0.22, p2.x + wing, p2.y - flap);
    ctx.stroke();
  }
}

// ------------------------------------------------------------ sky-gate rings
function drawSkyGates() {
  const gates = game.mission.gates;
  const order = gates.map((g, i) => ({ g, i, d: dist2d(cam.x, cam.z, g.x, g.z) }))
                     .sort((a, b) => b.d - a.d);
  for (const { g, i } of order) {
    if (g.done && i < game.nextGate - 1) continue;
    const p = project(g.x, g.z, g.alt);
    if (!p || p.forward > 6500) continue;
    const isNext = i === game.nextGate && game.mode === 'flying';
    const r = GATE_RADIUS * p.scale;
    if (r < 2.5) continue;
    if (isNext) {
      // giant gold beacon pillar so the next gate reads from across the map
      const ground = project(g.x, g.z, 0);
      const grad = ctx.createLinearGradient(0, p.y - r * 2.4, 0, ground ? ground.y : VIEW_H);
      grad.addColorStop(0, 'rgba(255,205,60,0)');
      grad.addColorStop(0.5, 'rgba(255,205,60,0.34)');
      grad.addColorStop(1, 'rgba(255,205,60,0.05)');
      ctx.fillStyle = grad;
      ctx.fillRect(p.x - r * 0.16, p.y - r * 2.4, r * 0.32, (ground ? ground.y : VIEW_H) - (p.y - r * 2.4));
    }
    const pulse = isNext ? 1 + Math.sin(game.clock * 4.2) * 0.045 : 1;
    ctx.save();
    ctx.shadowColor = isNext ? '#ffcf3c' : '#37f2c8';
    ctx.shadowBlur = isNext ? 34 : 14;
    ctx.lineWidth = Math.max(2.5, r * (isNext ? 0.13 : 0.09));
    ctx.strokeStyle = g.done ? 'rgba(120,255,190,0.5)' : (isNext ? '#ffd23c' : '#2ee6c0');
    ctx.beginPath(); ctx.arc(p.x, p.y, r * pulse, 0, Math.PI * 2); ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.lineWidth = Math.max(1.2, r * 0.045);
    ctx.strokeStyle = isNext ? '#fff3c4' : 'rgba(200,255,240,0.85)';
    ctx.beginPath(); ctx.arc(p.x, p.y, r * pulse * 0.86, 0, Math.PI * 2); ctx.stroke();
    // chevrons pointing through the ring
    ctx.fillStyle = isNext ? '#ffd23c' : 'rgba(46,230,192,0.8)';
    for (let c = 0; c < 4; c++) {
      const a = c * Math.PI / 2 + game.clock * (isNext ? 0.9 : 0.25);
      const cx = p.x + Math.cos(a) * r * pulse, cy = p.y + Math.sin(a) * r * pulse;
      ctx.beginPath(); ctx.arc(cx, cy, Math.max(2, r * 0.075), 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    // number badge
    if (r > 15) {
      const badgeR = clamp(r * 0.34, 11, 30);
      ctx.fillStyle = isNext ? '#ffd23c' : 'rgba(6,40,44,0.85)';
      ctx.beginPath(); ctx.arc(p.x, p.y - r * pulse - badgeR * 0.4, badgeR, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = isNext ? '#7a5200' : '#2ee6c0'; ctx.lineWidth = 2; ctx.stroke();
      ctx.fillStyle = isNext ? '#4a3200' : '#b8fff0';
      ctx.font = '900 ' + Math.round(badgeR * 1.15) + 'px system-ui, sans-serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(i + 1), p.x, p.y - r * pulse - badgeR * 0.4 + 1);
      ctx.textBaseline = 'alphabetic';
    }
  }
}

// ------------------------------------------------------------- ice runways
function runwayPoint(r, along, across, alt) {
  return project(r.x + Math.sin(r.heading) * along + Math.cos(r.heading) * across,
                 r.z + Math.cos(r.heading) * along - Math.sin(r.heading) * across, alt || 0);
}
function drawIceRunways() {
  for (const r of runways) {
    const centre = project(r.x, r.z, 0);
    if (!centre || centre.forward > 7000) continue;
    const isTarget = game.mode === 'landing' && r === game.mission.runway;
    const corners = [runwayPoint(r, -r.length / 2, -r.width / 2), runwayPoint(r, -r.length / 2, r.width / 2),
                     runwayPoint(r, r.length / 2, r.width / 2), runwayPoint(r, r.length / 2, -r.width / 2)];
    if (corners.some((c) => !c)) continue;
    ctx.fillStyle = isTarget ? '#17384f' : '#33566e';
    ctx.beginPath();
    corners.forEach((c, i) => i === 0 ? ctx.moveTo(c.x, c.y) : ctx.lineTo(c.x, c.y));
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = 'rgba(220,245,255,0.85)'; ctx.lineWidth = 2; ctx.stroke();
    // centreline dashes + threshold bars
    ctx.fillStyle = '#f4fbff';
    for (let a = -r.length / 2 + 40; a < r.length / 2 - 30; a += 72) {
      const p1 = runwayPoint(r, a, 0), p2 = runwayPoint(r, a + 38, 0);
      if (!p1 || !p2) continue;
      ctx.lineWidth = clamp(5 * p1.scale, 1, 7);
      ctx.strokeStyle = '#f4fbff';
      ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
    }
    // edge lights, approach strobes, PAPI, windsock
    for (let a = -r.length / 2; a <= r.length / 2; a += 62) {
      for (const side of [-1, 1]) {
        const p = runwayPoint(r, a, side * (r.width / 2 + 7), 3);
        if (!p) continue;
        const blink = isTarget && Math.sin(game.clock * 6 - a * 0.05) > 0.2;
        ctx.fillStyle = blink ? '#ffffff' : '#7fd8ff';
        ctx.beginPath(); ctx.arc(p.x, p.y, clamp(4.4 * p.scale, 1.2, 5), 0, Math.PI * 2); ctx.fill();
      }
    }
    for (let s = 1; s <= 5; s++) {                       // approach strobes
      const p = runwayPoint(r, -r.length / 2 - s * 95, 0, 4);
      if (!p) continue;
      const on = Math.sin(game.clock * 7 - s * 1.15) > 0.55;
      ctx.fillStyle = on ? '#ffffff' : 'rgba(160,220,255,0.5)';
      ctx.beginPath(); ctx.arc(p.x, p.y, clamp((on ? 6 : 3.4) * p.scale, 1.2, 7), 0, Math.PI * 2); ctx.fill();
    }
    for (let i = 0; i < 4; i++) {                        // PAPI: red/white glidepath
      const p = runwayPoint(r, -r.length / 2 + 130, r.width / 2 + 26 + i * 17, 5);
      if (!p) continue;
      ctx.fillStyle = i < 2 ? '#ff4a3c' : '#ffffff';
      ctx.beginPath(); ctx.arc(p.x, p.y, clamp(5 * p.scale, 1.4, 6), 0, Math.PI * 2); ctx.fill();
    }
    const sockBase = runwayPoint(r, -r.length / 2 + 60, -r.width / 2 - 44, 0);
    const sockTop = runwayPoint(r, -r.length / 2 + 60, -r.width / 2 - 44, 30);
    if (sockBase && sockTop) {
      ctx.strokeStyle = '#dfeaf2'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(sockBase.x, sockBase.y); ctx.lineTo(sockTop.x, sockTop.y); ctx.stroke();
      const wave = Math.sin(game.clock * 5) * 3;
      ctx.fillStyle = '#ff7a2e';
      ctx.beginPath();
      ctx.moveTo(sockTop.x, sockTop.y);
      ctx.lineTo(sockTop.x + 30 * sockTop.scale + 8, sockTop.y + 4 + wave);
      ctx.lineTo(sockTop.x, sockTop.y + 9);
      ctx.closePath(); ctx.fill();
    }
    if (isTarget || centre.forward < 2400) {
      ctx.font = 'bold 15px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillStyle = isTarget ? '#ffd23c' : 'rgba(207,238,255,0.9)';
      ctx.fillText((isTarget ? '▼ LAND · ' : '') + r.name, centre.x, centre.y - 14);
    }
  }
}

// ---------------------------------------------------- blizzards & snowfall
function drawBlizzardCells() {
  for (const b of game.mission.blizzards) {
    const p = project(b.x, b.z, 420);
    if (!p || p.forward > 7000) continue;
    const r = b.radius * p.scale;
    const grad = ctx.createRadialGradient(p.x, p.y, r * 0.1, p.x, p.y, r);
    grad.addColorStop(0, 'rgba(235,245,255,0.42)');
    grad.addColorStop(0.7, 'rgba(210,230,250,0.26)');
    grad.addColorStop(1, 'rgba(210,230,250,0)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.ellipse(p.x, p.y, r, r * 0.52, 0, 0, Math.PI * 2); ctx.fill();
    // swirling snow streaks inside the cell
    const rng = makeSeededRng(b.seed + Math.floor(game.clock * 3));
    ctx.strokeStyle = 'rgba(255,255,255,0.65)';
    ctx.lineWidth = 2;
    for (let i = 0; i < 42; i++) {
      const sx = p.x + (rng() - 0.5) * r * 1.7, sy = p.y + (rng() - 0.5) * r * 0.85;
      ctx.beginPath(); ctx.moveTo(sx, sy); ctx.lineTo(sx + 16 + rng() * 30, sy + 3 + rng() * 6); ctx.stroke();
    }
    if (p.forward < 3400) {
      ctx.font = '900 16px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillStyle = '#eaf6ff';
      ctx.fillText('❄ BLIZZARD +BONUS ❄', p.x, p.y - r * 0.56);
    }
  }
  if (game.inBlizzard) {                                 // white-out wash
    ctx.fillStyle = 'rgba(232,244,255,' + (0.17 + Math.sin(game.clock * 9) * 0.05) + ')';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
}
const snowFlakes = [];
{ const rng = makeSeededRng(4242);
  for (let i = 0; i < 240; i++) snowFlakes.push({ x: rng(), y: rng(), s: 0.6 + rng() * 2.0, drift: rng() * 9 }); }
function drawFallingSnow() {
  const density = game.inBlizzard ? 1 : 0.45;
  ctx.fillStyle = 'rgba(255,255,255,0.85)';
  const speedFactor = 26 + plane.speedKt * 0.55;
  for (let i = 0; i < snowFlakes.length * density; i++) {
    const f = snowFlakes[i];
    const x = ((f.x + game.clock * 0.008 * f.s) % 1) * VIEW_W + Math.sin(game.clock * 2 + f.drift) * 9;
    const y = ((f.y + game.clock * speedFactor / VIEW_H * f.s * 0.14) % 1) * VIEW_H;
    ctx.beginPath(); ctx.arc(x, y, f.s, 0, Math.PI * 2); ctx.fill();
  }
}

// ------------------------------------------------------- the ski-plane (big)
// Chase view: the red twin-prop freight plane fills the lower frame — wings
// banking with the turn, props spinning, skis, cargo pod, blinking nav lights.
function drawSkiPlaneChaseView() {
  const cx = VIEW_W / 2 + Math.sin(game.clock * 31) * game.shake * 0.4;
  const cy = VIEW_H * 0.70 + Math.sin(game.clock * 2.1) * 4 + Math.cos(game.clock * 27) * game.shake * 0.4;
  const S = 1.55;                                        // plane scale: BIG
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(plane.bank * 0.82);
  ctx.scale(S, S);
  // contrails streaming off the wingtips
  ctx.strokeStyle = 'rgba(240,250,255,0.5)';
  ctx.lineWidth = 5; ctx.lineCap = 'round';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(side * 196, 6);
    ctx.quadraticCurveTo(side * 215, 44, side * 196 + plane.bank * -60, 96);
    ctx.stroke();
  }
  // tail fin + stabilisers
  ctx.fillStyle = '#c22e22';
  ctx.beginPath();
  ctx.moveTo(-7, -16); ctx.lineTo(0, -62); ctx.lineTo(15, -58); ctx.lineTo(11, -14);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f4f7fa';
  ctx.beginPath(); ctx.moveTo(-2, -60); ctx.lineTo(0, -62); ctx.lineTo(15, -58); ctx.lineTo(13, -46); ctx.lineTo(2, -48); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#a8261c';
  ctx.beginPath();
  ctx.moveTo(-64, -4); ctx.lineTo(64, -4); ctx.lineTo(52, 9); ctx.lineTo(-52, 9);
  ctx.closePath(); ctx.fill();
  // main wing (high wing, slight dihedral), red with white tips
  const wingGrad = ctx.createLinearGradient(0, -14, 0, 26);
  wingGrad.addColorStop(0, '#e8442f'); wingGrad.addColorStop(1, '#a8261c');
  ctx.fillStyle = wingGrad;
  ctx.beginPath();
  ctx.moveTo(-208, 2); ctx.lineTo(-46, -13); ctx.lineTo(46, -13); ctx.lineTo(208, 2);
  ctx.lineTo(196, 20); ctx.lineTo(40, 12); ctx.lineTo(-40, 12); ctx.lineTo(-196, 20);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f4f7fa';
  ctx.beginPath(); ctx.moveTo(-208, 2); ctx.lineTo(-168, -2); ctx.lineTo(-166, 15); ctx.lineTo(-196, 20); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(208, 2); ctx.lineTo(168, -2); ctx.lineTo(166, 15); ctx.lineTo(196, 20); ctx.closePath(); ctx.fill();
  // engine nacelles + spinning props
  for (const side of [-1, 1]) {
    const ex = side * 96;
    ctx.fillStyle = '#8f1f16';
    ctx.beginPath(); ctx.ellipse(ex, 8, 17, 15, 0, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#5c130d';
    ctx.beginPath(); ctx.ellipse(ex, 10, 11, 10, 0, 0, Math.PI * 2); ctx.fill();
    ctx.save();
    ctx.translate(ex, 8);
    ctx.fillStyle = 'rgba(220,235,245,0.20)';            // prop disc blur
    ctx.beginPath(); ctx.ellipse(0, 0, 7, 44, 0, 0, Math.PI * 2); ctx.fill();
    ctx.rotate(game.clock * 46 * side);
    ctx.fillStyle = 'rgba(30,34,40,0.88)';
    for (let blade = 0; blade < 3; blade++) {
      ctx.rotate(Math.PI * 2 / 3);
      ctx.beginPath(); ctx.ellipse(0, -26, 4.6, 24, 0, 0, Math.PI * 2); ctx.fill();
    }
    ctx.restore();
    ctx.fillStyle = '#ffd23c';
    ctx.beginPath(); ctx.arc(ex, 8, 5, 0, Math.PI * 2); ctx.fill();
  }
  // fuselage: rounded red body, white cheatline, cargo pod beneath
  const bodyGrad = ctx.createLinearGradient(-34, 0, 34, 0);
  bodyGrad.addColorStop(0, '#a8261c'); bodyGrad.addColorStop(0.5, '#e8442f'); bodyGrad.addColorStop(1, '#8f1f16');
  ctx.fillStyle = bodyGrad;
  ctx.beginPath(); ctx.ellipse(0, 2, 33, 40, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f4f7fa';
  ctx.beginPath(); ctx.ellipse(0, 16, 33, 13, 0, 0, Math.PI); ctx.fill();
  ctx.fillStyle = '#ffd23c';                             // freight stripe
  ctx.fillRect(-33, 6, 66, 5);
  ctx.fillStyle = '#37424e';                             // cargo pod
  ctx.beginPath(); ctx.ellipse(0, 40, 24, 13, 0, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ffd23c';
  ctx.font = '900 10px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('FREIGHT', 0, 43);
  // cockpit windows (lit from inside)
  ctx.fillStyle = '#bfe9ff';
  ctx.beginPath(); ctx.ellipse(-13, -24, 10, 8, -0.25, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(13, -24, 10, 8, 0.25, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = 'rgba(255,240,200,0.85)';
  ctx.beginPath(); ctx.ellipse(-13, -23, 5, 4, -0.25, 0, Math.PI * 2); ctx.fill();
  ctx.beginPath(); ctx.ellipse(13, -23, 5, 4, 0.25, 0, Math.PI * 2); ctx.fill();
  // skis on struts — this plane lands on ice
  ctx.strokeStyle = '#2c343c'; ctx.lineWidth = 4;
  for (const side of [-1, 1]) {
    ctx.beginPath(); ctx.moveTo(side * 16, 38); ctx.lineTo(side * 34, 66); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(side * 4, 44); ctx.lineTo(side * 34, 66); ctx.stroke();
    ctx.fillStyle = '#e8b13c';
    ctx.beginPath();
    ctx.moveTo(side * 34 - 30, 72); ctx.quadraticCurveTo(side * 34 - 38, 62, side * 34 - 26, 63);
    ctx.lineTo(side * 34 + 32, 66); ctx.lineTo(side * 34 + 32, 73); ctx.lineTo(side * 34 - 28, 74);
    ctx.closePath(); ctx.fill();
  }
  // nav lights: red left, green right, white strobe tail
  const strobe = Math.sin(game.clock * 7) > 0.86;
  const light = (x, y, colour, r) => {
    ctx.save(); ctx.shadowColor = colour; ctx.shadowBlur = 16;
    ctx.fillStyle = colour; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); ctx.restore();
  };
  light(-202, 8, '#ff3b30', 5);
  light(202, 8, '#2eff7a', 5);
  if (strobe) light(0, -58, '#ffffff', 5);
  ctx.restore();
}

// ------------------------------------------------------------- cockpit view
function drawCockpit() {
  const bank = plane.bank;
  // window frame pillars
  ctx.fillStyle = '#141a21';
  ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(150, 0); ctx.lineTo(310, VIEW_H); ctx.lineTo(0, VIEW_H); ctx.closePath(); ctx.fill();
  ctx.beginPath(); ctx.moveTo(VIEW_W, 0); ctx.lineTo(VIEW_W - 150, 0); ctx.lineTo(VIEW_W - 310, VIEW_H); ctx.lineTo(VIEW_W, VIEW_H); ctx.closePath(); ctx.fill();
  ctx.fillRect(0, 0, VIEW_W, 34);
  ctx.fillStyle = '#1d2631';
  ctx.fillRect(612, 0, 56, 84);                          // centre pillar
  // glareshield + instrument panel
  const panelY = VIEW_H - 196;
  ctx.fillStyle = '#10161e';
  ctx.beginPath();
  ctx.moveTo(120, VIEW_H); ctx.lineTo(210, panelY); ctx.lineTo(VIEW_W - 210, panelY); ctx.lineTo(VIEW_W - 120, VIEW_H);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#232f3c';
  ctx.fillRect(210, panelY, VIEW_W - 420, 14);
  // six lit gauges
  const gauges = [
    { label: 'AIRSPEED kt', value: plane.speedKt / MAX_SPEED_KT, text: String(Math.round(plane.speedKt)), danger: plane.speedKt < STALL_SPEED_KT },
    { label: 'HORIZON', horizon: true },
    { label: 'ALTITUDE ft', value: (plane.alt % 1000) / 1000, text: String(Math.round(plane.alt * 3.28)) },
    { label: 'HEADING', value: ((plane.heading / (Math.PI * 2)) % 1 + 1) % 1, text: String(Math.round(((plane.heading * 180 / Math.PI) % 360 + 360) % 360)).padStart(3, '0') + '°' },
    { label: 'FUEL', value: game.fuel / 100, text: Math.round(game.fuel) + '%', danger: game.fuel < 22 },
    { label: 'HULL', value: game.hull / 100, text: Math.round(game.hull) + '%', danger: game.hull < 35 },
  ];
  gauges.forEach((g, i) => {
    const gx = 345 + i * 116, gy = panelY + 70, gr = 43;
    ctx.fillStyle = '#05090f';
    ctx.beginPath(); ctx.arc(gx, gy, gr, 0, Math.PI * 2); ctx.fill();
    ctx.strokeStyle = '#3d5a74'; ctx.lineWidth = 3; ctx.stroke();
    if (g.horizon) {
      ctx.save();
      ctx.beginPath(); ctx.arc(gx, gy, gr - 4, 0, Math.PI * 2); ctx.clip();
      ctx.translate(gx, gy); ctx.rotate(-bank);
      ctx.fillStyle = '#2e7fc2'; ctx.fillRect(-gr, -gr + plane.pitch * 60, gr * 2, gr);
      ctx.fillStyle = '#7a5230'; ctx.fillRect(-gr, plane.pitch * 60, gr * 2, gr);
      ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(-gr, plane.pitch * 60); ctx.lineTo(gr, plane.pitch * 60); ctx.stroke();
      ctx.restore();
      ctx.strokeStyle = '#ffd23c'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(gx - 22, gy); ctx.lineTo(gx - 7, gy); ctx.lineTo(gx, gy + 6);
      ctx.lineTo(gx + 7, gy); ctx.lineTo(gx + 22, gy); ctx.stroke();
    } else {
      for (let tick = 0; tick <= 10; tick++) {
        const a = Math.PI * 0.75 + tick / 10 * Math.PI * 1.5;
        ctx.strokeStyle = tick % 5 === 0 ? '#cfeeff' : '#5d7d99'; ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(gx + Math.cos(a) * (gr - 11), gy + Math.sin(a) * (gr - 11));
        ctx.lineTo(gx + Math.cos(a) * (gr - 4), gy + Math.sin(a) * (gr - 4));
        ctx.stroke();
      }
      const needle = Math.PI * 0.75 + clamp(g.value, 0, 1) * Math.PI * 1.5;
      ctx.strokeStyle = g.danger ? '#ff4a3c' : '#ffd23c'; ctx.lineWidth = 3.5;
      ctx.beginPath(); ctx.moveTo(gx, gy);
      ctx.lineTo(gx + Math.cos(needle) * (gr - 13), gy + Math.sin(needle) * (gr - 13)); ctx.stroke();
      ctx.fillStyle = '#cfeeff';
      ctx.beginPath(); ctx.arc(gx, gy, 4.5, 0, Math.PI * 2); ctx.fill();
      ctx.font = '900 17px system-ui, sans-serif'; ctx.textAlign = 'center';
      ctx.fillStyle = g.danger ? '#ff6a5c' : '#eaf6ff';
      ctx.fillText(g.text, gx, gy + 30);
    }
    ctx.font = 'bold 10.5px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillStyle = '#8fb8d8';
    ctx.fillText(g.label, gx, gy + gr + 16);
  });
  // annunciators
  const lamps = [
    { label: 'STALL', on: game.stalled, colour: '#ff4a3c' },
    { label: 'BLIZZARD', on: game.inBlizzard, colour: '#7fd8ff' },
    { label: 'GEAR·SKI', on: plane.alt < 220, colour: '#2eff7a' },
    { label: 'FREIGHT', on: game.mode === 'flying', colour: '#ffd23c' },
  ];
  lamps.forEach((lamp, i) => {
    const lx = 470 + i * 92, ly = panelY + 20;
    ctx.fillStyle = lamp.on && Math.sin(game.clock * 8) > -0.4 ? lamp.colour : '#26313d';
    ctx.beginPath(); ctx.roundRect(lx - 42, ly - 11, 84, 22, 5); ctx.fill();
    ctx.fillStyle = lamp.on ? '#10161e' : '#5d7d99';
    ctx.font = '900 12px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(lamp.label, lx, ly + 4);
  });
  // yoke (moves with bank/pitch) + throttle quadrant
  ctx.save();
  ctx.translate(252, VIEW_H - 34);
  ctx.rotate(bank * 0.7);
  ctx.strokeStyle = '#0a0e13'; ctx.lineWidth = 15; ctx.lineCap = 'round';
  ctx.beginPath(); ctx.arc(0, 26 - plane.pitch * 30, 62, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
  ctx.strokeStyle = '#2c3947'; ctx.lineWidth = 9;
  ctx.beginPath(); ctx.arc(0, 26 - plane.pitch * 30, 62, Math.PI * 1.08, Math.PI * 1.92); ctx.stroke();
  ctx.restore();
  const tqX = VIEW_W / 2 + 385, tqY = VIEW_H - 150;
  ctx.fillStyle = '#1d2631'; ctx.beginPath(); ctx.roundRect(tqX - 26, tqY, 52, 104, 8); ctx.fill();
  ctx.fillStyle = '#0a0e13'; ctx.fillRect(tqX - 4, tqY + 10, 8, 84);
  ctx.fillStyle = '#e8442f';
  ctx.beginPath(); ctx.arc(tqX, tqY + 94 - plane.throttle * 84, 13, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#8fb8d8'; ctx.font = 'bold 10.5px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('THROTTLE', tqX, tqY - 7);
}

// ------------------------------------------------------------------ the HUD
function hudPanel(x, y, w, h) {
  ctx.fillStyle = 'rgba(4,18,34,0.66)';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, 10); ctx.fill();
  ctx.strokeStyle = 'rgba(127,216,255,0.45)'; ctx.lineWidth = 1.5; ctx.stroke();
}
function drawHud() {
  const headingDeg = Math.round(((plane.heading * 180 / Math.PI) % 360 + 360) % 360);
  // compass ribbon across the top
  hudPanel(VIEW_W / 2 - 230, 12, 460, 44);
  ctx.save();
  ctx.beginPath(); ctx.rect(VIEW_W / 2 - 222, 14, 444, 40); ctx.clip();
  ctx.font = '900 17px system-ui, sans-serif'; ctx.textAlign = 'center';
  const baseDeg = Math.round(headingDeg / 15) * 15;
  for (let d = -60; d <= 60; d += 15) {
    const deg = ((baseDeg + d) % 360 + 360) % 360;
    const x = VIEW_W / 2 + (baseDeg + d - headingDeg) * 3.6;
    const label = deg === 0 ? 'N' : deg === 90 ? 'E' : deg === 180 ? 'S' : deg === 270 ? 'W' : String(deg / 10);
    ctx.fillStyle = deg % 90 === 0 ? '#ffd23c' : '#cfeeff';
    if (deg % 30 === 0) ctx.fillText(label, x, 40);
    ctx.fillRect(x - 1, 44, 2, 7);
  }
  ctx.restore();
  ctx.fillStyle = '#ffd23c';
  ctx.beginPath();
  ctx.moveTo(VIEW_W / 2 - 8, 58); ctx.lineTo(VIEW_W / 2 + 8, 58); ctx.lineTo(VIEW_W / 2, 68);
  ctx.closePath(); ctx.fill();

  // left tape: airspeed. right tape: altitude. Big, readable at phone size.
  const drawTape = (x, title, value, unit, min, max, step, danger) => {
    hudPanel(x, 92, 104, 252);
    ctx.fillStyle = '#8fb8d8'; ctx.font = 'bold 12px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(title, x + 52, 114);
    ctx.save();
    ctx.beginPath(); ctx.rect(x + 4, 122, 96, 176); ctx.clip();
    ctx.font = 'bold 16px system-ui, sans-serif';
    for (let v = Math.floor((value - step * 4) / step) * step; v <= value + step * 4; v += step) {
      if (v < min || v > max) continue;
      const y = 210 - (v - value) * (176 / (step * 8));
      ctx.fillStyle = 'rgba(207,238,255,0.85)';
      ctx.fillText(String(Math.round(v)), x + 52, y + 5);
      ctx.fillRect(x + 8, y - 1, 14, 2);
      ctx.fillRect(x + 82, y - 1, 14, 2);
    }
    ctx.restore();
    ctx.fillStyle = danger ? '#ff4a3c' : '#ffd23c';
    ctx.beginPath(); ctx.roundRect(x + 10, 192, 84, 38, 7); ctx.fill();
    ctx.fillStyle = '#10161e'; ctx.font = '900 23px system-ui, sans-serif';
    ctx.fillText(String(Math.round(value)), x + 52, 219);
    ctx.fillStyle = '#8fb8d8'; ctx.font = 'bold 11px system-ui, sans-serif';
    ctx.fillText(unit, x + 52, 338);
  };
  drawTape(16, 'SPEED', plane.speedKt, 'knots', 0, 240, 20, game.stalled);
  drawTape(VIEW_W - 120, 'ALTITUDE', plane.alt * 3.28, 'feet', 0, 6000, 200, plane.alt < 90);

  // score / combo / mission, top-left; fuel+hull bars under it
  hudPanel(16, 12, 300, 70);
  ctx.textAlign = 'left';
  ctx.fillStyle = '#8fb8d8'; ctx.font = 'bold 11.5px system-ui, sans-serif';
  ctx.fillText(MISSIONS[game.missionIndex].name, 30, 33);
  ctx.fillStyle = '#ffffff'; ctx.font = '900 27px system-ui, sans-serif';
  ctx.fillText(Math.floor(game.score).toLocaleString('en-US'), 30, 64);
  ctx.fillStyle = game.combo > 1 ? '#ffd23c' : '#5d7d99';
  ctx.font = '900 21px system-ui, sans-serif';
  ctx.fillText('COMBO x' + game.combo, 196, 64);
  const drawBar = (y, label, frac, colour) => {
    ctx.fillStyle = 'rgba(4,18,34,0.66)';
    ctx.beginPath(); ctx.roundRect(16, y, 220, 24, 7); ctx.fill();
    ctx.fillStyle = colour;
    ctx.beginPath(); ctx.roundRect(19, y + 3, 214 * clamp(frac, 0, 1), 18, 5); ctx.fill();
    ctx.fillStyle = '#eaf6ff'; ctx.font = '900 13px system-ui, sans-serif';
    ctx.fillText(label + ' ' + Math.round(frac * 100) + '%', 28, y + 17);
  };
  drawBar(356, 'FUEL', game.fuel / 100, game.fuel < 22 ? '#ff4a3c' : '#2ee6c0');
  drawBar(388, 'HULL', game.hull / 100, game.hull < 35 ? '#ff4a3c' : '#7fd8ff');

  // gate pips: 14 numbered dots, done = green, next = pulsing gold
  hudPanel(VIEW_W / 2 - 252, VIEW_H - 52, 504, 40);
  for (let i = 0; i < GATES_PER_MISSION; i++) {
    const x = VIEW_W / 2 - 224 + i * 34.5, y = VIEW_H - 32;
    const isNext = i === game.nextGate && game.mode === 'flying';
    ctx.fillStyle = game.mission.gates[i].done ? '#2eff7a' : (isNext ? '#ffd23c' : 'rgba(127,216,255,0.28)');
    ctx.beginPath(); ctx.arc(x, y, isNext ? 13 + Math.sin(game.clock * 5) * 1.6 : 11, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#0a1c30'; ctx.font = '900 12.5px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText(String(i + 1), x, y + 4.5);
  }

  drawRadarMap();
  drawTargetArrow();
  if (game.stalled) {
    ctx.fillStyle = Math.sin(game.clock * 10) > 0 ? '#ff4a3c' : '#ffb0a6';
    ctx.font = '900 34px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('⚠ STALL — NOSE DOWN ⚠', VIEW_W / 2, 116);
  }
  if (game.messageTimer > 0) {
    ctx.font = '900 21px system-ui, sans-serif'; ctx.textAlign = 'center';
    const w = ctx.measureText(game.message).width + 36;
    ctx.fillStyle = 'rgba(4,18,34,0.72)';
    ctx.beginPath(); ctx.roundRect(VIEW_W / 2 - w / 2, 76, w, 36, 9); ctx.fill();
    ctx.fillStyle = '#ffe9a8';
    ctx.fillText(game.message, VIEW_W / 2, 101);
  }
  if (game.flash > 0) {
    ctx.fillStyle = 'rgba(255,210,60,' + game.flash * 0.5 + ')';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  }
}

function drawRadarMap() {
  const cx = VIEW_W - 104, cy = 394, r = 58;
  ctx.fillStyle = 'rgba(3,24,30,0.78)';
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(46,230,192,0.7)'; ctx.lineWidth = 2; ctx.stroke();
  ctx.strokeStyle = 'rgba(46,230,192,0.3)'; ctx.lineWidth = 1;
  for (const ringR of [r / 3, r * 2 / 3]) { ctx.beginPath(); ctx.arc(cx, cy, ringR, 0, Math.PI * 2); ctx.stroke(); }
  const sweep = game.clock * 1.9;
  const grad = ctx.createConicGradient ? ctx.createConicGradient(sweep, cx, cy) : null;
  if (grad) {
    grad.addColorStop(0, 'rgba(46,255,170,0.35)');
    grad.addColorStop(0.16, 'rgba(46,255,170,0)');
    grad.addColorStop(1, 'rgba(46,255,170,0)');
    ctx.fillStyle = grad;
    ctx.beginPath(); ctx.arc(cx, cy, r - 2, 0, Math.PI * 2); ctx.fill();
  }
  const plot = (wx, wz, colour, size) => {
    const dx = (wx - plane.x) / 4200 * r, dz = (wz - plane.z) / 4200 * r;
    if (Math.hypot(dx, dz) > r - 4) return;
    ctx.fillStyle = colour;
    ctx.beginPath(); ctx.arc(cx + dx, cy - dz, size, 0, Math.PI * 2); ctx.fill();
  };
  for (const f of fjords) plot(f.x, f.z, 'rgba(160,220,255,0.75)', 2.4);       // 14 fjords
  for (const b of game.mission.blizzards) plot(b.x, b.z, 'rgba(255,255,255,0.85)', 4);
  for (const rw of runways) plot(rw.x, rw.z, '#7fd8ff', 3);
  game.mission.gates.forEach((g, i) => {
    if (!g.done) plot(g.x, g.z, i === game.nextGate ? '#ffd23c' : '#2ee6c0', i === game.nextGate ? 4.6 : 2.8);
  });
  ctx.save();                                                                    // own plane
  ctx.translate(cx, cy); ctx.rotate(plane.heading);
  ctx.fillStyle = '#ff5a3c';
  ctx.beginPath(); ctx.moveTo(0, -8); ctx.lineTo(5.5, 6); ctx.lineTo(0, 3); ctx.lineTo(-5.5, 6);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.fillStyle = '#8fb8d8'; ctx.font = 'bold 10.5px system-ui, sans-serif'; ctx.textAlign = 'center';
  ctx.fillText('RADAR · 14 FJORDS', cx, cy + r + 15);
}

function currentTarget() {
  if (game.mode === 'landing') {
    const r = game.mission.runway;
    return { x: r.x, z: r.z, alt: 0, label: 'LAND · ' + r.name };
  }
  const g = game.mission.gates[game.nextGate];
  return g ? { x: g.x, z: g.z, alt: g.alt, label: 'GATE ' + (game.nextGate + 1) + ' · ' + g.fjord } : null;
}
function drawTargetArrow() {
  const target = currentTarget();
  if (!target || game.mode === 'title') return;
  const bearing = Math.atan2(target.x - plane.x, target.z - plane.z);
  const relative = wrapAngle(bearing - plane.heading);
  const distance = Math.round(dist2d(plane.x, plane.z, target.x, target.z));
  const x = VIEW_W - 270, y = 44;
  hudPanel(x - 12, 12, 234, 64);
  ctx.save();
  ctx.translate(x + 22, y);
  ctx.rotate(relative);
  ctx.fillStyle = '#ffd23c';
  ctx.beginPath(); ctx.moveTo(0, -20); ctx.lineTo(11, 12); ctx.lineTo(0, 5); ctx.lineTo(-11, 12);
  ctx.closePath(); ctx.fill();
  ctx.restore();
  ctx.textAlign = 'left';
  ctx.fillStyle = '#ffffff'; ctx.font = '900 15px system-ui, sans-serif';
  ctx.fillText(target.label, x + 46, 40);
  ctx.fillStyle = '#8fb8d8'; ctx.font = 'bold 14px system-ui, sans-serif';
  ctx.fillText(distance.toLocaleString('en-US') + ' m · ' + Math.round(target.alt * 3.28) + ' ft', x + 46, 62);
}

// ------------------------------------------------------- title & debrief
function drawTitleScreen() {
  ctx.fillStyle = 'rgba(3,14,28,0.42)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  ctx.save();
  ctx.shadowColor = '#2effc8'; ctx.shadowBlur = 26;
  ctx.fillStyle = '#eafff6';
  ctx.font = '900 74px system-ui, sans-serif';
  ctx.fillText('AURORA FREIGHT', VIEW_W / 2, 138);
  ctx.restore();
  ctx.fillStyle = '#ffd23c'; ctx.font = '900 27px system-ui, sans-serif';
  ctx.fillText('14 Fjords · 42 Sky-Gates · 6 Blizzards · 4 Ice Runways', VIEW_W / 2, 182);
  ctx.fillStyle = '#cfeeff'; ctx.font = 'bold 19px system-ui, sans-serif';
  ctx.fillText('Haul freight between arctic outposts under the northern lights.', VIEW_W / 2, 222);
  ctx.fillText('Thread every gold gate in order, brave the blizzards for bonus, grease the ice landing.', VIEW_W / 2, 250);
  ctx.fillStyle = '#ffffff'; ctx.font = '900 25px system-ui, sans-serif';
  if (Math.sin(game.clock * 3.4) > -0.35) ctx.fillText('PRESS ENTER OR CLICK TO FLY', VIEW_W / 2, 316);
  ctx.fillStyle = '#8fb8d8'; ctx.font = 'bold 16.5px system-ui, sans-serif';
  ctx.fillText('←→ / A D bank · ↑↓ / W S pitch · mouse steer · SHIFT/CTRL throttle · C cockpit · P pause · R restart · M mute', VIEW_W / 2, 356);
}
function drawDebriefScreen() {
  ctx.fillStyle = 'rgba(3,14,28,0.55)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  ctx.textAlign = 'center';
  const crashed = game.mode === 'crashed';
  ctx.fillStyle = crashed ? '#ff6a5c' : '#2eff7a';
  ctx.font = '900 62px system-ui, sans-serif';
  ctx.fillText(crashed ? 'CRASHED' : game.landingGrade + '!', VIEW_W / 2, 150);
  ctx.fillStyle = '#ffffff'; ctx.font = '900 26px system-ui, sans-serif';
  ctx.fillText(MISSIONS[game.missionIndex].name + ' · SCORE ' + Math.floor(game.score).toLocaleString('en-US'), VIEW_W / 2, 202);
  ctx.fillStyle = '#cfeeff'; ctx.font = 'bold 20px system-ui, sans-serif';
  ctx.fillText('Sky-gates cleared: ' + game.gatesClearedTotal + ' / 42 · blizzard time: ' +
               Math.round(game.blizzardSeconds) + ' s · hull ' + Math.round(game.hull) + '% · fuel ' + Math.round(game.fuel) + '%',
               VIEW_W / 2, 244);
  ctx.fillStyle = '#ffd23c'; ctx.font = '900 24px system-ui, sans-serif';
  ctx.fillText(crashed ? 'PRESS ENTER TO REFLY' :
    (game.missionIndex < 2 ? 'PRESS ENTER FOR ' + MISSIONS[game.missionIndex + 1].name : 'ALL 3 MISSIONS FLOWN — ENTER TO FLY AGAIN'),
    VIEW_W / 2, 312);
}

// ------------------------------------------------------------ render & loop
function renderScene() {
  cam = cameraPose();
  const mission = MISSIONS[game.missionIndex];
  ctx.save();
  if (game.shake > 0.2) {
    ctx.translate(Math.sin(game.clock * 39) * game.shake, Math.cos(game.clock * 33) * game.shake * 0.7);
  }
  drawSky(mission);
  drawGround(mission);
  drawFjordPeaksAndCabins(mission);
  drawForestAndIcebergs();
  drawIceRunways();
  drawLighthouseAndOwls();
  drawSkyGates();
  drawBlizzardCells();
  if (game.camera === 'chase' && game.mode !== 'title') drawSkiPlaneChaseView();
  if (game.camera === 'cockpit' && game.mode !== 'title') drawCockpit();
  drawFallingSnow();
  ctx.restore();
  if (game.mode === 'title') { drawSkiPlaneChaseView(); drawTitleScreen(); }
  else if (game.mode === 'debrief' || game.mode === 'crashed') { drawHud(); drawDebriefScreen(); }
  else drawHud();
  if (game.paused) {
    ctx.fillStyle = 'rgba(3,14,28,0.5)'; ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.fillStyle = '#ffffff'; ctx.font = '900 44px system-ui, sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('PAUSED — P to resume', VIEW_W / 2, VIEW_H / 2);
  }
}

let lastTimestamp = 0;
function mainLoop(timestamp) {
  const dt = clamp((timestamp - lastTimestamp) / 1000, 0, 0.05);
  lastTimestamp = timestamp;
  if (!game.paused && !SHOT_MODE) {
    game.clock += dt;
    if (game.messageTimer > 0) game.messageTimer -= dt;
    if (game.flash > 0) game.flash -= dt;
    updateFlight(dt);
    updateAudio();
  }
  renderScene();
  requestAnimationFrame(mainLoop);
}

// ------------------------------------------- deterministic screenshot modes
// ?shot=cover|runway|storm|cockpit&seed=N — frozen clock, seeded scene,
// densest gameplay framing, no input. The store screenshots are these frames.
const query = new URLSearchParams(window.location.search);
const SHOT_MODE = query.get('shot');
function stageScreenshotScene(shot) {
  game.clock = 12.34;                       // frozen: aurora, props, strobes posed
  game.messageTimer = 0; game.flash = 0;
  if (shot === 'cover') {
    startMission(0);                       // aurora night, gate 7 dead ahead
    game.nextGate = 6;
    game.mission.gates.forEach((g, i) => { g.done = i < 6; });
    const gate = game.mission.gates[6];
    plane.heading = Math.atan2(gate.x - fjords[9].x, gate.z - fjords[9].z);
    plane.x = gate.x - Math.sin(plane.heading) * 335;
    plane.z = gate.z - Math.cos(plane.heading) * 335;
    plane.alt = gate.alt - 34;
    plane.bank = -0.30; plane.pitch = 0.10; plane.speedKt = 148; plane.throttle = 0.78;
    game.camera = 'chase';
    game.score = 18450; game.combo = 5; game.comboTimer = 9; game.fuel = 76; game.hull = 88;
    showMessage('Gate 6/14 · LOFOTEN · +2,750 pts · combo x5');
    game.messageTimer = 4;
  } else if (shot === 'runway') {
    startMission(1);                       // polar dawn final approach
    game.nextGate = GATES_PER_MISSION;
    game.mission.gates.forEach((g) => { g.done = true; });
    game.mode = 'landing';
    const r = game.mission.runway;
    // Offset final, heading parallel to the strip: the lit runway reads
    // diagonally down the left of frame instead of hiding behind the plane.
    plane.x = r.x - Math.sin(r.heading) * 920 + Math.cos(r.heading) * 460;
    plane.z = r.z - Math.cos(r.heading) * 920 - Math.sin(r.heading) * 460;
    plane.heading = r.heading + 0.04;
    plane.alt = 262; plane.bank = -0.22; plane.pitch = -0.14;
    plane.speedKt = 96; plane.throttle = 0.34;
    game.camera = 'chase';
    game.score = 18450; game.combo = 5; game.comboTimer = 9; game.fuel = 76;
    showMessage('All 14 sky-gates clear! Land on ' + r.name + ' — slow, flat, gentle');
    game.messageTimer = 4;
  } else if (shot === 'storm') {
    startMission(2);                       // blizzard dusk, inside the cell
    game.nextGate = 9;
    game.mission.gates.forEach((g, i) => { g.done = i < 9; });
    const cell = game.mission.blizzards[1];
    const gate = game.mission.gates[9];
    plane.x = cell.x; plane.z = cell.z;
    plane.heading = Math.atan2(gate.x - plane.x, gate.z - plane.z);
    plane.alt = gate.alt; plane.bank = 0.46; plane.pitch = 0.06;
    plane.speedKt = 137; plane.throttle = 0.85;
    game.inBlizzard = true; game.shake = 5; game.hull = 63;
    game.camera = 'chase';
    game.score = 18450; game.combo = 5; game.comboTimer = 9; game.fuel = 76;
    showMessage('BLIZZARD! Hull shaking — bonus ticking up');
    game.messageTimer = 4;
  } else if (shot === 'cockpit') {
    startMission(0);                       // aurora night through the windscreen
    game.nextGate = 4;
    game.mission.gates.forEach((g, i) => { g.done = i < 4; });
    const gate = game.mission.gates[4];
    plane.heading = Math.atan2(gate.x - fjords[0].x, gate.z - fjords[0].z);
    plane.x = gate.x - Math.sin(plane.heading) * 470;
    plane.z = gate.z - Math.cos(plane.heading) * 470;
    plane.alt = gate.alt - 12;
    plane.bank = 0.34; plane.pitch = 0.08; plane.speedKt = 142; plane.throttle = 0.74;
    game.camera = 'cockpit';
    game.score = 18450; game.combo = 5; game.comboTimer = 9; game.fuel = 76;
    showMessage('Gate 4/14 · TROMS HAVEN · +2,100 pts · combo x5');
    game.messageTimer = 4;
  }
}
if (SHOT_MODE) {
  stageScreenshotScene(SHOT_MODE);
  renderScene();
  document.title = 'shot-ready';
} else {
  game.mission = buildMission(0);          // title backdrop flies mission 1's world
  plane.x = fjords[9].x - 900; plane.z = fjords[9].z - 900;
  plane.alt = 520; plane.heading = 0.8; plane.bank = -0.24; plane.speedKt = 140;
  requestAnimationFrame(mainLoop);
}
