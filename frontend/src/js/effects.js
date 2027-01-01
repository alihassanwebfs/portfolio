'use strict';

// 3D scenes and pointer effects. Purely decorative: the page works without it.
(() => {
  const root = document.documentElement;
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const fine = matchMedia('(pointer: fine)').matches;
  let paused = calm || localStorage.getItem('motion') === 'off';
  const pointer = { x: 0, y: 0 };
  const eased = { x: 0, y: 0 };

  /* Name rises letter by letter; screen readers still get the whole name. */
  const heading = document.querySelector('.hero h1');
  if (heading && !calm) {
    heading.setAttribute('aria-label', heading.textContent.replace(/\s+/g, ' ').trim());
    let index = 0;
    heading.querySelectorAll('.line').forEach((line) => {
      const letters = [...line.textContent].map((character) => {
        const span = document.createElement('span');
        span.className = 'letter';
        span.setAttribute('aria-hidden', 'true');
        span.textContent = character === ' ' ? '\u00a0' : character;
        span.style.animationDelay = `${(index += 1) * 45}ms`;
        return span;
      });
      line.replaceChildren(...letters);
    });
  }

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

    document.querySelectorAll('.tilt, .cert-card').forEach((card) => {
      card.addEventListener('pointermove', (event) => {
        if (paused) return;
        const box = card.getBoundingClientRect();
        const x = event.clientX - box.left;
        const y = event.clientY - box.top;
        card.style.setProperty('--rx', `${(0.5 - y / box.height) * 9}deg`);
        card.style.setProperty('--ry', `${(x / box.width - 0.5) * 9}deg`);
        card.style.setProperty('--mx', `${x}px`);
        card.style.setProperty('--my', `${y}px`);
      });
      card.addEventListener('pointerleave', () => {
        for (const name of ['--rx', '--ry', '--mx', '--my']) card.style.removeProperty(name);
      });
    });
  }

  /* Shared 3D maths: rotate around Y, then X, then apply perspective. */
  function rotate([x, y, z], spin, lean) {
    const x1 = x * Math.cos(spin) - z * Math.sin(spin);
    const z1 = x * Math.sin(spin) + z * Math.cos(spin);
    const y1 = y * Math.cos(lean) - z1 * Math.sin(lean);
    const z2 = y * Math.sin(lean) + z1 * Math.cos(lean);
    const scale = 3.2 / (3.2 - z2);
    return [x1 * scale, y1 * scale, z2, scale];
  }

  function surface(canvas, maxRatio) {
    const context = canvas?.getContext('2d');
    if (!context) return null;
    const view = { canvas, context, width: 0, height: 0 };
    view.resize = () => {
      const ratio = Math.min(devicePixelRatio || 1, maxRatio);
      view.width = canvas.clientWidth;
      view.height = canvas.clientHeight;
      canvas.width = view.width * ratio;
      canvas.height = view.height * ratio;
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
    };
    return view;
  }

  const hero = surface(document.getElementById('orbit'), 2);
  const space = surface(document.getElementById('space'), 1.5);
  if (!hero || !space) return;

  /* Hero: particles that flow between a sphere, a ring, a helix and a cube. */
  const small = innerWidth < 700;
  const count = small ? 420 : 900;
  const golden = Math.PI * (3 - Math.sqrt(5));
  const frac = (value) => value - Math.floor(value);
  const shapes = [
    (i) => {
      const y = 1 - (2 * (i + 0.5)) / count;
      const r = Math.sqrt(1 - y * y);
      return [Math.cos(i * golden) * r, y, Math.sin(i * golden) * r];
    },
    (i) => {
      const a = (i / count) * Math.PI * 2;
      const b = i * golden * 3;
      const r = 0.86 + 0.3 * Math.cos(b);
      return [Math.cos(a) * r, 0.3 * Math.sin(b), Math.sin(a) * r];
    },
    (i) => {
      const t = i / count;
      const a = t * Math.PI * 7 + (i % 2) * Math.PI;
      const r = 0.55 + frac(i * 0.618) * 0.1;
      return [Math.cos(a) * r, t * 2.2 - 1.1, Math.sin(a) * r];
    },
    (i) => {
      const u = frac(i * 0.7548) * 2 - 1;
      const v = frac(i * 0.5698) * 2 - 1;
      const face = i % 6;
      const side = face % 2 ? 0.72 : -0.72;
      const point = [u * 0.72, v * 0.72];
      point.splice(Math.floor(face / 2), 0, side);
      return point;
    },
  ].map((shape) => Array.from({ length: count }, (_, i) => shape(i)));

  const hues = (i) => `hsl(${255 + Math.sin((i / count) * Math.PI * 2) * 70} 82% 60%)`;
  const colors = Array.from({ length: count }, (_, i) => hues(i));
  const satellites = ['JavaScript', 'Node.js', 'Express', 'PostgreSQL', 'MySQL', 'Odoo', 'HTML', 'CSS']
    .map((label, i, all) => ({ label, phase: (i / all.length) * Math.PI * 2, lane: i % 2 }));

  let time = 0;

  function drawHero() {
    const { context, width, height } = hero;
    context.clearRect(0, 0, width, height);
    const radius = Math.min(width, height) * 0.31;
    const cx = width / 2;
    const cy = height / 2;
    const spin = time * 0.25 + eased.x * 1.4;
    const lean = -0.4 + eased.y;

    // Hold each shape, then glide to the next one.
    const step = time / 6;
    const from = shapes[Math.floor(step) % shapes.length];
    const to = shapes[(Math.floor(step) + 1) % shapes.length];
    const t = Math.min(1, Math.max(0, (frac(step) - 0.6) / 0.4));
    const mix = t * t * (3 - 2 * t);

    for (let i = 0; i < count; i += 1) {
      const a = from[i];
      const b = to[i];
      const [x, y, z, scale] = rotate(
        [a[0] + (b[0] - a[0]) * mix, a[1] + (b[1] - a[1]) * mix, a[2] + (b[2] - a[2]) * mix], spin, lean,
      );
      context.globalAlpha = 0.22 + Math.max(0, (z + 1.2) / 2.4) * 0.78;
      context.fillStyle = colors[i];
      context.beginPath();
      context.arc(cx + x * radius, cy + y * radius, 1.7 * scale, 0, Math.PI * 2);
      context.fill();
    }

    context.textBaseline = 'middle';
    satellites.forEach((satellite) => {
      const reach = satellite.lane ? 1.55 : 1.35;
      const angle = satellite.phase + time * (satellite.lane ? 0.24 : 0.34);
      const [x, y, z, scale] = rotate(
        [Math.cos(angle) * reach, Math.sin(angle) * (satellite.lane ? 0.5 : -0.38), Math.sin(angle) * reach],
        eased.x * 0.8, lean * 0.5,
      );
      context.globalAlpha = 0.5 + Math.max(0, z + 1) * 0.3;
      context.font = `700 ${Math.round(12 * scale)}px "Space Grotesk", sans-serif`;
      const w = context.measureText(satellite.label).width + 22;
      const left = Math.min(Math.max(cx + x * radius - w / 2, 3), width - w - 3);
      const top = cy + y * radius;
      context.fillStyle = '#fff';
      context.shadowColor = 'rgba(70, 50, 160, .22)';
      context.shadowBlur = 18;
      context.beginPath();
      context.roundRect(left, top - 13 * scale, w, 26 * scale, 20);
      context.fill();
      context.shadowBlur = 0;
      context.fillStyle = '#13112b';
      context.fillText(satellite.label, left + 11, top + 1);
    });
    context.globalAlpha = 1;
  }

  /* Whole page: wireframe solids drifting at different depths. */
  const p = 1.618;
  const solids = [
    // Icosahedron, octahedron and cube vertices with their edge lengths.
    [[[-1, p, 0], [1, p, 0], [-1, -p, 0], [1, -p, 0], [0, -1, p], [0, 1, p], [0, -1, -p], [0, 1, -p], [p, 0, -1], [p, 0, 1], [-p, 0, -1], [-p, 0, 1]], 2, 1.9],
    [[[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]], Math.SQRT2, 1],
    [[[-1, -1, -1], [1, -1, -1], [-1, 1, -1], [1, 1, -1], [-1, -1, 1], [1, -1, 1], [-1, 1, 1], [1, 1, 1]], 2, 1.7],
  ].map(([points, edge, size]) => ({
    points: points.map((point) => point.map((value) => value / size)),
    edges: points.flatMap((a, i) => points.map((b, j) => [i, j, Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])])
      .filter(([, j, length]) => j > i && Math.abs(length - edge) < 0.01)),
  }));

  // Positions sit mostly at the edges so the text stays easy to read.
  const places = [[0.06, 0.2], [0.93, 0.34], [0.12, 0.78], [0.86, 0.86], [0.5, 0.08], [0.97, 0.66], [0.03, 0.5], [0.7, 0.55], [0.3, 0.95]];
  const floaters = places.slice(0, small ? 5 : places.length).map(([x, y], i) => ({
    x, y, solid: solids[i % solids.length], size: 26 + (i % 4) * 13, depth: 0.12 + (i % 3) * 0.1,
    hue: 255 + (i % 3) * 45,
  }));

  function drawSpace() {
    const { context, width, height } = space;
    context.clearRect(0, 0, width, height);
    const band = height + 240;
    floaters.forEach((floater, i) => {
      const size = floater.size * (small ? 0.7 : 1);
      const x = floater.x * width + Math.sin(time * 0.3 + i) * 18 + eased.x * floater.depth * 120;
      const drift = floater.y * height - scrollY * floater.depth + Math.cos(time * 0.4 + i * 2) * 22;
      const y = ((((drift + 120) % band) + band) % band) - 120;
      const turned = floater.solid.points.map((point) => rotate(point, time * 0.3 + i, time * 0.2 + i * 0.7 + scrollY * 0.002));
      context.strokeStyle = `hsl(${floater.hue} 75% 62% / .34)`;
      context.lineWidth = 1.3;
      context.beginPath();
      for (const [a, b] of floater.solid.edges) {
        context.moveTo(x + turned[a][0] * size, y + turned[a][1] * size);
        context.lineTo(x + turned[b][0] * size, y + turned[b][1] * size);
      }
      context.stroke();
      context.fillStyle = `hsl(${floater.hue} 80% 66% / .7)`;
      for (const [px, py, , scale] of turned) {
        context.beginPath();
        context.arc(x + px * size, y + py * size, 2 * scale, 0, Math.PI * 2);
        context.fill();
      }
    });
  }

  let heroVisible = true;
  let frame = 0;
  let last = 0;

  function draw() {
    drawSpace();
    if (heroVisible) drawHero();
  }

  function tick(now) {
    const delta = Math.min(0.05, Math.max(0, now - last) / 1000);
    last = now;
    time += delta;
    // Follow the pointer gradually so movement feels smooth.
    const follow = Math.min(1, delta * 4);
    eased.x += (pointer.x - eased.x) * follow;
    eased.y += (pointer.y - eased.y) * follow;
    draw();
    frame = requestAnimationFrame(tick);
  }

  function update() {
    cancelAnimationFrame(frame);
    if (!paused && !document.hidden) {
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

  const observer = new ResizeObserver(() => { hero.resize(); space.resize(); draw(); drawHero(); });
  observer.observe(hero.canvas);
  observer.observe(space.canvas);
  new IntersectionObserver(([entry]) => { heroVisible = entry.isIntersecting; }).observe(hero.canvas);
  document.addEventListener('visibilitychange', update);
  document.fonts?.ready.then(draw);
  apply();
})();
