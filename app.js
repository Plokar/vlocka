const view = document.getElementById('view');
const real = document.getElementById('real');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
if (reduced.matches) view.removeAttribute('auto-rotate');

// Light modes. arm 0..5 counterclockwise from 30 degrees, ring 0 = inner LEDs (A), 1 = tips (B).
// Every effect repeats slower than 3 Hz.
const TAU = Math.PI * 2;
const wave = (x) => 0.5 + 0.5 * Math.cos(TAU * x);
const frac = (x) => x - Math.floor(x);
const noise = (n) => frac(Math.sin(n * 91.7) * 43758.5);
const MODES = [
  ['Záře', () => 1],
  ['Dech', (t) => 0.08 + 0.92 * wave(t / 4)],
  ['Oběh', (t, arm) => 0.06 + 0.94 * Math.max(0, 1 - frac(t / 2.1 - arm / 6) * 2) ** 1.5],
  ['Rozkvět', (t, arm, ring) => 0.05 + 0.95 * wave(t / 3.2 - ring * 0.3) ** 2],
  ['Třpyt', (t, arm, ring) => {
    const k = arm * 2 + ring, x = t / 0.7 + noise(k + 3), i = Math.floor(x), f = (x - i) ** 2 * (3 - 2 * (x - i));
    const at = (j) => noise(j * 13 + k) ** 2;
    return 0.08 + 0.92 * (at(i) * (1 - f) + at(i + 1) * f);
  }],
  ['Blikání', (t, arm) => 0.05 + 0.95 * Math.min(1, Math.max(0, 0.5 + 2.5 * Math.cos(TAU * (t + (arm % 2) / 2))))],
  ['Sněžení', (t, arm, ring) => {
    const y = Math.sin(TAU * (arm / 6 + 1 / 12)) * (ring ? 1 : 0.5);
    return 0.05 + 0.95 * wave(t / 2.6 + y * 0.4) ** 3;
  }],
  ['Mix', (t, arm, ring) => { // the other modes in turn, 6 s each, blended over the last second
    const n = MODES.length - 1, i = Math.floor(t / 6), f = Math.max(0, t - i * 6 - 5);
    return MODES[i % n][1](t, arm, ring) * (1 - f) + MODES[(i + 1) % n][1](t, arm, ring) * f;
  }],
];
let mode = 0, start = performance.now(), last = 0;

function paint(viewer, level) {
  for (const m of viewer.model?.materials ?? []) {
    const found = /^(LED|HALO)_(\d)([AB])$/.exec(m.name);
    if (!found) continue;
    const v = level(Number(found[2]) - 1, found[3] === 'B' ? 1 : 0);
    const e = v * v; // perceived brightness, so a dimmed LED really looks off
    m.setEmissiveFactor([1, 0.84, 0.58]);
    if (found[1] === 'LED') {
      m.setEmissiveStrength(2.4 * e);
      m.pbrMetallicRoughness.setBaseColorFactor([0.06 + 0.5 * e, 0.055 + 0.44 * e, 0.035 + 0.25 * e, 1]);
    } else {
      m.setEmissiveStrength(1.6);
      m.pbrMetallicRoughness.setBaseColorFactor([0, 0, 0, e]);
    }
  }
}
const draw = (t) => paint(view, (arm, ring) => MODES[mode][1](t, arm, ring));
const full = () => [view, real].forEach((v) => paint(v, () => 1));

let presenting = false;
function frame(now) {
  requestAnimationFrame(frame);
  if (presenting || reduced.matches || !view.loaded || now - last < 33) return;
  last = now;
  draw((now - start) / 1000);
}
requestAnimationFrame(frame);

document.getElementById('mode').addEventListener('click', () => {
  mode = (mode + 1) % MODES.length;
  start = performance.now();
  document.getElementById('name').textContent = MODES[mode][0];
  draw(reduced.matches ? 0.45 : 0); // still picture when motion is reduced
});

const ar = document.getElementById('ar');
const hint = document.getElementById('hint');
const offer = () => {
  const can = view.canActivateAR;
  ar.hidden = !can;
  hint.hidden = can;
};
view.addEventListener('load', () => {
  offer();
  setTimeout(offer, 800); // support detection can finish after the model
  draw(reduced.matches ? 0 : (performance.now() - start) / 1000);
});

for (const [id, viewer] of [['big', view], ['small', real]]) {
  document.getElementById(id).addEventListener('click', () => {
    presenting = true;
    full(); // AR shows everything lit
    viewer.classList.toggle('presenting', viewer === real);
    viewer.activateAR();
  });
}
const done = () => {
  if (/session-started|object-placed/.test(real.getAttribute('ar-status') ?? '')) return; // WebXR still running
  presenting = false;
  real.classList.remove('presenting');
};
for (const v of [view, real]) v.addEventListener('ar-status', (e) => { if (e.detail.status !== 'session-started' && e.detail.status !== 'object-placed') done(); });
// Quick Look and Scene Viewer leave the page without an ar-status event.
document.addEventListener('visibilitychange', () => { if (!document.hidden) done(); });
addEventListener('focus', done);

const canvas = document.getElementById('snow');
const ctx = canvas.getContext('2d');
const flakes = Array.from({length: 70}, (_, i) => ({x: noise(i), y: noise(i + 100), r: 0.5 + noise(i + 200) ** 3 * 2.2, s: 0.006 + noise(i + 300) * 0.016}));
let then = 0;
function snow(now) {
  const w = canvas.clientWidth, h = canvas.clientHeight, d = Math.min(devicePixelRatio, 2);
  if (canvas.width !== Math.round(w * d) || canvas.height !== Math.round(h * d)) { canvas.width = w * d; canvas.height = h * d; }
  const dt = Math.min((now - then) / 1000, 0.1);
  then = now;
  ctx.setTransform(d, 0, 0, d, 0, 0);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = '#dceaff';
  for (const f of flakes) {
    if (!reduced.matches) f.y = frac(f.y + f.s * dt);
    ctx.globalAlpha = 0.18 + f.r * 0.16;
    ctx.beginPath();
    ctx.arc(f.x * w + Math.sin(f.y * 14 + f.x * 30) * 8, f.y * h, f.r, 0, TAU);
    ctx.fill();
  }
  if (!reduced.matches) requestAnimationFrame(snow);
}
requestAnimationFrame(snow);
addEventListener('resize', () => reduced.matches && requestAnimationFrame(snow));
