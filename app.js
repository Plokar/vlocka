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
// The gift box: LEDs are off while it is closed and come up as the lid opens.
const box = document.getElementById('box');
const boxReal = document.getElementById('boxreal');
const openButton = document.getElementById('open');
const LID = 1.4; // seconds of the "otevrit" animation
let boxView = false, wantOpen = false, opened = 0, autoOpen = 0;

const draw = (t) => paint(boxView ? box : view, (arm, ring) => MODES[mode][1](t, arm, ring) * (boxView ? opened : 1));
const redraw = () => draw(reduced.matches ? (mode ? 0.45 : 0) : (performance.now() - start) / 1000);
function setLid() {
  box.currentTime = opened >= 1 ? 1.5 : opened * LID;
}
function setOpen(open) {
  clearTimeout(autoOpen);
  wantOpen = open;
  openButton.textContent = open ? 'Zavřít krabičku' : 'Otevřít krabičku';
  if (!box.loaded) return;
  // keep the visitor's angle, move closer for the closed box
  const o = box.getCameraOrbit();
  box.cameraTarget = open ? '0m 0.024m -0.012m' : '0m 0.009m 0m';
  box.cameraOrbit = `${o.theta}rad ${o.phi}rad ${open ? 92 : 76}%`;
  if (reduced.matches) {
    opened = open ? 1 : 0;
    setLid();
    redraw();
  }
}
const full = () => [view, real].forEach((v) => paint(v, () => 1));

let presenting = false, before = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - before) / 1000, 0.1);
  before = now;
  if (presenting || !(boxView ? box : view).loaded) return;
  if (boxView && opened !== (wantOpen ? 1 : 0)) {
    opened = wantOpen ? Math.min(1, opened + dt / LID) : Math.max(0, opened - dt / LID);
    setLid();
  }
  if (reduced.matches || now - last < 33) return;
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
const big = document.getElementById('big');
const small = document.getElementById('small');
let can = null; // unknown until the first model has loaded
const offer = () => {
  if (view.loaded) can = view.canActivateAR;
  ar.hidden = !can && !boxView;
  hint.hidden = can !== false || boxView;
  big.hidden = boxView;
  openButton.hidden = !boxView;
  small.hidden = !can || (boxView && !boxReal.loaded);
};
view.addEventListener('load', () => {
  offer();
  setTimeout(offer, 800); // support detection can finish after the model
  draw(reduced.matches ? 0 : (performance.now() - start) / 1000);
});

for (const button of [big, small]) {
  button.addEventListener('click', () => {
    const viewer = button === big ? view : boxView ? boxReal : real;
    if (viewer === boxReal && !boxReal.loaded) return;
    presenting = true;
    full(); // AR shows everything lit (the box file for AR is authored open and lit)
    viewer.classList.toggle('presenting', viewer !== view);
    viewer.activateAR();
  });
}
// The hidden AR models only need to load. Two models drawn at once share one canvas and flicker on some GPUs.
for (const v of [real, boxReal]) v.addEventListener('load', () => v.classList.add('ready'));
const done = () => {
  if ([real, boxReal].some((v) => /session-started|object-placed/.test(v.getAttribute('ar-status') ?? ''))) return; // WebXR still running
  presenting = false;
  real.classList.remove('presenting');
  boxReal.classList.remove('presenting');
};
for (const v of [view, real, boxReal]) v.addEventListener('ar-status', (e) => { if (e.detail.status !== 'session-started' && e.detail.status !== 'object-placed') done(); });
// Quick Look and Scene Viewer leave the page without an ar-status event.
document.addEventListener('visibilitychange', () => { if (!document.hidden) done(); });
addEventListener('focus', done);

const caption = document.getElementById('caption');
const captionText = caption.textContent;
box.addEventListener('error', () => { if (!box.loaded) caption.textContent = 'Krabičku se nepodařilo načíst. Zkus obnovit stránku.'; });
boxReal.addEventListener('load', () => offer());
box.addEventListener('load', async () => {
  caption.textContent = captionText;
  boxReal.src = './krabicka_ar.glb';
  box.pause(); // the file rests open (that frames the camera); the page starts it closed
  await box.updateComplete;
  setLid();
  redraw();
  if (reduced.matches) setOpen(true);
  else autoOpen = setTimeout(() => setOpen(true), 800);
});
openButton.addEventListener('click', () => setOpen(!wantOpen));

const tabs = document.querySelectorAll('#switch button');
for (const tab of tabs) {
  tab.addEventListener('click', () => {
    const next = tab.dataset.show === 'box';
    if (next === boxView) return;
    const actions = document.getElementById('actions');
    actions.style.minHeight = next ? `${actions.offsetHeight}px` : ''; // no layout jump between the views
    boxView = next;
    for (const t of tabs) t.setAttribute('aria-pressed', String(t === tab));
    view.classList.toggle('off', boxView);
    box.classList.toggle('off', !boxView);
    boxReal.classList.toggle('off', !boxView);
    caption.hidden = !boxView;
    if (boxView && !box.getAttribute('src')) {
      caption.textContent = 'Načítám krabičku…';
      box.src = './krabicka.glb'; // the AR copy follows once this one is on screen
    }
    offer();
    if ((boxView ? box : view).loaded) redraw();
  });
}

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
