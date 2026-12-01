'use client';

import { useEffect, useRef } from 'react';

// A drop of amber serum, ray-marched in a fragment shader (no library). Four soft spheres melt into one
// another; the camera reads it with a key light, a dew-green bounce from below and a bright fresnel rim.
// Transparent outside the drop, so the type layers behind it show through.

const VERT = `attribute vec2 p; void main() { gl_Position = vec4(p, 0.0, 1.0); }`;

const FRAG = `precision highp float;
uniform vec2 uRes;
uniform float uTime;
uniform vec2 uMouse;

float smin(float a, float b, float k) {
  float h = clamp(0.5 + 0.5 * (b - a) / k, 0.0, 1.0);
  return mix(b, a, h) - k * h * (1.0 - h);
}

float map(vec3 p) {
  float t = uTime * 0.38;
  vec3 m = vec3(uMouse * 0.28, 0.0);
  float d = length(p - m * 0.35) - 0.82;
  d = smin(d, length(p - vec3(sin(t) * 0.78, cos(t * 1.3) * 0.5, sin(t * 0.7) * 0.3) - m * 0.6) - 0.44, 0.5);
  d = smin(d, length(p - vec3(-cos(t * 0.8) * 0.74, sin(t * 1.1) * 0.62 - 0.1, cos(t) * 0.35) - m * 0.5) - 0.36, 0.5);
  d = smin(d, length(p - vec3(sin(t * 1.7) * 0.32, -0.92 + sin(t) * 0.12, 0.2)) - 0.27, 0.42);
  return d;
}

vec3 normalAt(vec3 p) {
  vec2 e = vec2(0.0015, 0.0);
  return normalize(vec3(
    map(p + e.xyy) - map(p - e.xyy),
    map(p + e.yxy) - map(p - e.yxy),
    map(p + e.yyx) - map(p - e.yyx)));
}

void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5 * uRes) / min(uRes.x, uRes.y);
  vec3 ro = vec3(0.0, 0.0, 4.6);
  vec3 rd = normalize(vec3(uv, -1.55));
  float t = 0.0;
  bool hit = false;
  for (int i = 0; i < 80; i++) {
    float d = map(ro + rd * t);
    if (d < 0.001) { hit = true; break; }
    t += d;
    if (t > 8.0) break;
  }
  if (!hit) { gl_FragColor = vec4(0.0); return; }

  vec3 p = ro + rd * t;
  vec3 n = normalAt(p);
  vec3 v = -rd;
  vec3 l = normalize(vec3(-0.55, 0.85, 0.6));
  float facing = clamp(dot(n, v), 0.0, 1.0);
  float fres = pow(1.0 - facing, 3.0);
  float diff = max(dot(n, l), 0.0);
  float spec = pow(max(dot(n, normalize(l + v)), 0.0), 90.0);

  vec3 deep = vec3(0.55, 0.24, 0.02);   // amber in the thick of the drop
  vec3 core = vec3(0.97, 0.66, 0.18);   // lit serum
  vec3 rim  = vec3(1.0, 0.95, 0.80);
  vec3 dew  = vec3(0.70, 0.86, 0.76);   // the field, bouncing up from below

  vec3 col = mix(deep, core, pow(facing, 1.6) * 0.8 + diff * 0.3);
  // light passing through the thin edge picks up the dew behind it: liquid, not plastic
  col = mix(col, vec3(0.93, 0.84, 0.55), smoothstep(0.55, 1.0, fres) * 0.55);
  // a second, softer window highlight low on the drop
  col += vec3(1.0, 0.92, 0.75) * pow(max(dot(n, normalize(vec3(0.6, -0.35, 0.75) + v)), 0.0), 40.0) * 0.35;
  col += dew * pow(max(dot(n, vec3(0.0, -1.0, 0.25)), 0.0), 2.0) * 0.28;
  col += rim * fres * 0.65;
  col += vec3(1.0) * spec * 1.15;
  float a = 0.94 + fres * 0.06;
  gl_FragColor = vec4(col * a, a);
}`;

export function SerumDrop({ className = '' }: { className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    // No WebGL: mark the canvas; CSS then shows the flat amber drop beside it. (DOM, not state: no effect re-render.)
    const fail = () => canvas.classList.add('failed');
    const gl = canvas.getContext('webgl', { premultipliedAlpha: true, alpha: true, antialias: true });
    if (!gl) {
      fail();
      return;
    }
    const compile = (type: number, src: string) => {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      return gl.getShaderParameter(s, gl.COMPILE_STATUS) ? s : null;
    };
    const vs = compile(gl.VERTEX_SHADER, VERT);
    const fs = compile(gl.FRAGMENT_SHADER, FRAG);
    const prog = gl.createProgram()!;
    if (!vs || !fs) {
      fail();
      return;
    }
    gl.attachShader(prog, vs);
    gl.attachShader(prog, fs);
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      fail();
      return;
    }
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, 'p');
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const uRes = gl.getUniformLocation(prog, 'uRes');
    const uTime = gl.getUniformLocation(prog, 'uTime');
    const uMouse = gl.getUniformLocation(prog, 'uMouse');

    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const scale = Math.min(window.devicePixelRatio || 1, 1.5) * 0.85; // a little under native: smooth on laptops
    const resize = () => {
      const w = Math.max(1, Math.round(canvas.clientWidth * scale));
      const h = Math.max(1, Math.round(canvas.clientHeight * scale));
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.uniform2f(uRes, canvas.width, canvas.height);
    };

    // the drop leans toward the pointer, eased
    const target = { x: 0, y: 0 };
    const mouse = { x: 0, y: 0 };
    const onMove = (e: PointerEvent) => {
      target.x = (e.clientX / window.innerWidth) * 2 - 1;
      target.y = -((e.clientY / window.innerHeight) * 2 - 1);
    };
    window.addEventListener('pointermove', onMove, { passive: true });

    let visible = true;
    const io = new IntersectionObserver(([en]) => (visible = en.isIntersecting));
    io.observe(canvas);

    let raf = 0;
    const t0 = performance.now();
    const frame = (now: number) => {
      raf = requestAnimationFrame(frame);
      if (!visible || document.hidden) return;
      resize();
      mouse.x += (target.x - mouse.x) * 0.05;
      mouse.y += (target.y - mouse.y) * 0.05;
      gl.uniform1f(uTime, still ? 2.2 : (now - t0) / 1000);
      gl.uniform2f(uMouse, still ? 0 : mouse.x, still ? 0 : mouse.y);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
      if (still) cancelAnimationFrame(raf);
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      io.disconnect();
      window.removeEventListener('pointermove', onMove);
    };
  }, []);

  return (
    <>
      <canvas ref={ref} className={`serum ${className}`} aria-hidden="true" />
      <div className={`drop-fallback ${className}`} aria-hidden="true" />
    </>
  );
}
