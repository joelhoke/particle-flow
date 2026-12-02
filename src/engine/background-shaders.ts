import { field } from './shaders';
import { loopRippleDriver } from './loop-ripple';
import { stirSampling } from './stir-field';

// Each complex pair holds the cosine and sine moments of one angular harmonic.
const pulseProfile = /* glsl */`
  varying vec3 pulseGroup;
  varying vec4 moments12, moments34, moments56, moments78;
  varying vec4 waterTravel;
  uniform float shapePulse;
  vec2 multiplyDirections(vec2 a, vec2 b) {
    return vec2(a.x * b.x - a.y * b.y, a.x * b.y + a.y * b.x);
  }
`;

export const stillBackgroundVertex = /* glsl */`
  varying vec2 screenUv;
  void main() {
    screenUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

export const movingBackgroundVertex = /* glsl */`
  ${field}
  uniform sampler2D positions;
  uniform float loopMode, aspect;
  uniform vec2 placement;
  uniform mat4 particleWorld;
  uniform vec2 probeUv[6];
  varying vec2 screenUv;
  varying vec3 center, arm, crest, edge;
  #ifdef WATER_RIPPLE
    ${pulseProfile}
    ${loopRippleDriver}
    uniform sampler2D flowRippleState;
  #endif

  // Coordinates use screen heights for both axes. The third component is
  // signed view-space depth so face-on wave sheets also drive the color field.
  vec3 projectProbe(vec2 reference, mat4 particleView) {
    vec4 seed = texture2D(seedTexture, reference);
    vec3 p;
    if (loopMode > 0.5) {
      p = targetPosition(seed);
    } else {
      vec4 state = texture2D(positions, reference);
      p = state.xyz;
      // Fade each driver toward its respawn point as the corresponding dot fades.
      float life = 12.0 + seed.w * 12.0;
      float fading = smoothstep(life - 0.85, life, state.w);
      if (fading > 0.0) p = mix(p, targetPosition(seed), fading);
    }
    vec4 view = particleView * vec4(p, 1.0);
    vec4 clip = projectionMatrix * view;
    vec2 xy = clip.xy * vec2(aspect, 1.0) * 0.5 / max(0.3, clip.w);
    float z = (view.z - particleView[3].z) / max(1.0, abs(particleView[3].z));
    return clamp(vec3(xy - placement * vec2(aspect, 1.0), z), -1.5, 1.5);
  }
  #ifdef WATER_RIPPLE
    // The same particle prefix exists at every density. Evaluate the profile on
    // the four background vertices, keeping the per-pixel work independent of count.
    const int sampleCount = 256;
    vec2 quietMoment(vec2 moment) {
      return moment * smoothstep(0.065, 0.20, length(moment));
    }
    void measurePulseGroup(mat4 particleView) {
      ivec2 dims = textureSize(seedTexture, 0);
      vec2 samples[sampleCount];
      vec2 origin = vec2(0.0);
      float sumSquared = 0.0;
      for (int i = 0; i < sampleCount; i++) {
        vec2 ref = (vec2(i % dims.x, i / dims.x) + 0.5) / vec2(dims);
        samples[i] = projectProbe(ref, particleView).xy;
        origin += samples[i];
        sumSquared += dot(samples[i], samples[i]);
      }
      origin /= float(sampleCount);
      pulseGroup = vec3(origin, sqrt(max(0.0, sumSquared / float(sampleCount) - dot(origin, origin))));
      if (shapePulse < 0.5) return;
      float totalWeight = 0.0;
      moments12 = vec4(0.0); moments34 = vec4(0.0);
      moments56 = vec4(0.0); moments78 = vec4(0.0);
      for (int i = 0; i < sampleCount; i++) {
        vec2 offset = samples[i] - origin;
        float weight = dot(offset, offset);
        vec2 axis = offset * inversesqrt(max(weight, 0.0000001));
        vec2 h2 = multiplyDirections(axis, axis);
        vec2 h3 = multiplyDirections(h2, axis);
        vec2 h4 = multiplyDirections(h2, h2);
        moments12 += weight * vec4(axis, h2);
        moments34 += weight * vec4(h3, h4);
        moments56 += weight * vec4(multiplyDirections(h4, axis), multiplyDirections(h3, h3));
        moments78 += weight * vec4(multiplyDirections(h4, h3), multiplyDirections(h4, h4));
        totalWeight += weight;
      }
      float inv = 1.0 / max(totalWeight, 0.000001);
      moments12 = vec4(quietMoment(inv * moments12.xy), quietMoment(inv * moments12.zw));
      moments34 = vec4(quietMoment(inv * moments34.xy), quietMoment(inv * moments34.zw));
      moments56 = vec4(quietMoment(inv * moments56.xy), quietMoment(inv * moments56.zw));
      moments78 = vec4(quietMoment(inv * moments78.xy), quietMoment(inv * moments78.zw));
    }
  #endif
  void main() {
    screenUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
    mat4 particleView = viewMatrix * particleWorld;
    vec3 a = projectProbe(probeUv[0], particleView);
    vec3 b = projectProbe(probeUv[1], particleView);
    vec3 c = projectProbe(probeUv[2], particleView);
    vec3 d = projectProbe(probeUv[3], particleView);
    vec3 e = projectProbe(probeUv[4], particleView);
    vec3 f = projectProbe(probeUv[5], particleView);
    center = (a + b + c + d + e + f) / 6.0;
    arm = (a - b) * 0.5;
    crest = (c - d) * 0.5;
    edge = (e - f) * 0.5;
    #ifdef WATER_RIPPLE
      measurePulseGroup(particleView);
      if (loopMode > 0.5) {
        vec3 loop = loopRippleMotion(phase);
        // A repeating loop can contain waves emitted during its previous cycle.
        waterTravel = vec4(loop.xy, 10000.0, loop.z);
      } else {
        waterTravel = vec4(texture2D(flowRippleState, vec2(0.5)).rgb, 1.0);
      }
    #endif
  }
`;

export const backgroundFragment = /* glsl */`
  varying vec2 screenUv;
  #ifdef MESH_STIR
    ${stirSampling}
  #endif
  uniform vec3 startColor, endColor, accentColor;
  uniform float mode, angle, aspect, ditherStrength, grain;
  uniform vec2 placement;
  const float TAU = 6.28318530718;

  // A 3-by-3 color lattice, with curved grid lines and smoothly interpolated patches.
  vec3 across(vec3 left, vec3 mid, vec3 right, float x) {
    return mix(mix(left, mid, smoothstep(0.0, 0.5, x)), right, smoothstep(0.5, 1.0, x));
  }
  vec3 gradientColor(vec2 p, vec2 extent) {
    if (mode > 2.5) {
      vec2 grid = p / extent + 0.5;
      grid += vec2(0.13 * sin(4.8 * grid.y + 1.9 * grid.x),
                   0.16 * sin(3.8 * grid.x - 2.1 * grid.y));
      vec3 bottom = across(startColor, mix(startColor, endColor, 0.35), endColor, grid.x);
      vec3 middle = across(mix(startColor, accentColor, 0.35), endColor, mix(endColor, accentColor, 0.45), grid.x);
      vec3 top = across(accentColor, mix(accentColor, startColor, 0.18), startColor, grid.x);
      return across(bottom, middle, top, grid.y);
    }
    float t = 0.0;
    if (mode > 1.5) {
      t = 2.0 * length(p) / length(extent);
    } else if (mode > 0.5) {
      vec2 direction = vec2(cos(angle), sin(angle));
      t = 0.5 + dot(p, direction) / dot(extent, abs(direction));
    }
    return mix(startColor, endColor, clamp(t, 0.0, 1.0));
  }

  #ifdef PARTICLE_RESPONSE
    uniform float response, influence, formation, phase, frequency, spacing, ringCount, twist, amplitude;
    varying vec3 center, arm, crest, edge;
    #ifdef WATER_RIPPLE
      ${pulseProfile}
      float pulseDistance(vec2 q, float r) {
        if (shapePulse < 0.5) return r;
        vec2 axis = q / max(r, 0.00001);
        vec2 h2 = multiplyDirections(axis, axis);
        vec2 h3 = multiplyDirections(h2, axis);
        vec2 h4 = multiplyDirections(h2, h2);
        float profile = 0.36 * dot(axis, moments12.xy) + 0.85 * dot(h2, moments12.zw)
                      + 0.54 * dot(h3, moments34.xy) + 0.68 * dot(h4, moments34.zw)
                      + 0.42 * dot(multiplyDirections(h4, axis), moments56.xy)
                      + 0.36 * dot(multiplyDirections(h3, h3), moments56.zw)
                      + 0.30 * dot(multiplyDirections(h4, h3), moments78.xy)
                      + 0.25 * dot(multiplyDirections(h4, h4), moments78.zw);
        float size = max(pulseGroup.z, 0.001);
        // Crests leave the center together, stretch toward arms near the object,
        // then gradually lose their directional bias as they travel into open space.
        float expansion = size * r / (size + r);
        float reach = r / (size + 0.28);
        return r - expansion * exp(-0.65 * reach * reach) * profile * inversesqrt(1.0 + profile * profile);
      }

      vec3 emittedColor(float emission) {
        float stop = mod(emission, 3.0);
        // Spend a little time at each selected hue, including across the 3 → 1 seam.
        float blend = smoothstep(0.08, 0.92, fract(stop));
        if (stop < 1.0) return mix(startColor, endColor, blend);
        if (stop < 2.0) return mix(endColor, accentColor, blend);
        return mix(accentColor, startColor, blend);
      }

      vec3 waterColor(vec2 q, vec2 warped, vec2 extent) {
        float r = length(q);
        float distance = pulseDistance(q, r);
        // A crest advances one wavelength per unit of measured particle travel.
        // Keeping this spacing fixed while the particles turn prevents the
        // entire wave field from expanding and contracting together.
        float pitch = clamp(0.14 + 0.09 * spacing - 0.002 * ringCount, 0.12, 0.21) * waterTravel.w;
        float wavelengths = distance / pitch;
        // Every pixel receives the color that left the source this many
        // wavelengths ago. The first wave in Flow brings color 1 into still water.
        float emission = waterTravel.x - min(wavelengths, waterTravel.z);
        float angleInWave = -TAU * emission;
        // The shorter crest and broader trough refract the original color field.
        float crestSlope = sin(angleInWave) * (0.80 + 0.20 * cos(angleInWave));
        float arrival = smoothstep(0.0, 0.42, waterTravel.z - wavelengths);
        float attenuation = exp(-1.50 * distance);
        float source = smoothstep(0.0, 0.18 * pitch, r);
        float bend = (0.125 + 0.055 * amplitude) * waterTravel.y * arrival * attenuation * source;
        vec2 normal = mode < 1.5 ? vec2(cos(angle), sin(angle)) : q / max(r, 0.00001);
        vec3 fieldColor = gradientColor(warped + normal * (bend * crestSlope), extent);
        // Crests carry the full stop color near their source; the underlying
        // gradient shows through between crests and as each wave spreads out.
        float fromStop = abs(fract(emission + 0.5) - 0.5);
        float crest = 1.0 - smoothstep(0.08, 0.50, fromStop);
        float reach = max(0.42, pulseGroup.z + 0.12);
        float spread = 1.0 - smoothstep(reach, reach + 0.85, distance);
        float moving = smoothstep(0.0, 0.34, waterTravel.y);
        float emitter = 1.0 - smoothstep(0.02, 0.32, wavelengths);
        float coverage = max(emitter, moving * arrival) * spread * mix(0.72, 1.0, crest);
        return mix(fieldColor, emittedColor(emission), coverage);
      }
    #endif

    mat2 rotateField(float a) {
      return mat2(cos(a), -sin(a), sin(a), cos(a));
    }
    // The original ring response for Follow formation with Ripples unchecked.
    vec2 ringOffset(vec2 q, vec2 gradientAxis) {
      float r = length(q);
      float pitch = clamp(0.105 + 0.18 * spacing + 0.1 * length(arm.xy) - 0.006 * ringCount, 0.095, 0.35);
      float band = sin((r - 0.50 * length(arm.xy)) * TAU / pitch - phase + 2.0 * crest.z);
      float displacement = (0.10 + amplitude * 0.075) * band;
      vec2 normal = mode < 1.5 ? gradientAxis : q / max(r, 0.12);
      return normal * displacement;
    }
    vec2 warpedPoint(vec2 p, vec2 extent) {
      vec2 q = p - 0.42 * center.xy;
      vec2 gradientAxis = vec2(cos(angle), sin(angle));
      if (response < 1.5) {
        // A vortex arm supplies the rotating axis directly. Using vectors avoids
        // an angular discontinuity at +/-pi and keeps partial influence periodic.
        vec2 axis = vec2(cos(phase), sin(phase));
        if (formation > 2.5 && formation < 3.5) {
          // Both opposite pairs observe the same rotation a quarter turn apart.
          axis = arm.xy + vec2(crest.y, -crest.x) * 0.35 + 0.025 * axis;
          axis /= sqrt(dot(axis, axis) + 0.0001);
        } else {
          axis = rotateField(arm.x - crest.y + edge.z) * axis;
        }
        vec2 pivot = 0.18 * edge.xy + vec2(0.08, -0.06);
        q = mat2(axis.x, -axis.y, axis.y, axis.x) * (q - pivot);
        // The mesh curls more near the core; the linear fill keeps a straight axis.
        if (mode > 2.5) q = rotateField((0.85 + crest.z) * exp(-4.0 * dot(q, q))) * q;
        return q + pivot;
      }
      if (response < 2.5) {
        #ifdef WATER_RIPPLE
          return p; // The wave field is applied once from its measured source below.
        #else
          return q + ringOffset(q, gradientAxis);
        #endif
      }
      if (response < 3.5) {
        float traveling = q.x * (3.0 + 1.15 * frequency) + phase;
        float crestHeight = sin(traveling + 2.8 * crest.z + 1.5 * edge.x + sin(q.y * 4.0 + center.z));
        vec2 normal = mode < 1.5 ? gradientAxis : vec2(0.18, 1.0);
        return q + normal * crestHeight * (0.10 + 0.15 * amplitude) + 0.12 * arm.xy;
      }
      if (response < 4.5) {
        float fold = q.y * (5.0 + twist * 1.2) + phase + 2.0 * arm.z;
        vec2 normal = mode < 1.5 ? gradientAxis : vec2(1.0, 0.22);
        return q + normal * (0.17 * cos(fold) + 0.07 * sin(2.0 * fold + 2.0 * q.x + crest.x));
      }
      vec2 drift = vec2(sin(3.5 * q.y + edge.x * 4.0 + phase),
                        cos(3.0 * q.x + arm.y * 4.0 - phase));
      return q + 0.17 * drift + 0.30 * crest.xy;
    }
  #endif

  float hashPixel(uvec2 pixel) {
    uint n = pixel.x * 1597334677u ^ pixel.y * 3812015801u;
    n = (n ^ (n >> 16u)) * 2246822519u;
    return float(n ^ (n >> 13u)) / 4294967295.0;
  }
  void main() {
    vec2 extent = vec2(aspect, 1.0);
    vec2 point = (screenUv - 0.5) * extent;
    vec2 meshPoint = point;
    #ifdef MESH_STIR
      vec2 drag = stirDisplacement(screenUv);
      meshPoint -= drag;
    #endif
    vec3 color = gradientColor(meshPoint, extent);
    #ifdef PARTICLE_RESPONSE
      vec2 p = point - placement * extent;
      #ifdef WATER_RIPPLE
        vec2 fromSource = p - pulseGroup.xy;
        #ifdef MESH_STIR
          // Backtrace each passing crest through the same local displacement as
          // the mesh. Ease in from the emitter so it stays at the group's center.
          fromSource -= drag * smoothstep(0.0, max(0.05, 2.0 * length(drag)), length(fromSource));
          vec2 warped = meshPoint;
        #else
          vec2 warped = warpedPoint(p, extent);
        #endif
        color = mix(color, waterColor(fromSource, warped, extent), influence);
      #else
        color = mix(color, gradientColor(warpedPoint(p, extent), extent), influence);
      #endif
    #endif
    gl_FragColor = vec4(color, 1.0);
    #include <colorspace_fragment>
    // Apply fixed screen-space texture after display encoding.
    uvec2 pixel = uvec2(gl_FragCoord.xy);
    float dither = hashPixel(pixel) - 0.5;
    float textureGrain = hashPixel(pixel + uvec2(517u, 233u)) - 0.5;
    gl_FragColor.rgb += vec3(dither * ditherStrength / 255.0 + textureGrain * grain * 0.14);
  }
`;
