import type * as T from 'three';

/**
 * Low-poly 3D figure of Devin, modeled on his headshot: tall wavy black hair,
 * thick rounded-rectangle slate glasses, a big toothy smile, the mole on his
 * right cheek, black suit, white shirt, black tie.
 * Built from simple shapes so it stays light.
 * Faces +z. Feet at y = 0, about 2 units tall.
 * Used in the hero (full size) and on the penthouse roof (scaled down).
 */

export interface FigureState {
  /** -1..1, where the head should turn (x) and tilt (y) toward */
  lookX: number;
  lookY: number;
  /** 0..1, how much the right arm is raised in a wave */
  wave: number;
  /** body rotation around y, in radians */
  spin: number;
  /** breathing, blinking and small sways */
  idle: boolean;
  /**
   * -1..1 mood. 1 = thrilled (huge grin, both arms up, bouncing),
   * 0 = calm smile, -1 = upset (frown, sad brows, head down, slumped).
   * Optional; defaults to a normal smile.
   */
  mood?: number;
  /** 0..1 strength of the happy bounce, so it can fade out before rendering stops */
  bounce?: number;
}

export interface FigureRig {
  group: T.Group;
  update: (dt: number, t: number, s: FigureState) => void;
  /** a small jump */
  hop: () => void;
  dispose: () => void;
}

const COLORS = {
  skin: 0xe2b28a,
  hair: 0x17181b,
  suit: 0x24282e,
  lapel: 0x2e333a,
  shirt: 0xf6f5f2,
  tie: 0x0f1012,
  shoe: 0x0c0d0f,
  glasses: 0x4b535b,
  teeth: 0xfbfaf6,
  eye: 0x151515,
  mouth: 0x8e4a3a,
};

export function createFigure(THREE: typeof T): FigureRig {
  const geos: T.BufferGeometry[] = [];
  const mats: T.Material[] = [];

  const material = (color: number, roughness = 0.75) => {
    const m = new THREE.MeshStandardMaterial({ color, roughness, metalness: 0.02, flatShading: true });
    mats.push(m);
    return m;
  };
  const skin = material(COLORS.skin, 0.6);
  const hair = material(COLORS.hair, 0.55);
  const suit = material(COLORS.suit, 0.7);
  const lapel = material(COLORS.lapel, 0.6);
  const shirt = material(COLORS.shirt, 0.8);
  const tie = material(COLORS.tie, 0.4);
  const shoe = material(COLORS.shoe, 0.35);
  const frames = material(COLORS.glasses, 0.4);
  const eyeMat = material(COLORS.eye, 0.3);
  const mouth = material(COLORS.mouth, 0.6);
  const teethMat = material(COLORS.teeth, 0.4);
  const lens = new THREE.MeshStandardMaterial({ color: 0xcfd8e0, transparent: true, opacity: 0.18, roughness: 0.1 });
  mats.push(lens);

  const add = (
    parent: T.Object3D,
    geo: T.BufferGeometry,
    mat: T.Material,
    x = 0,
    y = 0,
    z = 0,
    sx = 1,
    sy = 1,
    sz = 1,
  ) => {
    geos.push(geo);
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.scale.set(sx, sy, sz);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  const root = new THREE.Group();

  // Legs, shoes, hips
  for (const side of [-1, 1]) {
    add(root, new THREE.CapsuleGeometry(0.078, 0.66, 4, 8), suit, side * 0.1, 0.47, 0);
    add(root, new THREE.BoxGeometry(0.14, 0.08, 0.27), shoe, side * 0.1, 0.04, 0.035);
  }
  add(root, new THREE.BoxGeometry(0.4, 0.14, 0.24), suit, 0, 0.88, 0);

  // Upper body (turns a little with the head, breathes)
  const upper = new THREE.Group();
  upper.position.y = 0.92;
  root.add(upper);

  add(upper, new THREE.CylinderGeometry(0.25, 0.2, 0.62, 10), suit, 0, 0.31, 0, 1, 1, 0.62);
  add(upper, new THREE.BoxGeometry(0.13, 0.26, 0.02), shirt, 0, 0.47, 0.142);
  for (const side of [-1, 1]) {
    const l = add(upper, new THREE.BoxGeometry(0.055, 0.27, 0.02), lapel, side * 0.056, 0.46, 0.15);
    l.rotation.z = -side * 0.32;
  }
  add(upper, new THREE.BoxGeometry(0.045, 0.25, 0.015), tie, 0, 0.45, 0.157);
  add(upper, new THREE.BoxGeometry(0.052, 0.045, 0.02), tie, 0, 0.58, 0.153);
  add(upper, new THREE.CylinderGeometry(0.075, 0.085, 0.05, 10), shirt, 0, 0.61, 0, 1, 1, 0.8);
  add(upper, new THREE.CylinderGeometry(0.052, 0.058, 0.12, 8), skin, 0, 0.66, 0);

  // Arms hang from shoulder pivots so they can wave
  const makeArm = (side: number) => {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.27, 0.56, 0);
    upper.add(pivot);
    add(pivot, new THREE.SphereGeometry(0.078, 10, 8), suit, 0, 0, 0);
    add(pivot, new THREE.CapsuleGeometry(0.062, 0.44, 4, 8), suit, 0, -0.29, 0);
    add(pivot, new THREE.CylinderGeometry(0.066, 0.066, 0.03, 10), shirt, 0, -0.535, 0);
    add(pivot, new THREE.SphereGeometry(0.06, 10, 8), skin, 0, -0.6, 0.01);
    pivot.rotation.z = side * 0.1;
    return pivot;
  };
  const rightArm = makeArm(-1); // the figure's own right side
  const leftArm = makeArm(1);

  // Head (drawn a little big, caricature style, so the face reads at small sizes)
  const head = new THREE.Group();
  head.position.y = 0.68;
  head.scale.setScalar(1.22);
  upper.add(head);

  // Oval face, slightly wider at the cheeks
  add(head, new THREE.SphereGeometry(0.15, 18, 14), skin, 0, 0.16, 0, 0.95, 1.12, 1);
  add(head, new THREE.SphereGeometry(0.11, 14, 10), skin, 0, 0.085, 0.035, 1.05, 0.75, 0.95); // cheeks and jaw
  for (const side of [-1, 1]) {
    add(head, new THREE.SphereGeometry(0.034, 8, 6), skin, side * 0.143, 0.15, -0.005, 0.5, 1, 0.85); // ears
  }

  // Hair: thick, wavy and tall on top, short on the sides
  const cap = add(head, new THREE.SphereGeometry(0.158, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), hair, 0, 0.185, -0.012, 0.99, 1.0, 1.04);
  cap.rotation.x = -0.32;
  add(head, new THREE.SphereGeometry(0.135, 12, 9), hair, 0, 0.17, -0.06, 1, 1, 0.75); // back
  // Crown curls: a pile of lumpy pieces swept up and a little to his right
  const curls: [number, number, number, number][] = [
    // x, y, z, size
    [-0.1, 0.3, 0.06, 0.8],
    [-0.04, 0.33, 0.1, 0.95],
    [0.03, 0.335, 0.1, 0.95],
    [0.095, 0.31, 0.07, 0.85],
    [-0.11, 0.33, -0.01, 0.85],
    [-0.04, 0.37, 0.03, 1],
    [0.04, 0.375, 0.02, 1],
    [0.11, 0.34, -0.01, 0.85],
    [-0.07, 0.355, -0.07, 0.9],
    [0.02, 0.36, -0.07, 0.95],
    [0.09, 0.33, -0.08, 0.85],
    [-0.01, 0.315, 0.135, 0.7],
    [-0.075, 0.295, 0.12, 0.65],
    [0.06, 0.3, 0.125, 0.65],
  ];
  for (const [x, y, z, s] of curls) {
    const c = add(head, new THREE.IcosahedronGeometry(0.058, 1), hair, x, y, z, 1.15 * s, 0.85 * s, 1.1 * s);
    c.rotation.set(x * 9, z * 7, y * 5);
  }
  for (const side of [-1, 1]) {
    add(head, new THREE.SphereGeometry(0.07, 8, 6), hair, side * 0.13, 0.24, -0.015, 0.42, 0.75, 1); // short sides
  }

  // Eyes: narrow, the way they look when he smiles
  const eyes = [-1, 1].map((side) =>
    add(head, new THREE.SphereGeometry(0.017, 10, 6), eyeMat, side * 0.054, 0.168, 0.137, 1.45, 0.55, 0.6),
  );
  const brows = [-1, 1].map((side) => {
    const brow = add(head, new THREE.BoxGeometry(0.066, 0.014, 0.014), hair, side * 0.056, 0.222, 0.134);
    brow.rotation.z = side * 0.04;
    return brow;
  });
  // Rosy cheeks that show up when he's thrilled
  const blushMat = new THREE.MeshBasicMaterial({ color: 0xff8a7a, transparent: true, opacity: 0 });
  mats.push(blushMat);
  for (const side of [-1, 1]) {
    const b = add(head, new THREE.CircleGeometry(0.022, 14), blushMat, side * 0.088, 0.105, 0.124);
    b.rotation.y = side * 0.55;
    b.castShadow = false;
  }
  add(head, new THREE.SphereGeometry(0.022, 8, 6), skin, 0, 0.124, 0.152, 0.85, 1, 1); // nose
  add(head, new THREE.SphereGeometry(0.0048, 6, 4), eyeMat, -0.08, 0.092, 0.128); // mole on his right cheek

  // Glasses: thick, rounded-rectangle slate frames
  const rim = new THREE.Shape();
  const rr = (s: T.Shape | T.Path, w: number, h: number, r: number) => {
    s.moveTo(-w / 2 + r, -h / 2);
    s.lineTo(w / 2 - r, -h / 2);
    s.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
    s.lineTo(w / 2, h / 2 - r);
    s.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
    s.lineTo(-w / 2 + r, h / 2);
    s.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
    s.lineTo(-w / 2, -h / 2 + r);
    s.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
  };
  rr(rim, 0.098, 0.066, 0.022);
  const hole = new THREE.Path();
  rr(hole, 0.076, 0.046, 0.014);
  rim.holes.push(hole);
  const rimGeo = new THREE.ExtrudeGeometry(rim, { depth: 0.01, bevelEnabled: false, curveSegments: 6 });
  const lensShape = new THREE.Shape();
  rr(lensShape, 0.076, 0.046, 0.014);
  const lensGeo = new THREE.ShapeGeometry(lensShape);
  for (const side of [-1, 1]) {
    const r = add(head, rimGeo, frames, side * 0.059, 0.17, 0.145);
    r.rotation.y = -side * 0.12;
    const l = add(head, lensGeo, lens, side * 0.059, 0.17, 0.148);
    l.rotation.y = -side * 0.12;
    l.castShadow = false;
    add(head, new THREE.BoxGeometry(0.008, 0.009, 0.12), frames, side * 0.112, 0.178, 0.09); // arms
  }
  geos.push(rimGeo, lensGeo);
  add(head, new THREE.BoxGeometry(0.026, 0.01, 0.01), frames, 0, 0.178, 0.156); // bridge

  // Big open smile with teeth
  const smileGroup = new THREE.Group();
  smileGroup.position.set(0, 0.078, 0.14);
  smileGroup.rotation.x = 0.3;
  head.add(smileGroup);
  const teeth = add(smileGroup, new THREE.CircleGeometry(0.046, 18, Math.PI, Math.PI), teethMat, 0, 0, 0, 1, 0.75, 1);
  teeth.castShadow = false;
  const lip = add(smileGroup, new THREE.TorusGeometry(0.047, 0.0065, 6, 18, Math.PI), mouth, 0, 0, 0.001, 1, 0.78, 1);
  lip.rotation.z = Math.PI;
  add(smileGroup, new THREE.BoxGeometry(0.096, 0.007, 0.006), mouth, 0, 0.002, 0.001);

  // Frown for bad news: an upside-down arc
  const frownGroup = new THREE.Group();
  frownGroup.position.set(0, 0.07, 0.142);
  frownGroup.rotation.x = 0.3;
  frownGroup.visible = false;
  head.add(frownGroup);
  add(frownGroup, new THREE.TorusGeometry(0.034, 0.0075, 6, 16, Math.PI), mouth, 0, -0.012, 0);

  // Neutral mouth: a short flat line
  const flatMouth = add(head, new THREE.BoxGeometry(0.06, 0.008, 0.008), mouth, 0, 0.075, 0.142);
  flatMouth.visible = false;

  // Motion state
  let mood = 0.4;
  let lookX = 0;
  let lookY = 0;
  let wave = 0;
  let hopT = -1;
  let blinkT = 0;
  let nextBlink = 2.5;

  const update = (dt: number, t: number, s: FigureState) => {
    const k = Math.min(1, dt * 6);
    lookX += (s.lookX - lookX) * k;
    lookY += (s.lookY - lookY) * k;
    wave += (s.wave - wave) * Math.min(1, dt * 5);

    // ---- Mood ----
    mood += ((s.mood ?? 0.4) - mood) * Math.min(1, dt * 5);
    const happy = Math.max(0, mood);
    const sad = Math.max(0, -mood);

    // Mouth: grin grows with mood; flat near zero; frown when negative
    smileGroup.visible = mood > 0.08;
    flatMouth.visible = mood <= 0.08 && mood >= -0.12;
    frownGroup.visible = mood < -0.12;
    if (smileGroup.visible) smileGroup.scale.set(0.75 + 0.35 * happy, 0.35 + 0.95 * happy, 1);
    if (frownGroup.visible) frownGroup.scale.set(0.8 + 0.3 * sad, 0.5 + 0.7 * sad, 1);

    // Brows lift when happy; inner ends rise (worried) when sad
    brows.forEach((b, i) => {
      const side = i === 0 ? -1 : 1;
      b.position.y = 0.222 + 0.012 * happy - 0.004 * sad;
      b.rotation.z = side * 0.04 - side * 0.38 * sad;
    });
    blushMat.opacity = Math.max(0, happy - 0.45) * 1.1;

    // Body: slump forward and look down when sad; bounce and cheer when thrilled
    const cheer = Math.max(0, (happy - 0.7) / 0.3);
    head.rotation.y = lookX * 0.5;
    head.rotation.x = -lookY * 0.3 + 0.32 * sad;
    upper.rotation.y = lookX * 0.18;
    upper.rotation.x = 0.12 * sad;

    if (s.idle) {
      upper.scale.y = 1 + Math.sin(t * 1.8) * 0.008;
      leftArm.rotation.x = Math.sin(t * 1.8) * 0.04;
      nextBlink -= dt;
      if (nextBlink <= 0) {
        blinkT = 0.14;
        nextBlink = 2.5 + Math.random() * 2.5;
      }
    }
    if (blinkT > 0) blinkT -= dt;
    // Eyes squint shut with a big grin, open wide and round when sad
    const eyeOpen = 0.55 - 0.3 * happy + 0.45 * sad;
    eyes.forEach((e) => {
      e.scale.y = blinkT > 0 ? 0.08 : eyeOpen;
      e.position.y = 0.168 - 0.004 * sad;
    });

    const armUp = Math.max(wave, cheer);
    rightArm.rotation.z = -0.1 - 2.65 * armUp + Math.sin(t * 10) * 0.3 * Math.max(wave - cheer, 0) + Math.sin(t * 12) * 0.12 * cheer;
    rightArm.rotation.x = -0.2 * armUp;
    leftArm.rotation.z = 0.1 + 2.65 * cheer - Math.sin(t * 12) * 0.12 * cheer + 0.06 * sad;
    if (!s.idle) leftArm.rotation.x = -0.2 * cheer;
    const bounce = s.bounce ?? 1;
    if (hopT < 0) root.position.y = Math.abs(Math.sin(t * 7)) * 0.07 * cheer * bounce;

    if (hopT >= 0) {
      hopT += dt;
      const p = hopT / 0.55;
      if (p >= 1) {
        hopT = -1;
        root.position.y = 0;
      } else {
        root.position.y = Math.sin(p * Math.PI) * 0.22;
      }
    }
    root.rotation.y = s.spin;
  };

  return {
    group: root,
    update,
    hop: () => {
      if (hopT < 0) hopT = 0;
    },
    dispose: () => {
      geos.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
    },
  };
}
