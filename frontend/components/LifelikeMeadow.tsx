/* eslint-disable */
// Lifelike Meadow � Originkit

"use client"

/**
 * LifelikeMeadow � a photographic summer glade, seen crouched in the grass.
 *
 * The lifelike sibling of FloatingMeadow. Same camera, motion and pointer:
 * the meadow grows in round the camera, then holds there and drifts slowly
 * sideways; grass, flowers and canopies sway in the wind; butterflies hover
 * over the flowers and take off once the meadow has grown (and wherever it
 * is tapped); and the pointer parts the grass, which springs back.
 *
 * What changes is how everything is made and lit: thin folded grass blades
 * with a waxy sheen and backlit glow, seed-head stems, broadleaf sprigs with
 * serrated veined leaves, ridged mossy bark with flared roots, crinkled
 * translucent poppies, oxeye daisies with floret discs, pea-flowered lupines,
 * butterflies with real wing outlines and markings, and a photographic finish:
 * depth of field, filmic tone, bloom, sun rays, lens fringe and grain.
 */

// framer is only available inside the Framer editor; not needed in Next.js.
let addPropertyControls: any = () => {};
let ControlType: any = {};
import { useEffect, useRef, useState, type CSSProperties } from "react"
import * as THREE from "three"

// ?? Reference frame ??????????????????????????????????????????????????????????
const REF_W = 1200
const REF_H = 750
const REF_ASPECT = REF_W / REF_H

// ?? Palettes ?????????????????????????????????????????????????????????????????
type Mood = "day" | "golden" | "mist" | "dusk"
type GrassTone = "summer" | "lush" | "late" | "spring"
type BloomSet = "wild" | "blush" | "sunset" | "snow"
type Quality = "auto" | "low" | "medium" | "high"

interface Sky {
    zen: string; hor: string; nad: string; sun: string; sunI: number; sky: string; gnd: string
    fog: string; haze: number; elev: number; cloudLit: string; cloudShade: string; rays: number; mote: string
}
const SKIES: Record<Mood, Sky> = {
    day: { zen: "#3d78c9", hor: "#cfe1ef", nad: "#dfe8e6", sun: "#fff1d6", sunI: 3.2, sky: "#8fb0d8", gnd: "#5d6b3a", fog: "#c9dbe8", haze: 0.004, elev: 48, cloudLit: "#ffffff", cloudShade: "#aebdcf", rays: 1.0, mote: "#fff3d8" },
    golden: { zen: "#5a78b8", hor: "#f6c98e", nad: "#e8b892", sun: "#ffbf7a", sunI: 3.6, sky: "#93a3d6", gnd: "#8a6a44", fog: "#efc89a", haze: 0.005, elev: 12, cloudLit: "#ffe2c0", cloudShade: "#b48c8c", rays: 1.3, mote: "#ffd9a0" },
    mist: { zen: "#b9c6c8", hor: "#dfe3df", nad: "#d2d8d2", sun: "#fff6ea", sunI: 1.6, sky: "#c9d3d4", gnd: "#7e8a70", fog: "#d8ddd8", haze: 0.03, elev: 26, cloudLit: "#f2f4f2", cloudShade: "#c4cbc8", rays: 0.8, mote: "#ffffff" },
    dusk: { zen: "#27306a", hor: "#e89a8a", nad: "#5c4f86", sun: "#ff9a6a", sunI: 2.6, sky: "#6f75c0", gnd: "#4a3e58", fog: "#c08a96", haze: 0.006, elev: 6, cloudLit: "#f6b0a0", cloudShade: "#6a5a8a", rays: 1.1, mote: "#ffc890" },
}
const GRASS: Record<GrassTone, { a: string; b: string; dry: string; tip: string; leafA: string; leafB: string }> = {
    summer: { a: "#3f5f1a", b: "#62802a", dry: "#b9a868", tip: "#9caa48", leafA: "#2c4f16", leafB: "#56802a" },
    lush: { a: "#2a5a14", b: "#47821f", dry: "#8fa850", tip: "#78a83a", leafA: "#1f4a12", leafB: "#3f7a20" },
    late: { a: "#5c6a24", b: "#7d8432", dry: "#c9b67a", tip: "#bba862", leafA: "#3c5218", leafB: "#6a7a2a" },
    spring: { a: "#4a8020", b: "#72ad30", dry: "#a6c45a", tip: "#a8d050", leafA: "#3a7018", leafB: "#68a82a" },
}
// poppy ?4, lupine ?2, daisy petal, daisy disc
const BLOOMS: Record<BloomSet, string[]> = {
    wild: ["#c81e12", "#d8261b", "#b51a10", "#e0412a", "#4b3fb0", "#7a52c6", "#f4f2ea", "#f2b81c"],
    blush: ["#e8607a", "#f08ea0", "#d94a6a", "#f6b5c2", "#c45a9a", "#e09ac4", "#fbf6f2", "#f0c02a"],
    sunset: ["#e8601c", "#f08a1e", "#d8401a", "#f4a83a", "#e07a3a", "#c84a6a", "#fff4d6", "#f0a020"],
    snow: ["#f6f4ee", "#efe9dc", "#f8f4f8", "#ffffff", "#e8ecf6", "#f2f2f2", "#ffffff", "#f0c83a"],
}
// Fixed materials: the look, not knobs.
const SOIL = "#2a2014", LITTER = "#6b5a34", BARK = "#5b5247", MOSS = "#3d5a1a", STEM = "#3f6a22"

const TIERS = {
    low: { grass: 60000, leaf: 0.6, msaa: 2, dpr: 1, shadow: 1024, budget: 1.4e6 },
    medium: { grass: 120000, leaf: 0.8, msaa: 4, dpr: 1.25, shadow: 2048, budget: 2.4e6 },
    high: { grass: 190000, leaf: 1, msaa: 4, dpr: 1.5, shadow: 2048, budget: 3.2e6 },
}
type Tier = keyof typeof TIERS

// ?? Defaults (one source of truth for the signature and the panel) ???????????
const DEFAULT_PALETTE = { sky: "day" as Mood, grass: "summer" as GrassTone, flowers: "wild" as BloomSet }
const DEFAULT_MEADOW = { grass: 7, flowers: 6, trees: 6, butterflies: 5 }
const DEFAULT_LOOK = { focus: 5, glow: 4, rays: 4, grain: 3, vignette: 3 }
const DEFAULT_SCALE = 100
const DEFAULT_PLACEMENT = { x: 0, y: 0, angle: 0, tilt: 0 }
const DEFAULT_GROW = true
const DEFAULT_POINTER = { brush: 5, spring: 5, swarm: true }
const DEFAULT_WIND = 5
const DEFAULT_ADVANCED = {
    fov: 38, focusAt: 5, sunHeight: 0, sunTurn: 0, exposure: 1, saturation: 1.05, haze: 1,
    shadows: true, quality: "auto" as Quality, pixelRatio: 1.5, seed: 27,
}

export interface LifelikeMeadowProps {
    /** Sky mood, grass and flower colours. */
    palette?: Partial<typeof DEFAULT_PALETTE>
    /** How much of everything: grass, flowers, trees, butterflies. */
    meadow?: Partial<typeof DEFAULT_MEADOW>
    /** Photographic finish: depth of field, bloom, sun rays, grain, vignette. */
    look?: Partial<typeof DEFAULT_LOOK>
    /** How big the scene draws in its frame, %. Below 100 shows more of the glade. */
    scale?: number
    placement?: Partial<typeof DEFAULT_PLACEMENT>
    /** Entrance: the meadow grows in round the camera, then butterflies take off. */
    grow?: boolean
    /** Grass parting under the pointer, and tap-to-release butterflies. */
    pointer?: Partial<typeof DEFAULT_POINTER>
    /** Wind strength and pace, 0�10. */
    wind?: number
    advanced?: Partial<typeof DEFAULT_ADVANCED>
    style?: CSSProperties
}

interface Cfg {
    palette: typeof DEFAULT_PALETTE; meadow: typeof DEFAULT_MEADOW; look: typeof DEFAULT_LOOK; scale: number
    placement: typeof DEFAULT_PLACEMENT; grow: boolean; pointer: typeof DEFAULT_POINTER
    wind: number; advanced: typeof DEFAULT_ADVANCED
}

// ?? Small maths ??????????????????????????????????????????????????????????????
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x)
const smooth = (a: number, b: number, x: number) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t) }
function rng(seed: number) {
    let a = seed >>> 0
    return () => {
        a = (a + 0x6d2b79f5) >>> 0
        let t = a
        t = Math.imul(t ^ (t >>> 15), t | 1)
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
}
function hash2(x: number, y: number) {
    let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263)
    h = Math.imul(h ^ (h >>> 13), 1274126177)
    return ((h ^ (h >>> 16)) >>> 0) / 4294967296
}
function vnoise(x: number, y: number) {
    const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy
    const u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy)
    const a = hash2(ix, iy), b = hash2(ix + 1, iy), c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1)
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v
}
const fbm = (x: number, y: number) => vnoise(x, y) * 0.5 + vnoise(x * 2.03 + 17, y * 2.03 - 9) * 0.25 + vnoise(x * 4.1 - 31, y * 4.1 + 5) * 0.15 + vnoise(x * 8.3 + 7, y * 8.3 - 3) * 0.1
const col = (hex: string) => new THREE.Color(hex)

// ?? GLSL ?????????????????????????????????????????????????????????????????????
const NOISE = /* glsl */ `
float hash12(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
float vnoise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), f.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), f.x), f.y); }
`
// Shared by every lit material. Shading runs in the meadow's own space (uRootInv
// undoes Placement's tilt), so the baked sun shadow stays put when it turns.
const COMMON = /* glsl */ `
uniform vec3 uSunDir; uniform vec3 uSunCol; uniform vec3 uSkyAmb; uniform vec3 uGndAmb;
uniform vec3 uFogCol; uniform float uFogDen; uniform vec3 uCam;
uniform sampler2D uShadow; uniform mat4 uShadowM; uniform float uShadowTx; uniform float uShadowOn; uniform float uPass;
float shadowAt(vec3 p, float bias){
  if (uShadowOn < 0.5 || uPass > 0.5) return 1.0;
  vec3 c = (uShadowM * vec4(p, 1.0)).xyz * 0.5 + 0.5;
  if (c.x < 0.0 || c.x > 1.0 || c.y < 0.0 || c.y > 1.0 || c.z > 1.0) return 1.0;
  // 2?2 taps half a texel apart: soft enough at this map size, half the cost of 3?3.
  float s = step(c.z - bias, texture2D(uShadow, c.xy + vec2(-0.5, -0.5) * uShadowTx).r) + step(c.z - bias, texture2D(uShadow, c.xy + vec2(0.5, -0.5) * uShadowTx).r)
          + step(c.z - bias, texture2D(uShadow, c.xy + vec2(-0.5, 0.5) * uShadowTx).r) + step(c.z - bias, texture2D(uShadow, c.xy + vec2(0.5, 0.5) * uShadowTx).r);
  return s * 0.25;
}
vec3 fogIt(vec3 c, vec3 p){
  float f = 1.0 - exp(-length(p - uCam) * uFogDen);
  return mix(c, uFogCol, clamp(f, 0.0, 1.0));
}
vec3 ambient(vec3 n){ return mix(uGndAmb, uSkyAmb, n.y * 0.5 + 0.5); }
// GGX specular (already multiplied through by n�l's cosine in the caller).
float ggx(vec3 n, vec3 v, vec3 l, float rough){
  vec3 h = normalize(v + l);
  float a = rough * rough, a2 = a * a;
  float nh = max(dot(n, h), 0.0), nl = max(dot(n, l), 0.0), nv = max(dot(n, v), 1e-3);
  float d = nh * nh * (a2 - 1.0) + 1.0;
  float k = a * 0.5;
  float G = nl / (nl * (1.0 - k) + k) * nv / (nv * (1.0 - k) + k);
  float F = 0.04 + 0.96 * pow(1.0 - max(dot(h, v), 0.0), 5.0);
  return a2 / (3.14159 * d * d) * G * F / (4.0 * nv);
}
`
const VCOMMON = /* glsl */ `
uniform mat4 uRootInv; uniform float uWT; uniform float uWind; uniform vec2 uWindDir; uniform float uGrow; uniform vec3 uGlade; uniform vec3 uHome;
float growAt(vec3 lp){ return clamp((uGrow * 40.0 - length(lp.xz - uHome.xz)) / 5.0, 0.0, 1.0); }
uniform sampler2D uSim; uniform vec4 uSimRect;
float gustAt(vec2 p){
  float ph = dot(p, uWindDir) * 0.32 - uWT * 1.55;
  return 0.55 + 0.45 * sin(ph) * sin(ph * 0.41 + 1.3 + p.x * 0.05 - p.y * 0.03);
}
// Pointer push from the spring sim: a 2D lean (x, z) per blade root.
vec2 touchAt(vec2 xz){
  vec2 uv = (xz - uSimRect.xy) / uSimRect.zw;
  if (uv.x <= 0.0 || uv.y <= 0.0 || uv.x >= 1.0 || uv.y >= 1.0) return vec2(0.0);
  return textureLod(uSim, uv, 0.0).xy;
}
// A blade leaning by D bends along a quadratic arc that keeps its height to length.
void stalk(vec2 D, float H, float t, out vec3 P, out vec3 T){
  float a = length(D);
  vec2 dd = a > 1e-4 ? D / a : vec2(0.0, 1.0);
  float tilt = min(a * 1.12, 2.6);
  vec3 tip = vec3(dd.x * sin(tilt), cos(tilt), dd.y * sin(tilt)) * H;
  vec3 p1 = vec3(dd.x * sin(tilt * 0.45), cos(tilt * 0.45), dd.y * sin(tilt * 0.45)) * H * 0.5;
  P = 2.0 * t * (1.0 - t) * p1 + t * t * tip;
  T = normalize(2.0 * (1.0 - t) * p1 + 2.0 * t * (tip - p1) + vec3(0.0, 1e-4, 0.0));
}
`

// Grass: thin blades with a V-folded cross-section, a waxy sheen, a strong
// backlit glow, paler bases and some dead straw blades among the green.
const GRASS_VS = /* glsl */ `
${VCOMMON}
attribute vec4 aP; attribute vec4 aG;
varying vec3 vLp; varying vec3 vN; varying vec3 vSide; varying float vT; varying float vR; varying float vX;
void main(){
  mat4 M = uRootInv * modelMatrix;
  vec3 lb = (M * vec4(aP.xyz, 1.0)).xyz;
  float g = growAt(lb);
  float h = aG.x * g, t = position.y;
  float tw = (aG.w - 0.5) * 0.9 * t;   // a little twist along the blade
  float c = cos(aP.w + tw), s = sin(aP.w + tw);
  vec3 side = vec3(c, 0.0, -s), fwd = vec3(s, 0.0, c);
  float w = uWind * (gustAt(lb.xz) + sin(uWT * 4.7 + aG.w * 40.0 + lb.z * 0.7) * 0.12);
  vec2 D = fwd.xz * aG.z + uWindDir * w + touchAt(lb.xz);
  vec3 P, T; stalk(D, h, t, P, T);
  vec3 lp = lb + side * position.x * aG.y * g + P;
  vN = normalize(cross(side, T)); vSide = side;
  vLp = lp; vT = t; vR = aG.w; vX = position.x * 2.0;
  vec4 wp = inverse(uRootInv) * vec4(lp, 1.0);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`
const GRASS_FS = /* glsl */ `
${COMMON}
uniform vec3 uGa; uniform vec3 uGb; uniform vec3 uGdry; uniform vec3 uGtip;
varying vec3 vLp; varying vec3 vN; varying vec3 vSide; varying float vT; varying float vR; varying float vX;
void main(){
  // MSAA can evaluate varyings just outside the blade: keep pow() bases in range.
  float t = clamp(vT, 0.0, 1.0), x = clamp(vX, -1.0, 1.0);
  vec3 V = normalize(uCam - vLp);
  vec3 n = normalize(vN); float face = dot(n, V) < 0.0 ? -1.0 : 1.0; n *= face;
  n = normalize(n + vSide * x * 0.55 * face);
  float r1 = fract(vR * 7.31), r2 = fract(vR * 3.17), r3 = fract(vR * 13.7);
  float dead = step(0.9, r2);
  vec3 base = mix(uGa, uGb, r1);
  base = mix(base, uGdry, dead * 0.9 + smoothstep(0.55, 0.9, r2) * 0.22);
  vec3 c = mix(base, uGtip, smoothstep(0.55, 1.0, t) * (0.2 + 0.5 * r3) * (1.0 - dead));
  c *= 0.93 + 0.08 * sin(x * 9.0);                                  // parallel veins
  c = mix(c * vec3(1.08, 1.04, 0.72), c, smoothstep(0.0, 0.22, t)); // paler, yellower base
  float sh = shadowAt(vLp, 0.002);
  float nl = max(dot(n, uSunDir), 0.0);
  float wrap = clamp(dot(n, uSunDir) * 0.4 + 0.6, 0.0, 1.0) * 0.3;
  float back = pow(max(dot(-V, uSunDir), 0.0), 3.0);
  vec3 trans = c * vec3(1.1, 1.2, 0.5) * back * (0.5 + 0.5 * t);
  float spec = ggx(n, V, uSunDir, 0.4) * nl;
  float ao = mix(0.05, 1.0, pow(smoothstep(0.0, 0.95, t), 0.85));
  vec3 lit = ((c * (nl * 0.7 + wrap) + trans) * sh + spec * sh * 0.45) * uSunCol + c * ambient(n) * 0.85;
  gl_FragColor = vec4(fogIt(lit * ao, vLp), 1.0);
}`

const TERRAIN_VS = /* glsl */ `
${VCOMMON}
attribute float aKind; attribute float aDep;
varying vec3 vLp; varying vec3 vN; varying float vK; varying float vD;
void main(){
  mat4 M = uRootInv * modelMatrix;
  vLp = (M * vec4(position, 1.0)).xyz; vN = normalize(mat3(M) * normal); vK = aKind; vD = aDep;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
}`
// Ground under the sward: dark soil, dead-grass litter and moss.
const TERRAIN_FS = /* glsl */ `
${COMMON}
${NOISE}
uniform vec3 uSoil; uniform vec3 uLitter; uniform vec3 uMoss;
varying vec3 vLp; varying vec3 vN; varying float vK; varying float vD;
void main(){
  vec3 n = normalize(vN);
  float n1 = vnoise(vLp.xz * 2.7), n2 = vnoise(vLp.xz * 11.0 + 3.0), n3 = vnoise(vLp.xz * 0.6 - 7.0);
  vec3 c = mix(uSoil, uLitter, smoothstep(0.35, 0.8, n1 * 0.6 + n2 * 0.4) * 0.7);
  c = mix(c, uMoss, smoothstep(0.55, 0.8, n3) * 0.6);
  c = mix(c, uMoss * 0.7, vK * 0.55);   // the field beyond: moss and short turf
  float sh = shadowAt(vLp, 0.003);
  vec3 lit = c * (uSunCol * max(dot(n, uSunDir), 0.0) * sh + ambient(n)) * 0.55;
  gl_FragColor = vec4(fogIt(lit, vLp), 1.0);
}`

const TRUNK_VS = /* glsl */ `
${VCOMMON}
attribute float aDep;
varying vec3 vLp; varying vec3 vN; varying vec2 vUv; varying float vD;
void main(){
  mat4 M = uRootInv * modelMatrix;
  vLp = (M * vec4(position, 1.0)).xyz; vN = normalize(mat3(M) * normal); vUv = uv; vD = aDep;
  gl_Position = projectionMatrix * viewMatrix * modelMatrix * vec4(position, 1.0);
}`
// Bark: vertical ridges and plates (bump from finite differences), lichen and
// moss on the shaded, lower side, dark root contact.
const TRUNK_FS = /* glsl */ `
${COMMON}
${NOISE}
uniform vec3 uBark; uniform vec3 uMoss;
varying vec3 vLp; varying vec3 vN; varying vec2 vUv; varying float vD;
float barkH(vec2 q){
  float w = vnoise(vec2(q.x * 26.0, q.y * 2.4));
  float ridge = 1.0 - abs(w * 2.0 - 1.0);
  float plates = vnoise(vec2(q.x * 11.0 + 3.0, q.y * 5.5));
  return ridge * 0.7 + plates * 0.3;
}
void main(){
  vec2 q = vUv;
  float e = 0.004;
  float h = barkH(q), hx = barkH(q + vec2(e, 0.0)), hy = barkH(q + vec2(0.0, e));
  vec3 n0 = normalize(vN);
  vec3 ta = normalize(cross(vec3(0.0, 1.0, 0.0), n0) + vec3(1e-4, 0.0, 0.0)), tb = cross(n0, ta);
  vec3 n = normalize(n0 - (ta * (hx - h) + tb * (hy - h)) / e * 0.01);
  vec3 c = uBark * mix(0.35, 1.15, h);
  float moss = smoothstep(0.5, 0.85, vnoise(q * vec2(7.0, 2.5)) * 0.7 + (1.0 - vD) * 0.35 + max(-dot(n0, uSunDir), 0.0) * 0.2);
  c = mix(c, uMoss, moss * 0.75 * smoothstep(0.3, 0.8, h));
  c = mix(c, vec3(0.5, 0.53, 0.45), smoothstep(0.72, 0.82, vnoise(q * vec2(34.0, 14.0))) * 0.45);
  vec3 V = normalize(uCam - vLp);
  float sh = shadowAt(vLp, 0.004);
  float nl = max(dot(n, uSunDir), 0.0);
  vec3 lit = c * (uSunCol * nl * sh * 0.9 + ambient(n) * 0.85) + uSunCol * ggx(n, V, uSunDir, 0.75) * nl * sh * 0.12;
  lit *= mix(0.45, 1.0, smoothstep(0.0, 0.12, vD));
  gl_FragColor = vec4(fogIt(lit, vLp), 1.0);
}`

// Leaf cards: broadleaf sprigs (canopies and bushes) and fern fronds.
const LEAF_VS = /* glsl */ `
${VCOMMON}
uniform float uTime;
attribute vec4 aC; attribute vec4 aO; attribute vec4 aK; attribute vec4 aM;
varying vec3 vLp; varying vec3 vN; varying vec3 vSN; varying vec3 vX3; varying vec3 vY3; varying vec2 vQ; varying float vAo; varying float vTone; varying float vShape;
void main(){
  mat4 M = uRootInv * modelMatrix;
  // Crowns leaf out together early in the grow-in; a wave reaching the far woodland last read as bare winter trees.
  float g = smoothstep(0.0, 0.6, uGrow);
  vec3 Y = normalize(aO.xyz);
  vec3 sn = aC.xyz - aK.xyz; sn = length(sn) > 1e-4 ? normalize(sn) : vec3(0.0, 1.0, 0.0);
  vec3 X = cross(Y, sn); X = length(X) > 1e-3 ? normalize(X) : normalize(cross(Y, vec3(0.31, 0.2, 0.93)));
  float cr = cos(aO.w), sr = sin(aO.w);
  vec3 Z = cross(X, Y);
  X = X * cr + Z * sr; Z = cross(X, Y);
  vec3 p = mix(aK.xyz, aC.xyz, g) + (X * position.x + Y * position.y) * aC.w * g;
  float ph = aM.z, sw = aM.w * uWind;
  p += vec3(sin(uWT * 0.9 + ph), 0.0, cos(uWT * 0.73 + ph * 1.3)) * 0.05 * sw;
  p += Z * sin(uWT * 2.6 + ph * 7.0 + aC.x * 2.0) * 0.04 * position.y * sw;
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vLp = (uRootInv * wp).xyz; vN = normalize(mat3(M) * Z); vSN = normalize(mat3(M) * sn);
  vX3 = normalize(mat3(M) * X); vY3 = normalize(mat3(M) * Y);
  vQ = position.xy; vAo = clamp(length(aC.xyz - aK.xyz) / max(aK.w, 1e-3), 0.0, 1.0); vTone = aM.y; vShape = aM.x;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`
const LEAF_FS = /* glsl */ `
${COMMON}
${NOISE}
uniform vec3 uLeafA; uniform vec3 uLeafB;
varying vec3 vLp; varying vec3 vN; varying vec3 vSN; varying vec3 vX3; varying vec3 vY3; varying vec2 vQ; varying float vAo; varying float vTone; varying float vShape;
// One leaf in its own frame: x along the blade from the petiole, y across.
float leaf(vec2 p, float L, float W, out vec2 lu){
  float u = clamp(p.x / L, 0.0, 1.0);
  float w = W * pow(max(sin(3.14159 * (u * 0.94 + 0.03)), 0.0), 0.7) * (1.0 - 0.3 * u);
  w *= 1.0 + 0.08 * abs(sin(u * 46.0));             // serrated margin
  lu = vec2(u, p.y / max(w, 1e-4));
  return max(abs(p.y) - w, max(-p.x, p.x - L));
}
// A sprig: a short twig with six alternate leaves and a terminal one.
float sprig(vec2 q, out float id, out vec2 lu){
  float d = max(abs(q.x) - 0.006, max(-q.y, q.y - 0.74)); id = 0.0; lu = vec2(0.0, 0.0);
  float k0 = floor((q.y - 0.08) / 0.11);
  for (int i = 0; i < 3; i++){
    float k = k0 - float(i);
    if (k < 0.0 || k > 5.0) continue;
    float sd = mod(k, 2.0) < 0.5 ? -1.0 : 1.0;
    vec2 o = vec2(0.0, 0.08 + k * 0.11);
    vec2 dir = vec2(sd * 0.68, 0.73);
    vec2 r = q - o;
    vec2 lp = vec2(dot(r, dir), dot(r, vec2(-dir.y, dir.x)));
    vec2 l2; float e = leaf(lp, 0.34 - k * 0.012, 0.1, l2);
    if (e < d){ d = e; id = k + 1.0; lu = l2; }
  }
  vec2 l2; float e = leaf(vec2(q.y - 0.7, q.x), 0.27, 0.085, l2);
  if (e < d){ d = e; id = 8.0; lu = l2; }
  return d;
}
float fern(vec2 q, out float id, out vec2 lu){
  float y = clamp(q.y, 0.0, 1.0), x = abs(q.x);
  float w = 0.34 * pow(max(sin(3.14159 * y), 0.0), 0.7) * (1.0 - 0.35 * y);
  float u = y * 19.0 - x * 5.0;
  float d = max(x - w, (abs(fract(u) - 0.5) - 0.3) * 0.05);
  d = min(d, max(x - 0.01, q.y - 0.97));
  id = floor(u) + (q.x > 0.0 ? 40.0 : 0.0);
  lu = vec2(x / max(w, 1e-3), (fract(u) - 0.5) * 2.0);
  return d;
}
void main(){
  if (vShape > 1.5){
    // Woodland behind the glade (always out of focus): a cheap three-leaf cluster, plain light.
    float d = min(min(length((vQ - vec2(0.0, 0.62)) * vec2(2.6, 2.0)), length((vQ - vec2(-0.2, 0.36)) * vec2(2.8, 2.3))), length((vQ - vec2(0.2, 0.3)) * vec2(2.8, 2.3))) - 0.5;
    float a = clamp(0.5 - d / max(fwidth(d), 1e-4), 0.0, 1.0);
#ifdef SHADOW_PASS
    if (a < 0.5) discard;
#endif
    vec3 n = normalize(mix(normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0), normalize(vSN), 0.55));
    vec3 base = mix(uLeafA, uLeafB, clamp(vTone, 0.0, 1.0)) * (0.85 + 0.3 * fract(vQ.x * 3.7 + vTone * 9.1));
    float back = pow(max(dot(normalize(vLp - uCam), uSunDir), 0.0), 2.5);
    vec3 lit = (base * max(dot(n, uSunDir), 0.0) * 0.85 + base * vec3(1.05, 1.25, 0.45) * back) * uSunCol + base * ambient(n) * 0.8;
    gl_FragColor = vec4(fogIt(lit * mix(0.25, 1.0, smoothstep(0.15, 1.0, vAo)), vLp), a);
    return;
  }
  float id; vec2 lu;
  float d = vShape < 0.5 ? sprig(vQ, id, lu) : fern(vQ, id, lu);
  float a = clamp(0.5 - d / max(fwidth(d), 1e-4), 0.0, 1.0);
  // No discard in the colour pass: alpha-to-coverage drops the empty card,
  // and keeping discard out lets the GPU reject hidden leaves before shading.
#ifdef SHADOW_PASS
  if (a < 0.5) discard;
#endif
  vec3 V = normalize(uCam - vLp);
  bool front = gl_FrontFacing;
  vec3 cn = normalize(vN); if (!front) cn = -cn;
  float h1 = hash12(vec2(id, vTone * 91.0)), h2 = hash12(vec2(id * 3.1, vTone * 17.0));
  // Each leaf tilts its own way; the canopy still rounds off as a whole.
  vec3 n = normalize(mix(cn, normalize(vSN), 0.3) + (vX3 * (h1 - 0.5) + vY3 * (h2 - 0.5)) * 0.7 + vX3 * sign(lu.y) * 0.18);
  float tone = 0.82 + 0.3 * h1;
  vec3 base = mix(uLeafA, uLeafB, clamp(vTone + (h2 - 0.5) * 0.35, 0.0, 1.0)) * tone;
  base = mix(base, base * vec3(1.35, 1.15, 0.45), smoothstep(0.93, 1.0, h2) * 0.6);  // the odd yellowing leaf
  float vein = vShape < 0.5 && id > 0.5 ? max(1.0 - smoothstep(0.0, 0.07, abs(lu.y)), 1.0 - smoothstep(0.0, 0.07, abs(fract(lu.x * 7.0 - abs(lu.y) * 1.6) - 0.5) * 2.0)) * smoothstep(0.95, 0.6, abs(lu.y)) : 0.0;
  if (!front) base = base * vec3(1.25, 1.3, 1.05) + 0.02;   // pale undersides
  base *= 1.0 + vein * (front ? -0.12 : 0.18);
  float sh = shadowAt(vLp, 0.006);
  float nl = max(dot(n, uSunDir), 0.0);
  float back = pow(max(dot(-V, uSunDir), 0.0), 2.5);
  vec3 trans = base * vec3(1.05, 1.25, 0.45) * back * (1.0 - vein * 0.45) * 1.1;
  float spec = ggx(n, V, uSunDir, front ? 0.38 : 0.6) * nl;
  float ao = mix(0.22, 1.0, smoothstep(0.15, 1.0, vAo));
  vec3 lit = ((base * nl * 0.85 + trans) * sh + spec * sh * 0.5) * uSunCol + base * ambient(n) * 0.8;
  gl_FragColor = vec4(fogIt(lit * ao, vLp), a);
}`

const FLOWER_VS = /* glsl */ `
${VCOMMON}
uniform vec3 uFl[8];
attribute vec4 aP; attribute vec4 aF; attribute float aT; attribute float aHead; attribute float aPart;
varying vec3 vLp; varying vec3 vN; varying vec2 vUv; varying float vPart; varying vec3 vCol; varying float vSeed;
void main(){
  mat4 M = uRootInv * modelMatrix;
  vec3 lb = (M * vec4(aP.xyz, 1.0)).xyz;
  float g = growAt(lb);
  float H = aF.x * g, hs = aF.y * g;
  float c = cos(aP.w), s = sin(aP.w);
  mat3 R = mat3(c, 0.0, -s, 0.0, 1.0, 0.0, s, 0.0, c);
  float w = uWind * (gustAt(lb.xz) * 0.7 + sin(uWT * 3.1 + aF.w * 30.0) * 0.06);
  vec2 tc = touchAt(lb.xz) * 0.8;
  vec3 bend = vec3(uWindDir.x * w + tc.x, 0.0, uWindDir.y * w + tc.y) + R * vec3(0.0, 0.0, (aF.w - 0.5) * 0.35);
  float bl = min(length(bend), 1.2);
  vec3 stem = lb + vec3(0.0, H * aT * (1.0 - 0.3 * bl * aT), 0.0) + bend * H * aT * aT;
  // Heads nod a little with the bend of the stem.
  vec3 nod = vec3(bend.x, 0.0, bend.z) * 0.35;
  vec3 loc = aHead < 0.5 ? vec3(position.x * 0.0045, 0.0, position.z * 0.0045) * g : R * position * hs;
  if (aHead > 0.5) loc += nod * loc.y;
  vec3 lp = stem + (aHead < 0.5 ? R * loc : loc);
  vLp = lp; vN = normalize(R * normal); vUv = uv; vPart = aPart; vSeed = aF.w;
  vCol = uFl[int(aF.z + 0.5)];
  gl_Position = projectionMatrix * viewMatrix * (inverse(uRootInv) * vec4(lp, 1.0));
}`
const FLOWER_FS = /* glsl */ `
${COMMON}
${NOISE}
uniform vec3 uFl[8]; uniform vec3 uStem;
varying vec3 vLp; varying vec3 vN; varying vec2 vUv; varying float vPart; varying vec3 vCol; varying float vSeed;
float aa(float d){ return clamp(0.5 - d / max(fwidth(d), 1e-4), 0.0, 1.0); }
void main(){
  vec3 c = uStem; float a = 1.0, tr = 0.3, rough = 0.6;
  vec3 nAdd = vec3(0.0);
  if (vPart < 0.5){
    c = uStem * (0.85 + 0.25 * abs(vUv.x * 2.0 - 1.0));
  } else if (vPart < 1.5){
    // Poppy petal: crinkled tissue, fine radial veins, dark basal blotch, glows backlit.
    float r = vUv.y, x = vUv.x;
    float shape = length(vec2(x * 0.92, (r - 0.48) * 1.95));
    a = aa(shape - 1.0);
    float cr = vnoise(vec2(x * 6.0 + vSeed * 40.0, r * 11.0)) * 0.6 + vnoise(vec2(x * 15.0, r * 25.0)) * 0.4;
    c = vCol * (0.78 + 0.32 * cr) * (0.9 + 0.1 * sin(atan(x, r + 0.25) * 46.0));
    float blotch = 1.0 - smoothstep(0.1, 0.2, r + abs(x) * 0.07);
    c = mix(c, vec3(0.025, 0.012, 0.02), blotch * step(0.3, vSeed));
    nAdd = vec3(cr - 0.5) * 0.6; tr = 1.4; rough = 0.55;
  } else if (vPart < 2.5){
    // Oxeye daisy: ~22 notched white rays round a domed floret disc.
    float r = length(vUv), an = atan(vUv.y, vUv.x);
    float f = (an + 3.14159) / 6.28318 * 22.0, pi = floor(f), fr = fract(f) - 0.5;
    float h = hash12(vec2(pi, vSeed * 50.0));
    float len = 0.8 + 0.17 * h;
    float halfW = 0.36 * smoothstep(0.24, 0.36, r);
    float dPet = max((abs(fr) - halfW) * r * 0.29, r - len + 0.05 * (1.0 - smoothstep(0.0, 0.12, abs(fr))));
    float disc = r - 0.3;
    a = aa(min(dPet, disc));
    if (disc < 0.0){
      float fl = sin(r * 70.0) * sin(an * r * 70.0);
      c = uFl[7] * (0.7 + 0.25 * fl) * mix(1.1, 0.75, r / 0.3);
      c = mix(c, c * vec3(0.7, 0.8, 0.4), 1.0 - smoothstep(0.0, 0.08, r));
      nAdd = vec3(vUv.x, 0.0, vUv.y) * 1.6; tr = 0.2; rough = 0.8;
    } else {
      c = uFl[6] * (0.9 + 0.08 * sin(fr * 18.0)) * mix(0.82, 1.0, smoothstep(0.3, 0.45, r));
      tr = 0.9; rough = 0.5;
    }
  } else if (vPart < 3.5){
    // Lupine pea flower: pale-tipped banner above, deep keel and wings below.
    vec2 q = vUv;
    float banner = length((q - vec2(0.0, 0.3)) * vec2(1.0, 1.25)) - 0.62;
    float keel = length((q - vec2(0.0, -0.35)) * vec2(1.6, 1.0)) - 0.55;
    a = aa(min(banner, keel));
    c = banner < keel ? mix(vCol, vec3(0.95, 0.93, 1.0), smoothstep(0.1, 0.55, q.y) * 0.35) : vCol * 0.7;
    c *= 0.85 + 0.2 * vnoise(q * 6.0 + vSeed * 20.0);
    tr = 0.8; rough = 0.45;
  } else if (vPart < 4.5){
    // Poppy centre: a green seed pod capped by a rayed stigma disc, ringed by dark stamens.
    float r = length(vUv), an = atan(vUv.y, vUv.x);
    a = aa(r - 0.98);
    float rays = 1.0 - smoothstep(0.05, 0.16, abs(fract(an / 6.28318 * 9.0) - 0.5));
    c = r < 0.42 ? mix(vec3(0.28, 0.36, 0.14), vec3(0.06, 0.05, 0.08), rays * smoothstep(0.08, 0.3, r)) : vec3(0.03, 0.025, 0.03) + vec3(0.12, 0.1, 0.12) * hash12(floor(vUv * 18.0));
    tr = 0.1; rough = 0.6;
  } else {
    // Grass seed head: spikelets alternating up a fine rachis, straw to purple-brown.
    vec2 q = vUv;
    float k = floor(q.y * 9.0), fy = fract(q.y * 9.0) - 0.5;
    float sd = mod(k, 2.0) < 0.5 ? -1.0 : 1.0;
    float spk = length(vec2((q.x - sd * 0.16 * (1.0 - q.y * 0.6)) * 3.4, fy * 1.3)) - 0.45;
    a = aa(min(spk * 0.08, abs(q.x) - 0.02)) * smoothstep(0.0, 0.12, q.y) * (1.0 - smoothstep(0.9, 1.0, q.y));
    c = mix(vec3(0.36, 0.36, 0.17), vec3(0.3, 0.21, 0.17), hash12(vec2(k, vSeed * 40.0)));
    tr = 0.9; rough = 0.7;
  }
  if (a < 0.02) discard;
  vec3 V = normalize(uCam - vLp);
  vec3 n = normalize(vN); if (!gl_FrontFacing) n = -n;
  n = normalize(n + nAdd * 0.35);
  float sh = shadowAt(vLp, 0.003);
  float nl = max(dot(n, uSunDir), 0.0);
  float back = pow(max(dot(-V, uSunDir), 0.0), 2.5) * tr;
  vec3 lit = ((c * (nl * 0.8 + 0.12) + c * vec3(1.1, 1.0, 0.85) * back) * sh + ggx(n, V, uSunDir, rough) * nl * sh * 0.4) * uSunCol + c * ambient(n) * 0.8;
  gl_FragColor = vec4(fogIt(lit, vLp), a);
}`

const SKY_VS = /* glsl */ `
varying vec3 vDir;
void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`
const SKY_FS = /* glsl */ `
uniform vec3 uZen; uniform vec3 uHor; uniform vec3 uNad; uniform vec3 uSunCol; uniform vec3 uSunDir;
varying vec3 vDir;
void main(){
  vec3 d = normalize(vDir);
  float y = max(d.y, 0.0);
  vec3 c = mix(uHor, uZen, pow(y, 0.45));
  c = mix(c, uNad, 1.0 - smoothstep(-0.3, 0.0, d.y));
  c = mix(c, uHor * 1.04, exp(-y * 14.0) * 0.5);                // horizon haze
  float s = max(dot(d, uSunDir), 0.0);
  c += uSunCol * (pow(s, 8.0) * 0.05 + pow(s, 80.0) * 0.25 + pow(s, 2000.0) * 6.0);
  gl_FragColor = vec4(c * 1.25, 0.0);
}`
const CLOUD_VS = /* glsl */ `
attribute vec4 aC; attribute float aR;
varying vec2 vUv; varying vec3 vWp; varying float vR;
void main(){
  vec4 mv = modelViewMatrix * vec4(aC.xyz, 1.0);
  mv.xy += position.xy * aC.w;
  vUv = position.xy + 0.5; vR = aR; vWp = (modelMatrix * vec4(aC.xyz, 1.0)).xyz;
  gl_Position = projectionMatrix * mv;
}`
const CLOUD_FS = /* glsl */ `
uniform sampler2D uTex; uniform vec3 uLit; uniform vec3 uShade; uniform vec3 uHor; uniform vec3 uSunDir; uniform vec3 uSunCol; uniform vec3 uCamW;
varying vec2 vUv; varying vec3 vWp; varying float vR;
void main(){
  vec4 t = texture2D(uTex, vUv);
  vec3 V = normalize(vWp - uCamW);
  float silver = pow(max(dot(V, uSunDir), 0.0), 8.0);
  vec3 c = mix(uShade, uLit, clamp(t.r * 0.95 + vR * 0.1, 0.0, 1.0)) + uSunCol * silver * 0.15 * (1.0 - t.r);
  c = mix(c, uHor, 0.15) * 1.25;
  gl_FragColor = vec4(c, t.a * 0.95);
}`
// Dust in the sunbeams: specks that only show where they scatter the sun forward.
const MOTE_VS = /* glsl */ `
uniform float uTime; uniform float uPx; uniform vec3 uSunDir;
attribute vec4 aB;
varying float vA;
void main(){
  float r = aB.w;
  vec3 p = aB.xyz + vec3(sin(uTime * 0.21 + r * 6.0) * 0.6, sin(uTime * 0.3 + r * 9.0) * 0.35, cos(uTime * 0.18 + r * 4.0) * 0.6);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  vec3 wp = (modelMatrix * vec4(p, 1.0)).xyz;
  float fwd = pow(max(dot(normalize(wp - cameraPosition), uSunDir), 0.0), 5.0);
  vA = (0.08 + 1.6 * fwd) * (0.6 + 0.4 * sin(uTime * (1.1 + r) + r * 20.0));
  gl_PointSize = max(uPx * (0.004 + 0.004 * r) / max(-mv.z, 0.1), 1.5);
  gl_Position = projectionMatrix * mv;
}`
const MOTE_FS = /* glsl */ `
uniform vec3 uMote;
varying float vA;
void main(){ float d = length(gl_PointCoord - 0.5); float a = 1.0 - smoothstep(0.0, 0.5, d); gl_FragColor = vec4(uMote * a * a * vA, 0.0); }`
// Butterflies: per side one wing card (forewing + hindwing outlines), plus a
// body card with antennae. Species markings are drawn per pixel.
const FLY_VS = /* glsl */ `
uniform float uTime; uniform mat4 uRootInv;
attribute float aSide; attribute vec2 aUv; attribute float aPart; attribute vec4 aPos; attribute vec4 aDir; attribute vec2 aKind;
varying vec3 vLp; varying vec3 vN; varying vec2 vUv; varying float vPart; varying vec2 vKind;
void main(){
  // Flap with spells of gliding, wings held in a shallow V.
  float glide = smoothstep(-0.2, 0.4, sin(uTime * 0.8 + aDir.w * 17.0));
  float f = 0.25 + (0.15 + 0.85 * glide) * (0.5 + 0.5 * sin(uTime * aDir.z + aDir.w * 6.2832)) * 1.1;
  float th = aSide * f, c = cos(th), s = sin(th);
  vec3 p = vec3(position.x * c - position.y * s, position.x * s + position.y * c, position.z);
  vec3 n = vec3(normal.x * c - normal.y * s, normal.x * s + normal.y * c, normal.z);
  float cp = cos(aDir.y), sp = sin(aDir.y), cy = cos(aDir.x), sy = sin(aDir.x);
  mat3 P = mat3(1.0, 0.0, 0.0, 0.0, cp, sp, 0.0, -sp, cp);
  mat3 Yw = mat3(cy, 0.0, -sy, 0.0, 1.0, 0.0, sy, 0.0, cy);
  vec3 lp = aPos.xyz + Yw * (P * p) * aPos.w;
  vec4 wp = modelMatrix * vec4(lp, 1.0);
  vLp = (uRootInv * wp).xyz; vN = Yw * (P * n); vUv = aUv; vPart = aPart; vKind = aKind;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`
const FLY_FS = /* glsl */ `
${COMMON}
${NOISE}
varying vec3 vLp; varying vec3 vN; varying vec2 vUv; varying float vPart; varying vec2 vKind;
float sdQuad(vec2 p, vec2 a, vec2 b, vec2 c, vec2 d){
  vec2 v[4]; v[0] = a; v[1] = b; v[2] = c; v[3] = d;
  float dd = dot(p - v[0], p - v[0]), s = 1.0;
  for (int i = 0; i < 4; i++){
    int j = i == 0 ? 3 : i - 1;
    vec2 e = v[j] - v[i], w = p - v[i];
    vec2 q = w - e * clamp(dot(w, e) / dot(e, e), 0.0, 1.0);
    dd = min(dd, dot(q, q));
    bvec3 k = bvec3(p.y >= v[i].y, p.y < v[j].y, e.x * w.y > e.y * w.x);
    if (all(k) || all(not(k))) s = -s;
  }
  return s * sqrt(dd);
}
float aa(float d){ return clamp(0.5 - d / max(fwidth(d), 1e-4), 0.0, 1.0); }
void main(){
  vec3 c; float a; float tr = 0.6, rough = 0.55;
  vec2 q = vUv;
  if (vPart < 0.5){
    float fore = sdQuad(q, vec2(0.03, 0.12), vec2(0.0, 0.6), vec2(0.95, 0.9), vec2(0.8, 0.08)) - 0.035;
    float hind = sdQuad(q, vec2(0.03, 0.06), vec2(0.72, 0.04), vec2(0.6, -0.7), vec2(0.1, -0.88)) - 0.07;
    float d = min(fore, hind);
    a = aa(d);
    float inF = step(fore, hind);
    float edge = -d;                                   // distance inside the outline
    float sp = vKind.x;
    float veins = 1.0 - smoothstep(0.02, 0.06, abs(fract(atan(q.y, q.x + 0.05) * 3.2) - 0.5));
    if (sp < 0.5){            // white with charcoal apex and a spot
      c = vec3(0.93, 0.92, 0.86);
      c = mix(c, vec3(0.1, 0.1, 0.1), inF * (1.0 - smoothstep(0.22, 0.3, length(q - vec2(0.95, 0.88)))));
      c = mix(c, vec3(0.12), inF * (1.0 - smoothstep(0.05, 0.07, length(q - vec2(0.55, 0.42)))));
      c = mix(c, vec3(0.75, 0.78, 0.6), (1.0 - inF) * 0.25);
    } else if (sp < 1.5){     // orange with black veins, black spots and a dotted dark margin
      c = vec3(0.86, 0.4, 0.08);
      c = mix(c, vec3(0.06, 0.04, 0.03), veins * 0.75);
      c = mix(c, vec3(0.05), step(0.84, hash12(floor(q * 7.0))) * (1.0 - smoothstep(0.05, 0.09, length(fract(q * 7.0) - 0.5) / 7.0)));
      float m = 1.0 - smoothstep(0.05, 0.09, edge);
      c = mix(c, vec3(0.05, 0.04, 0.04), m);
      c = mix(c, vec3(0.9, 0.9, 0.85), m * (1.0 - smoothstep(0.012, 0.02, abs(edge - 0.045))) * step(0.5, fract(atan(q.y, q.x) * 6.0)));
    } else if (sp < 2.5){     // blue with a thin dark margin and white fringe
      c = vec3(0.32, 0.45, 0.92) * (0.85 + 0.2 * q.x);
      c = mix(c, vec3(0.1, 0.1, 0.16), 1.0 - smoothstep(0.02, 0.04, edge));
      c = mix(c, vec3(0.95), 1.0 - smoothstep(0.0, 0.015, edge));
      rough = 0.35;
    } else if (sp < 3.5){     // sulphur yellow with one orange dot per wing
      c = vec3(0.92, 0.88, 0.45);
      c = mix(c, vec3(0.9, 0.5, 0.1), 1.0 - smoothstep(0.03, 0.05, length(q - (inF > 0.5 ? vec2(0.5, 0.45) : vec2(0.4, -0.35)))));
    } else {                  // brown with an orange patch and a white-pupilled eyespot
      c = vec3(0.32, 0.21, 0.12);
      vec2 ey = vec2(0.72, 0.62);
      float le = length(q - ey);
      c = mix(c, vec3(0.85, 0.5, 0.15), inF * (1.0 - smoothstep(0.16, 0.26, le)) * 0.85);
      c = mix(c, vec3(0.04), inF * (1.0 - smoothstep(0.06, 0.08, le)));
      c = mix(c, vec3(0.95), inF * (1.0 - smoothstep(0.015, 0.025, le)));
    }
    c *= 0.92 + 0.12 * vnoise(q * 40.0);               // scale texture
    if (!gl_FrontFacing) c = mix(c, vec3(0.75, 0.72, 0.62), 0.35);
  } else {
    // Body: abdomen, thorax and head; antennae with clubbed tips on the flat card.
    vec2 b = vec2(q.x * 0.012, q.y);
    float body = min(length(vec2(b.x, max(abs(b.y + 0.012) - 0.026, 0.0))) - 0.0035, length(b - vec2(0.0, 0.016)) - 0.005);
    body = min(body, length(b - vec2(0.0, 0.026)) - 0.0035);
    float d = body;
    if (vPart < 1.5){
      for (int i = 0; i < 2; i++){
        float sx = i == 0 ? -1.0 : 1.0;
        vec2 p0 = vec2(sx * 0.0012, 0.028), p1 = vec2(sx * 0.011, 0.064);
        vec2 e = p1 - p0, w = b - p0;
        float ln = length(w - e * clamp(dot(w, e) / dot(e, e), 0.0, 1.0)) - 0.0004;
        d = min(d, min(ln, length(b - p1) - 0.0014));
      }
    }
    a = aa(d);
    c = vec3(0.05, 0.045, 0.04) * (body < 0.0 ? 1.3 : 1.0);
    tr = 0.05; rough = 0.7;
  }
  if (a < 0.02) discard;
  vec3 V = normalize(uCam - vLp);
  vec3 n = normalize(vN); if (dot(n, V) < 0.0) n = -n;
  float nl = max(dot(n, uSunDir), 0.0);
  float back = pow(max(dot(-V, uSunDir), 0.0), 2.0) * tr;
  vec3 lit = (c * (nl * 0.8 + back) + ggx(n, V, uSunDir, rough) * nl * 0.3) * uSunCol + c * ambient(n) * 0.8;
  gl_FragColor = vec4(fogIt(lit, vLp), a);
}`
// Drifting petals: carried along the wind through a box round the glade.
const PETAL_VS = /* glsl */ `
uniform float uTime; uniform float uWindK; uniform vec2 uWindDir; uniform vec3 uFl[8]; uniform mat4 uRootInv;
attribute vec4 aB;
varying vec3 vLp; varying vec3 vN; varying vec3 vCol; varying vec2 vQ;
void main(){
  float r = aB.w, L = 30.0;
  float u = fract((uTime * (0.5 + 0.6 * uWindK) * (0.7 + 0.5 * r)) / L + r * 7.31);
  vec3 dir = vec3(uWindDir.x, 0.0, uWindDir.y);
  vec3 base = aB.xyz + dir * (u - 0.5) * L + vec3(sin(uTime * 0.9 + r * 30.0) * 0.6, sin(uTime * 0.7 + r * 11.0) * 0.5, cos(uTime * 0.8 + r * 17.0) * 0.6);
  float a1 = uTime * (1.5 + r * 2.0) + r * 9.0, a2 = uTime * (1.1 + r) + r * 4.0;
  vec3 X = vec3(cos(a1), sin(a1) * cos(a2), sin(a1) * sin(a2));
  vec3 Y = normalize(cross(X, vec3(sin(a2), 0.4, cos(a2))));
  float sz = 0.035 * sin(3.14159 * u);
  vec3 lp = base + (X * position.x + Y * position.y) * sz;
  vec4 wp = modelMatrix * vec4(lp, 1.0);
  vLp = (uRootInv * wp).xyz; vN = cross(X, Y); vQ = position.xy; vCol = uFl[int(mod(r * 31.0, 4.0))];
  gl_Position = projectionMatrix * viewMatrix * wp;
}`
const PETAL_FS = /* glsl */ `
${COMMON}
varying vec3 vLp; varying vec3 vN; varying vec3 vCol; varying vec2 vQ;
void main(){
  float d = length(vQ * vec2(1.0, 1.4)) - 0.5;
  float a = clamp(0.5 - d / max(fwidth(d), 1e-4), 0.0, 1.0);
  if (a < 0.02) discard;
  vec3 V = normalize(uCam - vLp);
  vec3 n = normalize(vN);
  float ndl = abs(dot(n, uSunDir)) * 0.6 + 0.2 + pow(max(dot(-V, uSunDir), 0.0), 2.5);
  gl_FragColor = vec4(fogIt(vCol * (uSunCol * ndl * 0.7 + ambient(n)), vLp), a);
}`

// Pointer sim over the meadow: xy = blade lean, zw = its velocity. The lean
// springs back to rest; inside the brush it is pulled out from the stroke and
// along the direction of travel.
const SIM_FS = /* glsl */ `
uniform sampler2D uPrev; uniform vec4 uRect; uniform float uDt; uniform float uSpring;
uniform vec2 uB0; uniform vec2 uB1; uniform float uBrushR; uniform float uBrushOn; uniform vec2 uMoveDir; uniform float uSpeed;
varying vec2 vUv;
void main(){
  vec4 s = texture2D(uPrev, vUv);
  vec2 d = s.xy, v = s.zw;
  vec2 p = uRect.xy + vUv * uRect.zw;
  v += (-15.0 * uSpring * d - 3.1 * sqrt(uSpring) * v) * uDt;
  d += v * uDt;
  if (uBrushOn > 0.0){
    vec2 ab = uB1 - uB0;
    float h = clamp(dot(p - uB0, ab) / max(dot(ab, ab), 1e-6), 0.0, 1.0);
    vec2 q = p - (uB0 + ab * h);
    float L = length(q);
    float f = 1.0 - smoothstep(uBrushR * 0.2, uBrushR, L);
    if (f > 0.0){
      vec2 rd = L > 1e-3 ? q / L : uMoveDir;
      vec2 T = (rd * 0.95 + uMoveDir * min(uSpeed * 0.18, 0.75)) * (0.55 + 0.75 * f);
      float m = clamp(f * uDt * 26.0 * uBrushOn, 0.0, 1.0);
      d = mix(d, T, m);
      v *= 1.0 - m * 0.9;
    }
  }
  gl_FragColor = vec4(clamp(d, vec2(-1.6), vec2(1.6)), v);
}`

// Post: full-screen triangle passes.
const POST_VS = /* glsl */ `varying vec2 vUv; void main(){ vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`
// Depth of field, step 1 (half res): colour plus signed circle of confusion
// in half-res pixels (negative = in front of the focus plane).
const COC_FS = /* glsl */ `
uniform sampler2D tSrc; uniform sampler2D tDepth; uniform vec2 uTx; uniform float uNear; uniform float uFar; uniform float uFocus; uniform float uK; uniform float uMaxC;
varying vec2 vUv;
void main(){
  vec3 c = (texture2D(tSrc, vUv + uTx * vec2(-0.5, -0.5)).rgb + texture2D(tSrc, vUv + uTx * vec2(0.5, -0.5)).rgb
          + texture2D(tSrc, vUv + uTx * vec2(-0.5, 0.5)).rgb + texture2D(tSrc, vUv + uTx * vec2(0.5, 0.5)).rgb) * 0.25;
  float zn = texture2D(tDepth, vUv).r * 2.0 - 1.0;
  float z = 2.0 * uNear * uFar / (uFar + uNear - zn * (uFar - uNear));
  gl_FragColor = vec4(c, clamp(uK * (z - uFocus) / z, -uMaxC, uMaxC));
}`
// Step 2 (half res): a golden-angle disc gather. A sample counts where its own
// blur reaches this pixel; samples behind the focus cannot spill over a
// sharper pixel in front of them.
const DOF_FS = /* glsl */ `
uniform sampler2D tSrc; uniform vec2 uTx; uniform float uMaxC;
varying vec2 vUv;
void main(){
  vec4 cc = texture2D(tSrc, vUv);
  float cocC = cc.a;
  vec3 acc = cc.rgb; float ws = 1.0, nearA = 0.0;
  for (int i = 0; i < 32; i++){
    float fi = float(i) + 0.5;
    float r = sqrt(fi / 32.0) * uMaxC, th = fi * 2.39996;
    vec4 s = texture2D(tSrc, vUv + vec2(cos(th), sin(th)) * r * uTx);
    float eff = s.a < 0.0 ? -s.a : min(s.a, abs(cocC) + 1.0);
    float w = clamp(eff - r + 1.0, 0.0, 1.0) / max(eff * eff, 1.0);
    acc += s.rgb * w; ws += w;
    if (s.a < 0.0) nearA = max(nearA, clamp(-s.a - r + 1.0, 0.0, 1.0) * smoothstep(1.0, 3.0, -s.a));
  }
  gl_FragColor = vec4(acc / ws, max(smoothstep(0.6, 2.5, abs(cocC)), nearA));
}`
const BRIGHT_FS = /* glsl */ `
uniform sampler2D tSrc; uniform vec2 uTx;
varying vec2 vUv;
void main(){
  vec3 c = (texture2D(tSrc, vUv + uTx * vec2(-1.0, -1.0)).rgb + texture2D(tSrc, vUv + uTx * vec2(1.0, -1.0)).rgb
          + texture2D(tSrc, vUv + uTx * vec2(-1.0, 1.0)).rgb + texture2D(tSrc, vUv + uTx * vec2(1.0, 1.0)).rgb) * 0.25;
  float l = max(c.r, max(c.g, c.b));
  gl_FragColor = vec4(c * smoothstep(1.0, 2.4, l), 1.0);
}`
const BLUR_FS = /* glsl */ `
uniform sampler2D tSrc; uniform vec2 uDir;
varying vec2 vUv;
void main(){
  vec3 c = texture2D(tSrc, vUv).rgb * 0.227;
  c += (texture2D(tSrc, vUv + uDir * 1.385).rgb + texture2D(tSrc, vUv - uDir * 1.385).rgb) * 0.316;
  c += (texture2D(tSrc, vUv + uDir * 3.231).rgb + texture2D(tSrc, vUv - uDir * 3.231).rgb) * 0.070;
  gl_FragColor = vec4(c, 1.0);
}`
// Sun rays: radial march toward the sun through the sky mask (alpha 0 = sky).
const RAYS_FS = /* glsl */ `
uniform sampler2D tSrc; uniform vec2 uSun; uniform float uAspect;
varying vec2 vUv;
void main(){
  vec2 d = (uSun - vUv) * (0.85 / 28.0);
  vec2 p = vUv; float acc = 0.0, w = 1.0;
  for (int i = 0; i < 28; i++){
    vec4 s = texture2D(tSrc, p);
    acc += (1.0 - s.a) * clamp(max(s.r, max(s.g, s.b)) - 0.55, 0.0, 2.0) * w;
    w *= 0.955; p += d;
  }
  float fall = exp(-length((vUv - uSun) * vec2(uAspect, 1.0)) * 1.6);
  gl_FragColor = vec4(vec3(acc / 28.0 * fall), 1.0);
}`
// Final: depth of field mixed over the sharp frame, lens fringe toward the
// edges, bloom, rays, filmic tone, vignette and luma-weighted grain.
const COMPOSITE_FS = /* glsl */ `
uniform sampler2D tScene; uniform sampler2D tDof; uniform sampler2D tBloom; uniform sampler2D tRays;
uniform float uDof; uniform float uBloom; uniform float uRays; uniform vec3 uRayCol; uniform float uGrain; uniform float uVig;
uniform float uExpo; uniform float uSat; uniform float uSeed; uniform float uFringe;
varying vec2 vUv;
vec3 film(vec3 x){ x = max(x, 0.0); return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0); }
float h(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
vec3 img(vec2 uv){
  vec4 d = texture2D(tDof, uv);
  return mix(texture2D(tScene, uv).rgb, d.rgb, d.a * uDof);
}
void main(){
  vec2 off = (vUv - 0.5) * uFringe;
  vec3 c = vec3(img(vUv + off).r, img(vUv).g, img(vUv - off).b);
  c += texture2D(tBloom, vUv).rgb * uBloom;
  c += texture2D(tRays, vUv).r * uRays * uRayCol;
  c = film(c * uExpo);
  float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
  c = clamp(mix(vec3(l), c, uSat), 0.0, 1.0);
  vec2 q = vUv - 0.5; c *= 1.0 - uVig * dot(q, q) * 1.8;
  c = pow(c, vec3(1.0 / 2.2));
  c += (h(gl_FragCoord.xy + uSeed * 97.0) - 0.5) * uGrain * (1.2 - l);
  gl_FragColor = vec4(c, 1.0);
}`

// ?? World generation ?????????????????????????????????????????????????????????
interface Shape { rim: (a: number) => number; top: (x: number, z: number) => number }
const MAIN_R = 13
const HERO_AZ = Math.PI / 2 // camera direction from the glade, in the xz plane
const CAM_D = 9.4 // camera distance from the glade centre
const EYE = 1.2 // crouched eye height above the grass roots

function shapeOf(s: number): Shape {
    const rim = (a: number) => MAIN_R * (1 + 0.09 * Math.sin(3 * a + s * 6.1) + 0.06 * Math.sin(5 * a + s * 2.3) + 0.035 * Math.sin(9 * a + s * 4.7))
    const top = (x: number, z: number) => {
        const d = Math.hypot(x, z), q = d / rim(Math.atan2(z, x))
        let h = (fbm(x * 0.09 + s * 13, z * 0.09 - s * 7) - 0.5) * MAIN_R * 0.16
        h *= smooth(3, 9, d) // the glade floor is level
        h += (vnoise(x * 0.9, z * 0.9) - 0.5) * 0.08 // small bumps in the turf
        h -= Math.pow(smooth(0.8, 1.02, q), 2) * MAIN_R * 0.03
        return h
    }
    return { rim, top }
}

/** The ground: a polar grid of the meadow plus a skirt falling away past its edge. */
function terrainGeo(sh: Shape) {
    const NA = 160, KT = 44, KB = 10
    const pos: number[] = [0, sh.top(0, 0), 0], kind: number[] = [0], dep: number[] = [0], idx: number[] = []
    const rimY: number[] = []
    for (let k = 1; k <= KT; k++) {
        const q = k / KT
        for (let i = 0; i < NA; i++) {
            const a = (i / NA) * Math.PI * 2, R = sh.rim(a) * q, x = Math.cos(a) * R, z = Math.sin(a) * R, y = sh.top(x, z)
            pos.push(x, y, z); kind.push(0); dep.push(0)
            if (k === KT) rimY.push(y)
        }
    }
    for (let j = 1; j <= KB; j++) {
        const u = j / KB
        for (let i = 0; i < NA; i++) {
            const a = (i / NA) * Math.PI * 2, R = sh.rim(a) * (1 + 6 * Math.pow(u, 1.5))
            pos.push(Math.cos(a) * R, rimY[i] - 0.6 * u, Math.sin(a) * R); kind.push(1); dep.push(u)
        }
    }
    for (let i = 0; i < NA; i++) idx.push(0, 1 + ((i + 1) % NA), 1 + i)
    for (let k = 0; k < KT + KB - 1; k++) {
        const a0 = 1 + k * NA, b0 = a0 + NA
        for (let i = 0; i < NA; i++) {
            const i1 = (i + 1) % NA
            idx.push(a0 + i, a0 + i1, b0 + i, a0 + i1, b0 + i1, b0 + i)
        }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute("aKind", new THREE.Float32BufferAttribute(kind, 1))
    g.setAttribute("aDep", new THREE.Float32BufferAttribute(dep, 1))
    g.setIndex(idx)
    g.computeVertexNormals()
    return g
}

/** A grass blade: 5 segments and a sharp tip, x in ?0.5�0.5, y in 0�1. */
function bladeGeo() {
    const p: number[] = [], idx: number[] = []
    const S = 5
    for (let j = 0; j < S; j++) { const t = j / S, w = Math.pow(1 - t, 0.55) * (0.85 + 0.15 * Math.min(1, t * 6)); p.push(-0.5 * w, t, 0, 0.5 * w, t, 0) }
    p.push(0, 1, 0)
    for (let j = 0; j < S - 1; j++) { const a = j * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2) }
    idx.push((S - 1) * 2, (S - 1) * 2 + 1, S * 2)
    const g = new THREE.InstancedBufferGeometry()
    g.setAttribute("position", new THREE.Float32BufferAttribute(p, 3))
    g.setIndex(idx)
    return g
}
function cardGeo() {
    const g = new THREE.InstancedBufferGeometry()
    g.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, -0.5, 1, 0, 0.5, 1, 0], 3))
    g.setIndex([0, 1, 2, 1, 3, 2])
    return g
}

type FlowerKind = "poppy" | "daisy" | "lupine" | "seed"
const FLOWER_KINDS: FlowerKind[] = ["poppy", "daisy", "lupine", "seed"]
/** Stem (two crossed ribbons) plus a head; head parts are in head-size units. */
function flowerGeo(kind: FlowerKind) {
    const P: number[] = [], N: number[] = [], UV: number[] = [], T: number[] = [], HD: number[] = [], PT: number[] = [], idx: number[] = []
    const v = (x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number, t: number, head: number, part: number) => {
        P.push(x, y, z); N.push(nx, ny, nz); UV.push(u, w); T.push(t); HD.push(head); PT.push(part); return T.length - 1
    }
    const quad = (a: number, b: number, c: number, d: number) => idx.push(a, b, c, b, d, c)
    for (const [ax, az] of [[1, 0], [0, 1]]) {
        let prev: number[] = []
        for (let j = 0; j <= 6; j++) {
            const t = j / 6, cur = [v(-0.5 * ax, 0, -0.5 * az, az, 0, ax, 0, t, t, 0, 0), v(0.5 * ax, 0, 0.5 * az, az, 0, ax, 1, t, t, 0, 0)]
            if (j) quad(prev[0], prev[1], cur[0], cur[1])
            prev = cur
        }
    }
    // A vertical card standing on the stem top (in head units), facing along `a`.
    const card = (x0: number, x1: number, y0: number, y1: number, a: number, t: number, part: number) => {
        const cx = Math.cos(a), cz = Math.sin(a)
        quad(v(cx * x0, y0, cz * x0, -cz, 0, cx, -1, -1, t, 1, part), v(cx * x1, y0, cz * x1, -cz, 0, cx, 1, -1, t, 1, part),
            v(cx * x0, y1, cz * x0, -cz, 0, cx, -1, 1, t, 1, part), v(cx * x1, y1, cz * x1, -cz, 0, cx, 1, 1, t, 1, part))
    }
    if (kind === "poppy") {
        // Four broad, overlapping, cupped petals with ruffled rims.
        const rr = [0.05, 0.38, 0.72, 1], hh = [0, 0.22, 0.46, 0.62], ww = [0.12, 0.62, 0.78, 0.56]
        for (let k = 0; k < 4; k++) {
            const a = (k / 4) * Math.PI * 2 + 0.4, dx = Math.cos(a), dz = Math.sin(a), px = -dz, pz = dx
            let prev: number[] = []
            for (let j = 0; j < 4; j++) {
                const ny = 0.85, nx = -dx * 0.5, nz = -dz * 0.5, cur: number[] = []
                for (const sgn of [-1, 1]) {
                    const ruf = j >= 2 ? Math.sin(k * 3.1 + sgn * 1.7 + j) * 0.06 * j : 0
                    cur.push(v(dx * rr[j] + px * ww[j] * sgn, hh[j] + ruf + (k % 2) * 0.03, dz * rr[j] + pz * ww[j] * sgn, nx, ny, nz, sgn, j / 3, 1, 1, 1))
                }
                if (j) quad(prev[0], prev[1], cur[0], cur[1])
                prev = cur
            }
        }
        quad(v(-0.22, 0.2, -0.22, 0, 1, 0, -1, -1, 1, 1, 4), v(0.22, 0.2, -0.22, 0, 1, 0, 1, -1, 1, 1, 4), v(-0.22, 0.2, 0.22, 0, 1, 0, -1, 1, 1, 1, 4), v(0.22, 0.2, 0.22, 0, 1, 0, 1, 1, 1, 1, 4))
    } else if (kind === "daisy") {
        // Head faces up and a little toward the light; the disc's dome is in the shading.
        const ny = Math.cos(0.3), nz = Math.sin(0.3)
        quad(v(-1, -nz, -ny, 0, ny, -nz, -1, -1, 1, 1, 2), v(1, -nz, -ny, 0, ny, -nz, 1, -1, 1, 1, 2), v(-1, nz, ny, 0, ny, -nz, -1, 1, 1, 1, 2), v(1, nz, ny, 0, ny, -nz, 1, 1, 1, 1, 2))
    } else if (kind === "lupine") {
        for (let b = 0; b < 24; b++) {
            const t = 0.55 + (0.45 * b) / 23, s = 1 - (0.6 * b) / 23, a = b * 2.4
            // Each bud sits on the spike at its own stem height (aT = t), facing outwards.
            const cx = Math.cos(a) * 0.6 * s, cz = Math.sin(a) * 0.6 * s, ex = -Math.sin(a) * s, ez = Math.cos(a) * s
            quad(v(cx + ex, -s, cz + ez, Math.cos(a), 0.3, Math.sin(a), -1, -1, t, 1, 3), v(cx - ex, -s, cz - ez, Math.cos(a), 0.3, Math.sin(a), 1, -1, t, 1, 3),
                v(cx + ex, s, cz + ez, Math.cos(a), 0.3, Math.sin(a), -1, 1, t, 1, 3), v(cx - ex, s, cz - ez, Math.cos(a), 0.3, Math.sin(a), 1, 1, t, 1, 3))
        }
    } else {
        card(-0.25, 0.25, 0, 1, 0.3, 1, 5)
        card(-0.25, 0.25, 0, 1, 0.3 + Math.PI / 2, 1, 5)
    }
    const g = new THREE.InstancedBufferGeometry()
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3))
    g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3))
    g.setAttribute("uv", new THREE.Float32BufferAttribute(UV, 2))
    g.setAttribute("aT", new THREE.Float32BufferAttribute(T, 1))
    g.setAttribute("aHead", new THREE.Float32BufferAttribute(HD, 1))
    g.setAttribute("aPart", new THREE.Float32BufferAttribute(PT, 1))
    g.setIndex(idx)
    return g
}

/** Butterfly: one wing card per side (hinged on the body) and two crossed body cards. */
function butterflyGeo() {
    const P: number[] = [], N: number[] = [], S: number[] = [], UV: number[] = [], PT: number[] = []
    const quad = (pts: number[][], uvs: number[][], n: number[], side: number, part: number) => {
        for (const i of [0, 1, 2, 1, 3, 2]) { P.push(...pts[i]); UV.push(...uvs[i]); N.push(...n); S.push(side); PT.push(part) }
    }
    const WX = 0.065, ZF = 0.055, ZB = 0.05
    for (const side of [1, -1]) {
        quad([[0, 0, -ZB], [side * WX, 0, -ZB], [0, 0, ZF], [side * WX, 0, ZF]], [[0, -ZB / ZF], [1, -ZB / ZF], [0, 1], [1, 1]], [0, 1, 0], side, 0)
    }
    quad([[-0.012, 0.001, -0.04], [0.012, 0.001, -0.04], [-0.012, 0.001, 0.07], [0.012, 0.001, 0.07]], [[-1, -0.04], [1, -0.04], [-1, 0.07], [1, 0.07]], [0, 1, 0], 0, 1)
    quad([[0, -0.012, -0.04], [0, 0.012, -0.04], [0, -0.012, 0.035], [0, 0.012, 0.035]], [[-1, -0.04], [1, -0.04], [-1, 0.035], [1, 0.035]], [1, 0, 0], 0, 2)
    const g = new THREE.InstancedBufferGeometry()
    g.setAttribute("position", new THREE.Float32BufferAttribute(P, 3))
    g.setAttribute("normal", new THREE.Float32BufferAttribute(N, 3))
    g.setAttribute("aSide", new THREE.Float32BufferAttribute(S, 1))
    g.setAttribute("aUv", new THREE.Float32BufferAttribute(UV, 2))
    g.setAttribute("aPart", new THREE.Float32BufferAttribute(PT, 1))
    return g
}

interface Buf { [k: string]: number[] }
interface TubeBuf { pos: number[]; nor: number[]; uv: number[]; dep: number[]; idx: number[] }
const v3 = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)

/** A tapered tube along a polyline; `flare` swells the base into root buttresses. */
function tube(T: TubeBuf, pts: THREE.Vector3[], rads: number[], sides: number, flare = 0) {
    const base = T.pos.length / 3, n0 = pts.length - 1
    const t = new THREE.Vector3(), n = new THREE.Vector3(), b = new THREE.Vector3(), d = new THREE.Vector3()
    let along = 0
    for (let i = 0; i <= n0; i++) {
        if (i) along += pts[i].distanceTo(pts[i - 1])
        t.copy(pts[Math.min(i + 1, n0)]).sub(pts[Math.max(i - 1, 0)]).normalize()
        n.set(0.3, 0.1, 0.95).cross(t).normalize(); b.copy(t).cross(n)
        for (let s = 0; s <= sides; s++) {
            const a = (s / sides) * Math.PI * 2
            const lobe = flare ? 1 + flare * Math.pow(1 - i / n0, 5) * (0.5 + 0.5 * Math.sin(5 * a + 1.3)) : 1
            d.copy(n).multiplyScalar(Math.cos(a)).addScaledVector(b, Math.sin(a))
            const r = rads[i] * lobe
            T.pos.push(pts[i].x + d.x * r, pts[i].y + d.y * r, pts[i].z + d.z * r)
            T.nor.push(d.x, d.y, d.z); T.uv.push((s / sides) * Math.PI * 2 * rads[0], along); T.dep.push(i / n0)
        }
    }
    const W = sides + 1
    for (let i = 0; i < n0; i++) for (let s = 0; s < sides; s++) {
        const a = base + i * W + s
        T.idx.push(a, a + W, a + 1, a + 1, a + W, a + W + 1)
    }
}

function addCard(L: Buf, p: THREE.Vector3, size: number, Y: THREE.Vector3, roll: number, k: THREE.Vector3, kr: number, shape: number, tone: number, phase: number, sway: number) {
    L.c.push(p.x, p.y, p.z, size); L.o.push(Y.x, Y.y, Y.z, roll); L.k.push(k.x, k.y, k.z, kr); L.m.push(shape, tone, phase, sway)
}
function addClump(L: Buf, c: THREE.Vector3, R: number, n: number, size: number, tone: number, rnd: () => number, shape = 0) {
    const phase = rnd() * 6.28, dir = new THREE.Vector3(), tg = new THREE.Vector3(), Y = new THREE.Vector3(), p = new THREE.Vector3()
    for (let i = 0; i < n; i++) {
        const u = rnd() * 2 - 1, th = rnd() * Math.PI * 2, sq = Math.sqrt(1 - u * u)
        dir.set(sq * Math.cos(th), u, sq * Math.sin(th))
        const rr = R * (0.4 + 0.6 * Math.sqrt(rnd()))
        p.copy(c).addScaledVector(dir, rr).y -= dir.y < 0 ? dir.y * rr * 0.35 : 0
        tg.set(rnd() - 0.5, rnd() - 0.5, rnd() - 0.5).cross(dir).normalize()
        Y.copy(tg).addScaledVector(dir, 0.6).add(v3(0, -0.45, 0)).normalize()
        addCard(L, p, size * (0.8 + 0.4 * rnd()), Y, (rnd() - 0.5) * 1.1, c, R, shape, clamp(tone + (rnd() - 0.5) * 0.3, 0, 1), phase, 1)
    }
}

interface Built { group: THREE.Group; glade: THREE.Vector3; home: THREE.Vector3; mainShape: Shape; flowerSpots: THREE.Vector3[]; terrain: THREE.Mesh[]; dispose: () => void }
interface Mats { terrain: THREE.ShaderMaterial; grass: THREE.ShaderMaterial; flower: THREE.ShaderMaterial; trunk: THREE.ShaderMaterial; leaf: THREE.ShaderMaterial }

function buildWorld(m: Cfg["meadow"], seed: number, tier: Tier, M: Mats): Built {
    const rnd = rng(seed * 7919 + 13)
    const T = TIERS[tier]
    const g = new THREE.Group()
    const geos: THREE.BufferGeometry[] = []
    const flowerSpots: THREE.Vector3[] = []
    const gK = clamp(m.grass / 7, 0, 1.45), fK = clamp(m.flowers / 6, 0, 1.7), tK = clamp(m.trees / 6, 0, 1.7)
    const widen = Math.pow(TIERS.high.grass / Math.max(T.grass, 1), 0.4)
    const sh = shapeOf((seed % 97) * 0.13)
    const glade = new THREE.Vector3(0, sh.top(0, 0), 0)
    const hx = Math.cos(HERO_AZ) * CAM_D, hz = Math.sin(HERO_AZ) * CAM_D
    const home = new THREE.Vector3(hx, sh.top(hx, hz), hz)
    const tg = terrainGeo(sh)
    geos.push(tg)
    const tm = new THREE.Mesh(tg, M.terrain)
    g.add(tm)
    const bound = new THREE.Sphere(new THREE.Vector3(0, 0, 0), 60)
    const inst = (geo: THREE.InstancedBufferGeometry, attrs: Record<string, [number[], number]>, mat: THREE.ShaderMaterial, cast: boolean) => {
        let n = 0
        for (const k in attrs) { const [arr, size] = attrs[k]; n = arr.length / size; geo.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(arr), size)) }
        geo.instanceCount = n
        geo.boundingSphere = bound.clone()
        geos.push(geo)
        if (!n) return
        const mesh = new THREE.Mesh(geo, mat)
        if (cast) mesh.layers.enable(1)
        g.add(mesh)
    }
    const inMeadow = (x: number, z: number, q: number) => Math.hypot(x, z) < sh.rim(Math.atan2(z, x)) * q

    // Grass, sown where the camera looks: dense close in, sparser and broader
    // further out (areal density ? d^-1.5), so blades keep their on-screen size.
    const viewAng = Math.atan2(-hz, -hx), WEDGE = 1.45
    const sMin = Math.sqrt(0.25), sMax = Math.sqrt(26)
    const n = Math.round(T.grass * gK)
    const aP: number[] = [], aG: number[] = []
    for (let i = 0, tries = 0; i < n && tries < n * 4; tries++) {
        const s = sMin + (sMax - sMin) * rnd(), d = s * s
        const a = viewAng + (rnd() - 0.5) * 2 * WEDGE
        const x = hx + Math.cos(a) * d, z = hz + Math.sin(a) * d
        if (!inMeadow(x, z, 0.985)) continue
        i++
        const dg = Math.hypot(x - glade.x, z - glade.z)
        const h = 0.32 + rnd() * 0.42 + 0.22 * (1 - smooth(2, 8, dg)) + (rnd() < 0.08 ? 0.25 : 0)
        const w = (0.011 + rnd() * 0.011) * (1 + d * 0.11) * widen
        aP.push(x, sh.top(x, z) - 0.02, z, rnd() * Math.PI * 2)
        aG.push(h, w, 0.08 + rnd() * rnd() * 0.75, rnd())
    }
    inst(bladeGeo(), { aP: [aP, 4], aG: [aG, 4] }, M.grass, false)

    // Flowers and seed heads
    const fl: Record<FlowerKind, { p: number[]; f: number[] }> = { poppy: { p: [], f: [] }, daisy: { p: [], f: [] }, lupine: { p: [], f: [] }, seed: { p: [], f: [] } }
    const place = (kind: FlowerKind, x: number, z: number) => {
        if (!inMeadow(x, z, 0.9)) return
        const y = sh.top(x, z)
        fl[kind].p.push(x, y, z, rnd() * 6.28)
        if (kind === "poppy") fl.poppy.f.push(0.4 + rnd() * 0.35, 0.055 + rnd() * 0.025, Math.floor(rnd() * 4), rnd())
        else if (kind === "daisy") fl.daisy.f.push(0.3 + rnd() * 0.3, 0.03 + rnd() * 0.013, 6, rnd())
        else if (kind === "lupine") fl.lupine.f.push(0.55 + rnd() * 0.35, 0.014 + rnd() * 0.004, 4 + Math.floor(rnd() * 2), rnd())
        else fl.seed.f.push(0.5 + rnd() * 0.4, 0.05 + rnd() * 0.04, 0, rnd())
        if (kind !== "seed" && rnd() < 0.25) flowerSpots.push(new THREE.Vector3(x, y, z))
    }
    const clusters = (kind: FlowerKind, nc: number, per: number, rMax: number, spread: number) => {
        for (let c = 0; c < nc; c++) {
            const a = rnd() * 6.28, d = Math.sqrt(rnd()) * rMax, cx = Math.cos(a) * d, cz = Math.sin(a) * d
            for (let i = 0; i < per; i++) { const b = rnd() * 6.28, e = Math.sqrt(rnd()) * spread; place(kind, cx + Math.cos(b) * e, cz + Math.sin(b) * e) }
        }
    }
    clusters("poppy", Math.round(16 * fK), 12, 9.5, 1.6)
    clusters("lupine", Math.round(7 * fK), 7, 10, 1.1)
    // Foreground patch along the camera's lane, so the view opens on flowers.
    for (let c = 0; c < Math.round(7 * fK); c++) {
        const a = HERO_AZ + (rnd() - 0.5) * 0.8, d = 4 + rnd() * 4.6, cx = Math.cos(a) * d, cz = Math.sin(a) * d
        for (let i = 0; i < 8; i++) { const b = rnd() * 6.28, e = Math.sqrt(rnd()) * 1.4; place(rnd() < 0.6 ? "poppy" : rnd() < 0.6 ? "daisy" : "lupine", cx + Math.cos(b) * e, cz + Math.sin(b) * e) }
    }
    for (let i = 0; i < Math.round(300 * fK); i++) { const a = rnd() * 6.28, d = Math.sqrt(rnd()) * sh.rim(a) * 0.9; place("daisy", Math.cos(a) * d, Math.sin(a) * d) }
    for (let i = 0; i < Math.round(220 * gK); i++) {
        const s = Math.sqrt(1.6) + (Math.sqrt(16) - Math.sqrt(1.6)) * rnd(), d = s * s, a = viewAng + (rnd() - 0.5) * 2 * WEDGE
        place("seed", hx + Math.cos(a) * d, hz + Math.sin(a) * d)
    }
    for (const k of FLOWER_KINDS) inst(flowerGeo(k), { aP: [fl[k].p, 4], aF: [fl[k].f, 4] }, M.flower, false)

    // Trees, bushes, ferns
    const Tb: TubeBuf = { pos: [], nor: [], uv: [], dep: [], idx: [] }
    const L: Buf = { c: [], o: [], k: [], m: [] }
    const placed: THREE.Vector2[] = []
    const nTrees = Math.round(30 * tK)
    const frontGap = (a: number) => Math.abs(Math.atan2(Math.sin(a - HERO_AZ), Math.cos(a - HERO_AZ)))
    const tree = (x: number, z: number, H: number, r0: number, crown: number, card: number, dens: number, shape: number) => {
        const y = sh.top(x, z), la = rnd() * 6.28, lean = (rnd() - 0.5) * 0.4
        const trunk: THREE.Vector3[] = [], rads: number[] = []
        for (let i = 0; i <= 8; i++) {
            const k = i / 8
            trunk.push(v3(x + Math.cos(la) * lean * k * k * H * 0.25 + Math.sin(k * 6 + la) * 0.07, y - 0.15 + k * H * 0.58, z + Math.sin(la) * lean * k * k * H * 0.25 + Math.cos(k * 5 + la) * 0.05))
            rads.push(r0 * (1 - 0.55 * k))
        }
        tube(Tb, trunk, rads, 12, 0.7)
        const top = trunk[8], tone = rnd() * rnd() * 1.1, nb = 6 + Math.floor(rnd() * 3), a0 = rnd() * 6.28
        for (let b = 0; b <= nb; b++) {
            const isTop = b === nb, ang = a0 + (b / nb) * 6.28 + (rnd() - 0.5) * 0.8
            const dist = isTop ? 0 : (1.1 + rnd() * 1.5) * crown
            const cc = v3(top.x + Math.cos(ang) * dist, top.y + (isTop ? 1.2 : -0.9 + rnd() * 2.0) * crown, top.z + Math.sin(ang) * dist)
            const Rc = (isTop ? 1.7 + rnd() * 0.6 : 1.3 + rnd() * 0.9) * crown
            if (!isTop) {
                const from = trunk[5 + Math.floor(rnd() * 3)]
                const mid = from.clone().lerp(cc, 0.5).add(v3(0, 0.35, 0))
                tube(Tb, [from, from.clone().lerp(mid, 0.5), mid, from.clone().lerp(cc, 0.85)], [rads[5] * 0.55, rads[5] * 0.45, rads[5] * 0.34, rads[5] * 0.18], 7)
            }
            addClump(L, cc, Rc, Math.round((Rc * Rc) / (crown * crown) * dens * T.leaf), card, tone, rnd, shape)
        }
    }
    const specs: number[][] = []
    for (let t = 0, tries = 0; t < nTrees && tries < nTrees * 40; tries++) {
        const a = rnd() * 6.28, q = 0.42 + rnd() * 0.5, R = sh.rim(a)
        const x = Math.cos(a) * R * q, z = Math.sin(a) * R * q
        if (frontGap(a) < 0.9) continue
        if (placed.some((p) => Math.hypot(p.x - x, p.y - z) < 2.9)) continue
        placed.push(new THREE.Vector2(x, z)); t++
        specs.push([x, z, 6 + rnd() * 3.6 + smooth(2, -8, z) * 2, 0.2 + rnd() * 0.1, 1, 0.52, 110, 0])
    }
    // The woodland behind the glade: taller trees with bigger, coarser cards (they sit in the soft background).
    const nFar = Math.round(36 * tK)
    for (let t = 0, tries = 0; t < nFar && tries < nFar * 60; tries++) {
        const a = HERO_AZ + Math.PI + (rnd() - 0.5) * 2 * 1.75, rr = 14.5 + rnd() * 16
        const x = Math.cos(a) * rr, z = Math.sin(a) * rr
        if (placed.some((p) => Math.hypot(p.x - x, p.y - z) < 3.6)) continue
        placed.push(new THREE.Vector2(x, z)); t++
        specs.push([x, z, 9 + rnd() * 5, 0.28 + rnd() * 0.12, 1.35, 0.9, 50, 2])
    }
    // Nearest first, so near crowns fill the depth buffer before the ones behind are shaded.
    specs.sort((p, q) => Math.hypot(p[0] - hx, p[1] - hz) - Math.hypot(q[0] - hx, q[1] - hz))
    for (const t of specs) tree(t[0], t[1], t[2], t[3], t[4], t[5], t[6], t[7])
    // Understorey bushes, thickest along the tree line, so the woodland edge reads closed.
    const nBush = Math.round(44 * tK)
    for (let i = 0, tries = 0; i < nBush && tries < 800; tries++) {
        const a = rnd() * 6.28, q = rnd() < 0.6 ? 0.75 + rnd() * 0.3 : 0.36 + rnd() * 0.4, R = sh.rim(a)
        const x = Math.cos(a) * R * q, z = Math.sin(a) * R * q
        if (frontGap(a) < 0.32) continue
        i++
        const Rb = q > 0.74 ? 0.9 + rnd() * 0.8 : 0.6 + rnd() * 0.6
        addClump(L, v3(x, sh.top(x, z) + Rb * 0.45, z), Rb, Math.round(Rb * Rb * 120 * T.leaf), 0.36, 0.3 + rnd() * 0.5, rnd)
    }
    const nFern = Math.round(14 * tK)
    for (let i = 0, tries = 0; i < nFern && tries < 400; tries++) {
        const a = rnd() * 6.28, q = 0.3 + rnd() * 0.42, R = sh.rim(a)
        const x = Math.cos(a) * R * q, z = Math.sin(a) * R * q
        if (frontGap(a) < 0.22) continue
        i++
        const y = sh.top(x, z), k = v3(x, y - 2.2, z), ph = rnd() * 6.28
        for (let f = 0; f < 9; f++) {
            const b = (f / 9) * 6.28 + rnd() * 0.5, up = 0.4 + rnd() * 0.35
            addCard(L, v3(x, y + 0.03, z), 0.9 + rnd() * 0.5, v3(Math.cos(b), up, Math.sin(b)).normalize(), (rnd() - 0.5) * 0.4, k, 2.6, 1, 0.1 + rnd() * 0.3, ph, 0.7)
        }
    }
    if (Tb.idx.length) {
        const geo = new THREE.BufferGeometry()
        geo.setAttribute("position", new THREE.Float32BufferAttribute(Tb.pos, 3))
        geo.setAttribute("normal", new THREE.Float32BufferAttribute(Tb.nor, 3))
        geo.setAttribute("uv", new THREE.Float32BufferAttribute(Tb.uv, 2))
        geo.setAttribute("aDep", new THREE.Float32BufferAttribute(Tb.dep, 1))
        geo.setIndex(Tb.idx)
        geos.push(geo)
        const tr = new THREE.Mesh(geo, M.trunk)
        tr.layers.enable(1)
        g.add(tr)
    }
    inst(cardGeo(), { aC: [L.c, 4], aO: [L.o, 4], aK: [L.k, 4], aM: [L.m, 4] }, M.leaf, true)

    return { group: g, glade, home, mainShape: sh, flowerSpots, terrain: [tm], dispose: () => geos.forEach((x) => x.dispose()) }
}

/** A cumulus puff for cloud billboards: R = top light, A = coverage. */
function puffTexture() {
    const N = 256, data = new Uint8Array(N * N * 4)
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const u = ((x + 0.5) / N) * 2 - 1, v = ((y + 0.5) / N) * 2 - 1, r = Math.hypot(u, v * 1.1), n = fbm(u * 3 + 5, v * 3 + 1), n2 = fbm(u * 9 - 3, v * 9 + 7)
        const a = smooth(0.08, 0.5, (1 - r) * 1.6 + (n - 0.5) * 1.0 + (n2 - 0.5) * 0.35)
        const lit = clamp(0.22 + 0.62 * (v * 0.5 + 0.5) + (n - 0.5) * 0.6 + (n2 - 0.5) * 0.3, 0, 1)
        const o = (y * N + x) * 4
        data[o] = lit * 255; data[o + 1] = 0; data[o + 2] = 0; data[o + 3] = a * 255
    }
    const t = new THREE.DataTexture(data, N, N, THREE.RGBAFormat)
    t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true
    t.needsUpdate = true
    return t
}

// ?? Engine ???????????????????????????????????????????????????????????????????
const FRAME_MS = 1000 / 60
const GROW_S = 2.4
const NB = 40 // butterfly pool
const N_MOTES = 160
const N_PETALS = 24
const SIM_HALF = 14 // the pointer sim covers the whole meadow: �14 m round the glade
const SIM_RES = 256 // �11 cm per texel
const BRUSH_LIFT = 0.25 // m above the soil the pointer is aimed at
const DOF_MAXC = 12 // largest blur radius, half-res pixels
const NEAR = 0.05, FAR = 2500

interface Fly { mode: number; home: THREE.Vector3; p: THREE.Vector3; v: THREE.Vector3; age: number; life: number; k: number[] }

function autoTier(): Tier {
    const coarse = window.matchMedia("(pointer: coarse)").matches
    if (coarse || Math.min(window.screen.width, window.screen.height) < 700) return "low"
    return (navigator.hardwareConcurrency || 4) >= 8 ? "high" : "medium"
}

function startEngine(host: HTMLDivElement, canvas: HTMLCanvasElement, get: () => Cfg, onRestore: () => void) {
    let renderer: THREE.WebGLRenderer
    try {
        renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: "low-power", preserveDrawingBuffer: false })
    } catch { return null }
    if (!renderer.capabilities.isWebGL2) { renderer.dispose(); return null }
    renderer.autoClear = false
    renderer.outputColorSpace = THREE.LinearSRGBColorSpace
    renderer.setPixelRatio(1)
    renderer.debug.checkShaderErrors = false
    const gl = renderer.getContext() as WebGL2RenderingContext
    const maxSamples = gl.getParameter(gl.MAX_SAMPLES) as number

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const scene = new THREE.Scene()
    const camera = new THREE.PerspectiveCamera(38, REF_ASPECT, NEAR, FAR)
    const root = new THREE.Group()
    scene.add(root)

    // Shared uniforms (objects shared by reference across every material).
    const dummy = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1)
    dummy.needsUpdate = true
    const U = {
        uTime: { value: 0 }, uWT: { value: 0 }, uWind: { value: 0.4 }, uWindK: { value: 0.5 }, uWindDir: { value: new THREE.Vector2(0.94, -0.34) },
        uSim: { value: dummy as THREE.Texture }, uSimRect: { value: new THREE.Vector4(-SIM_HALF, -SIM_HALF, SIM_HALF * 2, SIM_HALF * 2) },
        uGrow: { value: 1 }, uGlade: { value: new THREE.Vector3() }, uHome: { value: new THREE.Vector3() }, uRootInv: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Vector3() },
        uSunDir: { value: new THREE.Vector3(0, 1, 0) }, uSunCol: { value: new THREE.Color() }, uSkyAmb: { value: new THREE.Color() }, uGndAmb: { value: new THREE.Color() },
        uFogCol: { value: new THREE.Color() }, uFogDen: { value: 0.005 },
        uShadow: { value: dummy as THREE.Texture }, uShadowM: { value: new THREE.Matrix4() }, uShadowTx: { value: 1 / 2048 }, uPass: { value: 0 },
        uGa: { value: new THREE.Color() }, uGb: { value: new THREE.Color() }, uGdry: { value: new THREE.Color() }, uGtip: { value: new THREE.Color() },
        uLeafA: { value: new THREE.Color() }, uLeafB: { value: new THREE.Color() }, uFl: { value: Array.from({ length: 8 }, () => new THREE.Color()) },
        uZen: { value: new THREE.Color() }, uHor: { value: new THREE.Color() }, uNad: { value: new THREE.Color() },
        uSoil: { value: col(SOIL) }, uLitter: { value: col(LITTER) }, uMoss: { value: col(MOSS) }, uBark: { value: col(BARK) }, uStem: { value: col(STEM) },
    }
    const mk = (vs: string, fs: string, extra: Record<string, THREE.IUniform> = {}, opts: THREE.ShaderMaterialParameters = {}) =>
        new THREE.ShaderMaterial({ vertexShader: vs, fragmentShader: fs, uniforms: { ...U, ...extra }, ...opts })
    const keepAlpha = { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }
    const shadowOn = { value: 1 }
    const mats: Mats = {
        terrain: mk(TERRAIN_VS, TERRAIN_FS, { uShadowOn: shadowOn }),
        grass: mk(GRASS_VS, GRASS_FS, { uShadowOn: shadowOn }, { side: THREE.DoubleSide }),
        flower: mk(FLOWER_VS, FLOWER_FS, { uShadowOn: shadowOn }, { side: THREE.DoubleSide, alphaToCoverage: true }),
        trunk: mk(TRUNK_VS, TRUNK_FS, { uShadowOn: shadowOn }),
        leaf: mk(LEAF_VS, LEAF_FS, { uShadowOn: shadowOn }, { side: THREE.DoubleSide, alphaToCoverage: true }),
    }
    // The shadow pass has no MSAA to cut the cards' outlines, so it uses a variant that discards.
    const leafShadowMat = mk(LEAF_VS, LEAF_FS, { uShadowOn: shadowOn }, { side: THREE.DoubleSide, defines: { SHADOW_PASS: "" } })

    // Sky + clouds (background: never moved by Placement).
    const skyMat = new THREE.ShaderMaterial({ vertexShader: SKY_VS, fragmentShader: SKY_FS, uniforms: U, side: THREE.BackSide, depthWrite: false, depthTest: false })
    const sky = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 16), skyMat)
    sky.renderOrder = -10; sky.frustumCulled = false
    scene.add(sky)
    const puff = puffTexture()
    const cloudU = { uTex: { value: puff }, uLit: { value: new THREE.Color() }, uShade: { value: new THREE.Color() }, uCamW: { value: new THREE.Vector3() } }
    const cloudMat = new THREE.ShaderMaterial({ vertexShader: CLOUD_VS, fragmentShader: CLOUD_FS, uniforms: { ...U, ...cloudU }, transparent: true, depthWrite: false, ...keepAlpha })
    {
        const r = rng(911), C: number[] = [], R: number[] = []
        for (let k = 0; k < 9; k++) {
            const az = -Math.PI / 2 + (k / 8 - 0.5) * 2.7 + (r() - 0.5) * 0.25, d = 260 + r() * 110, el = 0.04 + r() * 0.16
            const cx = Math.cos(az) * d, cz = Math.sin(az) * d, cy = Math.tan(el) * d
            const W = 24 + r() * 26, n = 12 + Math.floor(r() * 8)
            for (let i = 0; i < n; i++) {
                const ox = (r() - 0.5) * 2 * W, oy = Math.pow(r(), 1.4) * W * 0.6 * (1 - (Math.abs(ox) / W) * 0.6), oz = (r() - 0.5) * W * 0.4
                C.push(cx + ox, cy + oy, cz + oz, (15 + r() * 16) * (1 - oy / (W * 0.9))); R.push(r())
            }
        }
        const cg = cardGeo()
        cg.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0], 3))
        cg.setAttribute("aC", new THREE.InstancedBufferAttribute(new Float32Array(C), 4))
        cg.setAttribute("aR", new THREE.InstancedBufferAttribute(new Float32Array(R), 1))
        cg.instanceCount = R.length
        const clouds = new THREE.Mesh(cg, cloudMat)
        clouds.frustumCulled = false; clouds.renderOrder = -5
        scene.add(clouds)
    }

    // Dust, petals and butterflies live with the meadow (inside root).
    const fx = new THREE.Group()
    root.add(fx)
    const moteU = { uPx: { value: 800 }, uMote: { value: new THREE.Color() } }
    const additive = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor }
    const moteMat = new THREE.ShaderMaterial({ vertexShader: MOTE_VS, fragmentShader: MOTE_FS, uniforms: { ...U, ...moteU }, transparent: true, depthWrite: false, ...additive })
    const petalMat = mk(PETAL_VS, PETAL_FS, { uShadowOn: { value: 0 } }, { side: THREE.DoubleSide, alphaToCoverage: true })
    const flyMat = mk(FLY_VS, FLY_FS, { uShadowOn: { value: 0 } }, { side: THREE.DoubleSide, alphaToCoverage: true })
    const flyGeo = butterflyGeo()
    const fPos = new Float32Array(NB * 4), fDir = new Float32Array(NB * 4), fKind = new Float32Array(NB * 2)
    const aPos = new THREE.InstancedBufferAttribute(fPos, 4), aDir = new THREE.InstancedBufferAttribute(fDir, 4)
    aPos.setUsage(THREE.DynamicDrawUsage); aDir.setUsage(THREE.DynamicDrawUsage)
    flyGeo.setAttribute("aPos", aPos); flyGeo.setAttribute("aDir", aDir); flyGeo.setAttribute("aKind", new THREE.InstancedBufferAttribute(fKind, 2))
    flyGeo.instanceCount = NB
    const flyMesh = new THREE.Mesh(flyGeo, flyMat)
    flyMesh.frustumCulled = false
    fx.add(flyMesh)
    const flies: Fly[] = []
    {
        // Mostly whites and blues, as in a real meadow; fewer orange, yellow and browns.
        const r = rng(4242), mix = [0, 0, 0, 1, 2, 2, 3, 4]
        for (let i = 0; i < NB; i++) {
            fKind[i * 2] = mix[Math.floor(r() * mix.length)]; fKind[i * 2 + 1] = r()
            flies.push({ mode: 0, home: new THREE.Vector3(), p: new THREE.Vector3(), v: new THREE.Vector3(), age: 0, life: 0, k: [r(), r(), r(), r(), r(), r()] })
        }
    }
    let motes: THREE.Points | null = null, petals: THREE.Mesh | null = null
    const buildFx = (glade: THREE.Vector3) => {
        for (const o of [motes, petals]) if (o) { fx.remove(o); o.geometry.dispose() }
        const r = rng(77), B: number[] = [], P: number[] = []
        for (let i = 0; i < N_MOTES; i++) B.push(glade.x + (r() - 0.5) * 22, glade.y + 0.2 + r() * 5, glade.z + 2 + (r() - 0.5) * 18, r())
        const mg = new THREE.BufferGeometry()
        mg.setAttribute("position", new THREE.Float32BufferAttribute(new Array(N_MOTES * 3).fill(0), 3))
        mg.setAttribute("aB", new THREE.Float32BufferAttribute(B, 4))
        motes = new THREE.Points(mg, moteMat); motes.frustumCulled = false
        for (let i = 0; i < N_PETALS; i++) P.push(glade.x + (r() - 0.5) * 22, glade.y + 0.4 + r() * 3, glade.z + (r() - 0.5) * 22, r())
        const pg = cardGeo()
        pg.setAttribute("position", new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0], 3))
        pg.setAttribute("aB", new THREE.InstancedBufferAttribute(new Float32Array(P), 4))
        pg.instanceCount = N_PETALS
        petals = new THREE.Mesh(pg, petalMat); petals.frustumCulled = false
        fx.add(motes, petals)
    }

    // Shadow map: the trees and leaves, rendered once per build/sun.
    let shadowRT: THREE.WebGLRenderTarget | null = null
    const sunCam = new THREE.OrthographicCamera(-19, 19, 19, -19, 1, 170)
    sunCam.layers.set(1)
    let shadowDirty = true

    // Post targets
    const rtOpts = { type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }
    let sceneRT: THREE.WebGLRenderTarget | null = null
    const bloomA = new THREE.WebGLRenderTarget(4, 4, rtOpts), bloomB = new THREE.WebGLRenderTarget(4, 4, rtOpts), raysRT = new THREE.WebGLRenderTarget(4, 4, rtOpts)
    const cocRT = new THREE.WebGLRenderTarget(4, 4, rtOpts), dofRT = new THREE.WebGLRenderTarget(4, 4, rtOpts)
    const postScene = new THREE.Scene(), postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
    const tri = new THREE.BufferGeometry()
    tri.setAttribute("position", new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3))
    const quad = new THREE.Mesh(tri)
    quad.frustumCulled = false
    postScene.add(quad)
    const pm = (fs: string, u: Record<string, THREE.IUniform>) => new THREE.ShaderMaterial({ vertexShader: POST_VS, fragmentShader: fs, uniforms: u, depthTest: false, depthWrite: false })
    const cocM = pm(COC_FS, { tSrc: { value: null }, tDepth: { value: null }, uTx: { value: new THREE.Vector2() }, uNear: { value: NEAR }, uFar: { value: FAR }, uFocus: { value: 5 }, uK: { value: 6 }, uMaxC: { value: DOF_MAXC } })
    const dofM = pm(DOF_FS, { tSrc: { value: null }, uTx: { value: new THREE.Vector2() }, uMaxC: { value: DOF_MAXC } })
    const brightM = pm(BRIGHT_FS, { tSrc: { value: null }, uTx: { value: new THREE.Vector2() } })
    const blurM = pm(BLUR_FS, { tSrc: { value: null }, uDir: { value: new THREE.Vector2() } })
    const raysM = pm(RAYS_FS, { tSrc: { value: null }, uSun: { value: new THREE.Vector2() }, uAspect: { value: 1 } })
    const compM = pm(COMPOSITE_FS, {
        tScene: { value: null }, tDof: { value: null }, tBloom: { value: null }, tRays: { value: null }, uDof: { value: 1 }, uBloom: { value: 0.5 }, uRays: { value: 0.5 }, uRayCol: { value: new THREE.Color() },
        uGrain: { value: 0.03 }, uVig: { value: 0.2 }, uExpo: { value: 1 }, uSat: { value: 1 }, uSeed: { value: 0 }, uFringe: { value: 0.0025 },
    })
    const pass = (m: THREE.ShaderMaterial, target: THREE.WebGLRenderTarget | null) => { quad.material = m; renderer.setRenderTarget(target); renderer.render(postScene, postCam) }
    const simRT = [0, 1].map(() => new THREE.WebGLRenderTarget(SIM_RES, SIM_RES, { type: THREE.HalfFloatType, depthBuffer: false, stencilBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }))
    let simI = 0
    const simM = pm(SIM_FS, {
        uPrev: { value: null }, uRect: U.uSimRect, uDt: { value: 1 / 60 }, uSpring: { value: 1 },
        uB0: { value: new THREE.Vector2() }, uB1: { value: new THREE.Vector2() }, uBrushR: { value: 0.7 }, uBrushOn: { value: 0 },
        uMoveDir: { value: new THREE.Vector2(1, 0) }, uSpeed: { value: 0 },
    })
    U.uSim.value = simRT[0].texture

    // ?? State ????????????????????????????????????????????????????????????????
    let world: Built | null = null, worldKey = "", pendingKey = "", pendingAt = 0
    let tier: Tier = "high", tierKey = ""
    let cssW = 1, cssH = 1, shown = 1, res = 1, bufW = 0, bufH = 0, rtW = 0, rtH = 0
    let visible = true, inView = true, raf = 0, lastDraw = 0, dead = false, lost = false
    let clock = 0, windT = 0, launched = false
    let ema = FRAME_MS, slow = 0, quick = 0
    const ptr = { x: 0, y: 0, cx: 0, cy: 0, inside: false, moved: false, downX: 0, downY: 0, downT: 0, tap: false }
    const brush = { on: false, x: 0, z: 0, dist: 0, prevOk: false, px: 0, pz: 0, speed: 0, dir: new THREE.Vector2(1, 0) }
    let sunKey = ""
    const ray = new THREE.Raycaster()
    const tmp = { v2: new THREE.Vector2(), a: new THREE.Vector3(), b: new THREE.Vector3(), c: new THREE.Vector3(), d: new THREE.Vector3(), q: new THREE.Quaternion(), v4: new THREE.Vector4() }

    const applyCfg = (c: Cfg) => {
        const S = SKIES[c.palette.sky] || SKIES.day, G = GRASS[c.palette.grass] || GRASS.summer, F = BLOOMS[c.palette.flowers] || BLOOMS.wild
        const A = c.advanced
        U.uZen.value.set(S.zen); U.uHor.value.set(S.hor); U.uNad.value.set(S.nad)
        U.uSunCol.value.set(S.sun).multiplyScalar(S.sunI)
        U.uSkyAmb.value.set(S.sky).multiplyScalar(0.55); U.uGndAmb.value.set(S.gnd).multiplyScalar(0.35)
        U.uFogCol.value.set(S.fog); U.uFogDen.value = S.haze * A.haze
        U.uGa.value.set(G.a); U.uGb.value.set(G.b); U.uGdry.value.set(G.dry); U.uGtip.value.set(G.tip); U.uLeafA.value.set(G.leafA); U.uLeafB.value.set(G.leafB)
        F.forEach((h, i) => U.uFl.value[i].set(h))
        cloudU.uLit.value.set(S.cloudLit); cloudU.uShade.value.set(S.cloudShade)
        moteU.uMote.value.set(S.mote)
        const el = THREE.MathUtils.degToRad(clamp(S.elev + A.sunHeight, 3, 85)), az = THREE.MathUtils.degToRad(-24 + A.sunTurn)
        U.uSunDir.value.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).normalize()
        const sk = `${el.toFixed(4)}|${az.toFixed(4)}|${A.shadows}`
        if (sk !== sunKey) { sunKey = sk; shadowDirty = true }
        shadowOn.value = A.shadows ? 1 : 0
        const w = clamp(c.wind, 0, 10)
        U.uWind.value = w * 0.075; U.uWindK.value = w / 10
        const fk = clamp(c.look.focus, 0, 10) / 5
        cocM.uniforms.uFocus.value = clamp(A.focusAt, 0.5, 40)
        cocM.uniforms.uK.value = 5 * fk
        compM.uniforms.uDof.value = fk > 0 ? 1 : 0
        compM.uniforms.uBloom.value = clamp(c.look.glow, 0, 10) * 0.1
        compM.uniforms.uRays.value = clamp(c.look.rays, 0, 10) * 0.14 * S.rays
        compM.uniforms.uRayCol.value.set(S.sun)
        compM.uniforms.uGrain.value = clamp(c.look.grain, 0, 10) * 0.01
        compM.uniforms.uVig.value = clamp(c.look.vignette, 0, 10) * 0.1
        compM.uniforms.uExpo.value = A.exposure * 1.1
        compM.uniforms.uSat.value = A.saturation
    }

    const ensureWorld = (c: Cfg, now: number) => {
        const q = c.advanced.quality
        const tk = q === "auto" ? "auto" : q
        if (tk !== tierKey) { tierKey = tk; tier = q === "auto" ? autoTier() : (q as Tier) }
        const key = JSON.stringify([c.meadow.grass, c.meadow.flowers, c.meadow.trees, c.advanced.seed, tier])
        if (key === worldKey) return
        if (world) { // debounce slider drags: rebuild once the value has settled
            if (key !== pendingKey) { pendingKey = key; pendingAt = now; return }
            if (now - pendingAt < 220) return
        }
        worldKey = key
        const nw = buildWorld(c.meadow, Math.round(c.advanced.seed), tier, mats)
        if (world) { root.remove(world.group); world.dispose() }
        world = nw
        root.add(world.group)
        U.uGlade.value.copy(world.glade); U.uHome.value.copy(world.home)
        buildFx(world.glade)
        homeFlies(c)
        shadowDirty = true
    }

    const homeFlies = (c: Cfg) => {
        if (!world) return
        const n = Math.round(clamp(c.meadow.butterflies, 0, 10) * 2)
        const spots = world.flowerSpots
        flies.forEach((f, i) => {
            if (i < n && spots.length) {
                const s = spots[Math.floor(f.k[0] * spots.length)]
                f.mode = 1; f.home.set(s.x, s.y + 0.45 + f.k[1] * 0.5, s.z)
            } else if (f.mode === 1) f.mode = 0
        })
    }
    let flyCount = -1

    const launchSwarm = (at: THREE.Vector3, count: number) => {
        let made = 0
        for (const f of flies) {
            if (made >= count) break
            if (f.mode === 2 || f.mode === 1) continue
            f.mode = 2; f.age = 0; f.life = 6 + f.k[2] * 4
            f.p.set(at.x + (f.k[3] - 0.5) * 1.2, at.y + f.k[4] * 0.4, at.z + (f.k[5] - 0.5) * 1.2)
            const a = Math.random() * 6.28
            f.v.set(Math.cos(a) * (0.5 + Math.random() * 0.8), 0.8 + Math.random() * 1.1, Math.sin(a) * (0.5 + Math.random() * 0.8))
            made++
        }
    }

    const renderShadow = () => {
        shadowDirty = false
        if (!world) return
        const size = TIERS[tier].shadow
        if (!shadowRT || shadowRT.width !== size) {
            shadowRT?.dispose()
            shadowRT = new THREE.WebGLRenderTarget(size, size, { depthBuffer: true, depthTexture: new THREE.DepthTexture(size, size) })
            shadowRT.depthTexture!.minFilter = THREE.NearestFilter; shadowRT.depthTexture!.magFilter = THREE.NearestFilter
        }
        U.uShadowTx.value = 1 / size
        const sd = U.uSunDir.value
        sunCam.position.copy(sd).multiplyScalar(80)
        sunCam.up.set(0, 1, 0); if (Math.abs(sd.y) > 0.98) sunCam.up.set(0, 0, 1)
        sunCam.lookAt(0, 0, 0); sunCam.updateMatrixWorld(); sunCam.updateProjectionMatrix()
        U.uShadowM.value.multiplyMatrices(sunCam.projectionMatrix, sunCam.matrixWorldInverse)
        // Render in meadow space: undo Placement and the grow-in for this pass.
        const keep = { p: root.position.clone(), q: root.quaternion.clone(), grow: U.uGrow.value, inv: U.uRootInv.value.clone() }
        root.position.set(0, 0, 0); root.quaternion.identity(); root.updateMatrixWorld(true)
        U.uRootInv.value.identity(); U.uGrow.value = 1; U.uPass.value = 1; U.uShadow.value = dummy
        renderer.setRenderTarget(shadowRT); renderer.setClearColor(0xffffff, 1); renderer.clear(true, true, false)
        const swapped: THREE.Mesh[] = []
        world.group.traverse((o) => { if (o instanceof THREE.Mesh && o.material === mats.leaf) { o.material = leafShadowMat; swapped.push(o) } })
        renderer.render(scene, sunCam)
        for (const o of swapped) o.material = mats.leaf
        U.uPass.value = 0; U.uShadow.value = shadowRT.depthTexture as THREE.Texture; U.uGrow.value = keep.grow; U.uRootInv.value.copy(keep.inv)
        root.position.copy(keep.p); root.quaternion.copy(keep.q); root.updateMatrixWorld(true)
    }

    const sizeTargets = () => {
        const T = TIERS[tier]
        const dprCap = Math.min(get().advanced.pixelRatio, T.dpr, 2)
        let k = Math.min(window.devicePixelRatio || 1, dprCap) * clamp(shown, 1, 2)
        if (cssW * cssH * k * k > T.budget) k = Math.max(1, Math.sqrt(T.budget / (cssW * cssH)))
        const w = Math.max(2, Math.round(cssW * k)), h = Math.max(2, Math.round(cssH * k))
        if (w !== bufW || h !== bufH) { bufW = w; bufH = h; renderer.setSize(w, h, false) }
        const sw = Math.max(2, Math.round(bufW * res)), sh = Math.max(2, Math.round(bufH * res))
        const samples = Math.min(T.msaa, maxSamples)
        if (!sceneRT || sw !== rtW || sh !== rtH || sceneRT.samples !== samples) {
            rtW = sw; rtH = sh
            sceneRT?.dispose(); sceneRT?.depthTexture?.dispose()
            sceneRT = new THREE.WebGLRenderTarget(sw, sh, { type: THREE.HalfFloatType, depthBuffer: true, stencilBuffer: false, samples, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthTexture: new THREE.DepthTexture(sw, sh) })
            const hw = Math.max(2, Math.round(sw / 2)), hh = Math.max(2, Math.round(sh / 2))
            cocRT.setSize(hw, hh); dofRT.setSize(hw, hh)
            const qw = Math.max(2, Math.round(sw / 4)), qh = Math.max(2, Math.round(sh / 4))
            bloomA.setSize(qw, qh); bloomB.setSize(qw, qh); raysRT.setSize(qw, qh)
        }
    }

    const glade = () => (world ? world.glade : tmp.d.set(0, 0, 0))

    // ?? Camera ???????????????????????????????????????????????????????????????
    const P0 = new THREE.Vector3(), L0 = new THREE.Vector3(), dir = new THREE.Vector3(), right = new THREE.Vector3()
    const placeCamera = (c: Cfg) => {
        const G = glade(), A = c.advanced
        const aspect = cssW / Math.max(1, cssH)
        const tanRef = Math.tan(THREE.MathUtils.degToRad(clamp(A.fov, 20, 75)) / 2)
        // Contain: keep the reference's horizontal field on narrow frames; Scale zooms.
        const tanV = (tanRef * Math.max(1, REF_ASPECT / aspect)) / (clamp(c.scale, 40, 100) / 100)
        camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.min(tanV, 6)))
        camera.aspect = aspect
        const hx = Math.cos(HERO_AZ), hz = Math.sin(HERO_AZ)
        // Crouched in the meadow, looking across the glade, slowly drifting sideways.
        const sway = Math.sin(clock * 0.085 - 0.55) * MAIN_R * 0.1
        const px = G.x + hx * CAM_D - hz * sway, pz = G.z + hz * CAM_D + hx * sway
        const gy = world ? world.mainShape.top(px, pz) : 0
        P0.set(px, Math.max(gy, G.y - 0.4) + EYE, pz)
        L0.set(G.x, G.y + 1.05, G.z)
        dir.subVectors(P0, L0).normalize()
        const az = Math.atan2(dir.z, dir.x)
        camera.position.copy(P0)
        right.set(-Math.sin(az), 0, Math.cos(az))
        camera.up.set(0, 1, 0)
        camera.lookAt(L0)
        // Placement: lens shift for X/Y, roll for Angle, tilt the meadow about the camera's right axis.
        const pl = c.placement
        camera.rotateZ(THREE.MathUtils.degToRad(clamp(pl.angle, -180, 180)))
        if (pl.x || pl.y) camera.setViewOffset(bufW, bufH, (-pl.x / 100) * bufW, (-pl.y / 100) * bufH, bufW, bufH)
        else camera.clearViewOffset()
        camera.updateProjectionMatrix(); camera.updateMatrixWorld()
        const tilt = THREE.MathUtils.degToRad(clamp(pl.tilt, -90, 90))
        tmp.q.setFromAxisAngle(tmp.c.set(right.x, 0, right.z).normalize(), -tilt)
        root.quaternion.copy(tmp.q)
        root.position.copy(L0).sub(tmp.c.copy(L0).applyQuaternion(tmp.q))
        root.updateMatrixWorld(true)
        U.uRootInv.value.copy(root.matrixWorld).invert()
        U.uCam.value.copy(camera.position).applyMatrix4(U.uRootInv.value)
        cloudU.uCamW.value.copy(camera.position)
        sky.position.copy(camera.position)
    }

    const updateFlies = (dt: number, t: number) => {
        for (let i = 0; i < NB; i++) {
            const f = flies[i], o = i * 4
            if (f.mode === 0) { fPos[o + 3] = 0; continue }
            let scl = 1, rate: number
            if (f.mode === 1) {
                const k = f.k, R = 0.6 + k[3] * 0.9
                const nx = f.home.x + Math.sin(t * (0.45 + k[1] * 0.4) + k[0] * 9) * R + Math.sin(t * 2.3 + k[2] * 5) * 0.08
                const ny = f.home.y + Math.sin(t * (0.9 + k[2] * 0.5) + k[4] * 7) * 0.3 + Math.sin(t * 3.1 + k[0] * 4) * 0.05
                const nz = f.home.z + Math.cos(t * (0.4 + k[5] * 0.4) + k[3] * 5) * R
                f.v.set(nx - f.p.x, ny - f.p.y, nz - f.p.z).divideScalar(Math.max(dt, 1e-3))
                f.p.set(nx, ny, nz); rate = 26 + k[2] * 8
            } else {
                f.age += dt
                const p = f.p, k = f.k
                f.v.x += (Math.sin(p.y * 1.3 + t * 1.7 + k[0] * 9) * 2.2 + U.uWindDir.value.x * 0.5) * dt
                f.v.z += (Math.cos(p.x * 1.1 + t * 1.5 + k[1] * 7) * 2.2 + U.uWindDir.value.y * 0.5) * dt
                f.v.y += (Math.sin(t * 2.3 + k[2] * 11) * 1.4 + 0.25) * dt
                const sp = f.v.length(); if (sp > 2.8) f.v.multiplyScalar(2.8 / sp); if (sp < 0.7) f.v.multiplyScalar(0.7 / Math.max(sp, 1e-3))
                p.addScaledVector(f.v, dt)
                scl = Math.min(1, f.age / 0.25) * clamp((f.life - f.age) / 1.2, 0, 1)
                rate = 30 + k[3] * 8
                if (f.age >= f.life) { f.mode = 0; fPos[o + 3] = 0; continue }
            }
            const yaw = Math.atan2(f.v.x, f.v.z), pitch = -clamp(Math.atan2(f.v.y, Math.hypot(f.v.x, f.v.z)), -0.8, 0.8) * 0.5
            fPos[o] = f.p.x; fPos[o + 1] = f.p.y; fPos[o + 2] = f.p.z; fPos[o + 3] = scl * (0.62 + f.k[4] * 0.3)
            fDir[o] = yaw; fDir[o + 1] = pitch; fDir[o + 2] = rate; fDir[o + 3] = f.k[5]
        }
        aPos.needsUpdate = true; aDir.needsUpdate = true
    }

    // Where the pointer meets the meadow, marched along the view ray over the
    // ground's own heightfield (cheaper than raycasting the terrain each frame).
    // Aimed at mid-blade height, so the blades seen under the cursor are the ones that part.
    const groundUnder = (ndcX: number, ndcY: number, lift = BRUSH_LIFT) => {
        if (!world) return null
        ray.setFromCamera(tmp.v2.set(ndcX, ndcY), camera)
        const o = tmp.b.copy(ray.ray.origin).applyMatrix4(U.uRootInv.value)
        const d = tmp.c.copy(ray.ray.direction).transformDirection(U.uRootInv.value)
        const shape = world.mainShape, top = (x: number, z: number) => shape.top(x, z) + lift
        let t0 = 0.2, t1 = -1
        for (let t = 0.2; t < 40; t += 0.15) {
            if (o.y + d.y * t < top(o.x + d.x * t, o.z + d.z * t)) { t1 = t; break }
            t0 = t
        }
        if (t1 < 0) return null
        for (let k = 0; k < 6; k++) { const m = (t0 + t1) / 2; if (o.y + d.y * m < top(o.x + d.x * m, o.z + d.z * m)) t1 = m; else t0 = m }
        const x = o.x + d.x * t1, z = o.z + d.z * t1
        if (Math.hypot(x, z) > shape.rim(Math.atan2(z, x)) * 0.99) return null
        return { x, z, y: top(x, z), dist: t1 }
    }
    const stepBrush = (c: Cfg, dt: number) => {
        const k = clamp(c.pointer.brush, 0, 10) / 5
        const hit = ptr.inside && k > 0 ? groundUnder(ptr.x, -ptr.y) : null
        if (hit) {
            if (brush.on) {
                const dx = hit.x - brush.x, dz = hit.z - brush.z, o = Math.hypot(dx, dz)
                if (o > 1e-4) brush.dir.set(dx / o, dz / o)
                brush.speed += (o / Math.max(dt, 1e-3) - brush.speed) * 0.3
                brush.prevOk = o < 3; brush.px = brush.x; brush.pz = brush.z
            } else brush.prevOk = false
            brush.on = true; brush.x = hit.x; brush.z = hit.z; brush.dist = hit.dist
        } else brush.on = false
        const u = simM.uniforms
        u.uDt.value = Math.min(dt, 1 / 30)
        u.uSpring.value = clamp(Math.pow(2, (clamp(c.pointer.spring, 0, 10) - 5) / 2.5), 0.2, 4)
        u.uBrushOn.value = brush.on ? 1 : 0
        if (brush.on) {
            u.uB1.value.set(brush.x, brush.z)
            if (brush.prevOk) u.uB0.value.set(brush.px, brush.pz); else u.uB0.value.copy(u.uB1.value)
            u.uMoveDir.value.copy(brush.dir); u.uSpeed.value = brush.speed
            // Reach grows a little with distance, so a far stroke still parts a visible path.
            u.uBrushR.value = (0.55 + Math.min(0.6, brush.dist * 0.04)) * k
        }
        u.uPrev.value = simRT[simI].texture
        simI ^= 1
        pass(simM, simRT[simI])
        U.uSim.value = simRT[simI].texture
    }

    const handleTap = (c: Cfg) => {
        ptr.tap = false
        if (!world || !c.pointer.swarm) return
        const r = host.getBoundingClientRect()
        const nx = ((ptr.cx - r.left) / r.width) * 2 - 1, ny = -(((ptr.cy - r.top) / r.height) * 2 - 1)
        // Same ground march as the brush: they lift off from the grass under the finger.
        const hit = groundUnder(nx, ny, 0.3)
        if (hit) launchSwarm(tmp.a.set(hit.x, hit.y, hit.z), 10)
        else launchSwarm(ray.ray.at(10, tmp.a).applyMatrix4(U.uRootInv.value), 10)
    }

    // ?? Loop ?????????????????????????????????????????????????????????????????
    const draw = (now: number) => {
        const c = get()
        ensureWorld(c, now)
        applyCfg(c)
        if (!world) return
        const dt = lastDraw ? Math.min(0.05, (now - lastDraw) / 1000) : FRAME_MS / 1000
        lastDraw = now
        const grow = c.grow && !reduced
        if (!reduced) { clock += dt; windT += dt * (0.35 + clamp(c.wind, 0, 10) * 0.13) }
        U.uTime.value = reduced ? 0 : clock; U.uWT.value = windT
        U.uGrow.value = grow ? clamp(clock / GROW_S, 0, 1) : 1
        // Once the meadow has grown, a few butterflies lift off in front of the camera.
        if (grow && !launched && clock >= GROW_S + 0.6) {
            launched = true
            const G = glade()
            launchSwarm(tmp.a.set(G.x + Math.cos(HERO_AZ) * 5.5, G.y + 0.4, G.z + Math.sin(HERO_AZ) * 5.5), 10)
        }
        const n = Math.round(clamp(c.meadow.butterflies, 0, 10) * 2)
        if (n !== flyCount) { flyCount = n; homeFlies(c) }
        sizeTargets()
        if (ptr.moved) {
            ptr.moved = false
            const r = host.getBoundingClientRect()
            ptr.x = clamp(((ptr.cx - r.left) / Math.max(1, r.width)) * 2 - 1, -1, 1)
            ptr.y = clamp(((ptr.cy - r.top) / Math.max(1, r.height)) * 2 - 1, -1, 1)
        }
        placeCamera(c)
        if (!reduced) stepBrush(c, dt)
        if (ptr.tap) handleTap(c)
        updateFlies(reduced ? 0 : dt, U.uTime.value)
        moteU.uPx.value = bufH * res / (2 * Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2))
        if (shadowDirty) renderShadow()

        // Scene ? HDR target (with depth for the depth of field)
        const rt = sceneRT as THREE.WebGLRenderTarget
        renderer.setRenderTarget(rt); renderer.setClearColor(0x000000, 0); renderer.clear(true, true, false)
        renderer.render(scene, camera)
        // Depth of field (half res)
        if (compM.uniforms.uDof.value > 0) {
            cocM.uniforms.tSrc.value = rt.texture; cocM.uniforms.tDepth.value = rt.depthTexture; cocM.uniforms.uTx.value.set(1 / rtW, 1 / rtH)
            // The blur scales with the drawn height, so it reads the same at any buffer size.
            cocM.uniforms.uK.value = 5 * (clamp(c.look.focus, 0, 10) / 5) * (cocRT.height / 375)
            pass(cocM, cocRT)
            dofM.uniforms.tSrc.value = cocRT.texture; dofM.uniforms.uTx.value.set(1 / cocRT.width, 1 / cocRT.height)
            pass(dofM, dofRT)
        }
        // Bloom (quarter res) and sun rays
        brightM.uniforms.tSrc.value = rt.texture; brightM.uniforms.uTx.value.set(1 / rtW, 1 / rtH)
        pass(brightM, bloomA)
        const bw = bloomA.width, bh = bloomA.height
        blurM.uniforms.tSrc.value = bloomA.texture; blurM.uniforms.uDir.value.set(1 / bw, 0); pass(blurM, bloomB)
        blurM.uniforms.tSrc.value = bloomB.texture; blurM.uniforms.uDir.value.set(0, 1 / bh); pass(blurM, bloomA)
        blurM.uniforms.tSrc.value = bloomA.texture; blurM.uniforms.uDir.value.set(2.5 / bw, 0); pass(blurM, bloomB)
        blurM.uniforms.tSrc.value = bloomB.texture; blurM.uniforms.uDir.value.set(0, 2.5 / bh); pass(blurM, bloomA)
        tmp.v4.set(U.uSunDir.value.x * 1000 + camera.position.x, U.uSunDir.value.y * 1000 + camera.position.y, U.uSunDir.value.z * 1000 + camera.position.z, 1)
        tmp.v4.applyMatrix4(camera.matrixWorldInverse).applyMatrix4(camera.projectionMatrix)
        const sunVis = tmp.v4.w > 0
        const sx = tmp.v4.x / tmp.v4.w * 0.5 + 0.5, sy = tmp.v4.y / tmp.v4.w * 0.5 + 0.5
        raysM.uniforms.tSrc.value = rt.texture; raysM.uniforms.uSun.value.set(sx, sy); raysM.uniforms.uAspect.value = rtW / rtH
        pass(raysM, raysRT)
        compM.uniforms.tScene.value = rt.texture; compM.uniforms.tDof.value = dofRT.texture; compM.uniforms.tBloom.value = bloomA.texture; compM.uniforms.tRays.value = raysRT.texture
        const raysKeep = compM.uniforms.uRays.value
        if (!sunVis) compM.uniforms.uRays.value = 0
        compM.uniforms.uSeed.value = reduced ? 0 : (compM.uniforms.uSeed.value + 0.6180339) % 1
        pass(compM, null)
        compM.uniforms.uRays.value = raysKeep
    }

    const tick = (now: number) => {
        raf = 0
        if (dead || lost || !visible || !inView) return
        if (!reduced) raf = requestAnimationFrame(tick)
        if (!reduced && lastDraw && now - lastDraw < FRAME_MS - 1.5) return
        const gap = lastDraw ? now - lastDraw : FRAME_MS
        draw(now)
        // Resolution ladder: lower the scene target when frames run long, win it back when quick.
        if (!reduced && gap < 200) {
            ema += (gap - ema) * 0.08
            if (ema > 21) { if (++slow > 30 && res > 0.6) { res = Math.max(0.6, res - 0.1); slow = 0; ema = FRAME_MS } } else slow = 0
            if (ema < 17.6) { if (++quick > 120 && res < 1) { res = Math.min(1, res + 0.05); quick = 0 } } else quick = 0
        }
    }
    const wake = () => { if (!raf && !dead && !lost && visible && inView) raf = requestAnimationFrame(tick) }

    // ?? Events ???????????????????????????????????????????????????????????????
    const ro = new ResizeObserver(() => {
        cssW = Math.max(1, host.clientWidth); cssH = Math.max(1, host.clientHeight)
        shown = host.getBoundingClientRect().width / cssW || 1
        wake()
    })
    ro.observe(host)
    const io = new IntersectionObserver((e) => { inView = e[0]?.isIntersecting ?? true; if (inView) { lastDraw = 0; wake() } })
    io.observe(host)
    const onVis = () => { visible = document.visibilityState !== "hidden"; if (visible) { lastDraw = 0; wake() } }
    document.addEventListener("visibilitychange", onVis)
    const onMove = (e: PointerEvent) => { ptr.cx = e.clientX; ptr.cy = e.clientY; ptr.moved = true; ptr.inside = true; wake() }
    const onLeave = () => { ptr.inside = false; wake() }
    const onDown = (e: PointerEvent) => { ptr.downX = e.clientX; ptr.downY = e.clientY; ptr.downT = performance.now() }
    const onUp = (e: PointerEvent) => {
        if (performance.now() - ptr.downT < 350 && Math.hypot(e.clientX - ptr.downX, e.clientY - ptr.downY) < 8) { ptr.cx = e.clientX; ptr.cy = e.clientY; ptr.tap = true; wake() }
        if (e.pointerType !== "mouse") ptr.inside = false
    }
    host.addEventListener("pointermove", onMove)
    host.addEventListener("pointerleave", onLeave)
    host.addEventListener("pointerdown", onDown)
    host.addEventListener("pointerup", onUp)
    host.addEventListener("pointercancel", onLeave)
    const onLost = (e: Event) => { e.preventDefault(); lost = true; if (raf) cancelAnimationFrame(raf); raf = 0 }
    const onRestored = () => onRestore()
    canvas.addEventListener("webglcontextlost", onLost)
    canvas.addEventListener("webglcontextrestored", onRestored)
    cssW = Math.max(1, host.clientWidth); cssH = Math.max(1, host.clientHeight)
    wake()

    return {
        wake: () => { lastDraw = reduced ? 0 : lastDraw; wake() },
        dispose: () => {
            dead = true
            if (raf) cancelAnimationFrame(raf)
            ro.disconnect(); io.disconnect()
            document.removeEventListener("visibilitychange", onVis)
            host.removeEventListener("pointermove", onMove); host.removeEventListener("pointerleave", onLeave)
            host.removeEventListener("pointerdown", onDown); host.removeEventListener("pointerup", onUp); host.removeEventListener("pointercancel", onLeave)
            canvas.removeEventListener("webglcontextlost", onLost); canvas.removeEventListener("webglcontextrestored", onRestored)
            world?.dispose()
            for (const m of [...Object.values(mats), leafShadowMat, skyMat, cloudMat, moteMat, petalMat, flyMat, cocM, dofM, brightM, blurM, raysM, compM, simM]) m.dispose()
            for (const o of [motes, petals]) o?.geometry.dispose()
            flyGeo.dispose(); sky.geometry.dispose(); tri.dispose(); puff.dispose(); dummy.dispose()
            sceneRT?.depthTexture?.dispose(); sceneRT?.dispose(); shadowRT?.dispose()
            for (const r of [bloomA, bloomB, raysRT, cocRT, dofRT, ...simRT]) r.dispose()
            renderer.dispose()
        },
    }
}

/**
 * @framerSupportedLayoutWidth any
 * @framerSupportedLayoutHeight any
 * @framerIntrinsicWidth 1200
 * @framerIntrinsicHeight 750
 */
export default function LifelikeMeadow(props: LifelikeMeadowProps) {
    const { scale = 100, wind = 5, style } = props
    const cfg: Cfg = {
        palette: { ...DEFAULT_PALETTE, ...props.palette },
        meadow: { ...DEFAULT_MEADOW, ...props.meadow },
        look: { ...DEFAULT_LOOK, ...props.look },
        scale,
        placement: { ...DEFAULT_PLACEMENT, ...props.placement },
        grow: props.grow ?? DEFAULT_GROW,
        pointer: { ...DEFAULT_POINTER, ...props.pointer },
        wind,
        advanced: { ...DEFAULT_ADVANCED, ...props.advanced },
    }
    // Before the first frame (or without WebGL) the frame shows the chosen sky's horizon colour.
    const fill = (SKIES[cfg.palette.sky] || SKIES.day).hor
    const cfgRef = useRef(cfg)
    cfgRef.current = cfg
    const hostRef = useRef<HTMLDivElement>(null)
    const canvasRef = useRef<HTMLCanvasElement>(null)
    const engine = useRef<{ wake: () => void; dispose: () => void } | null>(null)
    const [gen, setGen] = useState(0)

    useEffect(() => {
        const host = hostRef.current, canvas = canvasRef.current
        if (!host || !canvas) return
        const e = startEngine(host, canvas, () => cfgRef.current, () => setGen((g) => g + 1))
        engine.current = e
        return () => { e?.dispose(); engine.current = null }
    }, [gen])
    useEffect(() => { engine.current?.wake() })

    return (
        <div
            ref={hostRef}
            style={{ position: "relative", width: "100%", height: "100%", aspectRatio: `${REF_W} / ${REF_H}`, overflow: "hidden", background: fill, touchAction: "pan-y", ...style }}
        >
            <canvas key={gen} ref={canvasRef} style={{ position: "absolute", inset: 0, width: "100%", height: "100%", display: "block" }} />
        </div>
    )
}

// Control order arranged in the builder.
addPropertyControls(LifelikeMeadow, {
    palette: {
        type: ControlType.Object,
        title: "Palette",
        controls: {
            sky: { type: ControlType.Enum, title: "Sky", options: ["day", "golden", "mist", "dusk"], optionTitles: ["Day", "Golden Hour", "Mist", "Dusk"], defaultValue: "day", description: "Sky colours, sun height and haze." },
            grass: { type: ControlType.Enum, title: "Grass", options: ["summer", "lush", "late", "spring"], optionTitles: ["Summer", "Lush", "Late Summer", "Spring"], defaultValue: "spring", description: "Grass and leaf colours." },
            flowers: { type: ControlType.Enum, title: "Flowers", options: ["wild", "blush", "sunset", "snow"], optionTitles: ["Wildflower", "Blush", "Sunset", "Snow"], defaultValue: "blush", description: "Poppy, lupine and daisy colours." },
        },
    },
    meadow: {
        type: ControlType.Object,
        title: "Meadow",
        controls: {
            grass: { type: ControlType.Number, title: "Grass", min: 0, max: 10, step: 0.5, defaultValue: 7, description: "Blade and seed-head density." },
            flowers: { type: ControlType.Number, title: "Flowers", min: 0, max: 10, step: 0.5, defaultValue: 6, description: "Poppies, lupines and daisies." },
            trees: { type: ControlType.Number, title: "Trees", min: 0, max: 10, step: 0.5, defaultValue: 6, description: "Trees, bushes and ferns round the glade." },
            butterflies: { type: ControlType.Number, title: "Butterflies", min: 0, max: 10, step: 1, defaultValue: 5, description: "Butterflies hovering over the flowers." },
        },
    },
    look: {
        type: ControlType.Object,
        title: "Look",
        controls: {
            focus: { type: ControlType.Number, title: "Depth of Field", min: 0, max: 10, step: 0.1, defaultValue: 5, description: "How soft the foreground and background fall away from the focus. 0 is all sharp." },
            glow: { type: ControlType.Number, title: "Glow", min: 0, max: 10, step: 0.1, defaultValue: 4, description: "Bloom round the sky and highlights." },
            rays: { type: ControlType.Number, title: "Rays", min: 0, max: 10, step: 0.1, defaultValue: 4, description: "Sun rays through the canopy." },
            grain: { type: ControlType.Number, title: "Grain", min: 0, max: 10, step: 0.1, defaultValue: 3, description: "Film grain, stronger in the shadows." },
            vignette: { type: ControlType.Number, title: "Vignette", min: 0, max: 10, step: 0.1, defaultValue: 3, description: "Darkens the corners." },
        },
    },
    scale: { type: ControlType.Number, title: "Scale", unit: "%", min: 40, max: 100, step: 1, defaultValue: 100, description: "How big the scene draws. Below 100% shows more of the glade round it." },
    placement: {
        type: ControlType.Object,
        title: "Placement",
        controls: {
            x: { type: ControlType.Number, title: "X Offset", unit: "%", min: -50, max: 50, step: 0.5, defaultValue: 0, description: "Moves the scene across the frame. Positive is right." },
            y: { type: ControlType.Number, title: "Y Offset", unit: "%", min: -50, max: 50, step: 0.5, defaultValue: 0, description: "Moves the scene down the frame. Positive is down." },
            angle: { type: ControlType.Number, title: "Angle", unit: "�", min: -180, max: 180, step: 1, defaultValue: 0, description: "Turns the view about its centre. Positive is clockwise." },
            tilt: { type: ControlType.Number, title: "Tilt", unit: "�", min: -40, max: 40, step: 1, defaultValue: 0, description: "Leans the meadow. Positive tips its top away from you." },
        },
    },
    grow: { type: ControlType.Boolean, title: "Grow In", enabledTitle: "On", disabledTitle: "Off", defaultValue: true, description: "The meadow grows in round the camera, then a few butterflies take off. Off starts fully grown." },
    pointer: {
        type: ControlType.Object,
        title: "Pointer",
        controls: {
            brush: { type: ControlType.Number, title: "Brush", min: 0, max: 10, step: 0.1, defaultValue: 5, description: "How wide a path the pointer parts through the grass and flowers. 0 turns it off." },
            spring: { type: ControlType.Number, title: "Spring", min: 0, max: 10, step: 0.1, defaultValue: 5, hidden: (p: { brush?: number }) => p.brush === 0, description: "How quickly parted grass springs back upright." },
            swarm: { type: ControlType.Boolean, title: "Tap Swarm", enabledTitle: "On", disabledTitle: "Off", defaultValue: true, description: "Tapping the meadow sends butterflies up from that spot." },
        },
    },
    wind: { type: ControlType.Number, title: "Wind", min: 0, max: 10, step: 0.1, defaultValue: 5, description: "Wind strength and pace through grass, flowers and leaves." },
    advanced: {
        type: ControlType.Object,
        title: "Advanced",
        controls: {
            fov: { type: ControlType.Number, title: "Lens", unit: "�", min: 20, max: 75, step: 1, defaultValue: 38, description: "Vertical field of view at the reference frame." },
            focusAt: { type: ControlType.Number, title: "Focus", unit: "m", min: 0.5, max: 30, step: 0.1, defaultValue: 5, description: "Distance from the camera that is in sharp focus." },
            sunHeight: { type: ControlType.Number, title: "Sun Height", unit: "�", min: -40, max: 30, step: 1, defaultValue: 0, description: "Raises or lowers the sun from the sky's own height." },
            sunTurn: { type: ControlType.Number, title: "Sun Turn", unit: "�", min: -180, max: 180, step: 1, defaultValue: 0, description: "Swings the sun round the glade. 0 is behind it, slightly left, so the grass is backlit." },
            exposure: { type: ControlType.Number, title: "Exposure", min: 0.5, max: 1.8, step: 0.01, defaultValue: 1, description: "Overall brightness before tone mapping." },
            saturation: { type: ControlType.Number, title: "Saturation", min: 0, max: 1.6, step: 0.01, defaultValue: 1.05, description: "Colour intensity after tone mapping." },
            haze: { type: ControlType.Number, title: "Haze", min: 0, max: 4, step: 0.05, defaultValue: 1, description: "Aerial haze over distance, ? the sky's own." },
            shadows: { type: ControlType.Boolean, title: "Shadows", enabledTitle: "On", disabledTitle: "Off", defaultValue: true, description: "Tree shadows across the meadow." },
            quality: { type: ControlType.Enum, title: "Quality", options: ["auto", "low", "medium", "high"], optionTitles: ["Auto", "Low", "Medium", "High"], defaultValue: "auto", description: "Grass count, anti-aliasing and pixel budget. Auto picks by device." },
            pixelRatio: { type: ControlType.Number, title: "Pixel Ratio", min: 1, max: 2, step: 0.05, defaultValue: 1.5, description: "Upper limit on device pixel ratio." },
            seed: { type: ControlType.Number, title: "Seed", min: 1, max: 999, step: 1, defaultValue: 27, description: "Re-rolls the meadow layout." },
        },
    },
})