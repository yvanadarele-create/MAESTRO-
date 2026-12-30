"use client";

import { useEffect, useRef } from "react";

const vertex = `attribute vec2 p; varying vec2 v; void main(){ v = p*.5+.5; gl_Position = vec4(p,0.,1.); }`;

/**
 * Lights the logo from inside. The picture is the logo itself; the shader adds what a still can't
 * have: it ignites from the centre, energy runs out along the bright veins, a glint travels
 * the ring, and the glass turns slightly towards the pointer.
 */
const fragment = `
precision highp float;
varying vec2 v; uniform sampler2D tex; uniform float t, lit; uniform vec2 look, texel;
const vec2 core = vec2(.500,.475);
const float ratio = 2.2378;
float hash(vec2 p){ return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),f.x),f.y); }
vec3 at(vec2 u){ return texture2D(tex, u).rgb; }
void main(){
  vec2 u = vec2(v.x, 1.-v.y);
  vec2 q = (u-core)*vec2(ratio,1.);
  float d = length(q);
  float body = exp(-pow(d/.52, 4.));
  vec2 bend = look*body*(1.-d*.9)*.017 + (vec2(noise(q*7.+t*.18), noise(q*7.-t*.15+9.))-.5)*.0035*body;
  vec2 s = u - bend;
  vec3 c = at(s);
  float lum = max(c.r,max(c.g,c.b));
  vec3 bloom = (at(s+texel*vec2(9.,0.))+at(s-texel*vec2(9.,0.))+at(s+texel*vec2(0.,9.))+at(s-texel*vec2(0.,9.)))*.25;
  float vein = smoothstep(.34,.95,lum);
  float wobble = noise(q*4.+3.)*.22;
  float w1 = fract((d+wobble)*1.15 - t*.17), w2 = fract((d+wobble)*1.15 - t*.17 + .5);
  float pulse = pow(1.-abs(w1*2.-1.),7.) + .6*pow(1.-abs(w2*2.-1.),11.);
  vec3 hot = mix(vec3(1.,.80,.36), vec3(.72,1.,.22), smoothstep(-.15,.45,q.x+q.y*.7));
  c *= .80 + .10*sin(t*.55);
  c += (c*1.15 + hot*.16) * vein * pulse * body * 1.15;
  c += bloom * bloom * pulse * .30 * body;
  // The ring: a tilted ellipse. Its far half passes behind the glass.
  float a = t*.42; float ca=.8988, sa=-.4384;
  vec2 e = vec2(cos(a)*.725, sin(a)*.115);
  vec2 g = vec2(e.x*ca-e.y*sa, e.x*sa+e.y*ca) + vec2(-.098,.012);
  float front = smoothstep(-.35,.55,sin(a)) + smoothstep(.42,.6,length(g))*.6;
  float glint = exp(-dot(q-g,q-g)*95.);
  float gold = smoothstep(.12,.55,c.r-c.b);
  c += vec3(1.,.82,.42)*glint*gold*min(front,1.)*1.25;
  c += vec3(1.,.78,.34)*exp(-dot(q-g,q-g)*900.)*min(front,1.)*.45;
  float reach = lit*1.75;
  c *= smoothstep(reach, reach-.42, d+noise(q*9.)*.12);
  c += vec3(.75,1.,.28)*exp(-d*d*26.)*(1.-smoothstep(.0,.75,lit))*smoothstep(0.,.12,lit)*.9;
  gl_FragColor = vec4(c, 1.);
}`;

export function Core() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const el = canvas.current!;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const gl = el.getContext("webgl", { alpha: false, antialias: false, powerPreference: "low-power" });
    if (!gl) return;
    const program = gl.createProgram()!;
    for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]] as const) {
      const shader = gl.createShader(type)!;
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    // The still picture stays if this browser can't run the shader.
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return;
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.bindAttribLocation(program, 0, "p");
    gl.vertexAttribPointer(gl.getAttribLocation(program, "p"), 2, gl.FLOAT, false, 0, 0);
    const at = (name: string) => gl.getUniformLocation(program, name);
    const [uT, uLit, uLook, uTexel] = ["t", "lit", "look", "texel"].map(at);

    let frame = 0, start = 0, visible = true, ready = false;
    const look = { x: 0, y: 0, tx: 0, ty: 0 };
    const size = () => {
      const scale = Math.min(devicePixelRatio, 1.75);
      el.width = Math.round(el.clientWidth * scale);
      el.height = Math.round(el.clientHeight * scale);
      gl.viewport(0, 0, el.width, el.height);
    };
    const draw = (now: number) => {
      frame = 0;
      start ||= now;
      const t = (now - start) / 1000;
      look.x += (look.tx - look.x) * 0.045;
      look.y += (look.ty - look.y) * 0.045;
      gl.uniform1f(uT, t);
      gl.uniform1f(uLit, 1 - Math.pow(1 - Math.min(t / 2.8, 1), 3));
      gl.uniform2f(uLook, look.x, look.y);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      run();
    };
    const run = () => { if (!frame && ready && visible && !document.hidden) frame = requestAnimationFrame(draw); };
    const move = (e: PointerEvent) => { look.tx = (e.clientX / innerWidth) * 2 - 1; look.ty = (e.clientY / innerHeight) * 2 - 1; };
    const watch = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; run(); });
    const resize = new ResizeObserver(size);

    const image = new Image();
    image.onload = () => {
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, image);
      for (const [key, value] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, key, value);
      gl.uniform2f(uTexel, 1 / image.width, 1 / image.height);
      size();
      ready = true;
      el.parentElement!.classList.add("lit");
      run();
    };
    image.src = el.clientWidth * devicePixelRatio > 1200 ? "/core.webp" : "/core-small.webp";
    watch.observe(el);
    resize.observe(el);
    addEventListener("pointermove", move, { passive: true });
    document.addEventListener("visibilitychange", run);
    return () => {
      cancelAnimationFrame(frame);
      ready = false;
      image.onload = null;
      watch.disconnect();
      resize.disconnect();
      removeEventListener("pointermove", move);
      document.removeEventListener("visibilitychange", run);
    };
  }, []);
  return (
    <div className="core" aria-hidden="true">
      <img src="/core.webp" srcSet="/core-small.webp 1120w, /core.webp 2240w" sizes="(max-width: 900px) 160vw, 1240px" alt="" width={2240} height={1001} />
      <canvas ref={canvas} />
    </div>
  );
}
