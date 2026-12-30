// The smoke of the locomotive: many small soft particles. Each is a square that faces the camera, with a ragged round cloud on it.
import {
  Color, DataTexture, DynamicDrawUsage, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, PlaneGeometry, RedFormat, RepeatWrapping, LinearFilter,
  ShaderMaterial, type Vector3
} from 'three';
import { rng } from './noise';

const DAY = { lit: new Color(1.15, 1.15, 1.17), shade: new Color(0.3, 0.33, 0.43) }, NIGHT = { lit: new Color(0.4, 0.45, 0.62), shade: new Color(0.07, 0.08, 0.14) };

/** Cloudy noise that repeats without a seam: four layers, each twice as fine as the one before. */
function clouds(n = 128) {
  const random = rng(7), sum = new Float32Array(n * n), data = new Uint8Array(n * n);
  for (let cells = 4, strength = 0.5; cells <= 32; cells *= 2, strength /= 2) {
    const knots = Array.from({ length: cells * cells }, random), at = (x: number, y: number) => knots[(y % cells) * cells + x % cells];
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      const u = x / n * cells, v = y / n * cells, i = Math.floor(u), j = Math.floor(v), f = (u - i) ** 2 * (3 - 2 * (u - i)), g = (v - j) ** 2 * (3 - 2 * (v - j));
      sum[y * n + x] += strength * ((at(i, j) * (1 - f) + at(i + 1, j) * f) * (1 - g) + (at(i, j + 1) * (1 - f) + at(i + 1, j + 1) * f) * g);
    }
  }
  sum.forEach((s, i) => { data[i] = Math.min(255, s / 0.9375 * 255); });
  const t = new DataTexture(data, n, n, RedFormat);
  t.wrapS = t.wrapT = RepeatWrapping;
  t.minFilter = t.magFilter = LinearFilter;
  t.needsUpdate = true;
  return t;
}

const VERTEX = `
attribute vec4 place;   // middle and radius
attribute vec4 look;    // how thick, angle, age from 0 to 1, a random number
uniform vec3 sun;
varying vec2 vAt, vCloud;
varying vec3 vSun, vLook;
void main() {
  vAt = position.xy * 2.0;
  float c = cos(look.y), s = sin(look.y);
  vCloud = mat2(c, s, -s, c) * vAt * 0.3 + look.w * vec2(7.3, 3.1);
  vLook = look.xzw;
  vSun = normalize((viewMatrix * vec4(sun, 0.0)).xyz);
  vec4 mv = modelViewMatrix * vec4(place.xyz, 1.0);
  mv.xy += vAt * place.w;
  gl_Position = projectionMatrix * mv;
}`;

const FRAGMENT = `
uniform sampler2D clouds;
uniform vec3 lit, shade;
varying vec2 vAt, vCloud;
varying vec3 vSun, vLook;
void main() {
  float r = length(vAt);
  if (r > 1.0) discard;
  float n = texture2D(clouds, vCloud).r;
  // The noise eats into the edge, and more of it as the smoke gets old, so it falls apart instead of shrinking.
  float body = smoothstep(0.0, 0.75, 1.0 - r + (n - 0.5) * 1.5 - vLook.y * 0.35) * (1.0 - r * r);
  float a = body * vLook.x;
  if (a < 0.004) discard;
  vec3 out3 = normalize(vec3(vAt + (n - 0.5) * 0.7, sqrt(1.0 - r * r) + 0.25));
  float light = clamp(dot(out3, vSun) * 0.55 + 0.5 + (n - 0.5) * 0.5, 0.0, 1.0);
  gl_FragColor = vec4(mix(shade, lit, light), a);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class Smoke {
  readonly mesh: Mesh;
  private readonly p: Float32Array;
  private readonly v: Float32Array;
  private readonly age: Float32Array;
  private readonly life: Float32Array;
  private readonly size: Float32Array;
  private readonly thick: Float32Array;
  private readonly seed: Float32Array;
  private readonly place: InstancedBufferAttribute;
  private readonly look: InstancedBufferAttribute;
  private readonly material: ShaderMaterial;
  private next = 0;

  /** `count`: the most particles at one time. `sun`: where the light comes from. */
  constructor(private readonly count: number, sun: Vector3) {
    this.p = new Float32Array(count * 3); this.v = new Float32Array(count * 3);
    this.age = new Float32Array(count).fill(1e9); this.life = new Float32Array(count).fill(1);
    this.size = new Float32Array(count); this.thick = new Float32Array(count);
    this.seed = Float32Array.from({ length: count }, Math.random);
    const square = new PlaneGeometry(1, 1), g = new InstancedBufferGeometry();
    g.index = square.index;
    g.setAttribute('position', square.getAttribute('position'));
    g.setAttribute('place', this.place = new InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(DynamicDrawUsage));
    g.setAttribute('look', this.look = new InstancedBufferAttribute(new Float32Array(count * 4), 4).setUsage(DynamicDrawUsage));
    g.instanceCount = count;
    this.material = new ShaderMaterial({
      vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false,
      uniforms: { clouds: { value: clouds() }, sun: { value: sun.clone().normalize() }, lit: { value: DAY.lit.clone() }, shade: { value: DAY.shade.clone() } }
    });
    this.mesh = new Mesh(g, this.material);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;      // over the water
  }

  /** 0 is day, 1 is night. */
  setNight(k: number) {
    this.material.uniforms.lit.value.lerpColors(DAY.lit, NIGHT.lit, k);
    this.material.uniforms.shade.value.lerpColors(DAY.shade, NIGHT.shade, k);
  }

  emit(at: Vector3, vx: number, vy: number, vz: number, size: number, life: number, thick: number) {
    const i = this.next;
    this.next = (i + 1) % this.count;
    at.toArray(this.p, i * 3);
    this.v.set([vx, vy, vz], i * 3);
    this.age[i] = 0; this.life[i] = life; this.size[i] = size; this.thick[i] = thick;
  }

  update(dt: number) {
    const { p, v, seed } = this, slow = Math.exp(-dt * 1.1), place = this.place.array, look = this.look.array;
    for (let i = 0; i < this.count; i++) {
      const t = (this.age[i] += dt) / this.life[i], o = i * 3, q = i * 4;
      if (t >= 1) { place[q + 3] = 0; look[q] = 0; continue; }
      const turn = seed[i] * 40, swirl = 0.9 * t * dt;      // slows down, rises, drifts with the wind, and curls more as it gets old
      v[o] = v[o] * slow + 0.3 * dt + Math.sin(p[o + 1] * 1.9 + turn) * swirl;
      v[o + 1] = v[o + 1] * slow + 0.6 * dt + Math.sin(p[o] * 1.6 + turn * 1.7) * swirl * 0.5;
      v[o + 2] = v[o + 2] * slow + Math.cos(p[o + 1] * 1.7 + turn * 1.3) * swirl;
      for (let k = 0; k < 3; k++) place[q + k] = p[o + k] += v[o + k] * dt;
      place[q + 3] = this.size[i] * (0.22 + 0.78 * Math.sqrt(t));
      look[q] = this.thick[i] * Math.min(1, t / 0.06) * (1 - t) ** 1.3;
      look[q + 1] = turn + (seed[i] - 0.5) * 1.6 * this.age[i];
      look[q + 2] = t;
      look[q + 3] = seed[i];
    }
    this.place.needsUpdate = this.look.needsUpdate = true;
  }
}
