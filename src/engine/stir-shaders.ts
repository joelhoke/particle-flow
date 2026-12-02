import { sampledField } from './shaders';
import { STIR_HISTORY_ROWS, STIR_INTERVAL, STIR_SAMPLES } from './stir-history';

const historyBands = STIR_HISTORY_ROWS - 1;
const codec = /* glsl */`
  // Two bytes per coordinate preserve subpixel motion on ordinary RGBA8 targets.
  vec4 encodePair(vec2 value) {
    vec2 n = floor(clamp(value, 0.0, 1.0) * 65535.0 + 0.5);
    return vec4(floor(n.x / 256.0), mod(n.x, 256.0), floor(n.y / 256.0), mod(n.y, 256.0)) / 255.0;
  }
  vec2 decodePair(vec4 value) {
    return (value.rb * 65280.0 + value.ga * 255.0) / 65535.0;
  }
`;

export const pathShader = /* glsl */`
  ${sampledField}
  ${codec}
  uniform sampler2D positions;
  uniform sampler2D history;
  uniform int head, rows;
  uniform float newestAge, phase, duration, loopMode, aspect;
  uniform mat4 particleToClip;

  vec4 historyAt(int i, int stepsBack) {
    return texelFetch(history, ivec2(i, (head - stepsBack + ${STIR_HISTORY_ROWS}) % ${STIR_HISTORY_ROWS}), 0);
  }

  // Interpolate a fixed age in the circular buffer. This keeps the sampled
  // segment sliding along the path even between two 8 Hz history snapshots.
  vec4 flowPosition(int i, float age) {
    vec4 newer, older;
    float fraction;
    if (age <= newestAge) {
      newer = texelFetch(positions, ivec2(i, 0), 0);
      older = historyAt(i, 0);
      fraction = newestAge > 0.00001 ? age / newestAge : 0.0;
    } else {
      float slot = min((age - newestAge) / ${STIR_INTERVAL}, float(rows - 1));
      int step = int(floor(slot));
      newer = historyAt(i, step);
      older = historyAt(i, min(step + 1, rows - 1));
      fraction = fract(slot);
    }
    if (fraction <= 0.00001) return newer;
    if (fraction >= 0.99999) return older;
    if (newer.w < older.w || older.w < 0.0) return vec4(0.0, 0.0, 0.0, -1.0);
    return mix(newer, older, fraction);
  }

  void main() {
    int i = int(gl_FragCoord.x);
    bool previous = gl_FragCoord.y > 1.0;
    // Interleave age bands among the 256 independent seeds. All bands are
    // represented in each frame, with stable identities in both motion modes.
    float age = float(i % ${historyBands}) * ${STIR_INTERVAL};
    vec3 point;
    if (loopMode > 0.5) {
      float t = fract(phase / TAU - (age + (previous ? ${STIR_INTERVAL} : 0.0)) / duration);
      point = targetPositionAt(texelFetch(seedTexture, ivec2(i, 0), 0), TAU * t);
    } else {
      if (rows == 0) { gl_FragColor = vec4(0.0); return; }
      vec4 end = flowPosition(i, age);
      vec4 start = flowPosition(i, age + ${STIR_INTERVAL});
      // Lifetime resets on a respawn. Never connect the old particle to its
      // new position, even when the jump is short enough to look plausible.
      if (end.w < start.w || start.w < 0.0 || end.w < 0.0) { gl_FragColor = vec4(0.0); return; }
      point = previous ? start.xyz : end.xyz;
    }
    vec4 clip = particleToClip * vec4(point, 1.0);
    if (clip.w <= 0.1) { gl_FragColor = vec4(0.0); return; }
    vec2 extent = vec2(aspect, 1.0);
    vec2 screen = (0.5 + 0.5 * clip.xy / clip.w) * extent;
    // The padded bounds include footprints straddling the frame. Reserve
    // code zero for a missing endpoint and keep offscreen paths offscreen.
    vec2 unit = clamp((screen + 0.5) / (extent + 1.0), 0.0, 1.0);
    gl_FragColor = encodePair((unit * 65534.0 + 1.0) / 65535.0);
  }
`;

export const displacementShader = /* glsl */`
  ${codec}
  uniform sampler2D paths;
  uniform vec2 fieldSize;
  uniform float aspect, influence;

  void main() {
    vec2 extent = vec2(aspect, 1.0);
    vec2 query = gl_FragCoord.xy / fieldSize * extent;
    float reach = mix(0.063, 0.175, influence);
    vec2 motion = vec2(0.0);
    float density = 0.0;
    for (int i = 0; i < ${STIR_SAMPLES}; i++) {
      vec2 end = decodePair(texelFetch(paths, ivec2(i, 0), 0));
      vec2 start = decodePair(texelFetch(paths, ivec2(i, 1), 0));
      if (start.x == 0.0 || end.x == 0.0) continue;
      start = ((start * 65535.0 - 1.0) / 65534.0) * (extent + 1.0) - 0.5;
      end = ((end * 65535.0 - 1.0) / 65534.0) * (extent + 1.0) - 0.5;
      vec2 delta = end - start;
      float along = clamp(dot(query - start, delta) / max(dot(delta, delta), 0.0000001), 0.0, 1.0);
      vec2 offset = query - (start + along * delta);
      float inside = max(0.0, 1.0 - dot(offset, offset) / (reach * reach));
      float kernel = inside * inside * inside;
      float age = (float(i % ${historyBands}) + 0.5) / ${historyBands}.0;
      float memory = 1.0 - smoothstep(0.0, 1.0, age);
      motion += kernel * memory * delta;
      density += kernel * memory;
    }

    // Confidence falls away at sparse edges. Signed velocities from neighbors
    // average in dense regions, allowing adjacent arms to pull opposite ways.
    motion *= (5.4 / ${STIR_INTERVAL}) * influence / (1.8 + density);
    const float maxFold = 0.43;
    motion *= maxFold * inversesqrt(maxFold * maxFold + dot(motion, motion));
    // Bias around an exact 16-bit zero. Decoding stays linear under filtering.
    gl_FragColor = encodePair((motion * 65534.0 + 32768.0) / 65535.0);
  }
`;

export const stirSampling = /* glsl */`
  uniform sampler2D stirMap;
  vec2 stirDisplacement(vec2 screenUv) {
    vec4 bytes = texture2D(stirMap, screenUv);
    return (bytes.rb * 65280.0 + bytes.ga * 255.0 - 32768.0) / 65534.0;
  }
`;
