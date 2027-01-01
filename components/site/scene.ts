import {
  AdditiveBlending, BackSide, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color, CylinderGeometry, DirectionalLight,
  DoubleSide, FrontSide, Group, HemisphereLight, InstancedMesh, MathUtils, Matrix4, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, NeutralToneMapping, Object3D, PCFShadowMap,
  PerspectiveCamera, PlaneGeometry, PMREMGenerator, Quaternion, Scene, ShadowMaterial, SphereGeometry, Sprite, SpriteMaterial, SRGBColorSpace, TorusGeometry, Vector3, WebGLRenderer,
} from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";

const OLIVE = "#5a6a17", GOLD = "#f2c558", NAVY = "#14213d", NEON = "#b4ff39";
/** Everything that moves by itself repeats after this many seconds, so that the recorded version (scripts/film.mjs) has no visible seam. */
export const LOOP = 8;
const beat = (Math.PI * 2) / LOOP;
const ease = (a: number, b: number, x: number) => MathUtils.smoothstep(x, a, b);
const floors = 5, storey = 0.52, top = floors * storey, rest = top + 0.94;

async function brainGeometry() {
  const response = await fetch("/brain.bin.gz");
  if (!response.ok || !response.body) throw new Error("The brain model did not load");
  const data = await new Response(response.body.pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
  const [points, faces] = new Uint32Array(data, 0, 2);
  let at = 8;
  // scripts/brain.py stores each number as the difference from the row above, low bytes first.
  const restore = <T extends Int16Array | Uint16Array>(out: T) => {
    const low = new Uint8Array(data, at, out.length), high = new Uint8Array(data, at + out.length, out.length);
    for (let i = 0; i < out.length; i++) out[i] = (low[i] | (high[i] << 8)) + (i > 2 ? out[i - 3] : 0);
    at += out.length * 2;
    return out;
  };
  const bytes = () => { const part = new Uint8Array(data, at, points); at += points; return new BufferAttribute(part, 1, true); };
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(Float32Array.from(restore(new Int16Array(points * 3)), (n) => n / 20000), 3));
  geometry.setAttribute("fold", bytes());
  geometry.setAttribute("far", bytes());
  geometry.setIndex(new BufferAttribute(restore(new Uint16Array(faces * 3)), 1));
  geometry.computeVertexNormals();
  const cut = new BufferGeometry(), [corners, facets] = new Uint32Array(data.slice(at, at + 8));
  at += 8;
  cut.setAttribute("position", new BufferAttribute(Float32Array.from(restore(new Int16Array(corners * 3)), (n) => n / 20000), 3));
  cut.setIndex(new BufferAttribute(restore(new Uint16Array(facets * 3)), 1));
  return { folds: geometry, crystal: cut.toNonIndexed() };
}

type Signal = { time: { value: number }; power: { value: number }; dark: { value: number }; glass: MeshPhysicalMaterial[] };
const uniforms = ({ time, power, dark }: Signal) => ({ time, power, dark });
const tint = (hex: string) => ({ value: new Color(hex) });

/** Black-green glass, cut like a diamond. Each facet bends the light inside in its own direction, so it sparkles as it turns. */
function crystalMaterial(signal: Signal, inside: boolean) {
  const material = new MeshPhysicalMaterial({ color: "#0c1a07", roughness: 0.06, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.02, flatShading: true, transparent: true, depthWrite: false, side: inside ? BackSide : FrontSide, envMapIntensity: 1.6 });
  signal.glass.push(material);
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms(signal), { olive: tint("#7f971f"), gold: tint(GOLD), neon: tint(NEON) });
    shader.vertexShader = shader.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vAt;").replace("#include <begin_vertex>", "#include <begin_vertex>\nvAt = position;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vAt; uniform float time, power, dark; uniform vec3 olive, gold, neon;")
      .replace("#include <emissivemap_fragment>", `
        vec3 eye = normalize(vViewPosition);
        float rim = pow(1. - abs(dot(normal, eye)), 2.6);
        vec3 bent = refract(-eye, normal, .62);
        float fire = pow(abs(sin(bent.x * 8. + bent.y * 5.) * sin(bent.y * 9. - bent.z * 6. + 1.)), 7.);
        float heart = exp(-dot(vAt - vec3(0., .05, .05), vAt - vec3(0., .05, .05)) * 2.6);
        vec3 inner = mix(olive, gold, smoothstep(-.1, .8, vAt.z + bent.y * .5));
        totalEmissiveRadiance += inner * (fire * 1.3 + rim * mix(.5, .28, dark)) + neon * heart * (.1 + fire * .9) * power;
        diffuseColor.a = ${inside ? ".9" : "mix(mix(.42, .3, dark), .92, clamp(rim * mix(1.2, .5, dark) + fire * .6, 0., 1.))"};`);
  };
  return material;
}

/** Light running through the folds: gold at the front, turning neon towards the stem. */
function veinMaterial(signal: Signal, inside: boolean) {
  const material = new MeshStandardMaterial({ color: "#000", roughness: 0.3, transparent: true, depthWrite: false, side: inside ? BackSide : FrontSide });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms(signal), { gold: tint(GOLD), neon: tint(NEON) });
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nattribute float fold; attribute float far; varying float vFold; varying float vFar; varying vec3 vAt;")
      .replace("#include <begin_vertex>", "#include <begin_vertex>\nvFold = fold; vFar = far; vAt = position;");
    shader.fragmentShader = shader.fragmentShader
      .replace("#include <common>", "#include <common>\nvarying float vFold; varying float vFar; varying vec3 vAt; uniform float time, power, dark; uniform vec3 gold, neon;")
      .replace("#include <color_fragment>", "float line = 1. - smoothstep(.60, .74, vFold);\nif (line < .02) discard;\ndiffuseColor = vec4(gold * .55, line);")
      .replace("#include <metalnessmap_fragment>", "float metalnessFactor = 1.;")
      .replace("#include <emissivemap_fragment>", `
        float wave = pow(fract(vFar * 1.5 - time * ${3 / LOOP}), 6.);
        vec3 hue = mix(neon, gold, smoothstep(-.35, .45, vAt.z + vAt.y * .4));
        totalEmissiveRadiance += (hue * (.8 + dark * .7) + neon * wave * power * 1.6) * ${inside ? ".45" : "1."};`);
  };
  return material;
}

function beam(from: Vector3, to: Vector3, size: number) {
  const length = from.distanceTo(to), turn = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), to.clone().sub(from).normalize());
  return new Matrix4().compose(from.clone().add(to).multiplyScalar(0.5), turn, new Vector3(size, length, size));
}

/** A square lattice truss between two points: four chords with zigzag bracing. */
function truss(from: Vector3, to: Vector3, width: number, bays: number) {
  const along = to.clone().sub(from).normalize(), side = Math.abs(along.y) > 0.9 ? new Vector3(1, 0, 0) : new Vector3(0, 1, 0);
  const other = along.clone().cross(side), h = width / 2, parts: Matrix4[] = [];
  const corner = (k: number, t: number) => from.clone().lerp(to, t).addScaledVector(side, k === 0 || k === 3 ? h : -h).addScaledVector(other, k < 2 ? h : -h);
  for (let k = 0; k < 4; k++) {
    parts.push(beam(corner(k, 0), corner(k, 1), width * 0.13));
    for (let b = 0; b < bays; b++) parts.push(beam(corner((k + b) % 4, b / bays), corner((k + b + 1) % 4, (b + 1) / bays), width * 0.07));
  }
  return parts;
}

function sheetTexture(kind: number) {
  const c = document.createElement("canvas");
  c.width = 256; c.height = 340;
  const g = c.getContext("2d")!;
  g.fillStyle = "#ffffff"; g.fillRect(0, 0, 256, 340);
  g.fillStyle = [OLIVE, NAVY, "#c79a35"][kind]; g.fillRect(24, 26, 120, 20);
  g.fillStyle = "#b9bfca";
  if (kind === 1) for (let y = 0; y < 8; y++) for (let x = 0; x < 4; x++) g.fillRect(24 + x * 54, 74 + y * 30, 44, 16);
  else for (let y = 0; y < 13; y++) g.fillRect(24, 74 + y * 19, y % 5 === 4 ? 110 : 206, 7);
  const texture = new CanvasTexture(c);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

type View = { angle: number; height: number; distance: number; aim: number };
// One camera position for each step of the story.
const views: View[] = [
  { angle: -0.42, height: 4.5, distance: 8.7, aim: 3.88 },
  { angle: 0.3, height: 4.4, distance: 12.2, aim: 2.45 },
  { angle: 0.75, height: 4.5, distance: 9.2, aim: 3.3 },
  { angle: -0.3, height: 2.9, distance: 9.6, aim: 1.95 },
];

/** Fails without a graphics card, unless slow is fine: a processor alone would take the whole page down with it. */
export async function createScene(canvas: HTMLCanvasElement, slow = false) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, failIfMajorPerformanceCaveat: !slow });
  const gl = renderer.getContext(), named = gl.getExtension("WEBGL_debug_renderer_info");
  // Some browsers let the processor draw without saying so.
  if (!slow && named && /swiftshader|llvmpipe|basic render|software/i.test(gl.getParameter(named.UNMASKED_RENDERER_WEBGL))) { renderer.dispose(); throw new Error("No graphics card"); }
  renderer.toneMapping = NeutralToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const scene = new Scene(), camera = new PerspectiveCamera(30, 1, 0.1, 60);
  const studio = new PMREMGenerator(renderer);
  scene.environment = studio.fromScene(new RoomEnvironment(), 0.03).texture;
  scene.environmentIntensity = 0.62;
  studio.dispose();
  const sun = new DirectionalLight("#fff6df", 2.5);
  sun.position.set(-5, 10, 6);
  sun.target.position.set(0, 2, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.setScalar(innerWidth > 820 ? 2048 : 1024);
  sun.shadow.radius = 5;
  sun.shadow.normalBias = 0.03;
  Object.assign(sun.shadow.camera, { left: -6, right: 6, top: 7, bottom: -5, near: 1, far: 26 });
  const sky = new HemisphereLight("#ffffff", "#dfe4cf", 0.8);
  scene.add(sun, sun.target, sky);

  const white = new MeshPhysicalMaterial({ color: "#ffffff", roughness: 0.42, clearcoat: 0.4, clearcoatRoughness: 0.4 });
  const gold = new MeshStandardMaterial({ color: GOLD, metalness: 1, roughness: 0.24, envMapIntensity: 1.5 });
  const paint = new MeshStandardMaterial({ color: "#e0ad3a", metalness: 0.35, roughness: 0.4 });
  const navy = new MeshPhysicalMaterial({ color: NAVY, roughness: 0.18, metalness: 0.1, clearcoat: 1 });
  const olive = new MeshPhysicalMaterial({ color: OLIVE, roughness: 0.36, clearcoat: 0.8 });
  const panes = document.createElement("canvas");
  panes.width = 512; panes.height = 128;
  const ink = panes.getContext("2d")!;
  ink.fillStyle = "#0d1730"; ink.fillRect(0, 0, 512, 128);
  for (let i = 0; i < 8; i++) { ink.fillStyle = [NAVY, "#22345e", "#1b2b50", "#e2b859"][(i * 5 + 1) % 7 % 4]; ink.fillRect(i * 64 + 4, 6, 56, 116); }
  const facade = new MeshPhysicalMaterial({ map: new CanvasTexture(panes), roughness: 0.12, clearcoat: 1 });
  facade.map!.colorSpace = SRGBColorSpace;
  facade.emissiveMap = facade.map;
  facade.emissive.set("#fff");
  const put = <T extends Object3D>(thing: T, x: number, y: number, z: number, parent: Object3D = scene) => { thing.position.set(x, y, z); thing.traverse((o) => { o.castShadow = o.receiveShadow = true; }); parent.add(thing); return thing; };

  const ground = new Mesh(new PlaneGeometry(60, 60), new ShadowMaterial({ color: "#1c2614", opacity: 0.2 }));
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  scene.add(ground);

  // The business: finished floors below, open structure above, and a seat for the brain on the roof.
  const slab = new RoundedBoxGeometry(2.7, 0.12, 2.3, 3, 0.03), edge = new BoxGeometry(2.715, 0.03, 2.315), glass = new BoxGeometry(2.1, storey - 0.1, 1.7);
  const column = new CylinderGeometry(0.032, 0.032, storey - 0.1, 14);
  const lights: MeshStandardMaterial[] = [];
  put(new Mesh(new RoundedBoxGeometry(3.3, 0.08, 2.9, 3, 0.03), white), 0, 0.04, 0);
  for (let i = 0; i < floors; i++) {
    const base = 0.08 + i * storey;
    put(new Mesh(slab, white), 0, base + storey - 0.05, 0);
    if (i < 3) put(new Mesh(glass, facade), 0, base + (storey - 0.1) / 2, 0);
    else put(new Mesh(new BoxGeometry(0.66, storey - 0.1, 0.66), olive), 0, base + (storey - 0.1) / 2, 0);
    for (const x of [-1.2, -0.4, 0.4, 1.2]) for (const z of [-1, 1]) put(new Mesh(column, gold), x, base + (storey - 0.1) / 2, z);
    const light = new MeshStandardMaterial({ color: "#d9ddc8", emissive: NEON, emissiveIntensity: 0, roughness: 0.5 });
    lights.push(light);
    put(new Mesh(edge, light), 0, base + storey - 0.05, 0);
  }
  const roof = top + 0.08;
  const seat = put(new Mesh(new TorusGeometry(0.42, 0.05, 20, 80), gold), 0, roof + 0.05, -0.1);
  seat.rotation.x = Math.PI / 2;

  // The crane that delivers it.
  const mast = new Vector3(2.3, 0, -1.7), high = 5.5, reach = new Vector3(0, high, 0).sub(new Vector3(mast.x, high, mast.z)).normalize();
  const tip = new Vector3(0, high, 0).addScaledVector(reach, 1.5), tail = new Vector3(mast.x, high, mast.z).addScaledVector(reach, -1.5);
  const peak = new Vector3(mast.x, high + 0.7, mast.z), hub = new Vector3(mast.x, high, mast.z);
  const bars = [...truss(mast, hub, 0.3, 20), ...truss(tail, tip, 0.22, 22), ...truss(hub, peak, 0.16, 3), beam(peak, hub.clone().lerp(tip, 0.72), 0.018), beam(peak, tail, 0.018)];
  const crane = new InstancedMesh(new BoxGeometry(1, 1, 1), paint, bars.length);
  bars.forEach((m, i) => crane.setMatrixAt(i, m));
  crane.castShadow = true;
  scene.add(crane);
  put(new Mesh(new RoundedBoxGeometry(0.4, 0.42, 0.4, 3, 0.04), navy), tail.x, high - 0.28, tail.z);
  put(new Mesh(new RoundedBoxGeometry(0.34, 0.36, 0.34, 3, 0.05), white), mast.x - 0.24, high - 0.36, mast.z + 0.2);
  put(new Mesh(new RoundedBoxGeometry(0.9, 0.14, 0.9, 3, 0.03), white), mast.x, 0.07, mast.z);
  put(new Mesh(new BoxGeometry(0.26, 0.1, 0.26), navy), 0, high - 0.15, 0);
  const cable = put(new Mesh(new CylinderGeometry(0.012, 0.012, 1, 8), navy), 0, 5, 0);
  const hook = put(new Mesh(new TorusGeometry(0.075, 0.02, 12, 40), gold), 0, 4, 0);

  // The brain, with the ring from the logo around it.
  const signal: Signal = { time: { value: 0 }, power: { value: 0.6 }, dark: { value: 0 }, glass: [] };
  const mind = new Group(), brain = new Group(), { folds, crystal } = await brainGeometry();
  // Drawn from the back of the glass to the front, so that you can see through it.
  [new Mesh(crystal, crystalMaterial(signal, true)), new Mesh(folds, veinMaterial(signal, true)), new Mesh(crystal, crystalMaterial(signal, false)), new Mesh(folds, veinMaterial(signal, false))]
    .forEach((layer, i) => { layer.renderOrder = i + 1; brain.add(layer); });
  brain.scale.setScalar(1.12);
  put(mind, 0, 4, 0);
  put(brain, 0, 0, 0, mind);
  const orbit = new Group();
  orbit.rotation.set(0.24, 0, 0.36);
  mind.add(orbit);
  const ring = put(new Mesh(new TorusGeometry(1.42, 0.022, 20, 220), gold), 0, 0, 0, orbit);
  ring.rotation.x = Math.PI / 2;
  ring.scale.z = 2.4;
  const spark = new Mesh(new SphereGeometry(0.06, 24, 24), new MeshStandardMaterial({ color: NEON, emissive: NEON, emissiveIntensity: 1.4 }));
  orbit.add(spark);

  // Company papers.
  const page = new PlaneGeometry(0.36, 0.48, 6, 1), bend = page.attributes.position;
  for (let i = 0; i < bend.count; i++) bend.setZ(i, Math.cos(bend.getX(i) * 6) * 0.035);
  page.computeVertexNormals();
  const covers = [0, 1, 2].map((kind) => new MeshStandardMaterial({ map: sheetTexture(kind), side: DoubleSide, roughness: 0.75 }));
  const papers = Array.from({ length: 27 }, (_, i) => put(new Mesh(page, covers[i % 3]), 0, 0, 0));

  // The agents: small figures that leave the brain and take a place on a floor.
  const body = new CylinderGeometry(0.036, 0.092, 0.21, 28), foot = new CylinderGeometry(0.1, 0.1, 0.03, 28), head = new SphereGeometry(0.068, 28, 22);
  const places: [number, number, number][] = [[-0.85, 0, 1.03], [0.75, 0, 1.03], [0.05, 1, 1.03], [-0.9, 2, 1.03], [0.95, 2, 1.03], [-0.55, 3, 0.75], [0.62, 3, 0.72], [-0.75, 4, 0.7], [0.85, 4, 0.62]];
  const agents = places.map(([x, floor, z], i) => {
    const figure = new Group();
    const suit = [olive, navy, gold][i % 3], accent = [gold, gold, olive][i % 3];
    put(new Mesh(foot, accent), 0, 0.015, 0, figure);
    put(new Mesh(body, suit), 0, 0.13, 0, figure);
    put(new Mesh(head, accent), 0, 0.28, 0, figure);
    put(figure, 0, 0, 0);
    return { figure, end: new Vector3(x, 0.08 + floor * storey, z) };
  });

  // A soft light in the middle of the crystal.
  const haze = document.createElement("canvas");
  haze.width = haze.height = 128;
  const h = haze.getContext("2d")!, fade = h.createRadialGradient(64, 64, 0, 64, 64, 64);
  fade.addColorStop(0, "rgba(214,255,120,1)"); fade.addColorStop(0.25, "rgba(180,255,57,.42)"); fade.addColorStop(1, "rgba(120,190,20,0)");
  h.fillStyle = fade; h.fillRect(0, 0, 128, 128);
  const glow = new Sprite(new SpriteMaterial({ map: new CanvasTexture(haze), blending: AdditiveBlending, depthWrite: false, transparent: true }));
  glow.renderOrder = 2;
  mind.add(glow);

  // A material follows its own reflection strength only when it holds the reflections itself.
  for (const m of [white, ...signal.glass]) m.envMap = scene.environment;

  let dark = false, wide = true, width = 1, height = 1, sharp = 0, count = 0;
  const middle = new Vector3(), from = new Vector3();
  return {
    size(w: number, h: number) {
      width = w; height = h; wide = w / h > 1;
      renderer.setPixelRatio([Math.min(devicePixelRatio, wide ? 1.75 : 2), 1, 0.7][sharp]);
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.fov = wide ? 30 : 46;
      // The words sit left on a computer and below on a phone, so the scene moves out of their way.
      camera.setViewOffset(w, h, wide ? -w * 0.2 : 0, wide ? 0 : h * 0.21, w, h);
    },
    /** 0 is the best picture. 1 and 2 are for slower computers. */
    quality(level: number) {
      renderer.setPixelRatio([Math.min(devicePixelRatio, wide ? 1.75 : 2), 1, 0.7][level]);
      renderer.setSize(width, height, false);
      sharp = level;
    },
    theme(isDark: boolean) {
      dark = isDark;
      signal.dark.value = dark ? 1 : 0;
      white.color.set(dark ? "#0d1a07" : "#ffffff");
      white.envMapIntensity = dark ? 0.12 : 0.62;
      white.clearcoat = dark ? 0.1 : 0.4;
      white.specularIntensity = dark ? 0.35 : 1;
      for (const glass of signal.glass) glass.envMapIntensity = dark ? 0.32 : 0.85;
      scene.environmentIntensity = dark ? 0.5 : 0.62;
      sun.intensity = dark ? 1.5 : 2.5;
      sky.intensity = dark ? 0.35 : 0.8;
      facade.emissiveIntensity = dark ? 0.75 : 0;
      glow.material.opacity = dark ? 0.55 : 0.4;
    },
    /** progress runs from 0 to 3, one for each step. */
    draw(progress: number, time: number, look: { x: number; y: number }) {
      const step = Math.min(2, Math.floor(progress)), k = ease(0, 1, progress - step), a = views[step], b = views[step + 1];
      const view = (key: keyof View) => MathUtils.lerp(a[key], b[key], k);
      const angle = view("angle") + look.x * 0.09, distance = view("distance") * (wide ? Math.max(1, 1.5 / (width / height)) : 1.12);
      camera.position.set(Math.sin(angle) * distance, view("height") - look.y * 0.25, Math.cos(angle) * distance);
      camera.lookAt(0, view("aim") + (wide ? 0 : 0.42 * (1 - ease(0, 0.6, progress))), 0);

      const landed = ease(0.15, 0.95, progress), freed = ease(0.95, 1.25, progress), swing = (1 - landed) * 0.05;
      middle.set(Math.sin(time * beat) * swing, MathUtils.lerp(4.02, rest, landed), Math.cos(time * beat) * swing);
      mind.position.copy(middle);
      // Mostly in profile, the way the logo shows it.
      brain.rotation.y = angle - 1.3 + Math.sin(time * beat) * 0.24;
      spark.position.set(Math.cos(time * beat) * 1.42, 0, Math.sin(time * beat) * 1.42);
      const grip = MathUtils.lerp(middle.y + 0.84, high - 0.45, freed);
      hook.position.set(middle.x * (1 - freed), grip, middle.z * (1 - freed));
      cable.position.set(hook.position.x / 2, (grip + high) / 2, hook.position.z / 2);
      cable.scale.y = high - grip - 0.07;

      signal.time.value = time;
      glow.scale.setScalar(1.7 + Math.sin(time * beat * 2) * 0.12);
      const fed = ease(1.3, 1.9, progress) * (1 - ease(2.3, 2.7, progress));
      signal.power.value = 0.55 + landed * 0.35 + fed * 0.9;
      lights.forEach((light, i) => { const on = ease(0.9 + (floors - i) * 0.05, 1.1 + (floors - i) * 0.05, progress); light.emissiveIntensity = Math.max(dark ? 0.12 : 0, on * 0.95); light.color.set(on > 0.3 ? "#6f9a12" : dark ? "#26351a" : "#d9ddc8"); });

      papers.forEach((paper, i) => {
        const own = (i * 0.618) % 1, flight = MathUtils.clamp((progress - 1.12 - own * 0.62) / 0.62, 0, 1);
        paper.visible = flight > 0 && flight < 1;
        if (!paper.visible) return;
        const turn = i * 2.4 + flight * 2.6, r = 0.35 + (1 - flight) ** 0.8 * (2.1 + own * 1.1);
        paper.position.set(middle.x + Math.cos(turn) * r, middle.y + Math.sin(i * 1.7) * 1.5 * (1 - flight), middle.z + Math.sin(turn) * r);
        paper.rotation.set(Math.sin(i + time * beat) * 0.6, -turn + 1.57 + Math.sin(i) * 0.7, Math.cos(i * 2 + time * beat) * 0.4);
        paper.scale.setScalar(ease(0, 0.15, flight) * (1 - ease(0.72, 1, flight)) * 1.1);
      });
      agents.forEach(({ figure, end }, i) => {
        const go = MathUtils.clamp((progress - 2.15 - (i % 5) * 0.07) / 0.45, 0, 1), s = ease(0, 1, go);
        figure.visible = go > 0;
        from.set(end.x * 0.5, middle.y - 0.3, 0.9);
        figure.position.lerpVectors(from, end, s);
        figure.position.z += Math.sin(s * Math.PI) * 0.9;
        figure.position.y += go === 1 ? Math.abs(Math.sin(time * beat * 3 + i * 1.3)) * 0.018 : 0;
        figure.rotation.y = (1 - s) * 6 + Math.sin(time * beat + i) * 0.4;
        figure.scale.setScalar(ease(0, 0.4, go) * 1.12);
      });
      // Shadows cost the most, so on a slower computer they follow every third picture.
      renderer.shadowMap.autoUpdate = sharp === 0 || count++ % 3 === 0;
      renderer.render(scene, camera);
    },
    dispose() {
      scene.traverse((o) => { if (o instanceof Mesh) { o.geometry.dispose(); for (const m of [o.material].flat()) { m.map?.dispose(); m.dispose(); } } });
      scene.environment?.dispose();
      renderer.dispose();
    },
  };
}
