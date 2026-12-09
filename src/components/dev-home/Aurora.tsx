"use client";

import { useEffect, useRef } from "react";
import { Renderer, Program, Mesh, Triangle } from "ogl";
import { useMotionPreferences } from "@/components/motion-preferences";

/**
 * Fundo "aurora" em WebGL (ogl), na linha do Aurora do React Bits.
 * Lê a cor de destaque do tema, pausa fora da tela e fica parado com "Reduzir animações".
 */
const VERT = `attribute vec2 position; void main(){ gl_Position = vec4(position, 0.0, 1.0); }`;
const FRAG = `
precision highp float;
uniform float uTime; uniform vec2 uRes; uniform vec3 uA; uniform vec3 uB; uniform float uAlpha;
vec3 perm(vec3 x){ return mod(((x*34.0)+1.0)*x, 289.0); }
float snoise(vec2 v){
  const vec4 C = vec4(0.211324865405187, 0.366025403784439, -0.577350269189626, 0.024390243902439);
  vec2 i = floor(v + dot(v, C.yy)); vec2 x0 = v - i + dot(i, C.xx);
  vec2 i1 = (x0.x > x0.y) ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
  vec4 x12 = x0.xyxy + C.xxzz; x12.xy -= i1; i = mod(i, 289.0);
  vec3 p = perm(perm(i.y + vec3(0.0, i1.y, 1.0)) + i.x + vec3(0.0, i1.x, 1.0));
  vec3 m = max(0.5 - vec3(dot(x0,x0), dot(x12.xy,x12.xy), dot(x12.zw,x12.zw)), 0.0); m = m*m; m = m*m;
  vec3 x = 2.0 * fract(p * C.www) - 1.0; vec3 h = abs(x) - 0.5; vec3 ox = floor(x + 0.5); vec3 a0 = x - ox;
  m *= 1.79284291400159 - 0.85373472095314 * (a0*a0 + h*h);
  vec3 g; g.x = a0.x * x0.x + h.x * x0.y; g.yz = a0.yz * x12.xz + h.yz * x12.yw;
  return 130.0 * dot(m, g);
}
void main(){
  vec2 uv = gl_FragCoord.xy / uRes;
  float t = uTime * 0.08;
  float n = snoise(vec2(uv.x * 1.6 + t, t * 0.7)) * 0.5 + 0.5;
  float n2 = snoise(vec2(uv.x * 2.4 - t * 1.3, t + 4.0)) * 0.5 + 0.5;
  float band = 0.62 + (n - 0.5) * 0.34;
  float intensity = smoothstep(band - 0.42, band + 0.02, uv.y) * (1.0 - smoothstep(band + 0.02, band + 0.38, uv.y));
  vec3 col = mix(uA, uB, clamp(uv.x * 0.8 + n2 * 0.5 - 0.15, 0.0, 1.0));
  float a = intensity * (0.55 + n2 * 0.45) * uAlpha;
  gl_FragColor = vec4(col * a, a);
}`;

function readAccent(): [number, number, number] {
  const probe = document.createElement("span");
  probe.style.color = "var(--accent)";
  document.body.appendChild(probe);
  const rgb = getComputedStyle(probe).color.match(/[\d.]+/g)?.map(Number) ?? [139, 92, 246];
  probe.remove();
  return [rgb[0]! / 255, rgb[1]! / 255, rgb[2]! / 255];
}

/** Nos modos Equilibrado e Desempenho não cria WebGL: só um degradê estático e leve. */
export function Aurora({ className = "" }: { className?: string }) {
  const { lite } = useMotionPreferences();
  if (lite) return <div aria-hidden="true" className={`pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_70%_60%_at_30%_0%,color-mix(in_srgb,var(--accent)_14%,transparent),transparent)] ${className}`} />;
  return <AuroraCanvas className={className} />;
}

function AuroraCanvas({ className = "" }: { className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  const { reduceMotion } = useMotionPreferences();

  useEffect(() => {
    const host = ref.current;
    if (!host) return;
    let renderer: Renderer;
    try {
      renderer = new Renderer({ alpha: true, premultipliedAlpha: true, antialias: false, dpr: Math.min(window.devicePixelRatio, 1.5) });
    } catch {
      return; // Sem WebGL: o fundo em CSS continua aparecendo.
    }
    const gl = renderer.gl;
    gl.clearColor(0, 0, 0, 0);
    gl.canvas.style.width = "100%";
    gl.canvas.style.height = "100%";
    host.appendChild(gl.canvas);

    const [r, g, b] = readAccent();
    const dark = document.documentElement.classList.contains("dark");
    const program = new Program(gl, {
      vertex: VERT,
      fragment: FRAG,
      transparent: true,
      uniforms: {
        uTime: { value: 0 },
        uRes: { value: [1, 1] },
        uA: { value: [r, g, b] },
        uB: { value: [0.22, 0.74, 0.97] },
        uAlpha: { value: dark ? 0.85 : 0.45 },
      },
    });
    const mesh = new Mesh(gl, { geometry: new Triangle(gl), program });

    const resize = () => {
      renderer.setSize(host.clientWidth, host.clientHeight);
      program.uniforms.uRes!.value = [gl.canvas.width, gl.canvas.height];
    };
    const ro = new ResizeObserver(resize);
    ro.observe(host);
    resize();

    let visible = true;
    const io = new IntersectionObserver(([entry]) => { visible = !!entry?.isIntersecting; });
    io.observe(host);

    let frame = 0;
    const start = performance.now();
    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      if (!visible || document.hidden) return;
      program.uniforms.uTime!.value = (now - start) / 1000;
      renderer.render({ scene: mesh });
    };
    if (reduceMotion) {
      program.uniforms.uTime!.value = 12;
      renderer.render({ scene: mesh });
    } else {
      frame = requestAnimationFrame(loop);
    }

    return () => {
      cancelAnimationFrame(frame);
      ro.disconnect();
      io.disconnect();
      gl.canvas.remove();
      gl.getExtension("WEBGL_lose_context")?.loseContext();
    };
  }, [reduceMotion]);

  return <div ref={ref} aria-hidden="true" className={`pointer-events-none absolute inset-0 ${className}`} />;
}
