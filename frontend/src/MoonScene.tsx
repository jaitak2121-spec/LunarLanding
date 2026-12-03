import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { regolithTexture } from "./lunarMaterial";
import type {
  FixedControls,
  InitialConditions,
  MoonScenario,
} from "./MoonConditions";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";

export type MoonFrame = {
  step: number;
  position: [number, number, number];
  rotation: [number, number, number, number];
  velocity: [number, number, number];
  reward: number;
  throttle: number | null;
};

export type MoonTerrain = {
  size: number;
  grid: number;
  pad: number;
  height: number[];
  site: string | null;
  sites: { id: string; name: string; lat: number; lon: number; slope_deg: number; target_offset_m: number }[];
  region: { grid: number; spacing: number; origin: [number, number]; height: number[] } | null;
  demo_seed: number | null;
  scenarios: MoonScenario[];
  initial_defaults: InitialConditions;
  control_defaults: FixedControls;
  published: { steps: number; config: { seed: number } } | null;
};

export function elevation(terrain: MoonTerrain, x: number, y: number): number {
  const region = terrain.region;
  const useRegion = region && Math.max(Math.abs(x), Math.abs(y)) > terrain.size;
  const grid = useRegion ? region.grid : terrain.grid;
  const spacing = useRegion ? region.spacing : (2 * terrain.size) / (grid - 1);
  const [left, bottom] = useRegion ? region.origin : [-terrain.size, -terrain.size];
  const samples = useRegion ? region.height : terrain.height;
  const col = THREE.MathUtils.clamp((x - left) / spacing, 0, grid - 1);
  const row = THREE.MathUtils.clamp((y - bottom) / spacing, 0, grid - 1);
  const i = Math.min(grid - 2, Math.floor(row));
  const j = Math.min(grid - 2, Math.floor(col));
  const u = col - j;
  const v = row - i;
  const k = i * grid + j;
  if (useRegion)
    return (1-v)*((1-u)*samples[k]+u*samples[k+1]) + v*((1-u)*samples[k+grid]+u*samples[k+grid+1]);
  return v <= u
    ? samples[k] * (1-u) + samples[k+1] * (u-v) + samples[k+grid+1] * v
    : samples[k] * (1-v) + samples[k+grid] * (v-u) + samples[k+grid+1] * u;
}

function createScene(canvas: HTMLCanvasElement, terrain: MoonTerrain) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x010205);
  const camera = new THREE.PerspectiveCamera(44, 1, 0.05, terrain.region ? 20000 : 80);
  camera.up.set(0, 0, 1);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.minDistance = 2;
  controls.maxDistance = 16;
  controls.maxPolarAngle = Math.PI * 0.48;
  let overview = false;
  function reset() {
    controls.minDistance = overview ? 1100 : 2;
    controls.maxDistance = overview ? 8500 : 18;
    camera.near = overview ? 25 : 0.05;
    camera.updateProjectionMatrix();
    if (overview) {
      camera.position.set(2400, -3400, 3800);
      controls.target.set(0, 0, 0);
    } else {
      camera.position.set(4.1, -5.8, 2.9);
      controls.target.set(0, 0, 0.7);
    }
    controls.update();
  }
  reset();

  scene.add(new THREE.HemisphereLight(0xced9ee, 0x46464d, 0.68));
  const sun = new THREE.DirectionalLight(0xfff7ec, 3.2);
  sun.position.set(-7, -4, 4);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, {
    left: -6,
    right: 6,
    top: 6,
    bottom: -6,
    near: 0.1,
    far: 20,
  });
  sun.shadow.normalBias = 0.026;
  scene.add(sun);

  const points: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  const spacing = (2 * terrain.size) / (terrain.grid - 1);
  const localAxis = Array.from({ length: terrain.grid }, (_, i) => i * spacing - terrain.size);
  const axis = (dimension: 0 | 1) => {
    const region = terrain.region;
    if (!region) return localAxis;
    const regionalAxis = Array.from({ length: region.grid }, (_, i) => region.origin[dimension] + i * region.spacing);
    return regionalAxis.filter((point) => point < -terrain.size)
      .concat(localAxis, regionalAxis.filter((point) => point > terrain.size));
  };
  const xAxis = axis(0), yAxis = axis(1);
  for (const [row, y] of yAxis.entries()) {
    for (const [column, x] of xAxis.entries()) {
      points.push(x, y, elevation(terrain, x, y));
      uvs.push(x / 16 + 0.5, y / 16 + 0.5);
      if (row && column) {
        const index = row * xAxis.length + column;
        const corner = index - xAxis.length - 1;
        indices.push(corner, corner + 1, index, corner, index, index - 1);
      }
    }
  }
  const mesh = new THREE.BufferGeometry();
  mesh.setAttribute("position", new THREE.Float32BufferAttribute(points, 3));
  mesh.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  mesh.setIndex(indices);
  mesh.computeVertexNormals();
  const texture = regolithTexture();
  if (texture) texture.wrapS = texture.wrapT = THREE.MirroredRepeatWrapping;
  const ground = new THREE.Mesh(
    mesh,
    new THREE.MeshStandardMaterial({
      color: texture ? 0xefeced : 0x77777e,
      map: texture,
      bumpMap: texture,
      bumpScale: 0.045,
      roughness: 1,
    }),
  );
  ground.receiveShadow = true;
  scene.add(ground);

  const stone = new THREE.DodecahedronGeometry(1, 0);
  const stoneMaterial = new THREE.MeshStandardMaterial({
    color: 0x807d7a,
    flatShading: true,
    roughness: 1,
  });
  for (let i = 0; i < 56; i++) {
    const angle = i * 2.399963;
    const radius = 3.6 + ((i * 13) % 23) / 8;
    const x = Math.cos(angle) * radius,
      y = Math.sin(angle) * radius;
    const scale = 0.035 + ((i * 17) % 19) / 165;
    const rock = new THREE.Mesh(stone, stoneMaterial);
    rock.position.set(
      x,
      y,
      elevation(terrain, x, y) + scale * 0.2,
    );
    rock.rotation.set(i * 0.91, i * 1.15, angle);
    rock.scale.set(scale * 1.25, scale, scale * 0.75);
    rock.castShadow = true;
    rock.receiveShadow = true;
    scene.add(rock);
  }

  function targetRing(radius: number, width: number, color: number, lift: number) {
    const ring = new THREE.RingGeometry(radius - width, radius, 80);
    const position = ring.getAttribute("position");
    for (let i = 0; i < position.count; i++) {
      position.setZ(i, elevation(terrain, position.getX(i), position.getY(i)) + lift);
    }
    const mark = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color, depthTest: false }));
    mark.renderOrder = 1;
    scene.add(mark);
    return mark;
  }
  const pad = targetRing(terrain.pad, 0.025, 0xffcc7c, 0.015);
  const landingMark = targetRing(0.095, 0.02, 0xa6e0e3, 0.015);
  const siteMark = terrain.region && targetRing(70, 9, 0xffcc7c, 5);
  if (siteMark) siteMark.visible = false;

  const stars: number[] = [];
  for (let i = 0; i < 1000; i++) {
    const azimuth = i * 2.3999632297;
    const altitude = i / 1000;
    const distance = terrain.region ? 11000 : 44;
    const radial = Math.sqrt(1 - altitude ** 2) * distance;
    stars.push(
      Math.cos(azimuth) * radial,
      Math.sin(azimuth) * radial,
      distance * altitude,
    );
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(stars, 3),
  );
  scene.add(
    new THREE.Points(
      starGeometry,
      new THREE.PointsMaterial({ color: 0xa1b6d3, size: terrain.region ? 10 : 0.07 }),
    ),
  );

  const lander = new THREE.Group();
  scene.add(lander);
  const metal = new THREE.MeshStandardMaterial({
    color: 0xe0ded1,
    metalness: 0.3,
    roughness: 0.4,
  });
  const gold = new THREE.MeshStandardMaterial({
    color: 0xd9a146,
    metalness: 0.42,
    roughness: 0.42,
  });
  const glass = new THREE.MeshStandardMaterial({
    color: 0x164e6e,
    emissive: 0x287f9f,
    emissiveIntensity: 0.35,
    roughness: 0.24,
  });
  function part(geometry: THREE.BufferGeometry, material: THREE.Material) {
    const piece = new THREE.Mesh(geometry, material);
    piece.castShadow = true;
    lander.add(piece);
    return piece;
  }
  part(new THREE.BoxGeometry(0.54, 0.54, 0.36), metal);
  part(new THREE.BoxGeometry(0.54, 0.54, 0.09), gold).position.z = -0.13;
  part(new THREE.BoxGeometry(0.29, 0.025, 0.11), glass).position.set(
    0,
    -0.272,
    0.048,
  );
  for (const x of [-0.38, 0.38])
    for (const y of [-0.38, 0.38]) {
      const foot = new THREE.Vector3(x, y, -0.32);
      part(new THREE.SphereGeometry(0.075, 12, 8), gold).position.copy(foot);
      const anchor = new THREE.Vector3(x * 0.63, y * 0.63, -0.09);
      const link = foot.clone().sub(anchor);
      const strut = part(
        new THREE.CylinderGeometry(0.026, 0.018, link.length(), 8),
        metal,
      );
      strut.position.copy(anchor).addScaledVector(link, 0.5);
      strut.quaternion.setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        link.normalize(),
      );
    }
  const glow = part(
    new THREE.ConeGeometry(0.07, 0.22, 12),
    new THREE.MeshBasicMaterial({
      color: 0x91d7ee,
      transparent: true,
      opacity: 0.66,
      depthWrite: false,
    }),
  );
  glow.rotation.x = -Math.PI / 2;
  glow.position.z = -0.28;
  glow.castShadow = false;
  glow.visible = false;

  const impactMarker = new THREE.Mesh(
    new THREE.RingGeometry(0.16, 0.19, 36),
    new THREE.MeshBasicMaterial({ color: 0xff875c, depthTest: false }),
  );
  impactMarker.visible = false;
  scene.add(impactMarker);

  const draw = () => renderer.render(scene, camera);
  controls.addEventListener("change", draw);
  const observer = new ResizeObserver(() => {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    draw();
  });
  observer.observe(canvas);
  return {
    pose(frame?: MoonFrame, impact?: MoonFrame["position"]) {
      impactMarker.visible = !!impact;
      if (impact) impactMarker.position.set(...impact);
      lander.visible = !!frame;
      if (frame) {
        lander.position.set(...frame.position);
        const [w, x, y, z] = frame.rotation;
        lander.quaternion.set(x, y, z, w);
        glow.visible = !impact && frame.throttle !== null && frame.throttle > -0.88;
        glow.scale.y = 0.3 + 0.7 * ((frame.throttle ?? 0) + 1);
      }
      draw();
    },
    reset,
    overview(enabled: boolean) {
      overview = enabled;
      pad.visible = landingMark.visible = !enabled;
      if (siteMark) siteMark.visible = enabled;
      reset();
      draw();
    },
    dispose() {
      observer.disconnect();
      controls.dispose();
      const materials = new Set<THREE.Material>();
      const geometries = new Set<THREE.BufferGeometry>();
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Points) {
          geometries.add(object.geometry);
          materials.add(object.material);
        }
      });
      geometries.forEach((geometry) => geometry.dispose());
      materials.forEach((material) => material.dispose());
      texture?.dispose();
      sun.shadow.dispose();
      renderer.dispose();
    },
  };
}

export default function MoonScene({
  terrain,
  frame,
  impact,
  outcome,
}: {
  terrain: MoonTerrain;
  frame?: MoonFrame;
  impact?: MoonFrame["position"];
  outcome?: string;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<ReturnType<typeof createScene> | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [overview, setOverview] = useState(false);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const lost = (event: Event) => {
      event.preventDefault();
      setFailed(true);
    };
    element.addEventListener("webglcontextlost", lost);
    try {
      stage.current = createScene(element, terrain);
    } catch {
      setFailed(true);
    }
    return () => {
      element.removeEventListener("webglcontextlost", lost);
      stage.current?.dispose();
      stage.current = undefined;
    };
  }, [terrain]);
  useEffect(() => stage.current?.pose(frame, impact), [frame, impact, terrain]);
  useEffect(() => stage.current?.overview(overview && !!terrain.region), [overview, terrain]);
  useEffect(() => {
    if (frame?.step === 0) setOverview(false);
  }, [frame]);
  return (
    <div className="moon-viewport">
      <canvas
        ref={canvas}
        role="img"
        aria-label={
          frame ? "3D physics lander at step " + frame.step : "3D lunar terrain"
        }
      />
      {outcome && <strong className={"moon-outcome" + (impact ? " impact" : "")}>{outcome}</strong>}
      <div className="moon-overlay">
        <span>
          {failed
            ? "WebGL unavailable. Flight telemetry remains available."
            : "MuJoCo · lunar gravity 1.625 m/s²"}
        </span>
        <div className="moon-camera-controls">
          {terrain.region && (
            <button onClick={() => setOverview(!overview)} disabled={failed}>
              {overview ? "Flight view" : "Site overview"}
            </button>
          )}
          <button onClick={() => stage.current?.reset()} disabled={failed}>Reset camera</button>
        </div>
      </div>
    </div>
  );
}
