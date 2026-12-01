import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { regolithTexture } from "./lunarMaterial";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { Frame, SceneGeometry, VehicleGeometry, WorldPoint } from "./data";

// A stage is created once per episode. Recorded world coordinates occupy the XY
// plane. Landscape depth, material finishes and lighting are illustrative.
function createStage(
  canvas: HTMLCanvasElement,
  layout: SceneGeometry,
  first: VehicleGeometry,
) {
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: false,
    powerPreference: "low-power",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x020307);
  scene.fog = new THREE.FogExp2(0x08090b, 0.0105);
  scene.add(new THREE.HemisphereLight(0xe2e6ec, 0x35353c, 0.86));
  const sun = new THREE.DirectionalLight(0xfff5e5, 3.1);
  sun.position.set(-16, 12, 13);
  sun.target.position.set(layout.width / 2, layout.pad[0][1], 0);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, {
    left: -16,
    right: 16,
    top: 16,
    bottom: -16,
    near: 0.1,
    far: 65,
  });
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.normalBias = 0.025;
  scene.add(sun, sun.target);
  const rim = new THREE.DirectionalLight(0xc0cde2, 0.65);
  rim.position.set(10, 8, -12);
  scene.add(rim);

  const [leftPad, rightPad] = layout.pad;
  const halfWidth = layout.width / 2;
  const heights = layout.terrain;
  const elevation = (x: number) => {
    const next = heights.findIndex((p) => p[0] >= x);
    if (next <= 0)
      return (next < 0 ? heights[heights.length - 1] : heights[0])[1];
    const [x0, y0] = heights[next - 1],
      [x1, y1] = heights[next];
    return y0 + ((y1 - y0) * (x - x0)) / (x1 - x0);
  };
  const craters = [
    { x: 3, z: -7, radius: 2.8, depth: 0.72 },
    { x: 17, z: -11, radius: 3.9, depth: 1.08 },
    { x: 13, z: 7, radius: 2.3, depth: 0.48 },
    { x: -9, z: -16, radius: 4.7, depth: 1.24 },
    { x: 29, z: 10, radius: 4.1, depth: 0.9 },
    { x: 5, z: -26, radius: 5.5, depth: 1.68 },
  ];
  function surfaceHeight(x: number, z: number) {
    const visualDepth = THREE.MathUtils.smoothstep(Math.abs(z), 1.15, 4);
    const rolling =
      0.38 * Math.sin(x * 0.17 + z * 0.25) +
      0.22 * Math.cos(x * 0.69 - z * 0.31);
    const cratersHeight = craters.reduce((height, crater) => {
      const r = Math.hypot(x - crater.x, z - crater.z) / crater.radius;
      return (
        height +
        crater.depth *
          (0.32 * Math.exp(-((r - 1) ** 2) / 0.05) - Math.exp(-(r ** 2) * 2.8))
      );
    }, 0);
    // Preserve every recorded terrain height in the actual Box2D flight plane.
    const backdrop = THREE.MathUtils.smoothstep(Math.abs(z), 3, 18);
    const base = THREE.MathUtils.lerp(elevation(x), leftPad[1] - 0.6, backdrop);
    return base + visualDepth * (rolling + cratersHeight);
  }

  const xs = Array.from(
    new Set([
      ...Array.from({ length: 75 }, (_, i) => 2 * i - 64),
      ...Array.from({ length: 51 }, (_, i) => i - 15),
      ...heights.map(([x]) => x),
    ]),
  ).sort((a, b) => a - b);
  const zs = [
    ...Array.from({ length: 15 }, (_, i) => 2 * i - 50),
    ...Array.from({ length: 57 }, (_, i) => i - 20),
    ...Array.from({ length: 18 }, (_, i) => 39 + 3 * i),
  ];
  const vertices: number[] = [],
    indices: number[] = [],
    uvs: number[] = [];
  for (const [j, z] of zs.entries()) {
    for (const [i, x] of xs.entries()) {
      vertices.push(x, surfaceHeight(x, z), z);
      uvs.push(x / 26, z / 26);
      const k = j * xs.length + i;
      if (i > 0 && j > 0) {
        indices.push(
          k - xs.length - 1,
          k - 1,
          k - xs.length,
          k - xs.length,
          k - 1,
          k,
        );
      }
    }
  }

  const ground = new THREE.BufferGeometry();
  ground.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(vertices, 3),
  );
  ground.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  ground.setIndex(indices);
  ground.computeVertexNormals();
  const texture = regolithTexture();
  if (texture) texture.wrapS = texture.wrapT = THREE.MirroredRepeatWrapping;
  const surface = new THREE.Mesh(
    ground,
    new THREE.MeshStandardMaterial({
      color: texture ? 0xe3e2e5 : 0x79777c,
      map: texture,
      bumpMap: texture,
      bumpScale: 0.12,
      roughness: 1,
    }),
  );
  surface.receiveShadow = true;
  scene.add(surface);

  const rocks = new THREE.InstancedMesh(
    new THREE.DodecahedronGeometry(1, 0),
    new THREE.MeshStandardMaterial({
      color: 0x77757a,
      roughness: 1,
      flatShading: true,
    }),
    96,
  );
  const transform = new THREE.Object3D();
  for (let i = 0; i < rocks.count; i++) {
    const x = ((i * 37.698) % 60) - 20;
    const z = (i % 2 ? 1 : -1) * (2.2 + ((i * 6.817) % 23));
    const radius = 0.075 + ((i * 9) % 43) / 165;
    transform.position.set(x, surfaceHeight(x, z) + radius * 0.2, z);
    transform.rotation.set(i * 0.9, i * 1.3, i * 2.1);
    transform.scale.set(radius * 1.4, radius * 0.66, radius);
    transform.updateMatrix();
    rocks.setMatrixAt(i, transform.matrix);
  }
  rocks.castShadow = true;
  rocks.receiveShadow = true;
  scene.add(rocks);

  // Illuminate the measured landing interval, leaving the collision plane intact.
  const padWidth = rightPad[0] - leftPad[0],
    padCenter = (rightPad[0] + leftPad[0]) / 2,
    padY = leftPad[1];
  const stripMaterial = new THREE.MeshStandardMaterial({
    color: 0x6dbbbd,
    roughness: 0.65,
  });
  for (const z of [-0.82, 0.82]) {
    const stripe = new THREE.Mesh(
      new THREE.BoxGeometry(padWidth, 0.022, 0.035),
      stripMaterial,
    );
    stripe.position.set(padCenter, padY + 0.025, z);
    scene.add(stripe);
  }
  for (const [x, y] of layout.pad) {
    const flag = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.13, 0.035),
      new THREE.MeshStandardMaterial({
        color: 0xffb955,
        emissive: 0x8c4010,
        emissiveIntensity: 0.48,
      }),
    );
    flag.position.set(x + 0.09, y + 0.6, -0.83);
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.018, 0.023, 0.66, 6),
      stripMaterial,
    );
    pole.position.set(x, y + 0.33, -0.83);
    scene.add(flag, pole);
  }
  const starVertices: number[] = [];
  let state = 71;
  const sample = () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
  for (let i = 0; i < 950; i++)
    starVertices.push(
      (sample() - 0.5) * 180,
      sample() * 66 - 12,
      -24 - sample() * 46,
    );
  const sky = new THREE.BufferGeometry();
  sky.setAttribute(
    "position",
    new THREE.Float32BufferAttribute(starVertices, 3),
  );
  scene.add(
    new THREE.Points(
      sky,
      new THREE.PointsMaterial({
        color: 0xa6c3d9,
        size: 0.045,
        sizeAttenuation: true,
        fog: false,
      }),
    ),
  );

  function rigidPart(points: WorldPoint[], depth: number, hull: boolean) {
    const center = (p: WorldPoint[]) =>
      new THREE.Vector2(
        p.reduce((sum, v) => sum + v[0], 0) / p.length,
        p.reduce((sum, v) => sum + v[1], 0) / p.length,
      );
    const initial = center(points);
    const angle = (p: WorldPoint[]) =>
      Math.atan2(p[1][1] - p[0][1], p[1][0] - p[0][0]);
    const initialAngle = angle(points);
    const shape = new THREE.Shape(
      points.map(([x, y]) => new THREE.Vector2(x - initial.x, y - initial.y)),
    );
    const geometry = new THREE.ExtrudeGeometry(shape, {
      depth,
      bevelEnabled: true,
      bevelThickness: 0.022,
      bevelSize: 0.016,
      bevelSegments: 1,
    });
    geometry.translate(0, 0, -depth / 2);
    const group = new THREE.Group();
    const face = new THREE.MeshStandardMaterial({
      color: hull ? 0xd3cabb : 0xc0caca,
      metalness: 0.45,
      roughness: 0.45,
    });
    const edges = new THREE.MeshStandardMaterial({
      color: hull ? 0xc59249 : 0x798694,
      metalness: 0.55,
      roughness: 0.45,
    });
    const shell = new THREE.Mesh(geometry, [face, edges]);
    shell.castShadow = true;
    shell.receiveShadow = true;
    group.add(shell);
    if (hull) {
      // Trim is attached to the fixture outline and rotates with the lander.
      const glass = new THREE.MeshStandardMaterial({
        color: 0x244c67,
        metalness: 0.32,
        roughness: 0.22,
        emissive: 0x155573,
        emissiveIntensity: 0.48,
      });
      for (const z of [-1, 1]) {
        const panel = new THREE.Mesh(
          new THREE.CylinderGeometry(0.23, 0.23, 0.045, 6),
          glass,
        );
        panel.rotation.x = Math.PI / 2;
        panel.position.set(0, 0.075, z * (depth / 2 + 0.028));
        group.add(panel);
      }
    }
    scene.add(group);
    return (pose: WorldPoint[]) => {
      const c = center(pose);
      group.position.set(c.x, c.y, 0);
      group.rotation.z = angle(pose) - initialAngle;
    };
  }
  const hull = rigidPart(first.hull, 0.68, true);
  const legs = first.legs.map((points) => rigidPart(points, 0.17, false));

  const camera = new THREE.OrthographicCamera(-10, 10, 7, -7, 0.1, 150);
  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.enableDamping = false;
  controls.minZoom = 0.55;
  controls.maxZoom = 3.5;
  controls.minPolarAngle = Math.PI * 0.28;
  controls.maxPolarAngle = Math.PI * 0.51;
  controls.minAzimuthAngle = -Math.PI * 0.34;
  controls.maxAzimuthAngle = Math.PI * 0.34;
  let following = false;
  let currentPose = first;
  const track = () => {
    if (!following) return;
    const center = currentPose.hull
      .reduce(
        (sum, [x, y]) => sum.add(new THREE.Vector3(x, y, 0)),
        new THREE.Vector3(),
      )
      .divideScalar(currentPose.hull.length);
    camera.position.add(center.clone().sub(controls.target));
    controls.target.copy(center);
  };
  const setDefault = () => {
    controls.target.set(halfWidth, padY + layout.height * 0.35, 0);
    camera.position.copy(controls.target).add(new THREE.Vector3(4, 3.4, 24));
    camera.zoom = 1;
    camera.updateProjectionMatrix();
    controls.update();
  };
  setDefault();
  const draw = () => renderer.render(scene, camera);
  controls.addEventListener("change", draw);
  const resize = () => {
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    const aspect = width / height;
    const span = Math.max(layout.height * 0.6, (layout.width * 0.49) / aspect);
    camera.left = -span * aspect;
    camera.right = span * aspect;
    camera.top = span;
    camera.bottom = -span;
    camera.updateProjectionMatrix();
    renderer.setSize(width, height, false);
    draw();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();
  return {
    pose(frame: VehicleGeometry) {
      currentPose = frame;
      hull(frame.hull);
      legs.forEach((move, i) => move(frame.legs[i]));
      track();
      draw();
    },
    follow(enabled: boolean) {
      following = enabled;
      setDefault();
      track();
      if (enabled) {
        camera.zoom = 2.6;
        camera.updateProjectionMatrix();
      }
      draw();
    },
    zoom(factor: number) {
      camera.zoom = THREE.MathUtils.clamp(
        camera.zoom * factor,
        controls.minZoom,
        controls.maxZoom,
      );
      camera.updateProjectionMatrix();
      draw();
    },
    reset() {
      following = false;
      setDefault();
      draw();
    },
    dispose() {
      observer.disconnect();
      controls.dispose();
      const materials = new Set<THREE.Material>();
      scene.traverse((object) => {
        if (object instanceof THREE.Mesh || object instanceof THREE.Points) {
          object.geometry.dispose();
          for (const m of Array.isArray(object.material)
            ? object.material
            : [object.material])
            materials.add(m);
        }
      });
      materials.forEach((m) => m.dispose());
      texture?.dispose();
      rocks.dispose();
      sun.shadow.dispose();
      renderer.dispose();
    },
  };
}

export default function LanderScene({
  layout,
  initial,
  frame,
  onFailure,
}: {
  layout: SceneGeometry;
  initial: VehicleGeometry;
  frame: Frame;
  onFailure: () => void;
}) {
  const [following, setFollowing] = useState(false);
  const canvas = useRef<HTMLCanvasElement>(null);
  const stage = useRef<ReturnType<typeof createStage> | null>(null);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const lost = (event: Event) => {
      event.preventDefault();
      onFailure();
    };
    element.addEventListener("webglcontextlost", lost);
    try {
      stage.current = createStage(element, layout, initial);
    } catch {
      onFailure();
    }
    return () => {
      element.removeEventListener("webglcontextlost", lost);
      stage.current?.dispose();
      stage.current = null;
    };
  }, [layout, initial, onFailure]);
  useEffect(() => {
    if (frame.geometry) stage.current?.pose(frame.geometry);
  }, [frame]);
  return (
    <div className="lander-scene">
      <canvas
        ref={canvas}
        role="img"
        aria-label={"3D lander at step " + frame.step}
      />
      <div
        className="camera-controls"
        aria-label="Camera controls"
        role="group"
      >
        <button
          aria-label="Zoom in"
          title="Zoom in"
          onClick={() => stage.current?.zoom(1.3)}
        >
          +
        </button>
        <button
          aria-label="Zoom out"
          title="Zoom out"
          onClick={() => stage.current?.zoom(1 / 1.3)}
        >
          −
        </button>
        <button
          aria-pressed={following}
          onClick={() => {
            setFollowing(!following);
            stage.current?.follow(!following);
          }}
        >
          Follow lander
        </button>
        <button
          onClick={() => {
            setFollowing(false);
            stage.current?.reset();
          }}
        >
          Reset camera
        </button>
      </div>
    </div>
  );
}
