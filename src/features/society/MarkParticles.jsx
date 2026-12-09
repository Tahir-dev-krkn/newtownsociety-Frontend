"use client";

import { useEffect, useRef } from "react";

/**
 * The door mark, assembling itself out of particles.
 *
 * The shape is drawn once to an offscreen canvas and its opaque pixels are
 * sampled into targets; each particle starts somewhere random and eases to the
 * one it was given. Once they have all settled the loop stops — an animation
 * that keeps running after it has finished is a battery bill, and this sits on
 * the first screen of an app opened on cheap phones.
 *
 * Honours prefers-reduced-motion by drawing the mark outright, no motion.
 */
export default function MarkParticles({ size = 180 }) {
  const canvasRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return undefined;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    const ctx = canvas.getContext("2d");
    ctx.scale(dpr, dpr);

    /* The door, as a path: outer arch with the opening knocked through. */
    const path = new Path2D(
      "M18 50 V28 a14 14 0 0 1 28 0 V50 Z M25 50 V36 a7 7 0 0 1 14 0 V50 Z",
    );
    const dot = new Path2D();
    dot.arc(35.4, 42.5, 2.1, 0, Math.PI * 2);

    const scale = size / 64;
    const drawMark = (context, alpha = 1) => {
      context.save();
      context.scale(scale, scale);
      context.globalAlpha = alpha;
      context.fillStyle = "#f0ad4e";
      context.fill(path, "evenodd");
      context.fill(dot);
      context.restore();
    };

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) {
      drawMark(ctx);
      return undefined;
    }

    /* Sample the shape's opaque pixels into targets. */
    const sampler = document.createElement("canvas");
    sampler.width = size;
    sampler.height = size;
    const sctx = sampler.getContext("2d", { willReadFrequently: true });
    drawMark(sctx);
    const data = sctx.getImageData(0, 0, size, size).data;

    const targets = [];
    /* Every other pixel. At one in three the settled mark read as a cloud
       rather than a door — the shape was right, there was simply not enough
       of it. */
    for (let y = 0; y < size; y += 2) {
      for (let x = 0; x < size; x += 2) {
        if (data[(y * size + x) * 4 + 3] > 128) targets.push({ x, y });
      }
    }

    /* A ceiling, so a larger mark does not mean an unbounded particle count. */
    const MAX = 1200;
    while (targets.length > MAX) targets.splice(Math.floor(Math.random() * targets.length), 1);

    const particles = targets.map((t) => {
      const angle = Math.random() * Math.PI * 2;
      const radius = size * (0.6 + Math.random() * 0.7);
      return {
        sx: size / 2 + Math.cos(angle) * radius,
        sy: size / 2 + Math.sin(angle) * radius,
        tx: t.x,
        ty: t.y,
        /* A head start for some, so the shape gathers rather than snapping. */
        delay: Math.random() * 0.35,
      };
    });

    let frame;
    let start = null;

    /* Timed, not counted. A frame budget means the mark takes twice as long to
       land on a 30fps phone as on a 60fps one, and in a throttled tab it may
       never land at all — this review browser runs rAF at three frames a
       second, where ninety frames is half a minute. Wall clock settles it in
       1.4s wherever it runs. */
    const DURATION = 1400;
    const easeOut = (t) => 1 - Math.pow(1 - t, 3);

    const tick = (now) => {
      if (start === null) start = now;
      const progress = Math.min((now - start) / DURATION, 1);

      ctx.clearRect(0, 0, size, size);
      ctx.fillStyle = "#f0ad4e";

      for (const p of particles) {
        /* Each particle's own slice of the run, so they do not move as one. */
        const own = Math.min(Math.max((progress - p.delay) / (1 - p.delay), 0), 1);
        const e = easeOut(own);
        ctx.fillRect(p.sx + (p.tx - p.sx) * e, p.sy + (p.ty - p.sy) * e, 2.1, 2.1);
      }

      if (progress >= 1) {
        ctx.clearRect(0, 0, size, size);
        drawMark(ctx);
        return;
      }
      frame = requestAnimationFrame(tick);
    };

    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [size]);

  return <canvas ref={canvasRef} className="mark-particles" style={{ width: size, height: size }} aria-hidden="true" />;
}
