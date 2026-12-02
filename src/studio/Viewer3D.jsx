// 3D showroom (three.js): realistic finishes, a room around the furniture, clothes on shelves and rods.
// Orbit with mouse / one finger, zoom with wheel / two fingers. Tap a door or drawer to open / close it.
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { buildPiece, decorFor, finishById, heightAt } from './model';

const OPEN_DOOR = (100 * Math.PI) / 180;
const OPEN_FLIP = (95 * Math.PI) / 180;

function disposeTree(obj) {
  obj.traverse((o) => {
    o.geometry?.dispose();
    if (o.material && !o.material.userData?.shared) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
  });
}

// ---------- procedural textures ----------
function woodCanvas(base = '#d4b48a', size = 512) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  g.fillStyle = base;
  g.fillRect(0, 0, size, size);
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 140; i++) {
    const y = rnd() * size;
    const dark = rnd() < 0.5;
    g.strokeStyle = dark ? `rgba(60,35,15,${0.05 + rnd() * 0.12})` : `rgba(255,240,210,${0.04 + rnd() * 0.08})`;
    g.lineWidth = 0.6 + rnd() * 2.4;
    g.beginPath();
    const amp = 2 + rnd() * 6;
    const f = 0.004 + rnd() * 0.01;
    const ph = rnd() * 10;
    for (let x = 0; x <= size; x += 8) g.lineTo(x, y + Math.sin(x * f + ph) * amp);
    g.stroke();
  }
  // knots
  for (let k = 0; k < 2; k++) {
    const kx = rnd() * size;
    const ky = rnd() * size;
    for (let r = 2; r < 18; r += 3) {
      g.strokeStyle = `rgba(70,40,18,${0.12 - r * 0.005})`;
      g.beginPath();
      g.ellipse(kx, ky, r * 2.4, r, 0, 0, Math.PI * 2);
      g.stroke();
    }
  }
  return c;
}

function floorCanvas() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 1024;
  const g = c.getContext('2d');
  const plankH = 128;
  let seed = 3;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const wood = woodCanvas('#c9a57a', 512);
  for (let row = 0; row < 1024 / plankH; row++) {
    let x = -rnd() * 600;
    while (x < 1024) {
      const len = 500 + rnd() * 500;
      g.save();
      g.beginPath();
      g.rect(x, row * plankH, len, plankH);
      g.clip();
      g.drawImage(wood, x - rnd() * 200, row * plankH - rnd() * 300, 1024, 1024);
      g.fillStyle = `rgba(${rnd() < 0.5 ? '255,245,230' : '90,60,30'},${rnd() * 0.12})`;
      g.fill();
      g.restore();
      g.strokeStyle = 'rgba(60,40,20,.35)';
      g.lineWidth = 2;
      g.strokeRect(x, row * plankH, len, plankH);
      x += len;
    }
  }
  return c;
}

function makeMaterials(renderer) {
  const cache = new Map();
  const woodTex = new THREE.CanvasTexture(woodCanvas('#ffffff'));
  woodTex.wrapS = woodTex.wrapT = THREE.RepeatWrapping;
  woodTex.colorSpace = THREE.SRGBColorSpace;
  woodTex.anisotropy = renderer.capabilities.getMaxAnisotropy();
  return {
    woodTex,
    get(color, finishId) {
      const f = finishById(finishId);
      const key = `${color}|${f?.kind || 'solid'}`;
      if (cache.has(key)) return cache.get(key);
      let m;
      if (f?.kind === 'mirror') m = new THREE.MeshStandardMaterial({ color: '#e5ecf2', metalness: 1, roughness: 0.04, envMapIntensity: 1.4 });
      else if (f?.kind === 'glass') m = new THREE.MeshPhysicalMaterial({ color: '#e9f1f4', roughness: 0.35, metalness: 0, transmission: 0.6, transparent: true, opacity: 0.55, thickness: 0.5 });
      else if (f?.kind === 'wood') m = new THREE.MeshStandardMaterial({ color, map: woodTex, roughness: 0.62, metalness: 0 });
      else m = new THREE.MeshStandardMaterial({ color, roughness: 0.55, metalness: 0.02 });
      m.userData.shared = true;
      cache.set(key, m);
      return m;
    },
    dispose() {
      cache.forEach((m) => m.dispose());
      cache.clear();
      woodTex.dispose();
    },
  };
}

// Box with UVs in real centimetres (so wood grain keeps its scale on every panel)
function panelGeometry(sx, sy, sz) {
  const geo = new THREE.BoxGeometry(Math.max(0.05, sx), Math.max(0.05, sy), Math.max(0.05, sz));
  const uv = geo.attributes.uv;
  const dims = [[sz, sy], [sz, sy], [sx, sz], [sx, sz], [sx, sy], [sx, sy]]; // +x −x +y −y +z −z
  // grain runs along the longer side of each face
  for (let f = 0; f < 6; f++) {
    const [du, dv] = dims[f];
    const rot = dv > du;
    for (let v = 0; v < 4; v++) {
      const i = f * 4 + v;
      const u0 = uv.getX(i);
      const v0 = uv.getY(i);
      if (rot) uv.setXY(i, (v0 * dv) / 90, (u0 * du) / 90);
      else uv.setXY(i, (u0 * du) / 90, (v0 * dv) / 90);
    }
  }
  return geo;
}

// Ready-made wardrobe accessories, drawn as chrome wire
const chrome = new THREE.MeshStandardMaterial({ color: '#d4d4d8', metalness: 0.9, roughness: 0.25 });
const bar = (len, axis, x, y, z, r = 0.45) => {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, len, 8), chrome);
  if (axis === 'x') m.rotation.z = Math.PI / 2;
  if (axis === 'z') m.rotation.x = Math.PI / 2;
  m.position.set(x, y, z);
  m.castShadow = true;
  return m;
};
function accessoryMesh(e) {
  const b = e.box;
  const g = new THREE.Group();
  const cx = b.x + b.sx / 2;
  if (e.type === 'shoe') {
    // two slanted shelves of bars, front edge lower
    [0.35, 0.85].forEach((f) => {
      const y = b.y + b.sy * f;
      const rise = Math.min(9, b.sy * 0.35);
      for (let k = 0; k <= 4; k++) {
        const t = k / 4;
        g.add(bar(b.sx, 'x', cx, y - rise / 2 + rise * (1 - t), b.z + b.sz * t));
      }
      [b.x + 0.5, b.x + b.sx - 0.5].forEach((xx) => {
        const side = bar(Math.hypot(b.sz, rise), 'z', xx, y, b.z + b.sz / 2, 0.55);
        side.rotation.x = Math.PI / 2 - Math.atan2(rise, b.sz);
        g.add(side);
      });
    });
  } else if (e.type === 'basket') {
    // open wire basket on runners
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(b.sx, b.sy, b.sz)), new THREE.LineBasicMaterial({ color: '#a1a1aa' }));
    edges.position.set(cx, b.y + b.sy / 2, b.z + b.sz / 2);
    g.add(edges);
    for (let x = b.x + 3; x < b.x + b.sx - 1; x += 3) g.add(bar(b.sz, 'z', x, b.y + 0.3, b.z + b.sz / 2, 0.25));
    for (let z = b.z + 4; z < b.z + b.sz; z += 4) {
      g.add(bar(b.sy, 'y', b.x + 0.2, b.y + b.sy / 2, z, 0.2));
      g.add(bar(b.sy, 'y', b.x + b.sx - 0.2, b.y + b.sy / 2, z, 0.2));
    }
    g.add(bar(b.sx, 'x', cx, b.y + b.sy, b.z + b.sz, 0.5));
  } else {
    // pull-out trouser rack: side runners and a row of bars front to back
    [b.x + 0.6, b.x + b.sx - 0.6].forEach((xx) => g.add(bar(b.sz, 'z', xx, b.y + b.sy - 1, b.z + b.sz / 2, 0.7)));
    for (let z = b.z + 3; z < b.z + b.sz - 1; z += 4.5) g.add(bar(b.sx, 'x', cx, b.y + b.sy - 1, z, 0.4));
    g.add(bar(b.sx, 'x', cx, b.y + b.sy - 1, b.z + b.sz, 0.7));
  }
  return g;
}

// Pieces stand side by side, 30 cm apart, in the order of the list
export function layoutPieces(pieces, materials) {
  let x = 0;
  return pieces.map((p) => {
    const b = buildPiece(p, materials);
    // posX: fixed position (e.g. wall cabinets above base cabinets); otherwise side by side, 30 cm apart
    const at = { x: (p.posX ?? x) - (b.outer.minX || 0), y: p.elev || 0 };
    if (p.posX == null) x += b.outer.outerW + (p.gap ?? 30);
    return { piece: p, built: b, at };
  });
}

const Viewer3D = forwardRef(function Viewer3D(
  { pieces, materials, selectedId, allOpen, onlySelected, showRoom = true, showDecor = true, wallColor = '#e8e4dc', transparentBg = false, onAzimuth, autoRotate = 0, interactive = true, ao },
  ref
) {
  const wrapRef = useRef(null);
  const st = useRef(null);
  const openMap = useRef({});
  const azRef = useRef(onAzimuth);
  azRef.current = onAzimuth;
  const opts = useRef({});
  opts.current = { autoRotate, interactive, ao };

  // ---------- one-time setup ----------
  useEffect(() => {
    const wrap = wrapRef.current;
    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true, alpha: true });
    renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 0.86;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    wrap.appendChild(renderer.domElement);
    renderer.domElement.style.touchAction = opts.current.interactive ? 'none' : 'pan-y';

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;
    scene.environmentIntensity = 0.42;

    const camera = new THREE.PerspectiveCamera(36, 1, 1, 20000);
    camera.position.set(250, 200, 420);
    // Ambient occlusion (soft contact shadows in corners, under shelves, inside cabinets) — off on small phones
    const useAO = opts.current.ao ?? (window.innerWidth >= 768 && renderer.capabilities.isWebGL2);
    let composer = null;
    let gtao = null;
    if (useAO) {
      composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { samples: 4, type: THREE.HalfFloatType }));
      composer.addPass(new RenderPass(scene, camera));
      gtao = new GTAOPass(scene, camera, 1, 1);
      gtao.updateGtaoMaterial({ radius: 32, distanceExponent: 1.2, thickness: 18, scale: 1.3, samples: 16 });
      gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 16 });
      gtao.blendIntensity = 1;
      composer.addPass(gtao);
      composer.addPass(new OutputPass());
    }
    const draw = () => (composer ? composer.render() : renderer.render(scene, camera));
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.08;
    controls.maxPolarAngle = Math.PI * 0.5;
    controls.minDistance = 60;
    controls.maxDistance = 2500;
    if (!opts.current.interactive) controls.enabled = false;
    controls.addEventListener('change', () => {
      const off = camera.position.clone().sub(controls.target);
      azRef.current?.(Math.round((Math.atan2(off.x, off.z) * 180) / Math.PI));
    });

    scene.add(new THREE.HemisphereLight('#fff6ea', '#bfb3a2', 0.45));
    const sun = new THREE.DirectionalLight('#ffeedd', 3.1);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.6;
    Object.assign(sun.shadow.camera, { left: -700, right: 700, top: 700, bottom: -700, near: 10, far: 4000 });
    sun.shadow.radius = 4;
    scene.add(sun);
    scene.add(sun.target);

    const mats = makeMaterials(renderer);
    const floorTex = new THREE.CanvasTexture(floorCanvas());
    floorTex.wrapS = floorTex.wrapT = THREE.RepeatWrapping;
    floorTex.colorSpace = THREE.SRGBColorSpace;
    floorTex.anisotropy = renderer.capabilities.getMaxAnisotropy();

    const roomGroup = new THREE.Group();
    scene.add(roomGroup);
    const root = new THREE.Group();
    scene.add(root);

    const resize = () => {
      const w = wrap.clientWidth || 1;
      const h = wrap.clientHeight || 1;
      renderer.setSize(w, h);
      composer?.setSize(w, h);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      if (st.current) st.current.dirty = true;
    };
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    resize();

    const ray = new THREE.Raycaster();
    let down = null;
    const onDown = (e) => (down = { x: e.clientX, y: e.clientY });
    const onUp = (e) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 6) return;
      const r = renderer.domElement.getBoundingClientRect();
      ray.setFromCamera(new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1), camera);
      const hit = ray.intersectObjects(root.children, true).find((h) => h.object.userData.animId);
      if (hit) {
        const id = hit.object.userData.animId;
        openMap.current[id] = !openMap.current[id];
        st.current.dirty = true;
      }
    };
    renderer.domElement.addEventListener('pointerdown', onDown);
    renderer.domElement.addEventListener('pointerup', onUp);

    let raf;
    const tick = () => {
      raf = requestAnimationFrame(tick);
      const s = st.current;
      if (s.pathTracing) return;
      let dirty = s.dirty;
      if (opts.current.autoRotate) {
        // slow turntable: swing the camera around the target
        const off = camera.position.clone().sub(controls.target);
        const a = (opts.current.autoRotate * Math.PI) / 180 / 60;
        off.applyAxisAngle(new THREE.Vector3(0, 1, 0), a);
        camera.position.copy(controls.target).add(off);
        camera.lookAt(controls.target);
        dirty = true;
      }
      s.movers.forEach((m) => {
        const target = openMap.current[m.id] ? m.openValue : 0;
        if (m.value === target && m.applied) return;
        dirty = true;
        m.applied = true;
        m.value += (target - m.value) * 0.12;
        if (Math.abs(target - m.value) < 1e-3) m.value = target;
        if (m.type === 'drawer') m.group.position.z = m.value;
        else if (m.type === 'slide') m.group.position.x = m.value;
        else if (m.type === 'flip') m.group.rotation.x = m.value;
        else m.group.rotation.y = m.value;
      });
      if (controls.update()) dirty = true;
      if (!dirty) return;
      s.dirty = false;
      draw();
    };
    st.current = { renderer, scene, camera, controls, root, roomGroup, movers: [], fitted: false, sun, mats, floorTex, envTex, pmrem, dirty: true, draw };
    controls.addEventListener('change', () => (st.current.dirty = true));
    tick();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onDown);
      renderer.domElement.removeEventListener('pointerup', onUp);
      controls.dispose();
      composer?.dispose();
      gtao?.dispose();
      disposeTree(scene);
      mats.dispose();
      floorTex.dispose();
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, []);

  const fit = () => {
    const s = st.current;
    if (!s) return;
    const box = new THREE.Box3().setFromObject(s.root);
    if (box.isEmpty()) return;
    const c = box.getCenter(new THREE.Vector3());
    const size = box.getSize(new THREE.Vector3());
    const r = Math.max(size.x * 0.62, size.y * 0.75, 60);
    const dist = (r / Math.tan((s.camera.fov * Math.PI) / 360)) * (opts.current.interactive ? 1.15 : 0.92);
    s.controls.target.set(c.x, c.y * 0.95, c.z);
    s.camera.position.set(c.x + dist * 0.38, c.y + dist * 0.18, c.z + dist * 0.92);
    s.camera.updateProjectionMatrix();
    s.dirty = true;
  };

  useImperativeHandle(ref, () => ({
    fit,
    snapshot: () => {
      const s = st.current;
      s.draw();
      return s.renderer.domElement.toDataURL('image/png');
    },
    setAzimuth: (deg) => {
      const s = st.current;
      const off = s.camera.position.clone().sub(s.controls.target);
      const flat = Math.hypot(off.x, off.z);
      const a = (deg * Math.PI) / 180;
      s.camera.position.set(s.controls.target.x + Math.sin(a) * flat, s.camera.position.y, s.controls.target.z + Math.cos(a) * flat);
      s.controls.update();
    },
    zoom: (factor) => {
      const s = st.current;
      const off = s.camera.position.clone().sub(s.controls.target).multiplyScalar(factor);
      const len = Math.min(s.controls.maxDistance, Math.max(s.controls.minDistance, off.length()));
      s.camera.position.copy(s.controls.target).add(off.setLength(len));
      s.controls.update();
    },
    // Photorealistic still: path tracing (light bounces between walls, floor and furniture). Returns a JPEG data URL.
    renderPhotoreal: async ({ samples = 120, onProgress, isCancelled } = {}) => {
      const s = st.current;
      const { WebGLPathTracer, GradientEquirectTexture } = await import('three-gpu-pathtracer');
      s.pathTracing = true;
      const prevEnv = s.scene.environment;
      const prevInt = s.scene.environmentIntensity;
      const sky = new GradientEquirectTexture();
      sky.topColor.set('#fff7ec');
      sky.bottomColor.set('#b9ad9c');
      sky.update();
      const prevBg = s.scene.background;
      s.scene.environment = sky;
      s.scene.background = sky; // open sides of the room show soft sky instead of black
      s.scene.environmentIntensity = 0.9;
      const pt = new WebGLPathTracer(s.renderer);
      Object.assign(pt, { renderDelay: 0, fadeDuration: 0, minSamples: 1, bounces: 6, filterGlossyFactor: 0.5 });
      pt.tiles.set(3, 3); // small pieces of work per frame keep the page responsive
      try {
        s.camera.updateMatrixWorld();
        pt.setScene(s.scene, s.camera);
        while (pt.samples < samples) {
          if (isCancelled?.()) return null;
          pt.renderSample();
          onProgress?.(Math.min(1, pt.samples / samples));
          await new Promise((r) => requestAnimationFrame(r));
        }
        return s.renderer.domElement.toDataURL('image/jpeg', 0.92);
      } finally {
        try {
          pt.dispose(); // some versions throw while disposing; the render is already done
        } catch {
          /* ignore */
        }
        sky.dispose();
        s.scene.environment = prevEnv;
        s.scene.background = prevBg;
        s.scene.environmentIntensity = prevInt;
        s.pathTracing = false;
        s.dirty = true;
      }
    },
    distance: () => {
      const s = st.current;
      return s.camera.position.distanceTo(s.controls.target);
    },
  }));

  // ---------- rebuild when the design changes ----------
  useEffect(() => {
    const s = st.current;
    if (!s) return;
    const prevValues = Object.fromEntries(s.movers.map((m) => [m.id, m.value]));
    [s.root, s.roomGroup].forEach((grp) =>
      grp.children.slice().forEach((c) => {
        grp.remove(c);
        disposeTree(c);
      })
    );
    s.movers = [];

    const list = onlySelected ? pieces.filter((p) => p.id === selectedId) : pieces;
    const laid = layoutPieces(list.length ? list : pieces.slice(0, 1), materials);
    const edgeMat = new THREE.LineBasicMaterial({ color: '#d97706' });
    const multi = !onlySelected && laid.length > 1;
    let lights = 0;

    const addMesh = (parent, box, color, offset, animId, finishId, sel, extra = {}) => {
      let geo;
      let mesh;
      if (extra.poly) {
        const shape = new THREE.Shape(extra.poly.map(([px, py]) => new THREE.Vector2(px, py)));
        geo = new THREE.ExtrudeGeometry(shape, { depth: Math.max(0.05, box.sz), bevelEnabled: false });
        mesh = new THREE.Mesh(geo, s.mats.get(color, finishId));
        mesh.position.set(-offset[0], -offset[1], box.z - offset[2]);
      } else {
        geo = panelGeometry(box.sx, box.sy, box.sz);
        mesh = new THREE.Mesh(geo, s.mats.get(color, finishId));
        mesh.position.set(box.x + box.sx / 2 - offset[0], box.y + box.sy / 2 - offset[1], box.z + box.sz / 2 - offset[2]);
        if (extra.rotZ) mesh.rotation.z = extra.rotZ;
      }
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      if (animId) mesh.userData.animId = animId;
      if (sel) mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo), edgeMat));
      parent.add(mesh);
      return mesh;
    };

    laid.forEach(({ piece, built, at }) => {
      const g = new THREE.Group();
      g.position.set(at.x, at.y, 0);
      const groups = {};
      const sel = multi && piece.id === selectedId;

      built.parts.forEach((part) => {
        if (!part.anim) {
          addMesh(g, part.box, part.color, [0, 0, 0], null, part.finish, sel, { poly: part.poly, rotZ: part.rotZ });
          return;
        }
        const a = part.anim;
        if (!groups[a.id]) {
          const mover = new THREE.Group();
          let pivot;
          if (a.type === 'drawer' || a.type === 'slide') pivot = [0, 0, 0];
          else if (a.type === 'flip') pivot = [0, a.pivot, part.box.z];
          else pivot = [a.pivot, 0, part.box.z];
          mover.position.set(...pivot);
          g.add(mover);
          const openValue = a.type === 'drawer' ? a.dz : a.type === 'slide' ? a.dx : a.type === 'flip' ? -OPEN_FLIP : a.hinge === 'left' ? -OPEN_DOOR : OPEN_DOOR;
          const m = { id: a.id, type: a.type, group: mover, pivot, value: prevValues[a.id] || 0, openValue };
          if (a.type === 'slide' && !a.dx) m.openValue = 0;
          groups[a.id] = m;
          s.movers.push(m);
        }
        const m = groups[a.id];
        addMesh(m.group, part.box, part.color, m.pivot, a.id, part.finish, sel);
        if (a.type === 'slide') {
          // aluminium profile around each sliding door
          const b = part.box;
          const alu = new THREE.MeshStandardMaterial({ color: '#c7c9cc', metalness: 0.9, roughness: 0.3 });
          [
            { x: b.x, y: b.y, sx: 2, sy: b.sy },
            { x: b.x + b.sx - 2, y: b.y, sx: 2, sy: b.sy },
            { x: b.x, y: b.y, sx: b.sx, sy: 2.5 },
            { x: b.x, y: b.y + b.sy - 2.5, sx: b.sx, sy: 2.5 },
          ].forEach((f) => {
            const fr = new THREE.Mesh(new THREE.BoxGeometry(f.sx, f.sy, b.sz + 0.6), alu);
            fr.position.set(f.x + f.sx / 2, f.y + f.sy / 2, b.z + b.sz / 2);
            fr.userData.animId = a.id;
            fr.castShadow = true;
            m.group.add(fr);
          });
        }
        if (part.handle) {
          const b = part.box;
          const hb =
            part.handle === 'drawer'
              ? { x: b.x + b.sx / 2 - 8, y: b.y + b.sy - 4.5, z: b.z + b.sz, sx: 16, sy: 1, sz: 2.4 }
              : part.handle === 'top'
                ? { x: b.x + b.sx / 2 - 8, y: b.y + 3, z: b.z + b.sz, sx: 16, sy: 1, sz: 2.4 }
                : { x: part.handle === 'left' ? b.x + b.sx - 4 : b.x + 2.8, y: (b.sy > 120 ? b.y + 100 : b.y + b.sy / 2) - 10, z: b.z + b.sz, sx: 1, sy: 20, sz: 2.4 };
          const knob = new THREE.Mesh(new THREE.BoxGeometry(hb.sx, hb.sy, hb.sz), new THREE.MeshStandardMaterial({ color: '#3a3836', metalness: 0.85, roughness: 0.3 }));
          knob.position.set(hb.x + hb.sx / 2 - m.pivot[0], hb.y + hb.sy / 2 - m.pivot[1], hb.z + hb.sz / 2 - m.pivot[2]);
          knob.userData.animId = a.id;
          knob.castShadow = true;
          m.group.add(knob);
        }
      });

      built.extras.forEach((e) => {
        if (e.type === 'rod') {
          const len = e.to[0] - e.from[0];
          const rod = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, len, 20), new THREE.MeshStandardMaterial({ color: '#d6d3d1', metalness: 1, roughness: 0.2 }));
          rod.rotation.z = Math.PI / 2;
          rod.position.set(e.from[0] + len / 2, e.from[1], e.from[2]);
          rod.castShadow = true;
          g.add(rod);
        } else if (e.type === 'leg') {
          const leg = new THREE.Mesh(new THREE.BoxGeometry(4, e.h, 4), new THREE.MeshStandardMaterial({ color: '#232221', metalness: 0.7, roughness: 0.35 }));
          leg.position.set(e.at[0], e.h / 2, e.at[1]);
          leg.castShadow = true;
          g.add(leg);
        } else if (e.type === 'box') {
          addMesh(g, e.box, e.color, [0, 0, 0], null, e.finish);
        } else if (e.type === 'shoe' || e.type === 'basket' || e.type === 'pants') {
          g.add(accessoryMesh(e));
        }
      });

      // clothes
      if (showDecor) {
        decorFor(piece, materials).forEach((d) => {
          const mat = s.mats.get(d.color, null);
          const geo = d.type === 'fold' ? new THREE.BoxGeometry(d.box.sx, d.box.sy * 0.92, d.box.sz) : new THREE.BoxGeometry(d.box.sx, d.box.sy, d.box.sz);
          const mesh = new THREE.Mesh(geo, mat);
          mesh.position.set(d.box.x + d.box.sx / 2, d.box.y + d.box.sy / 2, d.box.z + d.box.sz / 2);
          if (d.type === 'garment') mesh.rotation.y = (Math.random() - 0.5) * 0.15;
          if (d.tilt) mesh.rotation.x = d.tilt;
          mesh.castShadow = d.type === 'garment';
          mesh.receiveShadow = true;
          g.add(mesh);
          if (d.type === 'garment') {
            const hook = new THREE.Mesh(new THREE.TorusGeometry(1.8, 0.25, 6, 12, Math.PI), new THREE.MeshStandardMaterial({ color: '#9ca3af', metalness: 1, roughness: 0.3 }));
            hook.position.set(d.box.x + d.box.sx / 2, d.box.y + d.box.sy + 1.2, d.box.z + d.box.sz / 2);
            hook.rotation.y = Math.PI / 2;
            g.add(hook);
          }
        });
      }
      // warm downlights under the top of each wardrobe column
      if (showDecor && piece.kind === 'box' && /^wardrobe/.test(piece.template || '') && lights < 8) {
        const t = materials.find((m) => m.id === piece.carcass)?.t || 1.8;
        piece.columns.forEach((c, ci) => {
          if (lights >= 8) return;
          let x = t;
          for (let k = 0; k < ci; k++) x += piece.columns[k].w + t;
          const y = heightAt(piece, x + c.w) - t * 1.6 - 0.4;
          const disc = new THREE.Mesh(new THREE.CylinderGeometry(3, 3, 0.6, 20), new THREE.MeshStandardMaterial({ color: '#fff6e0', emissive: '#ffe9c4', emissiveIntensity: 2.2 }));
          disc.position.set(x + c.w / 2, y, piece.D * 0.55);
          g.add(disc);
          const pl = new THREE.PointLight('#ffd9a0', 4200, 200, 2);
          pl.position.set(x + c.w / 2, y - 3, piece.D * 0.6);
          g.add(pl);
          lights += 1;
        });
      }
      s.root.add(g);
    });

    // centre the row on the origin
    s.root.position.set(0, 0, 0);
    const box = new THREE.Box3().setFromObject(s.root);
    if (!box.isEmpty()) s.root.position.x = -(box.min.x + box.max.x) / 2;
    const size = box.isEmpty() ? new THREE.Vector3(200, 200, 60) : box.getSize(new THREE.Vector3());

    // room: plank floor, back wall and a side wall with skirting
    const roomW = Math.max(400, size.x + 260);
    const floorMat = new THREE.MeshStandardMaterial({ map: s.floorTex, roughness: 0.55, metalness: 0 });
    s.floorTex.repeat.set(roomW / 300, 600 / 300);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(roomW, 600), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0, 300 - 10);
    floor.receiveShadow = true;
    if (showRoom) {
      s.roomGroup.add(floor);
      const wallMat = new THREE.MeshStandardMaterial({ color: wallColor, roughness: 0.95 });
      const wallH = Math.max(420, size.y + 200);
      const back = new THREE.Mesh(new THREE.PlaneGeometry(roomW, wallH), wallMat);
      back.position.set(0, wallH / 2, -2);
      back.receiveShadow = true;
      const side = new THREE.Mesh(new THREE.PlaneGeometry(600, wallH), wallMat);
      side.rotation.y = Math.PI / 2;
      side.position.set(-roomW / 2, wallH / 2, 300 - 10);
      side.receiveShadow = true;
      const skirt = new THREE.Mesh(new THREE.BoxGeometry(roomW, 8, 1.5), new THREE.MeshStandardMaterial({ color: '#f5f3ee', roughness: 0.6 }));
      skirt.position.set(0, 4, -1.2);
      const skirt2 = new THREE.Mesh(new THREE.BoxGeometry(1.5, 8, 600), skirt.material);
      skirt2.position.set(-roomW / 2 + 0.8, 4, 290);
      s.roomGroup.add(back, side, skirt, skirt2);
      // daylight window on the side wall
      const win = new THREE.Group();
      const glassPane = new THREE.Mesh(new THREE.PlaneGeometry(130, 160), new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#eaf4ff', emissiveIntensity: 1.6 }));
      glassPane.rotation.y = Math.PI / 2;
      win.add(glassPane);
      const frameMat = new THREE.MeshStandardMaterial({ color: '#f5f3ee', roughness: 0.5 });
      [[0, 82, 136, 5], [0, -82, 136, 5], [0, 0, 4, 160], [-66, 0, 5, 164], [66, 0, 5, 164], [0, 20, 132, 3]].forEach(([dz, dy, w, h]) => {
        const f = new THREE.Mesh(new THREE.BoxGeometry(4, h, w), frameMat);
        f.position.set(1.5, dy, dz);
        win.add(f);
      });
      const sill = new THREE.Mesh(new THREE.BoxGeometry(14, 3, 146), frameMat);
      sill.position.set(5, -84, 0);
      win.add(sill);
      win.position.set(-roomW / 2 + 0.4, 175, 230);
      s.roomGroup.add(win);
      const fill = new THREE.PointLight('#e8f1ff', 11000, 600, 2);
      fill.position.set(-roomW / 2 + 60, 190, 230);
      s.roomGroup.add(fill);
      // soft rug in front of the furniture
      const rug = new THREE.Mesh(new THREE.BoxGeometry(Math.min(260, size.x * 0.8 + 60), 0.6, 150), new THREE.MeshStandardMaterial({ color: '#cfc2ae', roughness: 1 }));
      rug.position.set(0, 0.3, Math.max(size.z, 60) + 95);
      rug.receiveShadow = true;
      s.roomGroup.add(rug);
    } else {
      const shadow = new THREE.Mesh(new THREE.PlaneGeometry(roomW, 600), new THREE.ShadowMaterial({ opacity: 0.22 }));
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.set(0, 0, 290);
      shadow.receiveShadow = true;
      s.roomGroup.add(shadow);
    }
    s.renderer.setClearColor('#f3f0ea', transparentBg || !showRoom ? 0 : 1);
    s.sun.position.set(size.x * 0.35 + 380, 560, 620);
    s.sun.target.position.set(0, size.y / 2, 0);

    if (!s.fitted) {
      s.fitted = true;
      fit();
    }
    s.dirty = true;
  }, [pieces, materials, selectedId, onlySelected, showRoom, showDecor, wallColor, transparentBg]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    st.current?.movers.forEach((m) => {
      openMap.current[m.id] = allOpen;
      m.applied = false;
    });
  }, [allOpen]);
  useEffect(() => {
    st.current?.movers.forEach((m) => {
      if (!(m.id in openMap.current)) openMap.current[m.id] = allOpen;
    });
  });

  return <div ref={wrapRef} className="absolute inset-0" />;
});

export default Viewer3D;
