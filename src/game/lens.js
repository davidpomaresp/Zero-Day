// @ts-check

/**
 * Final screen pass: vignette, chromatic aberration that grows toward the edges
 * and with speed, and a little film grain. Cheap, and hides the low-poly look.
 */
export const LensShader = {
  uniforms: {
    tDiffuse: { value: null },
    time: { value: 0 },
    speed: { value: 0 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float time;
    uniform float speed;
    varying vec2 vUv;
    float rand(vec2 co) { return fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 d = vUv - 0.5;
      float r2 = dot(d, d);
      vec2 off = d * r2 * (0.012 + speed * 0.02);
      vec3 c = vec3(
        texture2D(tDiffuse, vUv + off).r,
        texture2D(tDiffuse, vUv).g,
        texture2D(tDiffuse, vUv - off).b);
      c *= 1.0 - smoothstep(0.18, 0.75, r2 * 1.6);
      c += (rand(vUv * 700.0 + time) - 0.5) * 0.035;
      gl_FragColor = vec4(c, 1.0);
    }`,
};
