import { useEffect, useRef } from 'react';

const vertexSource = `
  attribute vec2 position;
  void main() {
    gl_Position = vec4(position, 0.0, 1.0);
  }
`;

const fragmentSource = `
  precision mediump float;
  uniform vec2 resolution;
  uniform float time;
  uniform float lightPalette;

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    float a = fract(sin(dot(i, vec2(127.1, 311.7))) * 43758.5453);
    float b = fract(sin(dot(i + vec2(1.0, 0.0), vec2(127.1, 311.7))) * 43758.5453);
    float c = fract(sin(dot(i + vec2(0.0, 1.0), vec2(127.1, 311.7))) * 43758.5453);
    float d = fract(sin(dot(i + vec2(1.0), vec2(127.1, 311.7))) * 43758.5453);
    return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
  }

  void main() {
    vec2 uv = gl_FragCoord.xy / resolution;
    vec2 p = (gl_FragCoord.xy - 0.5 * resolution) / min(resolution.x, resolution.y);
    float drift = time * 0.08;
    float cloud = noise(p * 2.8 + vec2(drift, -drift));
    cloud += 0.5 * noise(p * 5.6 - vec2(drift * 0.5, drift));
    vec2 warp = p + 0.12 * vec2(sin(p.y * 5.0 + drift), cos(p.x * 4.0 - drift));
    vec2 a = warp - vec2(-0.15 + 0.1 * sin(drift), 0.18);
    vec2 b = warp - vec2(0.3, -0.2 + 0.1 * cos(drift));
    float glow = exp(-3.3 * dot(a, a));
    float warmth = exp(-5.0 * dot(b, b));
    float silk = pow(0.5 + 0.5 * sin(warp.x * 12.0 + warp.y * 5.0 + cloud * 3.0 + drift), 7.0);
    float halo = 1.0 - smoothstep(0.002, 0.014, abs(length(warp + vec2(0.05, 0.1)) - 0.46));
    vec3 color = mix(vec3(0.12, 0.015, 0.045), vec3(0.37, 0.045, 0.12), uv.y);
    color += vec3(0.26, 0.07, 0.08) * glow;
    color += vec3(0.30, 0.13, 0.04) * warmth;
    color += vec3(0.045, 0.021, 0.012) * cloud;
    color += vec3(0.05, 0.025, 0.012) * silk;
    color += vec3(0.10, 0.065, 0.035) * halo;
    vec3 light = vec3(0.98, 0.95, 0.93);
    light -= vec3(0.05, 0.09, 0.08) * glow;
    light -= vec3(0.00, 0.045, 0.08) * warmth;
    light -= vec3(0.015, 0.018, 0.015) * cloud;
    light += vec3(0.018, 0.012, 0.008) * silk;
    color = mix(color, light, lightPalette);
    gl_FragColor = vec4(color, 1.0);
  }
`;

export function ProjectShader({ light = false }: { light?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let dispose = () => {};

    function start() {
      dispose();
      dispose = () => {};
      if (motion.matches || !canvas) return;

      canvas.style.visibility = 'hidden';
      const gl = canvas.getContext('webgl', { alpha: false, antialias: false });
      if (!gl) {
        console.warn('Le fond WebGL est indisponible ; le dégradé CSS est utilisé.');
        return;
      }

      function compile(type: number, source: string): WebGLShader | null {
        const shader = gl!.createShader(type);
        if (!shader) return null;
        gl!.shaderSource(shader, source);
        gl!.compileShader(shader);
        if (!gl!.getShaderParameter(shader, gl!.COMPILE_STATUS)) {
          console.warn('Compilation du fond WebGL impossible.', gl!.getShaderInfoLog(shader));
          gl!.deleteShader(shader);
          return null;
        }
        return shader;
      }

      const vertex = compile(gl.VERTEX_SHADER, vertexSource);
      const fragment = compile(gl.FRAGMENT_SHADER, fragmentSource);
      const program = gl.createProgram();
      const buffer = gl.createBuffer();
      if (!vertex || !fragment || !program || !buffer) {
        console.warn('Initialisation du fond WebGL impossible.');
        if (vertex) gl.deleteShader(vertex);
        if (fragment) gl.deleteShader(fragment);
        if (program) gl.deleteProgram(program);
        if (buffer) gl.deleteBuffer(buffer);
        return;
      }
      gl.attachShader(program, vertex);
      gl.attachShader(program, fragment);
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
        console.warn('Liaison du fond WebGL impossible.', gl.getProgramInfoLog(program));
        gl.deleteShader(vertex);
        gl.deleteShader(fragment);
        gl.deleteProgram(program);
        gl.deleteBuffer(buffer);
        return;
      }
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
      const position = gl.getAttribLocation(program, 'position');
      gl.enableVertexAttribArray(position);
      gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
      const resolution = gl.getUniformLocation(program, 'resolution');
      const time = gl.getUniformLocation(program, 'time');
      const lightPalette = gl.getUniformLocation(program, 'lightPalette');
      gl.uniform1f(lightPalette, light ? 1 : 0);
      let frame = 0;
      let startedAt = performance.now();

      function draw(now: number) {
        if (!canvas || !gl || document.hidden) return;
        const width = Math.max(1, Math.round(canvas.clientWidth * Math.min(window.devicePixelRatio || 1, 1.5)));
        const height = Math.max(1, Math.round(canvas.clientHeight * Math.min(window.devicePixelRatio || 1, 1.5)));
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
          gl.viewport(0, 0, width, height);
        }
        gl.uniform2f(resolution, width, height);
        gl.uniform1f(time, (now - startedAt) / 1000);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        canvas.style.visibility = '';
        frame = requestAnimationFrame(draw);
      }
      function onVisibilityChange() {
        cancelAnimationFrame(frame);
        if (!document.hidden) {
          startedAt = performance.now();
          frame = requestAnimationFrame(draw);
        }
      }
      function onContextLost(event: Event) {
        event.preventDefault();
        cancelAnimationFrame(frame);
        canvas!.style.visibility = 'hidden';
        console.warn('Contexte WebGL perdu ; le dégradé CSS est utilisé.');
      }
      function onContextRestored() {
        start();
      }
      canvas.addEventListener('webglcontextlost', onContextLost);
      canvas.addEventListener('webglcontextrestored', onContextRestored);
      document.addEventListener('visibilitychange', onVisibilityChange);
      frame = requestAnimationFrame(draw);
      dispose = () => {
        cancelAnimationFrame(frame);
        document.removeEventListener('visibilitychange', onVisibilityChange);
        canvas.removeEventListener('webglcontextlost', onContextLost);
        canvas.removeEventListener('webglcontextrestored', onContextRestored);
        gl.deleteBuffer(buffer);
        gl.deleteProgram(program);
        gl.deleteShader(vertex);
        gl.deleteShader(fragment);
        canvas.style.visibility = 'hidden';
      };
    }

    start();
    motion.addEventListener('change', start);
    return () => {
      motion.removeEventListener('change', start);
      dispose();
    };
  }, [light]);

  return <canvas ref={canvasRef} className={`project__shader${light ? ' project__shader--ambient' : ''}`} aria-hidden="true" />;
}
