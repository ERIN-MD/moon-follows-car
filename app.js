// DRAFT - author to review, understand and edit the core before submitting
// Rebuilt 2026-12-21: hook -> guess -> drive -> race -> aha -> sandbox.
// Free-model note: Z.ai glm-4.7-flash returned empty, then 429; OpenRouter
// z-ai/glm-5.3:free returned 429. Both stopped per rules; written directly.

// --- MATH CORE (real distances, real formula) ---
const MOON_DISTANCE_M = 384400000;
const MOON_WIDTH_DEG = 0.5; // the Moon spans about half a degree in the sky

const angularRateDegPerSec = (speedKmh, distanceM) => {
  if (distanceM <= 0) return 0;
  return ((speedKmh * 1000 / 3600) / distanceM) * (180 / Math.PI);
};

const angleChangeDeg = (travelledM, distanceM) => {
  if (distanceM <= 0) return 0;
  return (travelledM / distanceM) * (180 / Math.PI);
};

// Kilometres you must drive to shift the Moon by its own width.
const kmToShiftMoonByItsWidth = () =>
  (MOON_WIDTH_DEG * Math.PI / 180) * (MOON_DISTANCE_M / 1000);

// Log-scale bar: 100 deg/s fills it, 1e-6 deg/s is a 2% sliver.
const logBarWidth = (rate) => {
  if (!(rate > 0)) return 0;
  const pct = 2 + ((Math.log10(rate) + 6) / 8) * 98;
  return Math.max(2, Math.min(100, pct));
};

const formatRate = (r) => {
  if (!(r > 0)) return '0°/s';
  if (r >= 1) return r.toFixed(1) + '°/s';
  if (r >= 0.01) return r.toFixed(2) + '°/s';
  return r.toFixed(7).replace(/0+$/, '').replace(/\.$/, '') + '°/s';
};

const formatDistance = (m) => {
  if (m < 1000) return Math.round(m) + ' m';
  if (m < 100000) return (m / 1000).toFixed(m < 10000 ? 1 : 0) + ' km';
  return Math.round(m / 1000).toLocaleString('en-US') + ' km';
};

// Sandbox slider is logarithmic: 5 m .. the Moon.
const SANDBOX_MIN_M = 5;
const sliderToDistance = (v) =>
  SANDBOX_MIN_M * Math.pow(MOON_DISTANCE_M / SANDBOX_MIN_M, v / 1000);
const distanceToSlider = (m) =>
  Math.round(1000 * Math.log(m / SANDBOX_MIN_M) / Math.log(MOON_DISTANCE_M / SANDBOX_MIN_M));

const RACERS = [
  { key: 'lamp', distance: 10 },
  { key: 'hills', distance: 2000 },
  { key: 'plane', distance: 10000 },
  { key: 'moon', distance: MOON_DISTANCE_M },
];

if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    angularRateDegPerSec, angleChangeDeg, kmToShiftMoonByItsWidth,
    logBarWidth, formatRate, formatDistance, sliderToDistance,
    distanceToSlider, MOON_DISTANCE_M, MOON_WIDTH_DEG, RACERS,
  };
}

// --- DOM & STATE ---
if (typeof document !== 'undefined') {
  const $ = (id) => document.getElementById(id);
  const canvas = $('scene');
  const ctx = canvas.getContext('2d');
  const speedInput = $('speed');
  const speedOut = $('speed-out');
  const pauseBtn = $('pause-btn');
  const floorBtn = $('floor-btn');
  const resetBtn = $('reset-btn');
  const driveResult = $('drive-result');
  const distanceTravelled = $('distance-travelled');
  const predictBtns = document.querySelectorAll('.predict-btn');
  const predictResult = $('predict-result');
  const driveBtns = document.querySelectorAll('.drive-btn');
  const ahaReset = $('aha-reset');
  const ahaFill = $('aha-fill');
  const ahaResult = $('aha-result');
  const presetBtns = document.querySelectorAll('.preset-btn');
  const sandboxSlider = $('sandbox-distance');
  const sandboxOut = $('sandbox-out');
  const sandboxName = $('sandbox-name');
  const sandboxResult = $('sandbox-result');
  const liveRegion = $('live');
  const raceBars = {};
  const raceRates = {};
  RACERS.forEach((r) => { raceBars[r.key] = $('bar-' + r.key); raceRates[r.key] = $('rate-' + r.key); });

  const reducedMotion = typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches : false;

  const state = {
    // Mid-drive from the first second (unless reduced motion): the scene
    // is already moving and the speed slider is already in your hand.
    running: !reducedMotion,
    needsDraw: true,
    speedKmh: 60,
    travelledM: 0,
    ahaKm: 0,
    sandboxM: 100,
    sandboxLabel: 'the tree',
    sandboxKind: 'tree',
    guess: null,
    offset: 0,
    width: 0,
    height: 0,
    lastTime: 0,
  };

  const stars = [];
  for (let i = 0; i < 140; i++) {
    const rand = (n) => { const x = Math.sin(n) * 10000; return x - Math.floor(x); };
    stars.push({ x: rand(12345 + i) * 2000 - 500, y: rand(13345 + i) * 380, size: rand(14345 + i) * 1.5 + 0.5, alpha: 0.35 + rand(15345 + i) * 0.65 });
  }

  // --- DRAWING ---
  function resize() {
    const dpr = (typeof window !== 'undefined' && window.devicePixelRatio) || 1;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width * dpr;
    canvas.height = rect.height * dpr;
    if (ctx.setTransform) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    state.width = rect.width;
    state.height = rect.height;
    draw();
  }

  // Visual speed is compressed (log) so far things still drift a little;
  // the numbers never are.
  const visualFactor = (distanceM) => {
    const t = Math.log10(Math.max(5, distanceM)) / Math.log10(MOON_DISTANCE_M);
    return Math.pow(1 - t, 2.2);
  };

  function drawMoon() {
    const mx = state.width * 0.8;
    const my = state.height * 0.24;
    const r = Math.max(18, state.height * 0.075);
    const glow = ctx.createRadialGradient(mx, my, r, mx, my, r * 4);
    glow.addColorStop(0, 'rgba(253,245,230,0.35)');
    glow.addColorStop(1, 'rgba(253,245,230,0)');
    ctx.fillStyle = glow;
    ctx.beginPath(); ctx.arc(mx, my, r * 4, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#fdf5e6';
    ctx.beginPath(); ctx.arc(mx, my, r, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = 'rgba(200,200,180,0.35)';
    ctx.beginPath(); ctx.arc(mx - r * 0.35, my - r * 0.15, r * 0.18, 0, Math.PI * 2); ctx.fill();
    ctx.beginPath(); ctx.arc(mx + r * 0.3, my + r * 0.4, r * 0.12, 0, Math.PI * 2); ctx.fill();
  }

  function drawHills(factor, base, amp, color, freq) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.moveTo(0, state.height);
    for (let x = 0; x <= state.width; x += 24) {
      const y = state.height * base + Math.sin((x + state.offset * factor) * freq) * amp;
      ctx.lineTo(x, y);
    }
    ctx.lineTo(state.width, state.height);
    ctx.fill();
  }

  function drawStreetlights() {
    const gap = 150;
    const shift = ((state.offset % gap) + gap) % gap;
    for (let x = state.width - shift; x > -gap; x -= gap) {
      const top = state.height * 0.52;
      const bottom = state.height * 0.9;
      const glow = ctx.createRadialGradient(x, top, 2, x, top, 46);
      glow.addColorStop(0, 'rgba(242,176,74,0.55)');
      glow.addColorStop(1, 'rgba(242,176,74,0)');
      ctx.fillStyle = glow;
      ctx.beginPath(); ctx.arc(x, top, 46, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = '#0a0e24';
      ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(x, bottom); ctx.lineTo(x, top); ctx.stroke();
      ctx.fillStyle = '#ffd98a';
      ctx.beginPath(); ctx.arc(x, top, 5, 0, Math.PI * 2); ctx.fill();
    }
  }

  function drawSandboxObject() {
    const factor = visualFactor(state.sandboxM);
    const span = state.width + 200;
    const raw = state.offset * factor;
    const x = span - ((((raw % span) + span) % span)) - 100;
    const groundY = state.height * 0.9;
    const near = 1 - Math.min(1, Math.log10(Math.max(5, state.sandboxM)) / 6);
    const size = 14 + near * 46;
    ctx.save();
    ctx.strokeStyle = '#f2b04a';
    ctx.fillStyle = 'rgba(242,176,74,0.18)';
    ctx.lineWidth = 2.5;
    const kind = state.sandboxKind;
    if (kind === 'plane') {
      const y = state.height * 0.34;
      ctx.beginPath();
      ctx.moveTo(x - size, y); ctx.lineTo(x + size, y);
      ctx.moveTo(x, y - size * 0.45); ctx.lineTo(x, y + size * 0.45);
      ctx.stroke();
      ctx.beginPath(); ctx.arc(x, y, 4, 0, Math.PI * 2); ctx.fill();
    } else if (kind === 'moon') {
      ctx.beginPath(); ctx.arc(x, state.height * 0.3, size * 0.55, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else if (kind === 'mountain') {
      ctx.beginPath();
      ctx.moveTo(x - size * 1.5, groundY); ctx.lineTo(x, groundY - size * 1.7); ctx.lineTo(x + size * 1.5, groundY);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    } else if (kind === 'lamp') {
      ctx.beginPath(); ctx.moveTo(x, groundY); ctx.lineTo(x, groundY - size * 1.8); ctx.stroke();
      ctx.beginPath(); ctx.arc(x, groundY - size * 1.8, 6, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    } else { // tree / custom
      ctx.beginPath();
      ctx.moveTo(x, groundY - size * 2); ctx.lineTo(x - size * 0.7, groundY); ctx.lineTo(x + size * 0.7, groundY);
      ctx.closePath(); ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = '#f5eedd';
    ctx.font = '600 13px system-ui, sans-serif';
    const labelY = kind === 'plane' || kind === 'moon' ? state.height * 0.3 - size : groundY - size * 2 - 10;
    ctx.fillText(formatDistance(state.sandboxM), x - 18, Math.max(16, labelY));
    ctx.restore();
  }

  function draw() {
    if (!state.width || !state.height) return;
    const sky = ctx.createLinearGradient(0, 0, 0, state.height);
    sky.addColorStop(0, '#070b26');
    sky.addColorStop(0.7, '#131a45');
    sky.addColorStop(1, '#1d2456');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, state.width, state.height);

    ctx.fillStyle = '#ffffff';
    stars.forEach((s) => {
      ctx.globalAlpha = s.alpha;
      ctx.beginPath(); ctx.arc(s.x % state.width, s.y % (state.height * 0.65), s.size, 0, Math.PI * 2); ctx.fill();
    });
    ctx.globalAlpha = 1;

    drawMoon(); // fixed in your window — that is the whole mystery
    drawHills(visualFactor(2000), 0.62, 34, '#1a2148', 0.004);
    drawHills(visualFactor(500), 0.76, 22, '#121836', 0.007);
    drawSandboxObject();
    drawStreetlights();

    // Road
    ctx.fillStyle = '#0a0c1c';
    ctx.fillRect(0, state.height * 0.9, state.width, state.height * 0.1);
    ctx.strokeStyle = 'rgba(245,238,221,0.8)';
    ctx.lineWidth = 3;
    ctx.setLineDash([26, 34]);
    ctx.lineDashOffset = state.offset % 60;
    ctx.beginPath();
    ctx.moveTo(0, state.height * 0.955);
    ctx.lineTo(state.width, state.height * 0.955);
    ctx.stroke();
    ctx.setLineDash([]);
  }

  // --- READOUTS ---
  function updateRace() {
    RACERS.forEach((r) => {
      const rate = angularRateDegPerSec(state.speedKmh, r.distance);
      raceRates[r.key].textContent = formatRate(rate);
      raceBars[r.key].style.width = logBarWidth(rate) + '%';
    });
  }

  function updateDrive() {
    speedOut.textContent = state.speedKmh + ' km/h';
    distanceTravelled.textContent = (state.travelledM / 1000).toFixed(2) + ' km';
    if (state.speedKmh === 0) {
      driveResult.textContent = 'Parked. Everything stops — even the Moon was never really moving.';
    } else {
      const lamp = angularRateDegPerSec(state.speedKmh, 10);
      const moon = angularRateDegPerSec(state.speedKmh, MOON_DISTANCE_M);
      driveResult.textContent = 'At ' + state.speedKmh + ' km/h streetlights sweep past at ' +
        formatRate(lamp) + '. The Moon shifts at ' + formatRate(moon) + '. It is not keeping up — it is barely shifting at all.';
    }
    updateRace();
  }

  function updateSandbox() {
    sandboxOut.textContent = formatDistance(state.sandboxM);
    sandboxName.textContent = state.sandboxLabel;
    const effSpeed = state.speedKmh > 0 ? state.speedKmh : 60;
    const rate = angularRateDegPerSec(effSpeed, state.sandboxM);
    const lampRate = angularRateDegPerSec(effSpeed, 10);
    const slower = rate > 0 ? lampRate / rate : 0;
    let verdict;
    if (state.sandboxM <= 30) verdict = 'Blink and it is gone, just like a streetlight.';
    else if (state.sandboxM <= 2000) verdict = 'Noticeably lazier now. Distance is doing that.';
    else if (state.sandboxM <= 100000) verdict = 'It mostly hangs there while you drive. Sound familiar?';
    else verdict = 'That is Moon territory: it will look glued to your window all night.';
    sandboxResult.textContent = (state.speedKmh > 0 ? 'At ' + state.speedKmh : 'At 60') +
      ' km/h, ' + state.sandboxLabel + ' ' + formatDistance(state.sandboxM) +
      ' away sweeps across your view at ' + formatRate(rate) +
      (slower > 1.05 ? ' — about ' + Math.round(slower).toLocaleString('en-US') + '× slower than a streetlight. ' : '. ') +
      verdict;
    state.needsDraw = true;
    draw();
  }

  function updateAha() {
    const neededKm = kmToShiftMoonByItsWidth();
    const shiftDeg = angleChangeDeg(state.ahaKm * 1000, MOON_DISTANCE_M);
    const widths = shiftDeg / MOON_WIDTH_DEG;
    ahaFill.style.width = Math.min(100, (state.ahaKm / neededKm) * 100) + '%';
    if (state.ahaKm === 0) {
      ahaResult.textContent = 'You haven’t driven anywhere yet. The Moon is exactly where it was.';
    } else if (widths < 1) {
      ahaResult.textContent = 'You drove ' + state.ahaKm.toLocaleString('en-US') +
        ' km. The Moon shifted ' + shiftDeg.toFixed(4) + '° — that is ' +
        (widths * 100).toFixed(1) + '% of its own width. You need about ' +
        Math.round(neededKm).toLocaleString('en-US') + ' km to move it one full Moon-width.';
    } else {
      ahaResult.textContent = 'You drove ' + state.ahaKm.toLocaleString('en-US') +
        ' km and finally shifted the Moon by ' + widths.toFixed(2) +
        ' Moon-widths (' + shiftDeg.toFixed(3) + '°). That took a drive longer than most road trips on Earth.';
    }
    liveRegion.textContent = ahaResult.textContent;
  }

  // --- EVENTS ---
  function markChoice(btns, chosen) {
    btns.forEach((b) => {
      const on = b === chosen;
      b.classList.toggle('selected', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  predictBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      markChoice(predictBtns, btn);
      state.guess = btn.dataset.predict;
      if (state.guess === 'keeps') {
        predictResult.textContent = 'That is what it looks like, right? Now floor it below and watch the race — something is off.';
      } else if (state.guess === 'behind') {
        predictResult.textContent = 'Reasonable! Streetlights fall behind. But watch the Moon as you speed up… it refuses.';
      } else {
        predictResult.textContent = 'Bold. Floor it below and see if it ever gets ahead of you.';
      }
      liveRegion.textContent = predictResult.textContent;
    });
  });

  function onSpeed() {
    state.speedKmh = parseFloat(speedInput.value) || 0;
    if (state.speedKmh > 0 && !reducedMotion && !state.running) {
      state.running = true;
      pauseBtn.textContent = 'Pause';
    }
    updateDrive();
    updateSandbox();
    state.needsDraw = true;
    draw();
  }
  speedInput.addEventListener('input', onSpeed);
  speedInput.addEventListener('change', onSpeed);

  floorBtn.addEventListener('click', () => {
    speedInput.value = 160;
    onSpeed();
    liveRegion.textContent = 'Floored it: 160 km/h. The Moon still has not moved.';
  });

  pauseBtn.addEventListener('click', () => {
    state.running = !state.running;
    pauseBtn.textContent = state.running ? 'Pause' : 'Resume';
    state.needsDraw = true;
    draw();
  });

  resetBtn.addEventListener('click', () => {
    state.travelledM = 0;
    state.offset = 0;
    updateDrive();
    state.needsDraw = true;
    draw();
  });

  driveBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      state.ahaKm += parseFloat(btn.dataset.drive) || 0;
      updateAha();
    });
  });
  ahaReset.addEventListener('click', () => { state.ahaKm = 0; updateAha(); });

  presetBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      markChoice(presetBtns, btn);
      state.sandboxKind = btn.dataset.preset;
      state.sandboxM = parseFloat(btn.dataset.distance);
      state.sandboxLabel = { lamp: 'the streetlight', tree: 'the tree', mountain: 'the mountain', plane: 'the plane', moon: 'the Moon' }[state.sandboxKind] || 'your object';
      sandboxSlider.value = distanceToSlider(state.sandboxM);
      updateSandbox();
    });
  });

  function onSandboxSlider() {
    state.sandboxM = sliderToDistance(parseFloat(sandboxSlider.value) || 0);
    updateSandbox();
  }
  sandboxSlider.addEventListener('input', onSandboxSlider);
  sandboxSlider.addEventListener('change', onSandboxSlider);

  // --- LOOP ---
  function frame(now) {
    const dt = state.lastTime ? Math.min(50, now - state.lastTime) : 16.7;
    state.lastTime = now;
    if (state.running && state.speedKmh > 0) {
      const seconds = dt / 1000;
      const mps = state.speedKmh * 1000 / 3600;
      state.travelledM += mps * seconds;
      state.offset += mps * seconds * 14; // pixels per metre, compressed
      distanceTravelled.textContent = (state.travelledM / 1000).toFixed(2) + ' km';
      draw();
      state.needsDraw = false;
    } else if (state.needsDraw) {
      draw();
      state.needsDraw = false;
    }
    requestAnimationFrame(frame);
  }

  if (typeof window !== 'undefined' && window.addEventListener) {
    window.addEventListener('resize', resize);
  }

  // Init: already driving at 60 km/h, guess first, no lecture.
  speedInput.value = 60;
  state.speedKmh = 60;
  sandboxSlider.value = distanceToSlider(state.sandboxM);
  pauseBtn.textContent = state.running ? 'Pause' : 'Resume';
  updateDrive();
  updateSandbox();
  updateAha();
  resize();
  requestAnimationFrame(frame);
}
