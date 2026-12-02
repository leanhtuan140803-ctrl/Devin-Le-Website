import type * as T from 'three';
import { createFigure } from './figure';

/**
 * Hero scene: the 3D figure on a small cream pedestal.
 * - Head follows the cursor anywhere on the page
 * - Hover: waves (and onGreet(true) shows the speech bubble)
 * - Click: hops and waves
 * - Drag sideways: spins, then eases back to face the visitor
 * - Waves once on its own after the intro, so people notice it
 *
 * Draws only while something is happening (cursor moving, waving, hopping,
 * spinning), at most 30 times a second, and stops when idle.
 */
export function createFigureScene(
  THREE: typeof T,
  host: HTMLElement,
  opts: { reducedMotion: boolean; startDelayMs: number; onGreet: (on: boolean) => void },
) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.25));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const canvas = renderer.domElement;
  canvas.style.display = 'block';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.touchAction = 'pan-y';
  host.appendChild(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 50);
  camera.position.set(0, 1.0, 6.9);
  camera.lookAt(0, 0.78, 0);

  scene.add(new THREE.HemisphereLight(0xffffff, 0xd8ccbb, 1.7));
  const key = new THREE.DirectionalLight(0xfff3e6, 2.4);
  key.position.set(2.5, 4.5, 3.5);
  key.castShadow = true;
  key.shadow.mapSize.set(512, 512);
  key.shadow.camera.left = -1.5;
  key.shadow.camera.right = 1.5;
  key.shadow.camera.top = 2.5;
  key.shadow.camera.bottom = -0.5;
  key.shadow.radius = 4;
  scene.add(key);
  const rim = new THREE.DirectionalLight(0xbf5700, 0.9);
  rim.position.set(-3, 2.2, -2.5);
  scene.add(rim);

  // Pedestal: cream disc with an orange edge
  const discGeo = new THREE.CircleGeometry(0.68, 48);
  const discMat = new THREE.MeshStandardMaterial({ color: 0xe6dccd, roughness: 0.9 });
  const disc = new THREE.Mesh(discGeo, discMat);
  disc.rotation.x = -Math.PI / 2;
  disc.receiveShadow = true;
  scene.add(disc);
  const ringGeo = new THREE.RingGeometry(0.67, 0.7, 64);
  const ringMat = new THREE.MeshBasicMaterial({ color: 0xbf5700 });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.002;
  scene.add(ring);

  const figure = createFigure(THREE);
  scene.add(figure.group);
  const clock = new THREE.Timer();

  // ---- Input ----
  // The loop runs only until this clock time; any interaction pushes it out.
  let busyUntil = 0;
  let wakeLoop: () => void = () => {};
  const busyFor = (seconds: number) => {
    busyUntil = Math.max(busyUntil, clock.getElapsed() + seconds);
    wakeLoop();
  };
  let lookX = 0;
  let lookY = 0;
  let mood = 0.4;
  let hovering = false;
  let waveUntil = 0; // clock time until which the figure keeps waving
  let spin = 0;
  let spinVel = 0;
  let dragging = false;
  let dragDist = 0;
  let lastX = 0;
  let lastInteraction = 0;
  let greetTimer: number | undefined;

  const onWindowMove = (e: PointerEvent) => {
    const r = host.getBoundingClientRect();
    const cx = r.left + r.width / 2;
    const cy = r.top + r.height * 0.3;
    lookX = Math.max(-1, Math.min(1, (e.clientX - cx) / (window.innerWidth * 0.45)));
    lookY = Math.max(-1, Math.min(1, -(e.clientY - cy) / (window.innerHeight * 0.6)));
    busyFor(1.2);
  };
  const onEnter = () => {
    hovering = true;
    busyFor(1.5);
    window.clearTimeout(greetTimer);
    opts.onGreet(true);
  };
  const onLeave = () => {
    hovering = false;
    busyFor(1.5);
    greetTimer = window.setTimeout(() => opts.onGreet(false), 1200);
  };
  const onDown = (e: PointerEvent) => {
    dragging = true;
    dragDist = 0;
    lastX = e.clientX;
    canvas.setPointerCapture(e.pointerId);
  };
  const onMove = (e: PointerEvent) => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    lastX = e.clientX;
    dragDist += Math.abs(dx);
    spin += dx * 0.012;
    spinVel = dx * 0.012 * 60;
    lastInteraction = clock.getElapsed();
    busyFor(2.5);
  };
  const onUp = (e: PointerEvent) => {
    if (!dragging) return;
    dragging = false;
    if (canvas.hasPointerCapture(e.pointerId)) canvas.releasePointerCapture(e.pointerId);
    if (dragDist < 6) {
      figure.hop();
      waveUntil = clock.getElapsed() + 1.6;
      opts.onGreet(true);
      window.clearTimeout(greetTimer);
      if (!hovering) greetTimer = window.setTimeout(() => opts.onGreet(false), 2200);
    }
    lastInteraction = clock.getElapsed();
    busyFor(2.5);
  };

  window.addEventListener('pointermove', onWindowMove, { passive: true });
  canvas.addEventListener('pointerenter', onEnter);
  canvas.addEventListener('pointerleave', onLeave);
  canvas.addEventListener('pointerdown', onDown);
  canvas.addEventListener('pointermove', onMove);
  canvas.addEventListener('pointerup', onUp);
  canvas.addEventListener('pointercancel', onUp);

  // ---- Size ----
  const resize = () => {
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    wakeLoop();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  // ---- Loop (on demand, paused while off screen) ----
  let raf = 0;
  let visible = true;
  let lastRender = 0;
  const wake = () => {
    if (visible && !raf) {
      clock.update();
      raf = requestAnimationFrame(tick);
    }
  };
  wakeLoop = wake;
  const io = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    wake();
  });
  io.observe(host);

  const autoWaveAt = opts.startDelayMs / 1000 + 0.9;
  let autoWaved = opts.reducedMotion;
  // Stay awake through the intro and the first automatic wave
  busyUntil = opts.reducedMotion ? 0.5 : autoWaveAt + 2.6;

  function tick(now: number) {
    raf = 0;
    if (!visible) return;
    if (now - lastRender < 33) {
      raf = requestAnimationFrame(tick);
      return;
    }
    lastRender = now;
    clock.update();
    const dt = Math.min(clock.getDelta(), 0.08);
    const t = clock.getElapsed();

    if (!autoWaved && t > autoWaveAt) {
      autoWaved = true;
      waveUntil = t + 1.8;
    }

    if (!dragging) {
      spin += spinVel * dt;
      spinVel *= Math.pow(0.04, dt);
      if (t - lastInteraction > 1.2) {
        const home = Math.round(spin / (Math.PI * 2)) * Math.PI * 2;
        spin += (home - spin) * Math.min(1, dt * 2.5);
      }
    }

    const waving = hovering || t < waveUntil;
    figure.update(dt, t, {
      lookX,
      lookY,
      wave: waving ? 1 : 0,
      spin,
      idle: false,
      mood,
      bounce: Math.max(0, Math.min(1, busyUntil - t)),
    });
    renderer.render(scene, camera);

    const settling = Math.abs(spinVel) > 0.01 || Math.abs(spin - Math.round(spin / (Math.PI * 2)) * Math.PI * 2) > 0.002;
    if (dragging || hovering || waving || settling || t < busyUntil) raf = requestAnimationFrame(tick);
  }
  raf = requestAnimationFrame(tick);

  return {
    /** -1..1; the figure eases into the new mood */
    setMood: (m: number) => {
      mood = Math.max(-1, Math.min(1, m));
      busyFor(3);
    },
    dispose: () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(greetTimer);
      io.disconnect();
      ro.disconnect();
      window.removeEventListener('pointermove', onWindowMove);
      figure.dispose();
      discGeo.dispose();
      discMat.dispose();
      ringGeo.dispose();
      ringMat.dispose();
      clock.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
