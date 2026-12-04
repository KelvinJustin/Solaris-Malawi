import { useEffect, useRef } from "react";
import "./flux-lines.css";

const COLORS = ["#e8560a", "#e83f72"] as const;

const VERTEX_SHADER = `#version 300 es
in vec2 aPosition;
void main() {
  gl_Position = vec4(aPosition, 0.0, 1.0);
}`;

const FIELD = `
float hash(vec3 p3) {
  p3 = fract(p3 * 0.1031);
  p3 += dot(p3, p3.zyx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

float smin(float a, float b, float k) {
  float r = exp2(-a / k) + exp2(-b / k);
  return -k * log2(r);
}

float sinlerp(float a, float b, float w) {
  return mix(a, b, (sin(w * 3.14159265 - 3.14159265 / 2.0) + 1.0) / 2.0);
}

float vn(vec2 p, float s, float seed) {
  vec2 cellp = floor(p / s);
  vec2 relp = mod(p, s);
  float g1 = hash(vec3(cellp, seed));
  float g2 = hash(vec3(cellp.x + 1.0, cellp.y, seed));
  float g3 = hash(vec3(cellp.x + 1.0, cellp.y + 1.0, seed));
  float g4 = hash(vec3(cellp.x, cellp.y + 1.0, seed));
  float bx = sinlerp(g1, g2, relp.x / s);
  float tx = sinlerp(g4, g3, relp.x / s);
  return sinlerp(bx, tx, relp.y / s);
}

float dbn(vec2 p, float s, float seed) {
  float o = s / 2.0;
  float n0 = vn(p, s, seed);
  float n1 = vn(p + vec2(o, o), s, seed + 0.1);
  float n2 = vn(p + vec2(-o, o), s, seed + 0.2);
  float n3 = vn(p + vec2(o, -o), s, seed + 0.3);
  float n4 = vn(p + vec2(-o, -o), s, seed + 0.4);
  return (2.0 * n0 + 1.5 * n1 + 1.25 * n2 + 1.125 * n3 + n4) / 7.0;
}
`;

const FRAGMENT_SHADER = `#version 300 es
precision highp float;
uniform vec2 uResolution;
uniform float uTime;
uniform vec2 uFlow;
uniform float uSpeed;
uniform float uScale;
uniform float uTurbulence;
uniform float uFluidity;
uniform float uRimWidth;
uniform float uSharpness;
uniform float uShimmer;
uniform float uGlow;
uniform float uOpacity;
uniform vec3 uColors[2];
uniform float uReveal;
out vec4 outColor;
${FIELD}

vec3 palette(float h) {
  return mix(uColors[0], uColors[1], smoothstep(0.0, 1.0, clamp(h, 0.0, 1.0)));
}

void main() {
  float ref = 700.0 / max(uScale, 0.05);
  vec2 p = gl_FragCoord.xy / uResolution.y * ref;
  float spd = 200.0 * uSpeed;
  vec2 dir = uFlow;
  vec2 perp = vec2(-dir.y, dir.x);
  float distort1 = vn(p + perp * (uTime * spd), 60.0, 10.0) * 50.0 * uTurbulence;
  float distort2 = vn(p - perp * (uTime * spd), 120.0, 15.0) * 100.0 * uTurbulence;
  float peaks = dbn(p + distort1 + dir * (uTime * spd * 0.5), 40.0, 1.0);
  float peaks2 = dbn(p + distort2 - dir * (uTime * spd * 0.5), 40.0, 0.0);
  float field = smin(peaks, peaks2, max(uFluidity, 0.001));

  float slope = length(vec2(dFdx(field), dFdy(field)));
  float gap = abs(field - 0.4);
  float pixels = gap / max(slope, 1e-6);
  float halfBand = max(uRimWidth, 0.001) * 0.5;
  float across = max(gap / halfBand, pixels / 28.0);
  float band = 5.0 * uRimWidth * (1.0 - across);
  float shimmer = vn(p + dir * (uTime * spd * 0.5), 60.0, 12.0) * uShimmer;
  float lit = clamp(band - shimmer, 0.0, 1.0);
  float energy = pow(lit, uSharpness) * uGlow * uReveal;

  vec3 tint = palette(clamp(0.5 + (peaks - peaks2) * 0.8, 0.0, 1.0));
  vec3 light = tint * energy * uOpacity;
  outColor = vec4(light, max(light.r, max(light.g, light.b)));
}`;

function compileShader(
  gl: WebGL2RenderingContext,
  type: number,
  source: string,
): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;

  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;

  console.error("FluxLines shader compilation failed:", gl.getShaderInfoLog(shader));
  gl.deleteShader(shader);
  return null;
}

function createProgram(gl: WebGL2RenderingContext): WebGLProgram | null {
  const vertex = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
  const fragment = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
  if (!vertex || !fragment) {
    if (vertex) gl.deleteShader(vertex);
    if (fragment) gl.deleteShader(fragment);
    return null;
  }

  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    return null;
  }

  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.bindAttribLocation(program, 0, "aPosition");
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);

  if (gl.getProgramParameter(program, gl.LINK_STATUS)) return program;

  console.error("FluxLines program linking failed:", gl.getProgramInfoLog(program));
  gl.deleteProgram(program);
  return null;
}

function hexToRgb(hex: string): [number, number, number] {
  const value = hex.slice(1);
  return [
    Number.parseInt(value.slice(0, 2), 16) / 255,
    Number.parseInt(value.slice(2, 4), 16) / 255,
    Number.parseInt(value.slice(4, 6), 16) / 255,
  ];
}

export default function FluxLines() {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const gl = canvas.getContext("webgl2", {
      alpha: true,
      premultipliedAlpha: true,
      antialias: false,
      depth: false,
      stencil: false,
    });
    if (!gl) {
      console.warn("FluxLines requires WebGL 2; the hero background effect is unavailable.");
      return;
    }

    const program = createProgram(gl);
    if (!program) return;

    const buffer = gl.createBuffer();
    const vertexArray = gl.createVertexArray();
    if (!buffer || !vertexArray) {
      gl.deleteProgram(program);
      if (buffer) gl.deleteBuffer(buffer);
      if (vertexArray) gl.deleteVertexArray(vertexArray);
      return;
    }

    gl.bindVertexArray(vertexArray);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 3, -1, -1, 3]),
      gl.STATIC_DRAW,
    );
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);

    const uniforms = {
      resolution: gl.getUniformLocation(program, "uResolution"),
      time: gl.getUniformLocation(program, "uTime"),
      flow: gl.getUniformLocation(program, "uFlow"),
      speed: gl.getUniformLocation(program, "uSpeed"),
      scale: gl.getUniformLocation(program, "uScale"),
      turbulence: gl.getUniformLocation(program, "uTurbulence"),
      fluidity: gl.getUniformLocation(program, "uFluidity"),
      rimWidth: gl.getUniformLocation(program, "uRimWidth"),
      sharpness: gl.getUniformLocation(program, "uSharpness"),
      shimmer: gl.getUniformLocation(program, "uShimmer"),
      glow: gl.getUniformLocation(program, "uGlow"),
      opacity: gl.getUniformLocation(program, "uOpacity"),
      colors: gl.getUniformLocation(program, "uColors[0]"),
      reveal: gl.getUniformLocation(program, "uReveal"),
    };

    const palette = new Float32Array(COLORS.flatMap(hexToRgb));
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let time = 0;
    let lastTime = 0;
    let frameId = 0;
    let visible = true;

    const render = () => {
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.useProgram(program);
      gl.bindVertexArray(vertexArray);
      gl.uniform2f(uniforms.resolution, canvas.width, canvas.height);
      gl.uniform1f(uniforms.time, time);
      gl.uniform2f(uniforms.flow, 0, -1);
      gl.uniform1f(uniforms.speed, 0.08);
      gl.uniform1f(uniforms.scale, 1.6);
      gl.uniform1f(uniforms.turbulence, 0.55);
      gl.uniform1f(uniforms.fluidity, 0.1);
      gl.uniform1f(uniforms.rimWidth, 0.2);
      gl.uniform1f(uniforms.sharpness, 2.5);
      gl.uniform1f(uniforms.shimmer, 0.25);
      gl.uniform1f(uniforms.glow, 1.2);
      gl.uniform1f(uniforms.opacity, 0.07);
      gl.uniform3fv(uniforms.colors, palette);
      gl.uniform1f(uniforms.reveal, 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    };

    const drawFrame = (now: number) => {
      frameId = 0;
      if (!visible || document.hidden) return;

      const delta = lastTime ? Math.min((now - lastTime) / 1000, 0.05) : 1 / 60;
      lastTime = now;
      if (!reducedMotion) time += delta;
      render();

      if (!reducedMotion) frameId = requestAnimationFrame(drawFrame);
    };

    const wake = () => {
      if (!frameId && visible && !document.hidden) {
        frameId = requestAnimationFrame(drawFrame);
      }
    };

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.max(1, Math.round(container.clientWidth * ratio));
      canvas.height = Math.max(1, Math.round(container.clientHeight * ratio));
      render();
      wake();
    };

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);
    const intersectionObserver = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) {
        lastTime = 0;
        wake();
      } else if (frameId) {
        cancelAnimationFrame(frameId);
        frameId = 0;
      }
    });
    intersectionObserver.observe(container);

    const handleVisibility = () => {
      lastTime = 0;
      wake();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    resize();

    return () => {
      cancelAnimationFrame(frameId);
      resizeObserver.disconnect();
      intersectionObserver.disconnect();
      document.removeEventListener("visibilitychange", handleVisibility);
      gl.deleteProgram(program);
      gl.deleteBuffer(buffer);
      gl.deleteVertexArray(vertexArray);
    };
  }, []);

  return (
    <div ref={containerRef} className="flux-lines-container" aria-hidden="true">
      <canvas ref={canvasRef} className="flux-lines-canvas" />
    </div>
  );
}
