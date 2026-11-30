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

  void main() {
    vec2 uv = gl_FragCoord.xy / resolution;
    vec2 p = (gl_FragCoord.xy - 0.5 * resolution) / min(resolution.x, resolution.y);
    vec2 a = p - vec2(-0.15 + 0.08 * sin(time * 0.18), 0.18);
    vec2 b = p - vec2(0.35, -0.2 + 0.09 * cos(time * 0.14));
    float glow = exp(-4.0 * dot(a, a));
    float warmth = exp(-6.0 * dot(b, b));
    float wave = 0.5 + 0.5 * sin(p.x * 5.0 + p.y * 3.0 + time * 0.16);
    vec3 color = mix(vec3(0.17, 0.025, 0.07), vec3(0.40, 0.055, 0.13), uv.y);
    color += vec3(0.24, 0.08, 0.08) * glow;
    color += vec3(0.29, 0.13, 0.035) * warmth;
    color += vec3(0.018, 0.009, 0.008) * wave;
    gl_FragColor = vec4(color, 1.0);
  }
`;

export function ProjectShader() {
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
  }, []);

  return <canvas ref={canvasRef} className="project__shader" aria-hidden="true" />;
}
