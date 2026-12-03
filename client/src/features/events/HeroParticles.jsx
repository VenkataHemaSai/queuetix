import { useEffect, useRef } from "react";

const field = {
  particleCount: 58,
  speed: 8,
  connectionDistance: 112,
  pointerRadius: 148,
};

export function HeroParticles({
  particleCount = field.particleCount,
  speed = field.speed,
  connectionDistance = field.connectionDistance,
  pointerRadius = field.pointerRadius,
}) {
  const canvasRef = useRef(null);

  useEffect(() => {
    if (typeof ResizeObserver !== "function") return;
    const canvas = canvasRef.current;
    const context = canvas.getContext("2d");
    if (!context) return;

    const hero = canvas.parentElement.parentElement;
    const tint = getComputedStyle(canvas).color;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    const lowMemory = navigator.deviceMemory > 0 && navigator.deviceMemory <= 2;
    const nodes = [];
    const pointer = {
      x: 0,
      y: 0,
      targetX: 0,
      targetY: 0,
      inside: false,
      strength: 0,
    };
    const lineRangeSquared = connectionDistance ** 2;
    const nearRangeSquared = pointerRadius ** 2;
    let width = 0;
    let height = 0;
    let inView = typeof IntersectionObserver !== "function";
    let frame = 0;
    let previousTime;

    function segment(a, b, opacity) {
      context.globalAlpha = opacity;
      context.beginPath();
      context.moveTo(a.x, a.y);
      context.lineTo(b.x, b.y);
      context.stroke();
    }

    function draw(strength) {
      context.clearRect(0, 0, width, height);
      context.strokeStyle = tint;
      context.lineWidth = 0.8;
      for (const [index, node] of nodes.entries()) {
        for (let next = index + 1; next < nodes.length; next += 1) {
          const other = nodes[next];
          const distanceSquared =
            (node.x - other.x) ** 2 + (node.y - other.y) ** 2;
          if (distanceSquared < lineRangeSquared) {
            const distance = Math.sqrt(distanceSquared) / connectionDistance;
            segment(node, other, (1 - distance) * 0.5);
          }
        }
        if (strength > 0.01) {
          const distanceSquared =
            (node.x - pointer.x) ** 2 + (node.y - pointer.y) ** 2;
          if (distanceSquared < nearRangeSquared) {
            const distance = Math.sqrt(distanceSquared) / pointerRadius;
            segment(node, pointer, (1 - distance) * strength * 0.58);
          }
        }
      }
      context.fillStyle = tint;
      for (const node of nodes) {
        context.globalAlpha = node.opacity;
        context.beginPath();
        context.arc(node.x, node.y, node.radius, 0, Math.PI * 2);
        context.fill();
      }
      context.globalAlpha = 1;
    }

    function resize() {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      if (!width || !height) return;
      const scale = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(width * scale);
      canvas.height = Math.round(height * scale);
      context.setTransform(scale, 0, 0, scale, 0, 0);

      const count = Math.min(
        particleCount,
        Math.round((width * height) / 7800),
      );
      const columns = Math.max(
        1,
        Math.ceil(Math.sqrt((count * width) / height)),
      );
      const rows = Math.max(1, Math.ceil(count / columns));
      nodes.length = 0;
      for (let index = 0; index < count; index += 1) {
        const direction = Math.random() * Math.PI * 2;
        const velocity = speed * (0.5 + Math.random() * 0.5);
        nodes.push({
          x: (((index % columns) + Math.random()) / columns) * width,
          y: ((Math.floor(index / columns) + Math.random()) / rows) * height,
          vx: Math.cos(direction) * velocity,
          vy: Math.sin(direction) * velocity,
          radius: 1 + Math.random() * 1.1,
          opacity: 0.4 + Math.random() * 0.3,
        });
      }
      draw(0);
      canvas.dataset.ready = "";
      syncAnimation();
    }

    function tick(time) {
      frame = requestAnimationFrame(tick);
      if (previousTime !== undefined && time - previousTime < 15) return;
      const elapsed =
        previousTime === undefined
          ? 0
          : Math.min((time - previousTime) / 1000, 0.05);
      previousTime = time;
      const easing = 1 - Math.exp(-elapsed * 9);
      pointer.x += (pointer.targetX - pointer.x) * easing;
      pointer.y += (pointer.targetY - pointer.y) * easing;
      pointer.strength += (Number(pointer.inside) - pointer.strength) * easing;

      for (const node of nodes) {
        const dx = pointer.x - node.x;
        const dy = pointer.y - node.y;
        const pull =
          pointer.strength > 0.01
            ? pointer.strength *
              Math.max(0, 1 - Math.hypot(dx, dy) / pointerRadius) *
              0.13
            : 0;
        node.x += (node.vx + dx * pull) * elapsed;
        node.y += (node.vy + dy * pull) * elapsed;
        if (node.x < 0 || node.x > width) {
          node.x = Math.max(0, Math.min(width, node.x));
          node.vx *= -1;
        }
        if (node.y < 0 || node.y > height) {
          node.y = Math.max(0, Math.min(height, node.y));
          node.vy *= -1;
        }
      }
      draw(pointer.strength);
    }

    function syncAnimation() {
      const animate =
        width &&
        height &&
        inView &&
        !document.hidden &&
        !motion.matches &&
        !lowMemory;
      if (animate && !frame) frame = requestAnimationFrame(tick);
      if (!animate && frame) {
        cancelAnimationFrame(frame);
        frame = 0;
        previousTime = undefined;
        pointer.inside = false;
        pointer.strength = 0;
        draw(0);
      }
    }

    function move(event) {
      if (!frame || event.pointerType !== "mouse") return;
      const bounds = canvas.getBoundingClientRect();
      pointer.targetX = event.clientX - bounds.left;
      pointer.targetY = event.clientY - bounds.top;
      if (!pointer.inside && pointer.strength < 0.02) {
        pointer.x = pointer.targetX;
        pointer.y = pointer.targetY;
      }
      pointer.inside = true;
    }
    function leave() {
      pointer.inside = false;
    }

    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(canvas);
    let intersection;
    if (typeof IntersectionObserver === "function") {
      intersection = new IntersectionObserver(([entry]) => {
        inView = entry.isIntersecting;
        syncAnimation();
      });
      intersection.observe(hero);
    }
    resize();
    motion.addEventListener("change", syncAnimation);
    document.addEventListener("visibilitychange", syncAnimation);
    hero.addEventListener("pointermove", move, { passive: true });
    hero.addEventListener("pointerleave", leave);

    return () => {
      cancelAnimationFrame(frame);
      resizeObserver.disconnect();
      intersection?.disconnect();
      motion.removeEventListener("change", syncAnimation);
      document.removeEventListener("visibilitychange", syncAnimation);
      hero.removeEventListener("pointermove", move);
      hero.removeEventListener("pointerleave", leave);
      delete canvas.dataset.ready;
    };
  }, [particleCount, speed, connectionDistance, pointerRadius]);

  return (
    <div className="qt-hero-network" aria-hidden="true">
      <canvas ref={canvasRef} />
      <svg
        viewBox="0 0 600 440"
        preserveAspectRatio="xMidYMid slice"
        focusable="false"
      >
        <path
          d="M19 42 103 78 161 18M19 42 41 135 103 78 149 157 41 135M103 78 221 90 161 18M149 157 221 90 254 174 149 157M349 44 406 126 459 43 349 44M406 126 513 141 459 43 553 27M513 141 582 194 554 266 513 141M84 337 143 291 206 356 113 417 84 337 206 356M277 391 333 305 414 366 277 391M414 366 489 298 554 393 414 366"
          fill="none"
          stroke="currentColor"
          opacity=".27"
        />
        <path
          d="M19 42h.01M103 78h.01M161 18h.01M41 135h.01M149 157h.01M221 90h.01M254 174h.01M349 44h.01M406 126h.01M459 43h.01M513 141h.01M553 27h.01M582 194h.01M554 266h.01M84 337h.01M143 291h.01M206 356h.01M113 417h.01M277 391h.01M333 305h.01M414 366h.01M489 298h.01M554 393h.01"
          stroke="currentColor"
          strokeWidth="3"
          strokeLinecap="round"
          opacity=".5"
        />
      </svg>
    </div>
  );
}
