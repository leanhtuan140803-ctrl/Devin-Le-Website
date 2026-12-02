import type * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { createFigure } from './figure';

/**
 * The tower behind the page. Each site section is a level of the building:
 * Education pours the concrete foundation, then each later section adds its
 * floors as you scroll. A tower crane rises with the top, the level you are
 * reading lights up, and the penthouse (Contact) gets a lit interior and a
 * tiny Devin waving on the roof.
 *
 * Background only: no pointer input.
 *
 * Kept light on purpose:
 * - each floor is merged into a handful of meshes (about 60 draw calls total)
 * - no real-time shadows; a soft painted shadow sits under the building
 * - the canvas is capped at about 1.4 megapixels, whatever the screen size
 * - it only draws while something is changing, at most 30 times a second,
 *   and stops completely once everything settles
 */

export interface TowerLevel {
  id: string;
  label: string;
  floors: number;
  kind?: 'foundation' | 'amenity' | 'penthouse';
}

export interface TowerCallbacks {
  /** 0..1 build progress for each level */
  getProgress: () => number[];
  /** index of the level whose section is on screen, or -1 */
  getActive: () => number;
  /**
   * Pixels from the left edge where the open space beside the content starts,
   * or 0 when the content spans the full width. The building is centered and
   * sized to fit in that space.
   */
  getFreeLeft?: () => number;
}

const COLORS = {
  glass: 0x3e4a55,
  glassPent: 0x4c4036,
  slab: 0xf3eee6,
  column: 0xe4dccf,
  accent: 0xbf5700,
  warm: 0xff9a3c,
  windowLit: 0xffd29a,
  windowDark: 0x2f3a44,
  tree: 0x8fa58a,
  trunk: 0x7a6552,
  crane: 0x333f48,
  concrete: 0xc9c3b8,
  concreteDark: 0xb3ac9f,
  rebar: 0x8a5a3c,
};

const MAX_PIXELS = 1.4e6;
const MIN_FRAME_MS = 33;

// Deterministic random so every visitor sees the same lit windows.
function makeRand(seed: number) {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647;
  };
}

const easeOut = (x: number) => 1 - Math.pow(1 - x, 3);
const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

interface Floor {
  group: T.Group;
  level: number;
  indexInLevel: number;
  baseY: number;
  height: number;
  disp: number;
}

export function createTowerScene(
  THREE: typeof T,
  host: HTMLElement,
  levels: TowerLevel[],
  cb: TowerCallbacks,
  reducedMotion: boolean,
) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'low-power' });
  const canvas = renderer.domElement;
  canvas.style.display = 'block';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.pointerEvents = 'none';
  host.appendChild(canvas);

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100);

  const geos: T.BufferGeometry[] = [];
  const mats: T.Material[] = [];
  const geo = <G extends T.BufferGeometry>(g: G) => {
    geos.push(g);
    return g;
  };
  const mat = <M extends T.Material>(m: M) => {
    mats.push(m);
    return m;
  };

  // ---- Lights (no shadows) ----
  scene.add(new THREE.HemisphereLight(0xffffff, 0xd9cfc2, 1.7));
  const sun = new THREE.DirectionalLight(0xfff4e8, 2.2);
  sun.position.set(5, 10, 6);
  scene.add(sun);

  // ---- Site ----
  // Soft painted shadow under the building
  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width = shadowCanvas.height = 128;
  const sctx = shadowCanvas.getContext('2d');
  if (sctx) {
    const grad = sctx.createRadialGradient(64, 64, 8, 64, 64, 64);
    grad.addColorStop(0, 'rgba(51,63,72,0.28)');
    grad.addColorStop(1, 'rgba(51,63,72,0)');
    sctx.fillStyle = grad;
    sctx.fillRect(0, 0, 128, 128);
  }
  const shadowTex = new THREE.CanvasTexture(shadowCanvas);
  const shadowPlane = new THREE.Mesh(
    geo(new THREE.PlaneGeometry(5.2, 4.6)),
    mat(new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false })),
  );
  shadowPlane.rotation.x = -Math.PI / 2;
  shadowPlane.position.set(0.35, 0.002, 0.3);
  scene.add(shadowPlane);

  const lot = new THREE.LineSegments(
    geo(new THREE.EdgesGeometry(new THREE.PlaneGeometry(4.2, 3.6))),
    mat(new THREE.LineBasicMaterial({ color: COLORS.accent, transparent: true, opacity: 0.6 })),
  );
  lot.rotation.x = -Math.PI / 2;
  lot.position.y = 0.003;
  scene.add(lot);

  // ---- Materials ----
  const treeMat = mat(new THREE.MeshStandardMaterial({ color: COLORS.tree, roughness: 0.9, flatShading: true }));
  const trunkMat = mat(new THREE.MeshStandardMaterial({ color: COLORS.trunk, roughness: 0.9 }));
  const glass = mat(new THREE.MeshStandardMaterial({ color: COLORS.glass, roughness: 0.3, metalness: 0.15 }));
  const glassPent = mat(
    new THREE.MeshStandardMaterial({ color: COLORS.glassPent, roughness: 0.3, metalness: 0.1, emissive: COLORS.warm, emissiveIntensity: 0 }),
  );
  const columnMat = mat(new THREE.MeshStandardMaterial({ color: COLORS.column, roughness: 0.85 }));
  const litMat = mat(
    new THREE.MeshStandardMaterial({ color: COLORS.windowLit, emissive: COLORS.windowLit, emissiveIntensity: 0.45, roughness: 0.5 }),
  );
  const concreteMat = mat(new THREE.MeshStandardMaterial({ color: COLORS.concrete, roughness: 0.95 }));
  const concreteDark = mat(new THREE.MeshStandardMaterial({ color: COLORS.concreteDark, roughness: 0.95 }));
  const rebarMat = mat(new THREE.MeshStandardMaterial({ color: COLORS.rebar, roughness: 0.6 }));
  // One slab and one window material per level, so a whole level can light up
  const slabMats = levels.map(() => mat(new THREE.MeshStandardMaterial({ color: COLORS.slab, roughness: 0.8 })));
  const winMats = levels.map(() =>
    mat(new THREE.MeshStandardMaterial({ color: COLORS.windowDark, emissive: COLORS.warm, emissiveIntensity: 0, roughness: 0.4 })),
  );

  const unitBox = new THREE.BoxGeometry(1, 1, 1);
  const unitBush = new THREE.IcosahedronGeometry(0.1, 0);

  /** Collects boxes by material, then merges each set into one mesh. */
  const makeBuilder = () => {
    const buckets = new Map<T.Material, T.BufferGeometry[]>();
    const push = (m: T.Material, g: T.BufferGeometry) => {
      const list = buckets.get(m) ?? [];
      list.push(g);
      buckets.set(m, list);
    };
    return {
      box(m: T.Material, w: number, h: number, d: number, x: number, y: number, z: number) {
        const g = unitBox.clone();
        g.scale(w, h, d);
        g.translate(x, y, z);
        push(m, g);
      },
      bush(x: number, y: number, z: number, s: number) {
        const g = unitBush.clone();
        g.scale(s, s, s);
        g.translate(x, y, z);
        push(treeMat, g);
      },
      into(parent: T.Object3D) {
        buckets.forEach((list, m) => {
          const merged = mergeGeometries(list, false);
          list.forEach((g) => g.dispose());
          if (!merged) return;
          geos.push(merged);
          parent.add(new THREE.Mesh(merged, m));
        });
      },
    };
  };

  // ---- Trees (one merged mesh for tops, one for trunks) ----
  {
    const b = makeBuilder();
    const trees: [number, number][] = [
      [-2.55, 1.55],
      [-2.6, -0.6],
      [2.55, 1.6],
      [-1.2, 2.25],
      [0.9, 2.3],
      [2.6, 0.3],
    ];
    for (const [x, z] of trees) {
      b.box(trunkMat, 0.07, 0.3, 0.07, x, 0.15, z);
      b.bush(x, 0.52, z, 2.6);
    }
    b.into(scene);
  }

  // ---- Building ----
  const rand = makeRand(11);
  const floors: Floor[] = [];
  let penthouse: T.Group | null = null;
  let penthouseTop = 0;
  let y = 0;

  levels.forEach((lv, li) => {
    for (let j = 0; j < lv.floors; j++) {
      const dims =
        lv.kind === 'foundation'
          ? { w: 2.9, d: 2.5, h: 0.2 }
          : lv.kind === 'penthouse'
            ? { w: 1.3, d: 1.1, h: 0.44 }
            : { w: 1.7, d: 1.45, h: 0.36 };
      const g = new THREE.Group();
      const b = makeBuilder();
      const coreH = dims.h - 0.05;
      const cy = coreH / 2;

      if (lv.kind === 'foundation') {
        // Poured concrete mat with grade beams and rebar stubs where the tower columns land
        b.box(concreteMat, dims.w, dims.h, dims.d, 0, dims.h / 2, 0);
        for (const bz of [-0.75, 0, 0.75]) b.box(concreteDark, dims.w - 0.2, 0.025, 0.06, 0, dims.h + 0.012, bz);
        for (const bx of [-0.95, -0.32, 0.32, 0.95]) b.box(concreteDark, 0.06, 0.025, dims.d - 0.2, bx, dims.h + 0.012, 0);
        for (const rx of [-0.8, -0.27, 0.27, 0.8]) {
          for (const rz of [-0.68, 0, 0.68]) b.box(rebarMat, 0.014, 0.14, 0.014, rx, dims.h + 0.07, rz);
        }
      } else {
        if (lv.kind === 'amenity') {
          // Sky garden: a small glass core with planting around it
          b.box(glass, dims.w * 0.55, coreH, dims.d * 0.55, 0, cy, 0);
          const ring = [
            [-0.62, -0.5],
            [0, -0.55],
            [0.62, -0.5],
            [-0.65, 0.05],
            [0.65, 0.05],
            [-0.6, 0.55],
            [0, 0.58],
            [0.6, 0.55],
          ];
          for (const [bx, bz] of ring) b.bush(bx, 0.09, bz, 0.8 + rand() * 0.5);
        } else {
          b.box(lv.kind === 'penthouse' ? glassPent : glass, dims.w - 0.1, coreH, dims.d - 0.1, 0, cy, 0);
          if (lv.kind !== 'penthouse') {
            // Windows on all four faces
            const winH = coreH * 0.52;
            const row = (count: number, span: number, face: 'x' | 'z', sign: number) => {
              for (let k = 0; k < count; k++) {
                const u = -span / 2 + (span / count) * (k + 0.5);
                const m = rand() < 0.3 ? litMat : winMats[li];
                if (face === 'z') b.box(m, (span / count) * 0.6, winH, 0.012, u, cy, sign * ((dims.d - 0.1) / 2 + 0.006));
                else b.box(m, 0.012, winH, (span / count) * 0.6, sign * ((dims.w - 0.1) / 2 + 0.006), cy, u);
              }
            };
            const nx = Math.max(3, Math.round((dims.w - 0.3) / 0.3));
            const nz = Math.max(3, Math.round((dims.d - 0.3) / 0.3));
            row(nx, dims.w - 0.3, 'z', 1);
            row(nx, dims.w - 0.3, 'z', -1);
            row(nz, dims.d - 0.3, 'x', 1);
            row(nz, dims.d - 0.3, 'x', -1);
          }
        }
        // Corner columns and the floor slab
        for (const sx of [-1, 1]) {
          for (const sz of [-1, 1]) b.box(columnMat, 0.07, coreH, 0.07, sx * (dims.w / 2 - 0.05), cy, sz * (dims.d / 2 - 0.05));
        }
        b.box(slabMats[li], dims.w + 0.04, 0.05, dims.d + 0.04, 0, dims.h - 0.025, 0);
        if (lv.kind === 'penthouse') {
          const rh = dims.h + 0.07;
          b.box(columnMat, dims.w, 0.012, 0.012, 0, rh, dims.d / 2);
          b.box(columnMat, dims.w, 0.012, 0.012, 0, rh, -dims.d / 2);
          b.box(columnMat, 0.012, 0.012, dims.d, dims.w / 2, rh, 0);
          b.box(columnMat, 0.012, 0.012, dims.d, -dims.w / 2, rh, 0);
          penthouse = g;
          penthouseTop = dims.h;
        }
      }

      b.into(g);
      g.position.y = y;
      g.visible = false;
      scene.add(g);
      floors.push({ group: g, level: li, indexInLevel: j, baseY: y, height: dims.h, disp: 0 });
      y += dims.h;
    }
  });
  unitBox.dispose();
  unitBush.dispose();
  const totalTop = y;

  // Warm light inside the penthouse once it's built
  const pentLight = new THREE.PointLight(COLORS.warm, 0, 3, 1.5);
  pentLight.position.y = 0.22;
  (penthouse as T.Group | null)?.add(pentLight);

  // Tiny Devin on the roof
  const mini = createFigure(THREE);
  mini.group.scale.setScalar(0.17);
  mini.group.position.set(0.32, penthouseTop + 0.025, 0.22);
  mini.group.visible = false;
  mini.group.traverse((o) => (o.castShadow = o.receiveShadow = false));
  (penthouse as T.Group | null)?.add(mini.group);

  // ---- Tower crane ----
  const craneMat = mat(new THREE.MeshStandardMaterial({ color: COLORS.crane, roughness: 0.6 }));
  const craneAccent = mat(new THREE.MeshStandardMaterial({ color: COLORS.accent, roughness: 0.5 }));
  const boxGeo = geo(new THREE.BoxGeometry(1, 1, 1));
  const part = (parent: T.Object3D, m: T.Material, w: number, h: number, d: number, x: number, yy: number, z: number) => {
    const o = new THREE.Mesh(boxGeo, m);
    o.scale.set(w, h, d);
    o.position.set(x, yy, z);
    parent.add(o);
    return o;
  };
  const crane = new THREE.Group();
  crane.position.set(1.6, 0, -1.3);
  scene.add(crane);
  const mast = part(crane, craneMat, 0.08, 1, 0.08, 0, 0.5, 0);
  const craneTop = new THREE.Group();
  crane.add(craneTop);
  {
    const b = makeBuilderFor(THREE, geos);
    b.box(craneMat, 2.5, 0.06, 0.06, -0.85, 0, 0); // jib, reaches over the tower
    b.box(craneMat, 0.85, 0.06, 0.06, 0.42, 0, 0); // counter-jib
    b.box(craneMat, 0.24, 0.18, 0.16, 0.72, -0.08, 0); // counterweight
    b.box(craneAccent, 0.15, 0.14, 0.14, 0.02, -0.1, 0.1); // cab
    b.into(craneTop);
  }
  const apex = new THREE.Mesh(geo(new THREE.ConeGeometry(0.05, 0.36, 4)), craneMat);
  apex.position.y = 0.21;
  craneTop.add(apex);
  craneTop.add(
    new THREE.Line(
      geo(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-2.05, 0.03, 0), new THREE.Vector3(0, 0.38, 0), new THREE.Vector3(0.8, 0.03, 0)])),
      mat(new THREE.LineBasicMaterial({ color: COLORS.crane })),
    ),
  );
  const trolley = new THREE.Group();
  trolley.position.x = -1.85;
  craneTop.add(trolley);
  const cable = part(trolley, craneMat, 0.012, 1, 0.012, 0, -0.5, 0);
  const hook = part(trolley, craneAccent, 0.09, 0.09, 0.09, 0, -1, 0);
  craneTop.rotation.y = Math.atan2(1.3, 1.6) + 0.12; // jib points at the tower

  // ---- Size: cap total pixels so huge screens stay cheap ----
  let requestRedraw: () => void = () => {};
  let fitDist = 0; // camera distance needed so the whole site fits the open space
  const resize = () => {
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(1, Math.sqrt(MAX_PIXELS / (w * h))));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const freeLeft = Math.max(0, Math.min(w * 0.8, cb.getFreeLeft?.() ?? 0));
    let shift: number;
    if (freeLeft > 0) {
      // Center the building in the open space right of the content, sized to fit it
      const areaW = w - freeLeft;
      shift = freeLeft + areaW / 2 - w / 2;
      const siteWidth = 6.3; // lot, trees and the crane arm, in scene units
      fitDist = (siteWidth * h) / (2 * Math.tan((camera.fov * Math.PI) / 360) * areaW * 0.99);
    } else {
      // Content spans the screen: center the building behind it as a faint backdrop
      shift = 0;
      fitDist = 0;
    }
    camera.setViewOffset(w, h, -shift, 0, w, h);
    camera.updateProjectionMatrix();
    requestRedraw();
  };
  const ro = new ResizeObserver(resize);
  ro.observe(host);
  resize();

  // ---- Loop (on demand) ----
  const clock = new THREE.Timer();
  const cream = new THREE.Color(COLORS.slab);
  const accent = new THREE.Color(COLORS.accent);
  const highlight = levels.map(() => 0);
  const theta = 0.72;
  let topS = 0;
  let craneH = 1.2;
  let raf = 0;
  let visible = true;
  let waveUntil = -1;
  let wasToppedOut = false;
  let first = true;
  let lastRender = 0;

  const wake = () => {
    if (visible && !raf) {
      clock.update();
      raf = requestAnimationFrame(tick);
    }
  };
  requestRedraw = wake;
  const io = new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    wake();
  });
  io.observe(host);
  window.addEventListener('scroll', wake, { passive: true });

  const approach = (cur: number, target: number, rate: number, dt: number, eps = 0.002) => {
    const next = cur + (target - cur) * Math.min(1, dt * rate);
    return Math.abs(next - target) < eps ? target : next;
  };

  function tick(now: number) {
    raf = 0;
    if (!visible) return;
    // At most ~30 frames a second
    if (!first && now - lastRender < MIN_FRAME_MS) {
      raf = requestAnimationFrame(tick);
      return;
    }
    lastRender = now;
    clock.update();
    const dt = Math.min(clock.getDelta(), 0.08);
    const t = clock.getElapsed();
    const progress = cb.getProgress();
    const active = cb.getActive();
    let moving = first;
    first = false;

    // Floors drop into place
    let top = 0;
    let built = 0;
    for (const f of floors) {
      const target = clamp01((progress[f.level] ?? 0) * levels[f.level].floors - f.indexInLevel);
      const next = reducedMotion ? target : approach(f.disp, target, 5, dt);
      if (next !== f.disp) {
        f.disp = next;
        moving = true;
        const e = easeOut(f.disp);
        f.group.visible = f.disp > 0.004;
        if (levels[f.level].kind === 'foundation') {
          f.group.scale.y = Math.max(0.001, e); // concrete pours up from the ground
        } else {
          f.group.position.y = f.baseY + (1 - e) * 1.6;
          f.group.rotation.y = (1 - e) * 0.35;
        }
      }
      if (f.disp > 0.004) top = Math.max(top, f.baseY + f.height * Math.min(1, f.disp * 1.2));
      if (f.disp > 0.98) built++;
    }
    const toppedOut = built === floors.length;
    const nextTop = approach(topS, top, 4, dt, 0.01);
    if (nextTop !== topS) {
      topS = nextTop;
      moving = true;
    }

    // Light up the level you're reading
    levels.forEach((lv, li) => {
      if (lv.kind === 'foundation') return;
      const next = approach(highlight[li], li === active ? 0.8 : 0, 6, dt);
      if (next !== highlight[li]) {
        highlight[li] = next;
        moving = true;
        slabMats[li].color.lerpColors(cream, accent, next);
        winMats[li].emissiveIntensity = next * 0.9;
      }
    });

    // Penthouse glow and the figure on the roof
    const glow = clamp01((floors[floors.length - 1].disp - 0.9) * 10);
    glassPent.emissiveIntensity = glow * 0.55;
    pentLight.intensity = glow * 2.5;
    mini.group.visible = glow > 0.5;
    if (toppedOut && !wasToppedOut && !reducedMotion) waveUntil = t + 3;
    wasToppedOut = toppedOut;
    if (mini.group.visible) {
      const waving = t < waveUntil;
      mini.update(dt, t, { lookX: 0, lookY: 0.4, wave: waving ? 1 : 0, spin: theta - 0.4, idle: false });
      if (t < waveUntil + 0.6) moving = true;
    }

    // Crane rises with the building, then lowers away once it tops out
    const craneTarget = toppedOut ? -0.4 : Math.max(1.2, topS + 1.0);
    const nextCrane = approach(craneH, craneTarget, toppedOut ? 1.5 : 4, dt, 0.01);
    if (nextCrane !== craneH) moving = true;
    craneH = nextCrane;
    crane.visible = craneH > 0.08;
    mast.scale.y = Math.max(0.01, craneH);
    mast.position.y = craneH / 2;
    craneTop.position.y = craneH;
    const drop = Math.max(0.2, craneH - (topS + 0.45));
    cable.scale.y = drop;
    cable.position.y = -drop / 2;
    hook.position.y = -drop;

    // Camera rises with the top
    const dist = Math.max(11 + topS * 0.85, fitDist);
    const targetY = 0.45 + topS * 0.46;
    camera.position.set(Math.sin(theta) * dist, targetY + dist * 0.32, Math.cos(theta) * dist);
    camera.lookAt(0, targetY, 0);

    renderer.render(scene, camera);
    if (moving) raf = requestAnimationFrame(tick);
  }
  raf = requestAnimationFrame(tick);

  return {
    totalTop,
    dispose: () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      ro.disconnect();
      window.removeEventListener('scroll', wake);
      mini.dispose();
      shadowTex.dispose();
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      clock.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}

/** Small merge helper for one-off groups (the crane). */
function makeBuilderFor(THREE: typeof T, geos: T.BufferGeometry[]) {
  const buckets = new Map<T.Material, T.BufferGeometry[]>();
  return {
    box(m: T.Material, w: number, h: number, d: number, x: number, y: number, z: number) {
      const g = new THREE.BoxGeometry(w, h, d);
      g.translate(x, y, z);
      const list = buckets.get(m) ?? [];
      list.push(g);
      buckets.set(m, list);
    },
    into(parent: T.Object3D) {
      buckets.forEach((list, m) => {
        const merged = mergeGeometries(list, false);
        list.forEach((g) => g.dispose());
        if (!merged) return;
        geos.push(merged);
        parent.add(new THREE.Mesh(merged, m));
      });
    },
  };
}
