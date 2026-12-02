import noise from './noise.glsl?raw';

// All temporal deformation is periodic in phase. Flow uses the same target field
// with an independent simulation clock; Loop evaluates this field directly.
function particleField(samplePhase: boolean) {
  return /* glsl */`
${noise}
uniform sampler2D seedTexture;
${samplePhase ? '' : 'uniform float phase;'}
uniform float formation;
uniform float shapeScale;
uniform float depth;
uniform float ringCount;
uniform float spacing;
uniform float thickness;
uniform float amplitude;
uniform float frequency;
uniform float twist;
uniform float radius;
uniform float turbulence;
uniform float noiseScale;
uniform float swirl;
uniform float shapeHold;
const float TAU = 6.28318530718;
vec3 ${samplePhase ? 'targetPositionAt(vec4 s, float phase)' : 'targetPosition(vec4 s)'} {
  float a = s.x * TAU;
  float b = s.y * 2.0 - 1.0;
  float c = s.z * 2.0 - 1.0;
  vec3 p;
  if (formation < 0.5) {
    float ring = floor(s.y * ringCount);
    float rad = 0.45 + ring * spacing + c * thickness;
    rad += amplitude * sin(a * frequency + phase + ring * 0.7);
    p = vec3(cos(a) * rad, sin(a) * rad, sin(a * 3.0 + phase + ring) * depth * 0.35 + (s.w - 0.5) * depth * 0.4);
  } else if (formation < 1.5) {
    p = vec3((s.x * 2.0 - 1.0) * 3.2, b * 2.1, c * thickness);
    p.z += sin(p.x * frequency * 0.4 + phase) * amplitude + cos(p.y * 2.0 - phase) * depth * 0.5;
    p.y += sin(p.x * 1.3 + phase) * amplitude * 0.3;
  } else if (formation < 2.5) {
    float strand = floor(s.z * 3.0);
    float t = b * 2.7;
    float angle = t * twist + strand * TAU / 3.0 + phase;
    float width = 0.95 + (fract(s.z * 3.0) - 0.5) * (0.5 + thickness * 3.0);
    p = vec3(cos(angle) * width + sin(t + phase) * amplitude, t, sin(angle) * width * depth);
  } else if (formation < 3.5) {
    float rad = sqrt(s.y) * radius;
    float arm = floor(s.x * 4.0);
    float angle = arm * TAU / 4.0 + rad * twist + phase + (fract(s.x * 4.0) - 0.5) * (0.08 + thickness * 2.0);
    p = vec3(cos(angle) * rad, sin(angle) * rad, (rad / radius - 0.5) * depth * 2.0 + c * thickness);
    p.z += sin(angle * frequency + phase) * amplitude * 0.3;
  } else {
    float z = b;
    float disk = sqrt(max(0.0, 1.0 - z * z));
    float rad = pow(s.z, 0.3333333) * radius;
    p = vec3(disk * cos(a), disk * sin(a), z * (0.4 + depth)) * rad;
    p.y += sin(p.x * frequency * 0.35 + phase) * amplitude;
  }
  vec3 offset = vec3(cos(phase), sin(phase), sin(phase + 1.1));
  vec3 q = p * noiseScale + offset;
  vec3 n = vec3(snoise(q), snoise(q + 19.1), snoise(q + 47.7));
  p += n * turbulence * (0.25 + (1.0 - shapeHold) * 0.75);
  float turn = swirl * sin(phase);
  p.xy = mat2(cos(turn), -sin(turn), sin(turn), cos(turn)) * p.xy;
  return p * shapeScale;
}
`;
}

// Render and simulation shaders use the live phase uniform. The Loop ripple
// lookup evaluates the same paths at both ends of each sampled interval.
export const field = particleField(false);
export const sampledField = particleField(true);

export const velocityShader = /* glsl */`
${field}
uniform float dt;
uniform vec3 pointerPosition;
uniform float pointerForce;
uniform float pointerRadius;
void main() {
  vec2 uv = gl_FragCoord.xy / resolution.xy;
  vec4 s = texture2D(seedTexture, uv);
  vec4 pos = texture2D(texturePosition, uv);
  vec3 v = texture2D(textureVelocity, uv).xyz;
  float life = 12.0 + s.w * 12.0;
  if (pos.w + dt >= life || length(pos.xyz) > 14.0 * shapeScale) {
    gl_FragColor = vec4(0.0); return;
  }
  vec3 target = targetPosition(s);
  vec3 q = pos.xyz * noiseScale + vec3(sin(phase), cos(phase), phase * 0.2);
  vec3 wind = vec3(snoise(q + 7.0), snoise(q + 37.0), snoise(q + 67.0));
  vec3 force = (target - pos.xyz) * (0.15 + shapeHold * 7.0);
  force += wind * turbulence * 2.5;
  force += vec3(-pos.y, pos.x, 0.0) * swirl * 0.45;
  vec3 delta = pointerPosition - pos.xyz;
  float distanceToPointer = length(delta);
  force += delta / max(distanceToPointer, 0.15) * pointerForce * (1.0 - smoothstep(0.0, pointerRadius, distanceToPointer));
  v = (v + force * dt) * exp(-dt * 1.8);
  float speedLimit = 5.0;
  v *= min(1.0, speedLimit / max(length(v), 0.001));
  gl_FragColor = vec4(v, 0.0);
}
`;
export const positionShader = /* glsl */`
${field}
uniform float dt;
void main() {
  vec2 uv = gl_FragCoord.xy / resolution.xy;
  vec4 s = texture2D(seedTexture, uv);
  vec4 p = texture2D(texturePosition, uv);
  vec3 v = texture2D(textureVelocity, uv).xyz;
  float life = 12.0 + s.w * 12.0;
  if (p.w < 0.0) {
    gl_FragColor = vec4(targetPosition(s), s.w * life); return;
  }
  if (p.w + dt >= life || length(p.xyz) > 14.0 * shapeScale) {
    gl_FragColor = vec4(targetPosition(s), 0.0); return;
  }
  gl_FragColor = vec4(p.xyz + v * dt, p.w + dt);
}
`;
export const vertexShader = /* glsl */`
${field}
attribute vec2 reference;
attribute vec4 seed;
uniform sampler2D positions;
uniform float loopMode;
uniform float pointSize;
uniform float sizeVariation;
uniform float pixelRatio;
uniform float gradientMode;
varying float vGradient;
varying float vOpacity;
void main() {
  vec4 sim = texture2D(positions, reference);
  vec3 p = loopMode > 0.5 ? targetPosition(seed) : sim.xyz;
  float life = 12.0 + seed.w * 12.0;
  vOpacity = loopMode > 0.5 ? 1.0 : smoothstep(0.0, 0.55, sim.w) * (1.0 - smoothstep(life - 0.55, life, sim.w));
  if (gradientMode < 0.5) vGradient = clamp(length(p.xy) / (3.5 * shapeScale), 0.0, 1.0);
  else if (gradientMode < 1.5) vGradient = clamp(p.y / (6.0 * shapeScale) + 0.5, 0.0, 1.0);
  else vGradient = clamp(p.z / (4.0 * shapeScale) + 0.5, 0.0, 1.0);
  vec4 mv = modelViewMatrix * vec4(p, 1.0);
  gl_Position = projectionMatrix * mv;
  gl_PointSize = clamp(pointSize * pixelRatio * mix(1.0, 0.35 + seed.z * 1.3, sizeVariation) * 8.0 / max(1.0, -mv.z), 0.5, 32.0);
}
`;
export const fragmentShader = /* glsl */`
uniform vec3 colorA;
uniform vec3 colorB;
uniform vec3 colorC;
uniform float opacity;
uniform float glow;
varying float vGradient;
varying float vOpacity;
void main() {
  float d = length(gl_PointCoord - 0.5) * 2.0;
  if (d > 1.0) discard;
  float core = 1.0 - smoothstep(0.25, 0.9, d);
  float halo = exp(-d * d * 3.0) * 0.6;
  vec3 color = vGradient < 0.5 ? mix(colorA, colorB, vGradient * 2.0) : mix(colorB, colorC, (vGradient - 0.5) * 2.0);
  gl_FragColor = vec4(color * (1.0 + glow * 0.6), mix(core, halo + core * 0.55, glow) * opacity * vOpacity);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;
