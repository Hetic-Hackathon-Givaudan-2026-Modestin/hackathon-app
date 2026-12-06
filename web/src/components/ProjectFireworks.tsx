import { useEffect, useRef } from 'react';

type Rocket = {
  launchAt: number;
  x: number;
  targetY: number;
  travelTime: number;
  burst: boolean;
};

type Spark = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  lifetime: number;
  color: string;
  radius: number;
};

const colors = ['#ffd27a', '#fff4d6', '#e88b69', '#f7d8b8'];

export function ProjectFireworks() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (motion.matches) return;

    const context = canvas.getContext('2d');
    if (!context) {
      console.warn('Le feu d’artifice ne peut pas être affiché dans ce navigateur.');
      return;
    }

    const rockets: Rocket[] = [
      { launchAt: 0, x: 0.18, targetY: 0.37, travelTime: 430, burst: false },
      { launchAt: 280, x: 0.78, targetY: 0.3, travelTime: 470, burst: false },
      { launchAt: 620, x: 0.42, targetY: 0.23, travelTime: 520, burst: false },
      { launchAt: 980, x: 0.9, targetY: 0.48, travelTime: 440, burst: false },
    ];
    const sparks: Spark[] = [];
    let startedAt = performance.now();
    let frame = 0;
    let lastTime = startedAt;
    let hiddenAt: number | null = null;
    let stopped = false;

    function resize() {
      const ratio = Math.min(window.devicePixelRatio || 1, 1.5);
      const width = Math.max(1, Math.round(window.innerWidth * ratio));
      const height = Math.max(1, Math.round(window.innerHeight * ratio));
      if (canvas!.width !== width || canvas!.height !== height) {
        canvas!.width = width;
        canvas!.height = height;
      }
    }

    function burst(x: number, y: number) {
      for (let index = 0; index < 36; index++) {
        const angle = (Math.PI * 2 * index) / 36 + Math.random() * 0.08;
        const speed = 1.4 + Math.random() * 2.6;
        sparks.push({
          x,
          y,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed,
          age: 0,
          lifetime: 0.8 + Math.random() * 0.55,
          color: colors[Math.floor(Math.random() * colors.length)]!,
          radius: 1.2 + Math.random() * 1.4,
        });
      }
    }

    function draw(now: number) {
      if (document.hidden) return;
      resize();
      const width = canvas!.width;
      const height = canvas!.height;
      const elapsed = now - startedAt;
      const delta = Math.min((now - lastTime) / 1000, 0.04);
      lastTime = now;
      context!.clearRect(0, 0, width, height);
      context!.globalCompositeOperation = 'lighter';

      for (const rocket of rockets) {
        const flight = elapsed - rocket.launchAt;
        if (flight < 0) continue;
        const progress = Math.min(flight / rocket.travelTime, 1);
        const x = rocket.x * width;
        const y = height * (0.88 - (0.88 - rocket.targetY) * progress);
        if (progress < 1) {
          context!.beginPath();
          context!.moveTo(x, y + 12);
          context!.lineTo(x, y);
          context!.strokeStyle = 'rgba(255, 216, 151, 0.55)';
          context!.lineWidth = 2;
          context!.stroke();
          context!.beginPath();
          context!.arc(x, y, 2.4, 0, Math.PI * 2);
          context!.fillStyle = '#fff4d6';
          context!.fill();
        }
        if (!rocket.burst && progress >= 1) {
          rocket.burst = true;
          burst(x, y);
        }
      }

      for (let index = sparks.length - 1; index >= 0; index--) {
        const spark = sparks[index]!;
        spark.age += delta;
        if (spark.age >= spark.lifetime) {
          sparks.splice(index, 1);
          continue;
        }
        spark.x += spark.vx * width * delta * 0.45;
        spark.y += spark.vy * height * delta * 0.45;
        spark.vy += 1.15 * delta;
        const opacity = 1 - spark.age / spark.lifetime;
        context!.globalAlpha = opacity;
        context!.beginPath();
        context!.arc(spark.x, spark.y, spark.radius, 0, Math.PI * 2);
        context!.fillStyle = spark.color;
        context!.shadowColor = spark.color;
        context!.shadowBlur = 10;
        context!.fill();
      }
      context!.globalAlpha = 1;
      context!.shadowBlur = 0;
      context!.globalCompositeOperation = 'source-over';

      if (elapsed < 3200 || sparks.length > 0) frame = requestAnimationFrame(draw);
      else context!.clearRect(0, 0, width, height);
    }

    function onVisibilityChange() {
      cancelAnimationFrame(frame);
      if (document.hidden) {
        hiddenAt = performance.now();
      } else if (hiddenAt !== null) {
        const now = performance.now();
        startedAt += now - hiddenAt;
        hiddenAt = null;
        lastTime = now;
        frame = requestAnimationFrame(drawFrame);
      }
    }

    function onMotionChange() {
      if (!motion.matches) return;
      stopped = true;
      cancelAnimationFrame(frame);
      context!.clearRect(0, 0, canvas!.width, canvas!.height);
    }

    const renderFrame = draw;
    function drawFrame(now: number) {
      if (!stopped) renderFrame(now);
    }

    frame = requestAnimationFrame(drawFrame);
    document.addEventListener('visibilitychange', onVisibilityChange);
    motion.addEventListener('change', onMotionChange);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener('visibilitychange', onVisibilityChange);
      motion.removeEventListener('change', onMotionChange);
      context.clearRect(0, 0, canvas.width, canvas.height);
    };
  }, []);

  return <canvas ref={canvasRef} className="project__fireworks" aria-hidden="true" />;
}
