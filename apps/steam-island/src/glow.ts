// Lights in the air: the fireflies over the garden, the halo of each lamp and the glare of the headlight. Squares that face the camera and add their light to the picture.
import { AdditiveBlending, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, ShaderMaterial, type Vector3 } from 'three';
import { RADIUS } from './island';

function glow(uniforms: ShaderMaterial['uniforms'], vertexShader: string, fragmentShader: string) {
  return new ShaderMaterial({ uniforms, vertexShader, fragmentShader, transparent: true, depthWrite: false, blending: AdditiveBlending });
}

/** Fireflies. They do not blink: they float like dust in the light. The graphics card moves them, so they cost no time here. */
export function buildFireflies(count: number) {
  const square = new PlaneGeometry(2, 2), g = new InstancedBufferGeometry(), home = new Float32Array(count * 3), kind = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2, far = Math.sqrt(0.06 + Math.random() * 0.94) * (RADIUS - 1.5);
    home.set([Math.cos(angle) * far, 0.7 + Math.random() ** 1.6 * 6, Math.sin(angle) * far], i * 3);
    kind.set([Math.random() * 100, 0.6 + Math.random() * 0.6], i * 2);
  }
  g.index = square.index;
  g.setAttribute('position', square.getAttribute('position'));
  g.setAttribute('home', new InstancedBufferAttribute(home, 3));
  g.setAttribute('kind', new InstancedBufferAttribute(kind, 2));      // a random number, and how large and bright
  g.instanceCount = count;
  const uniforms = { time: { value: 0 }, power: { value: 0 } };
  const mesh = new Mesh(g, glow(uniforms, `
    attribute vec3 home;
    attribute vec2 kind;
    uniform float time;
    varying vec2 vAt;
    varying float vBright;
    void main() {
      float s = kind.x, t = time * 0.35;
      vec3 p = home + vec3(sin(t * 0.7 + s) + 0.5 * sin(t * 1.7 + s * 2.3), 0.55 * sin(t * 0.9 + s * 1.7) + 0.2 * sin(t * 2.3 + s), cos(t * 0.6 + s * 1.3) + 0.5 * sin(t * 1.9 + s * 3.1));
      vec4 mv = modelViewMatrix * vec4(p, 1.0);
      vAt = position.xy; vBright = kind.y;
      mv.xy += position.xy * (0.13 - mv.z * 0.004) * kind.y;      // a little larger far away, or they would be lost
      gl_Position = projectionMatrix * mv;
    }`, `
    uniform float power;
    varying vec2 vAt;
    varying float vBright;
    void main() {
      float r = length(vAt);
      if (r > 1.0) discard;
      float halo = (1.0 - r) * (1.0 - r), core = smoothstep(0.34, 0.08, r);
      gl_FragColor = vec4(mix(vec3(0.85, 0.95, 0.3), vec3(1.0, 1.0, 0.75), core), (halo * 0.55 + core) * vBright * power);
      #include <colorspace_fragment>
    }`));
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 1;
  return {
    mesh,
    update(time: number) { uniforms.time.value = time; },
    setNight(k: number) { uniforms.power.value = k; mesh.visible = k > 0.01; }
  };
}

/** A soft halo around each lamp of the island. It costs far less than a light, so every lamp has one. */
export function buildHalos(lamps: Vector3[]) {
  const square = new PlaneGeometry(2, 2), g = new InstancedBufferGeometry(), uniforms = { power: { value: 0 } };
  g.index = square.index;
  g.setAttribute('position', square.getAttribute('position'));
  g.setAttribute('home', new InstancedBufferAttribute(new Float32Array(lamps.flatMap(p => p.toArray())), 3));
  g.instanceCount = lamps.length;
  const mesh = new Mesh(g, glow(uniforms, `
    attribute vec3 home;
    varying vec2 vAt;
    void main() {
      vec4 mv = modelViewMatrix * vec4(home, 1.0);
      vAt = position.xy;
      mv.xy += position.xy * 1.15;
      gl_Position = projectionMatrix * mv;
    }`, `
    uniform float power;
    varying vec2 vAt;
    void main() {
      float r = length(vAt);
      if (r > 1.0) discard;
      float edge = 1.0 - r;
      gl_FragColor = vec4(1.0, 0.76, 0.42, (edge * edge * 0.3 + exp(-r * r * 30.0) * 0.5) * power);
      #include <colorspace_fragment>
    }`));
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 1;
  return { mesh, setPower(k: number) { uniforms.power.value = k; mesh.visible = k > 0.01; } };
}

/** The glare around the lamp of the locomotive. It is strongest for one who looks into the lamp. Put it where the lamp is; it shines along +z. `size`: 1 is a glare 4 to 8 wide. */
export function buildGlare(size = 1) {
  const uniforms = { power: { value: 0 }, size: { value: size } };
  const mesh = new Mesh(new PlaneGeometry(2, 2), glow(uniforms, `
    uniform float size;
    varying vec2 vAt;
    varying float vFront;
    void main() {
      vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      vec3 eye = normalize(-mv.xyz);
      vFront = dot(normalize((modelViewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz), eye);
      vAt = position.xy;
      mv.xyz += eye * min(0.7 * size, -mv.z * 0.3);      // in front of the locomotive, so its body does not cut the glare
      mv.xy += position.xy * size * mix(2.0, 3.8, smoothstep(-0.1, 0.9, vFront));
      gl_Position = projectionMatrix * mv;
    }`, `
    uniform float power;
    varying vec2 vAt;
    varying float vFront;
    void main() {
      float r = length(vAt), edge = max(0.0, 1.0 - r);
      if (r > 1.0) discard;
      float front = smoothstep(-0.25, 0.9, vFront);
      float halo = pow(edge, 2.6) * mix(0.8, 0.5, front), core = exp(-r * r * 160.0) * 1.3;
      // A wide thin ray and a short upright one, as in a lens.
      float rays = (exp(-abs(vAt.y) * 55.0) + 0.45 * exp(-abs(vAt.x) * 70.0)) * edge * edge * 0.5;
      gl_FragColor = vec4(mix(vec3(1.0, 0.72, 0.36), vec3(1.0, 0.95, 0.82), clamp(core + rays, 0.0, 1.0)), (halo + core * front + rays * front * front) * mix(0.6, 1.0, front) * power);
      #include <colorspace_fragment>
    }`));
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.renderOrder = 3;      // over the smoke
  return { mesh, setPower(k: number) { uniforms.power.value = k; mesh.visible = k > 0.01; } };
}
