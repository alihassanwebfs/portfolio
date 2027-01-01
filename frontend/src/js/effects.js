'use strict';

// 3D scene and pointer effects. Purely decorative: the page works without it.
(() => {
  const root = document.documentElement;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(pointer: fine)').matches;
  let paused = calm || localStorage.getItem('motion') === 'off';
  const pointer = { x: 0, y: 0 };

  /* Scroll progress */
  const bar = document.querySelector('.progress');
  const progress = () => bar.style.setProperty('--p', scrollY / Math.max(1, root.scrollHeight - innerHeight));
  addEventListener('scroll', progress, { passive: true });
  progress();

  /* Tilt cards and cursor glow (mouse only) */
  const glow = document.querySelector('.glow');
  if (fine && !calm) {
    addEventListener('pointermove', (event) => {
      pointer.x = event.clientX / innerWidth - 0.5;
      pointer.y = event.clientY / innerHeight - 0.5;
      glow.style.setProperty('--x', `${event.clientX}px`);
      glow.style.setProperty('--y', `${event.clientY}px`);
    }, { passive: true });

    document.querySelectorAll('.tilt, .holo').forEach((card) => {
      card.addEventListener('pointermove', (event) => {
        if (paused) return;
        const box = card.getBoundingClientRect();
        const x = event.clientX - box.left;
        const y = event.clientY - box.top;
        const strength = card.classList.contains('holo') ? 28 : 8;
        card.style.setProperty('--rx', `${(0.5 - y / box.height) * strength}deg`);
        card.style.setProperty('--ry', `${(x / box.width - 0.5) * strength}deg`);
        card.style.setProperty('--mx', `${x}px`);
        card.style.setProperty('--my', `${y}px`);
      });
      card.addEventListener('pointerleave', () => {
        for (const name of ['--rx', '--ry', '--mx', '--my']) card.style.removeProperty(name);
      });
    });
  }

  /* Particle planet with skills in orbit */
  const canvas = document.getElementById('orbit');
  const context = canvas.getContext('2d');
  if (!context) return;

  const COLORS = ['#c8ff3d', '#36e6ff', '#8b5cff', '#ff4ecd'];
  const count = innerWidth < 700 ? 260 : 520;
  // A golden-angle spiral spreads the points evenly over a sphere.
  const points = Array.from({ length: count }, (_, i) => {
    const y = 1 - (2 * (i + 0.5)) / count;
    const radius = Math.sqrt(1 - y * y);
    const angle = i * Math.PI * (3 - Math.sqrt(5));
    return [Math.cos(angle) * radius, y, Math.sin(angle) * radius];
  });
  const satellites = ['JavaScript', 'Node.js', 'Express', 'MySQL', 'Odoo', 'HTML', 'CSS']
    .map((label, i, all) => ({ label, phase: (i / all.length) * Math.PI * 2, lane: i % 2 }));

  let width = 0;
  let height = 0;
  let time = 0;
  let visible = true;
  let frame = 0;

  function resize() {
    const ratio = Math.min(devicePixelRatio || 1, 2);
    width = canvas.clientWidth;
    height = canvas.clientHeight;
    canvas.width = width * ratio;
    canvas.height = height * ratio;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    draw();
  }

  // Rotate around Y, then X, then apply perspective.
  function project([x, y, z], spin, lean, radius) {
    const x1 = x * Math.cos(spin) - z * Math.sin(spin);
    const z1 = x * Math.sin(spin) + z * Math.cos(spin);
    const y1 = y * Math.cos(lean) - z1 * Math.sin(lean);
    const z2 = y * Math.sin(lean) + z1 * Math.cos(lean);
    const scale = 3.2 / (3.2 - z2);
    return { x: width / 2 + x1 * radius * scale, y: height / 2 + y1 * radius * scale, z: z2, scale };
  }

  function draw() {
    context.clearRect(0, 0, width, height);
    const radius = Math.min(width, height) * 0.33;
    const spin = time * 0.22 + pointer.x * 1.2;
    const lean = -0.35 + pointer.y * 0.8;

    points.forEach((point, i) => {
      const p = project(point, spin, lean, radius);
      context.globalAlpha = 0.18 + ((p.z + 1) / 2) * 0.75;
      context.fillStyle = COLORS[Math.floor((i / count) * COLORS.length)];
      context.fillRect(p.x, p.y, 2.2 * p.scale, 2.2 * p.scale);
    });

    satellites.forEach((satellite) => {
      const reach = satellite.lane ? 1.65 : 1.42;
      const angle = satellite.phase + time * (satellite.lane ? 0.28 : 0.4);
      const height3d = satellite.lane ? 0.42 : -0.3;
      const p = project(
        [Math.cos(angle) * reach, Math.sin(angle) * height3d, Math.sin(angle) * reach],
        pointer.x * 0.8, lean * 0.5, radius,
      );
      context.globalAlpha = 0.35 + Math.max(0, p.z + 0.9) * 0.4;
      context.font = `700 ${Math.round(12 * p.scale)}px "Space Grotesk", sans-serif`;
      const label = satellite.label;
      const w = context.measureText(label).width + 18;
      const x = Math.min(Math.max(p.x - w / 2, 2), width - w - 2);
      context.fillStyle = '#12101f';
      context.strokeStyle = COLORS[satellite.phase * 10 % COLORS.length | 0];
      context.beginPath();
      context.roundRect(x, p.y - 12 * p.scale, w, 24 * p.scale, 20);
      context.fill();
      context.stroke();
      context.fillStyle = '#fff';
      context.textBaseline = 'middle';
      context.fillText(label, x + 9, p.y + 1);
    });
    context.globalAlpha = 1;
  }

  let last = 0;
  function tick(now) {
    time += Math.min(0.05, (now - last) / 1000);
    last = now;
    draw();
    frame = requestAnimationFrame(tick);
  }

  // The loop runs only while the scene is on screen and motion is allowed.
  function update() {
    cancelAnimationFrame(frame);
    if (!paused && visible && !document.hidden) {
      last = performance.now();
      frame = requestAnimationFrame(tick);
    } else {
      draw();
    }
  }

  const toggle = document.querySelector('.motion-toggle');
  function apply() {
    root.classList.toggle('still', paused);
    toggle.textContent = paused ? 'Play motion' : 'Pause motion';
    update();
  }
  toggle.hidden = calm;
  toggle.addEventListener('click', () => {
    paused = !paused;
    localStorage.setItem('motion', paused ? 'off' : 'on');
    apply();
  });

  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; update(); }).observe(canvas);
  document.addEventListener('visibilitychange', update);
  document.fonts?.ready.then(draw);
  apply();
})();
