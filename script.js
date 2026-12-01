/* KAS Infotech: interactions
   - One shared ticker; springs for anything the pointer drives (interruptible)
   - Canvas work pauses when offscreen
   - Reduced motion: no autonomous movement, colour/opacity changes stay
*/
(() => {
  'use strict';

  const doc = document.documentElement;
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
  const lerp = (a, b, t) => a + (b - a) * t;
  const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const finePointer = matchMedia('(hover: hover) and (pointer: fine)').matches;
  const DPR = Math.min(window.devicePixelRatio || 1, 2);

  /* Tiny DOM builder: no innerHTML anywhere */
  const SVG_NS = 'http://www.w3.org/2000/svg';
  function h(tag, attrs, ...children) {
    const el = document.createElement(tag);
    if (attrs) {
      Object.entries(attrs).forEach(([k, v]) => {
        if (v == null || v === false) return;
        if (k === 'class') el.className = v;
        else if (k === 'style') Object.entries(v).forEach(([p, val]) => el.style.setProperty(p, val));
        else el.setAttribute(k, v === true ? '' : v);
      });
    }
    children.flat().forEach((c) => { if (c != null && c !== false) el.append(c instanceof Node ? c : String(c)); });
    return el;
  }
  function icon(id, size) {
    const s = document.createElementNS(SVG_NS, 'svg');
    s.setAttribute('width', size); s.setAttribute('height', size); s.setAttribute('aria-hidden', 'true');
    const u = document.createElementNS(SVG_NS, 'use');
    u.setAttribute('href', `#${id}`);
    s.append(u);
    return s;
  }

  /* ---------------------------------------------------------------- ticker */
  const tasks = new Set();
  let rafId = 0;
  let last = performance.now();
  function frame(now) {
    const dt = Math.min((now - last) / 1000, 1 / 20);
    last = now;
    for (const t of tasks) if (t(dt, now) === false) tasks.delete(t);
    rafId = tasks.size ? requestAnimationFrame(frame) : 0;
  }
  function addTask(fn) {
    tasks.add(fn);
    if (!rafId) { last = performance.now(); rafId = requestAnimationFrame(frame); }
  }

  /* Critically-damped-ish spring. Keeps velocity when retargeted. */
  class Spring {
    constructor(value = 0, { stiffness = 170, damping = 26 } = {}) {
      this.value = value; this.target = value; this.v = 0; this.k = stiffness; this.c = damping;
    }
    step(dt) {
      const a = this.k * (this.target - this.value) - this.c * this.v;
      this.v += a * dt; this.value += this.v * dt;
      return Math.abs(this.v) > 0.001 || Math.abs(this.target - this.value) > 0.001;
    }
    snap(v) { this.value = this.target = v; this.v = 0; }
  }

  /* -------------------------------------------------------------- intro */
  function ready() {
    doc.classList.add('is-ready');
    try { sessionStorage.setItem('kas-intro', '1'); } catch { /* private mode: replaying the intro is fine */ }
  }
  const pre = $('#preloader');
  if (doc.classList.contains('no-intro') || !pre) {
    requestAnimationFrame(ready);
  } else {
    setTimeout(() => {
      pre.classList.add('done');
      ready();
      pre.addEventListener('animationend', () => pre.remove(), { once: true });
    }, 1550);
  }

  // Split the hero headline into words for a staggered blur-in.
  (function splitHeadline() {
    const h = $('.hero-headline');
    if (!h) return;
    let i = 0;
    const out = document.createDocumentFragment();
    h.childNodes.forEach((node) => {
      if (node.nodeType === 3) {
        node.textContent.split(/(\s+)/).forEach((part) => {
          if (!part) return;
          if (/^\s+$/.test(part)) { out.appendChild(document.createTextNode(' ')); return; }
          const s = document.createElement('span');
          s.className = 'hw'; s.style.setProperty('--i', i++); s.textContent = part;
          out.appendChild(s);
        });
      } else if (node.nodeName === 'BR') {
        out.appendChild(node.cloneNode());
      } else {
        const s = document.createElement('span');
        s.className = 'hw'; s.style.setProperty('--i', i++);
        s.appendChild(node.cloneNode(true));
        out.appendChild(s);
      }
    });
    h.textContent = '';
    h.appendChild(out);
  })();

  /* ---------------------------------------------------------------- nav */
  const nav = $('#nav');
  const progressBar = $('#progressBar');
  let lastY = scrollY;

  // Gliding hover pill behind nav links
  (function navPill() {
    const wrap = $('.nav-links');
    if (!wrap || !finePointer) return;
    const pill = document.createElement('span');
    pill.className = 'nav-pill';
    wrap.prepend(pill);
    const x = new Spring(0, { stiffness: 380, damping: 32 });
    const w = new Spring(0, { stiffness: 380, damping: 32 });
    let first = true;
    const run = (dt) => {
      const a = x.step(dt), b = w.step(dt);
      pill.style.transform = `translateX(${x.value}px)`;
      pill.style.width = `${w.value}px`;
      return a || b;
    };
    $$('.nav-link', wrap).forEach((link) => {
      link.addEventListener('pointerenter', () => {
        const r = link.getBoundingClientRect(), pr = wrap.getBoundingClientRect();
        const tx = r.left - pr.left, tw = r.width;
        // First hover appears in place (no slide from 0); later hovers glide
        if (first) { x.snap(tx); w.snap(tw); first = false; }
        x.target = tx; w.target = tw;
        pill.classList.add('on');
        addTask(run);
      });
    });
    wrap.addEventListener('pointerleave', () => { pill.classList.remove('on'); first = true; });
  })();

  // Active section highlight
  const sectionLinks = new Map($$('.nav-link').map((a) => [a.getAttribute('href').slice(1), a]));
  const secObs = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      const link = sectionLinks.get(e.target.id);
      if (!link) return;
      if (e.isIntersecting) { $$('.nav-link.active').forEach((l) => l.classList.remove('active')); link.classList.add('active'); }
    });
  }, { rootMargin: '-45% 0px -50% 0px' });
  sectionLinks.forEach((_, id) => { const el = document.getElementById(id); if (el) secObs.observe(el); });

  // Mobile drawer
  (function drawer() {
    const d = $('#drawer'), burger = $('.nav-burger');
    if (!d || !burger) return;
    const open = () => {
      d.hidden = false; doc.classList.add('drawer-open'); burger.setAttribute('aria-expanded', 'true');
      requestAnimationFrame(() => requestAnimationFrame(() => d.classList.add('open')));
      setTimeout(() => $('.drawer-close', d).focus(), 50);
    };
    const close = () => {
      d.classList.remove('open'); doc.classList.remove('drawer-open'); burger.setAttribute('aria-expanded', 'false');
      setTimeout(() => { d.hidden = true; }, 260);
      burger.focus({ preventScroll: true });
    };
    burger.addEventListener('click', open);
    $('.drawer-close', d).addEventListener('click', close);
    $$('a', d).forEach((a) => a.addEventListener('click', close));
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && !d.hidden) close(); });
  })();

  /* -------------------------------------------------------- cursor glow */
  if (finePointer && !reduceMotion) {
    const glow = $('.cursor-glow');
    const gx = new Spring(innerWidth / 2, { stiffness: 60, damping: 16 });
    const gy = new Spring(innerHeight / 2, { stiffness: 60, damping: 16 });
    const run = (dt) => { const a = gx.step(dt), b = gy.step(dt); glow.style.transform = `translate3d(${gx.value}px, ${gy.value}px, 0)`; return a || b; };
    addEventListener('pointermove', (e) => { gx.target = e.clientX; gy.target = e.clientY; glow.classList.add('on'); addTask(run); }, { passive: true });
    document.addEventListener('pointerleave', () => glow.classList.remove('on'));
  }

  /* ---------------------------------------------------- magnetic buttons */
  if (finePointer && !reduceMotion) {
    $$('[data-magnetic]').forEach((el) => {
      const sx = new Spring(0, { stiffness: 220, damping: 18 });
      const sy = new Spring(0, { stiffness: 220, damping: 18 });
      const run = (dt) => { const a = sx.step(dt), b = sy.step(dt); el.style.translate = `${sx.value}px ${sy.value}px`; return a || b; };
      el.addEventListener('pointermove', (e) => {
        const r = el.getBoundingClientRect();
        sx.target = (e.clientX - (r.left + r.width / 2)) * 0.22;
        sy.target = (e.clientY - (r.top + r.height / 2)) * 0.32;
        addTask(run);
      });
      el.addEventListener('pointerleave', () => { sx.target = 0; sy.target = 0; addTask(run); });
    });
  }

  /* --------------------------------------------------------- word lighting */
  // Words inside <span class="acc"> light up in the accent colour.
  const wordBlocks = $$('[data-words]').map((el) => {
    const words = [];
    const frag = document.createDocumentFragment();
    const splitInto = (text, accent) => {
      text.split(/(\s+)/).forEach((part) => {
        if (!part) return;
        if (/^\s+$/.test(part)) { frag.appendChild(document.createTextNode(' ')); return; }
        const s = h('span', { class: accent ? 'w accent' : 'w' }, part);
        frag.appendChild(s); words.push(s);
      });
    };
    el.childNodes.forEach((node) => {
      if (node.nodeType === 3) splitInto(node.textContent, false);
      else if (node.classList && node.classList.contains('acc')) splitInto(node.textContent, true);
      else frag.appendChild(node.cloneNode(true));
    });
    el.textContent = ''; el.appendChild(frag);
    return { el, words, lit: -1 };
  });
  function updateWords() {
    const vh = innerHeight;
    wordBlocks.forEach((b) => {
      const r = b.el.getBoundingClientRect();
      const p = clamp((vh * 0.88 - r.top) / (r.height + vh * 0.38), 0, 1);
      const n = Math.round(p * b.words.length);
      if (n === b.lit) return;
      b.words.forEach((w, i) => w.classList.toggle('lit', i < n));
      b.lit = n;
    });
  }

  /* ------------------------------------------------------- reveal + counts */
  function countUp(el) {
    const to = parseFloat(el.dataset.count), dec = +(el.dataset.decimals || 0), suf = el.dataset.suffix || '';
    if (reduceMotion) { el.textContent = to.toFixed(dec) + suf; return; }
    const dur = 1700, t0 = performance.now();
    addTask((_, now) => {
      const t = clamp((now - t0) / dur, 0, 1);
      const e = 1 - Math.pow(2, -10 * t); // expo out
      el.textContent = (to * (t === 1 ? 1 : e)).toFixed(dec) + suf;
      return t < 1;
    });
  }
  const revealObs = new IntersectionObserver((entries) => {
    entries.forEach((e) => {
      if (!e.isIntersecting) return;
      e.target.classList.add('in');
      $$('[data-count]', e.target).forEach(countUp);
      if (e.target.dataset.count) countUp(e.target);
      revealObs.unobserve(e.target);
    });
  }, { rootMargin: '0px 0px -12% 0px', threshold: 0.08 });
  $$('.reveal, .cap-frame, .pulse-window').forEach((el) => revealObs.observe(el));

  // Stagger indices for code + terminal lines
  $$('.code .ln').forEach((l, i) => l.style.setProperty('--i', i));
  $$('.terminal .term-line').forEach((l, i) => l.style.setProperty('--i', i));

  /* -------------------------------------------------------------- tilt */
  function tilt(el, { max = 7, layers = true } = {}) {
    if (!finePointer || reduceMotion) return;
    const rx = new Spring(0, { stiffness: 140, damping: 18 });
    const ry = new Spring(0, { stiffness: 140, damping: 18 });
    const layerEls = layers ? $$('[data-layer]', el).map((l) => ({ el: l, d: +l.dataset.layer })) : [];
    let nx = 0, ny = 0;
    const run = (dt) => {
      const a = rx.step(dt), b = ry.step(dt);
      el.style.transform = `rotateX(${rx.value}deg) rotateY(${ry.value}deg)`;
      // Layers shift with depth: nearer layers move more, which reads as parallax.
      const px = ry.value / max, py = -rx.value / max;
      layerEls.forEach((l) => { l.el.style.transform = `translate3d(${px * l.d * 0.22}px, ${py * l.d * 0.22}px, 0)`; });
      return a || b;
    };
    el.addEventListener('pointermove', (e) => {
      const r = el.getBoundingClientRect();
      nx = (e.clientX - r.left) / r.width; ny = (e.clientY - r.top) / r.height;
      ry.target = (nx - 0.5) * 2 * max; rx.target = -(ny - 0.5) * 2 * max;
      el.style.setProperty('--gx', `${nx * 100}%`); el.style.setProperty('--gy', `${ny * 100}%`);
      addTask(run);
    });
    el.addEventListener('pointerleave', () => { rx.target = 0; ry.target = 0; addTask(run); });
  }
  $$('.cap-frame[data-tilt]').forEach((el) => tilt(el, { max: 7 }));
  $$('.cs-card[data-tilt]').forEach((el) => tilt(el, { max: 4, layers: false }));

  /* --------------------------------------------------------- AI typing */
  (function aiTyping() {
    const el = $('#aiTyped');
    if (!el || reduceMotion) return;
    const lines = [
      'नमस्ते! मेरो अर्डर कहाँ पुग्यो?',
      'Summarise last month’s unpaid invoices',
      'Which vendors raised prices this quarter?',
      'Draft a reply to the Himal Traders email',
    ];
    let li = 0, ci = 0, del = false, visible = false;
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; }).observe(el);
    (function tick() {
      if (visible) {
        const s = lines[li];
        if (!del) { ci++; if (ci > s.length) { del = true; return setTimeout(tick, 1800); } }
        else { ci -= 2; if (ci <= 0) { ci = 0; del = false; li = (li + 1) % lines.length; } }
        el.textContent = Array.from(s).slice(0, ci).join('') || '\u00a0';
      }
      setTimeout(tick, del ? 22 : 55 + Math.random() * 40);
    })();
  })();

  /* ------------------------------------------------------- Pulse tabs */
  (function pulseTabs() {
    const tabs = $$('.pw-tablist[role="tablist"] .pw-tab');
    const overlay = $('.pw-tablist-active');
    if (!tabs.length || !overlay) return;
    function select(tab, fromKeyboard) {
      tabs.forEach((t) => { const on = t === tab; t.setAttribute('aria-selected', on); t.tabIndex = on ? 0 : -1; });
      $$('.pw-panel').forEach((p) => { p.hidden = p.dataset.panel !== tab.dataset.tab; });
      const o = overlay.getBoundingClientRect(), t = tab.getBoundingClientRect();
      const l = ((t.left - o.left) / o.width) * 100;
      const r = ((o.right - t.right) / o.width) * 100;
      // Keyboard-driven changes don't animate
      overlay.style.transition = fromKeyboard ? 'none' : '';
      overlay.style.setProperty('--l', `${l}%`);
      overlay.style.setProperty('--r', `${r}%`);
    }
    tabs.forEach((t, i) => {
      t.addEventListener('click', (e) => select(t, e.detail === 0));
      t.addEventListener('keydown', (e) => {
        const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (!d) return;
        const n = tabs[(i + d + tabs.length) % tabs.length];
        n.focus(); select(n, true);
      });
    });
    const init = () => select(tabs.find((t) => t.getAttribute('aria-selected') === 'true') || tabs[0], true);
    if (document.fonts) document.fonts.ready.then(init); else init();
    addEventListener('resize', init);
  })();

  /* ---------------------------------------------------------- projects */
  const projects = [
    { name: 'Himal Treks', kind: 'Trek booking platform', img: 'himal-sunrise', tag: 'Web', headline: 'Trek the Himalayas, booked in minutes.', small: 'Everest · Annapurna · Langtang', accent: '#f59e0b', on: '#fff', likes: 64, views: '4.2k' },
    { name: 'Sajilo Pay', kind: 'Digital wallet', img: 'pay-phone', tag: 'Fintech', headline: 'Pay anyone in Nepal, in a tap.', small: 'Wallet · QR · Bills', accent: '#5661ff', on: '#fff', likes: 58, views: '3.9k' },
    { name: 'Mero Clinic', kind: 'Hospital management', img: 'doctor-tablet', tag: 'Health', headline: 'One record per patient. Finally.', small: 'OPD · Lab · Billing', accent: '#12a150', on: '#fff', likes: 41, views: '2.6k' },
    { name: 'Krishi Bazaar', kind: 'Agri marketplace', img: 'rice-terrace', tag: 'Marketplace', headline: 'From terrace farm to city table.', small: 'Farmers · Buyers · Logistics', accent: '#a3e635', on: '#14210a', likes: 37, views: '2.1k' },
    { name: 'Bhaktapur 360', kind: 'Heritage virtual tours', img: 'bhaktapur2', tag: 'Tourism', headline: 'Walk Durbar Square from anywhere.', small: 'Tours · Tickets · Audio guides', accent: '#fb7185', on: '#fff', likes: 72, views: '5.3k' },
    { name: 'Kala Crafts', kind: 'Handicraft e-commerce', img: 'handicraft', tag: 'E-Commerce', headline: 'Handmade in Kathmandu. Shipped worldwide.', small: 'Pashmina · Thangka · Singing bowls', accent: '#fde68a', on: '#3b2a05', likes: 49, views: '3.4k' },
    { name: 'Gorkha Logistics', kind: 'Fleet & courier tracking', img: 'ktm-aerial2', tag: 'Logistics' },
    { name: 'Bagmati Cloud', kind: 'Managed hosting', img: 'server-blue', tag: 'Cloud' },
    { name: 'Annapurna Insure', kind: 'Claims portal', img: 'annapurna', tag: 'Insurance' },
    { name: 'Thamel Nights', kind: 'Events & ticketing app', img: 'ktm-night', tag: 'Mobile' },
    { name: 'Patan Labs', kind: 'Startup studio site', img: 'ktm-stupa', tag: 'Brand' },
    { name: 'CodeCamp Nepal', kind: 'E-learning platform', img: 'code-editor', tag: 'EdTech' },
    { name: 'Everest DC', kind: 'Data centre monitoring', img: 'server-rack', tag: 'DevOps' },
    { name: 'Sathi HR', kind: 'Payroll & HR SaaS', img: 'team-meeting', tag: 'SaaS' },
    { name: 'Pokhara Stays', kind: 'Hotel booking engine', img: 'himal-golden', tag: 'Travel' },
    { name: 'Lalitpur Bank', kind: 'Internet banking', img: 'team-laptops', tag: 'Fintech' },
  ];
  const img = (n) => `assets/img/${n}.jpg`;

  /* Work grid */
  (function workGrid() {
    const grid = $('#workGrid');
    if (!grid) return;
    projects.slice(0, 6).forEach((p, i) => {
      const a = h('a', { class: 'workcard reveal', href: '#contact', style: { 'transition-delay': `${(i % 3) * 70}ms` } },
        h('div', { class: 'wc-frame' },
          h('div', { class: 'wc-screen', style: { '--wc-accent': p.accent, '--wc-on': p.on } },
            h('img', { src: img(p.img), alt: `${p.name}: ${p.kind}`, loading: 'lazy' }),
            h('div', { class: 'wc-ui' },
              h('div', { class: 'wc-nav' }, h('b', null, p.name), h('span', null, 'Explore'), h('span', null, 'About'), h('em', null, 'Get started')),
              h('div', { class: 'wc-copy' }, h('small', null, p.small), h('strong', null, p.headline))))),
        h('div', { class: 'wc-cap' },
          h('div', null,
            h('h3', { class: 'wc-title' }, p.name, icon('i-arrow-ur', 16)),
            h('div', { class: 'wc-kind' }, p.kind)),
          h('div', { class: 'wc-stats' },
            h('button', { class: 'wc-like', type: 'button', 'aria-pressed': 'false', 'aria-label': `Like ${p.name}` }, icon('i-heart', 15), h('span', null, p.likes)),
            h('span', { class: 'wc-views', title: 'Views' }, icon('i-eye', 15), p.views))));
      grid.appendChild(a);
      revealObs.observe(a);
      // Remove the stagger delay after entering, so hover/tilt stay instant
      a.addEventListener('transitionend', () => { a.style.transitionDelay = ''; }, { once: true });
      tilt(a, { max: 5, layers: false });
    });
    grid.addEventListener('click', (e) => {
      const btn = e.target.closest('.wc-like');
      if (!btn) return;
      e.preventDefault();
      const on = btn.getAttribute('aria-pressed') !== 'true';
      btn.setAttribute('aria-pressed', on);
      const n = $('span', btn); n.textContent = +n.textContent + (on ? 1 : -1);
      if (on && !reduceMotion) {
        for (let i = 0; i < 8; i++) {
          const b = document.createElement('i');
          b.className = 'burst';
          const ang = (i / 8) * Math.PI * 2;
          b.style.setProperty('--bx', `${Math.cos(ang) * 18}px`);
          b.style.setProperty('--by', `${Math.sin(ang) * 18}px`);
          if (i % 2) b.style.background = 'var(--blue-bright)';
          btn.appendChild(b);
          b.addEventListener('animationend', () => b.remove());
        }
      }
    });
  })();

  /* ------------------------------------------------ hero 3D ring carousel */
  (function archRing() {
    const arch = $('.arch'), ring = $('#archRing');
    if (!arch || !ring) return;
    const N = projects.length, STEP = 360 / N;
    const tiles = projects.map((p, i) => {
      const a = h('a', { class: 'arch-tile', href: '#work', draggable: 'false', 'aria-label': `${p.name}, ${p.kind}` },
        h('img', { src: img(p.img), alt: '', loading: i < 5 || i > N - 4 ? 'eager' : 'lazy', draggable: 'false' }),
        h('span', { class: 'arch-tile-chip' }, p.tag),
        h('div', { class: 'arch-tile-cap' }, h('div', { class: 'arch-tile-name' }, p.name), h('div', { class: 'arch-tile-sub' }, p.kind)),
        h('span', { class: 'shade' }));
      ring.appendChild(a);
      return { el: a, shade: $('.shade', a), base: i * STEP };
    });

    let R = 600, tw = 220;
    function layout() {
      tw = clamp(innerWidth * 0.15, 150, 232);
      const th = Math.round(tw * 1.24);
      arch.style.setProperty('--tw', `${tw}px`);
      arch.style.setProperty('--th', `${th}px`);
      R = (tw + 22) / (2 * Math.sin(Math.PI / N));
      tiles.forEach((t) => { t.el.style.transform = `rotateY(${t.base}deg) translateZ(${R}px)`; });
    }
    layout();
    addEventListener('resize', layout);

    // State: angle in degrees. Modes: auto drift, drag, spring-to-target.
    const ang = new Spring(0, { stiffness: 90, damping: 18 });
    let mode = 'auto', autoV = 0, hovering = false, visible = true, idleTimer = 0;
    const AUTO = reduceMotion ? 0 : -5; // deg/s

    function render() {
      ring.style.transform = `translateZ(${-R}px) rotateX(-3deg) rotateY(${ang.value}deg)`;
      tiles.forEach((t) => {
        let a = ((t.base + ang.value) % 360 + 540) % 360 - 180; // -180..180, 0 = front
        const f = Math.cos((a * Math.PI) / 180);
        // Fade toward the page colour as tiles turn away: depth fog
        t.shade.style.opacity = (clamp(1 - f, 0, 1) * 0.75).toFixed(3);
      });
    }
    render();

    const tick = (dt) => {
      if (!visible) return true;
      if (mode === 'auto') {
        autoV = lerp(autoV, hovering ? 0 : AUTO, 1 - Math.exp(-dt * 3));
        ang.snap(ang.value + autoV * dt);
      } else if (mode === 'spring') {
        if (!ang.step(dt)) { mode = 'auto'; autoV = 0; }
      }
      render();
      return true;
    };
    addTask(tick);
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) addTask(tick); }).observe(arch);

    function goTo(target) {
      clearTimeout(idleTimer);
      mode = 'spring'; ang.target = target;
      idleTimer = setTimeout(() => { if (mode !== 'drag') mode = 'auto'; }, 3500);
    }
    $$('[data-arch]').forEach((b) => b.addEventListener('click', () => {
      const dir = +b.dataset.arch;
      const base = mode === 'spring' ? ang.target : ang.value;
      goTo(Math.round(base / STEP) * STEP - dir * STEP);
    }));

    arch.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') hovering = true; });
    arch.addEventListener('pointerleave', () => { hovering = false; });

    // Drag with velocity; flick projects forward, then springs to the nearest tile.
    let dragging = false, startX = 0, lastX = 0, lastT = 0, vel = 0, moved = 0, pid = null;
    arch.addEventListener('pointerdown', (e) => {
      if (dragging || e.button !== 0 || e.target.closest('.arch-nav')) return; // ignore extra touches
      dragging = true; pid = e.pointerId; startX = lastX = e.clientX; lastT = performance.now(); vel = 0; moved = 0;
      mode = 'drag'; ang.v = 0; clearTimeout(idleTimer);
    });
    arch.addEventListener('pointermove', (e) => {
      if (!dragging || e.pointerId !== pid) return;
      const dx = e.clientX - lastX, now = performance.now();
      moved = Math.max(moved, Math.abs(e.clientX - startX));
      if (moved > 4 && !arch.hasPointerCapture(pid)) arch.setPointerCapture(pid);
      const degPerPx = 360 / (2 * Math.PI * R);
      ang.snap(ang.value + dx * degPerPx);
      const dtm = Math.max(now - lastT, 1);
      vel = lerp(vel, (dx * degPerPx) / (dtm / 1000), 0.35); // deg/s
      lastX = e.clientX; lastT = now;
    });
    const end = (e) => {
      if (!dragging || e.pointerId !== pid) return;
      dragging = false;
      if (moved < 5) { mode = 'auto'; return; }
      const projected = ang.value + vel * 0.32;
      ang.v = vel;
      goTo(Math.round(projected / STEP) * STEP);
    };
    arch.addEventListener('pointerup', end);
    arch.addEventListener('pointercancel', end);
    // A drag shouldn't count as a click on the tile under the pointer
    arch.addEventListener('click', (e) => { if (moved >= 5) { e.preventDefault(); moved = 0; } }, true);
  })();

  /* ---------------------------------------------------------- hero globe */
  (function globe() {
    const canvas = $('.hero-globe'), hero = $('.hero');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let W = 0, H = 0, R = 0, visible = true;
    const toRad = Math.PI / 180;

    // Fibonacci sphere: evenly spread "data" points
    const pts = [];
    const COUNT = innerWidth < 700 ? 700 : 1300;
    const ga = Math.PI * (3 - Math.sqrt(5));
    for (let i = 0; i < COUNT; i++) {
      const y = 1 - (i / (COUNT - 1)) * 2, r = Math.sqrt(1 - y * y), th = ga * i;
      pts.push([Math.cos(th) * r, y, Math.sin(th) * r, Math.random()]);
    }
    const ll = (lat, lon) => [Math.cos(lat * toRad) * Math.sin(lon * toRad), Math.sin(lat * toRad), Math.cos(lat * toRad) * Math.cos(lon * toRad)];
    const KTM = ll(27.7172, 85.324);
    const cities = [
      ['London', 51.5, -0.13], ['New York', 40.7, -74], ['Sydney', -33.87, 151.2], ['Singapore', 1.35, 103.8],
      ['Dubai', 25.2, 55.27], ['Tokyo', 35.68, 139.7], ['Berlin', 52.52, 13.4], ['Toronto', 43.65, -79.38], ['Doha', 25.29, 51.53],
    ].map(([n, la, lo], i) => ({ n, p: ll(la, lo), phase: i * 0.37 }));

    // Great-circle arc between two unit vectors, lifted off the surface
    function arcPoints(a, b, seg = 48) {
      const dot = clamp(a[0] * b[0] + a[1] * b[1] + a[2] * b[2], -1, 1);
      const om = Math.acos(dot), so = Math.sin(om) || 1;
      const out = [];
      for (let i = 0; i <= seg; i++) {
        const t = i / seg;
        const k1 = Math.sin((1 - t) * om) / so, k2 = Math.sin(t * om) / so;
        const lift = 1 + Math.sin(Math.PI * t) * (0.05 + om * 0.07);
        out.push([(a[0] * k1 + b[0] * k2) * lift, (a[1] * k1 + b[1] * k2) * lift, (a[2] * k1 + b[2] * k2) * lift]);
      }
      return out;
    }
    cities.forEach((c) => { c.arc = arcPoints(KTM, c.p); });

    function resize() {
      const r = canvas.getBoundingClientRect();
      W = r.width; H = r.height;
      canvas.width = W * DPR; canvas.height = H * DPR;
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
      R = Math.min(W, H) * 0.36;
    }
    resize();
    addEventListener('resize', resize);

    // Start with Kathmandu facing the viewer
    const yaw = new Spring(-85.3 * toRad, { stiffness: 30, damping: 12 });
    const pitch = new Spring(0.38, { stiffness: 40, damping: 12 });
    let yawV = 0, dragging = false, lastX = 0, lastY = 0, t = 0;

    function project(p, cy, sy, cp, sp) {
      // rotate around Y (yaw), then X (pitch)
      const x = p[0] * cy + p[2] * sy;
      const z0 = -p[0] * sy + p[2] * cy;
      const y = p[1] * cp - z0 * sp;
      const z = p[1] * sp + z0 * cp;
      return [W / 2 + x * R, H / 2 - y * R, z];
    }

    function draw(dt) {
      t += dt;
      if (!dragging && !reduceMotion) { yawV = lerp(yawV, 0.07, 1 - Math.exp(-dt * 1.5)); yaw.snap(yaw.value + yawV * dt); }
      pitch.step(dt);
      const cy = Math.cos(yaw.value), sy = Math.sin(yaw.value), cp = Math.cos(pitch.value), sp = Math.sin(pitch.value);
      ctx.clearRect(0, 0, W, H);

      // Atmosphere
      const g = ctx.createRadialGradient(W / 2, H / 2, R * 0.6, W / 2, H / 2, R * 1.25);
      g.addColorStop(0, 'rgba(86,97,255,0.06)'); g.addColorStop(1, 'rgba(86,97,255,0)');
      ctx.fillStyle = g; ctx.beginPath(); ctx.arc(W / 2, H / 2, R * 1.25, 0, Math.PI * 2); ctx.fill();

      // Dots
      for (const p of pts) {
        const [x, y, z] = project(p, cy, sy, cp, sp);
        if (z < -0.15) continue;
        const a = (z + 0.15) / 1.15;
        const tw = 0.75 + 0.25 * Math.sin(t * 1.6 + p[3] * 20);
        ctx.fillStyle = p[3] > 0.93 ? `rgba(86,97,255,${0.75 * a * tw})` : `rgba(14,15,20,${0.32 * a * tw})`;
        const s = 0.7 + a * 1.1;
        ctx.fillRect(x - s / 2, y - s / 2, s, s);
      }

      // Arcs from Kathmandu, each drawing out and fading on its own phase
      ctx.lineCap = 'round';
      for (const c of cities) {
        const cyc = ((t * 0.18 + c.phase) % 1.4);
        const head = clamp(cyc / 0.8, 0, 1), tail = clamp((cyc - 0.6) / 0.8, 0, 1);
        if (head <= tail) continue;
        const n = c.arc.length - 1, i0 = Math.floor(tail * n), i1 = Math.floor(head * n);
        let prev = null;
        for (let i = i0; i <= i1; i++) {
          const q = project(c.arc[i], cy, sy, cp, sp);
          if (prev && q[2] > -0.05 && prev[2] > -0.05) {
            const k = i / n;
            ctx.strokeStyle = `rgba(${Math.round(lerp(86, 240, k))},${Math.round(lerp(97, 6, k))},${Math.round(lerp(255, 107, k))},${0.5 * clamp(q[2] + 0.3, 0, 1)})`;
            ctx.lineWidth = 1.2;
            ctx.beginPath(); ctx.moveTo(prev[0], prev[1]); ctx.lineTo(q[0], q[1]); ctx.stroke();
          }
          prev = q;
        }
        if (prev && prev[2] > 0 && head < 1) { ctx.fillStyle = '#f0066b'; ctx.beginPath(); ctx.arc(prev[0], prev[1], 2.4, 0, Math.PI * 2); ctx.fill(); }
        const end = project(c.p, cy, sy, cp, sp);
        if (end[2] > 0) { ctx.fillStyle = `rgba(86,97,255,${0.4 + end[2] * 0.5})`; ctx.beginPath(); ctx.arc(end[0], end[1], 2.6, 0, Math.PI * 2); ctx.fill(); }
      }

      // Kathmandu marker + label
      const k = project(KTM, cy, sy, cp, sp);
      if (k[2] > 0) {
        const pulse = (t * 0.8) % 1;
        ctx.strokeStyle = `rgba(240,6,107,${(1 - pulse) * 0.6})`; ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.arc(k[0], k[1], 4 + pulse * 18, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = '#f0066b'; ctx.beginPath(); ctx.arc(k[0], k[1], 4, 0, Math.PI * 2); ctx.fill();
        ctx.globalAlpha = clamp(k[2] * 1.5, 0, 1);
        ctx.font = '600 11px "Plus Jakarta Sans", system-ui, sans-serif';
        const label = 'Kathmandu', tw2 = ctx.measureText(label).width;
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        roundRect(ctx, k[0] + 10, k[1] - 22, tw2 + 16, 20, 10); ctx.fill();
        ctx.strokeStyle = 'rgba(14,15,20,0.08)'; ctx.lineWidth = 1; ctx.stroke();
        ctx.fillStyle = '#0e0f14'; ctx.fillText(label, k[0] + 18, k[1] - 8);
        ctx.globalAlpha = 1;
      }
      return visible;
    }
    function roundRect(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }

    const loop = (dt) => draw(dt);
    if (reduceMotion) { draw(0); } else addTask(loop);
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible && !reduceMotion) addTask(loop); }).observe(canvas);

    // Pointer: gentle pitch follow + drag-to-spin anywhere in the hero (except controls/carousel)
    hero.addEventListener('pointermove', (e) => {
      if (!finePointer) return;
      const r = hero.getBoundingClientRect();
      pitch.target = 0.38 + ((e.clientY - r.top) / r.height - 0.4) * 0.35;
      if (dragging) {
        const dx = e.clientX - lastX;
        yaw.snap(yaw.value + dx * 0.006); yawV = dx * 0.006 * 60;
        pitch.target = clamp(pitch.target + (e.clientY - lastY) * 0.002, -0.2, 0.9);
        lastX = e.clientX; lastY = e.clientY;
      }
    });
    hero.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.target.closest('a, button, .arch')) return;
      dragging = true; lastX = e.clientX; lastY = e.clientY; hero.classList.add('dragging');
    });
    addEventListener('pointerup', () => { dragging = false; hero.classList.remove('dragging'); });
    hero.addEventListener('pointerleave', () => { pitch.target = 0.38; });
  })();

  /* ----------------------------------------------------- terrain flyover */
  (function terrain() {
    const frame = $('.terrain-frame'), canvas = $('.terrain');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    let W = 0, H = 0, visible = false, travel = 0;
    // Value noise
    const perm = new Uint8Array(512);
    for (let i = 0; i < 256; i++) perm[i] = i;
    for (let i = 255; i > 0; i--) { const j = (Math.sin(i * 12.9898) * 43758.5453 % 1 + 1) % 1 * (i + 1) | 0; [perm[i], perm[j]] = [perm[j], perm[i]]; }
    for (let i = 0; i < 256; i++) perm[i + 256] = perm[i];
    const hash = (x, y) => perm[(perm[x & 255] + y) & 511] / 255;
    const sm = (t) => t * t * (3 - 2 * t);
    function noise(x, y) {
      const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
      const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
      const u = sm(xf), v = sm(yf);
      return lerp(lerp(a, b, u), lerp(c, d, u), v);
    }
    function fbm(x, y) { let s = 0, a = 0.5, f = 1; for (let o = 0; o < 4; o++) { s += a * noise(x * f, y * f); a *= 0.5; f *= 2.03; } return s; }

    const COLS = 70, ROWS = 46, DZ = 0.55, Z0 = 1.2;
    const camX = new Spring(0, { stiffness: 30, damping: 10 });
    const camY = new Spring(0, { stiffness: 30, damping: 10 });
    let boost = 0;

    function resize() {
      const r = canvas.getBoundingClientRect();
      W = r.width; H = r.height;
      canvas.width = W * DPR; canvas.height = H * DPR;
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    }
    resize();
    addEventListener('resize', resize);

    function heightAt(x, z) {
      const far = clamp((z - 4) / 18, 0, 1);
      const ridge = 1 - Math.abs(noise(x * 0.35 + 7, z * 0.12) * 2 - 1);
      const valley = Math.pow(Math.abs(x) / 6, 1.6); // Kathmandu sits in a bowl
      return fbm(x * 0.4, z * 0.4) * (1.1 + 2.2 * far) * (0.55 + valley) + ridge * ridge * far * 2.8;
    }

    function draw(dt) {
      boost = lerp(boost, 0, 1 - Math.exp(-dt * 1.5));
      if (!reduceMotion) travel += dt * (0.9 + boost);
      camX.step(dt); camY.step(dt);
      ctx.clearRect(0, 0, W, H);
      const horizon = H * 0.42, f = W * 0.7, camH = 1.45 + camY.value;
      const off = travel % DZ;
      for (let r = ROWS - 1; r >= 0; r--) {
        const z = Z0 + r * DZ - off;
        const wz = z + travel;
        const fade = clamp(1 - r / ROWS, 0, 1);
        ctx.beginPath();
        for (let c = 0; c <= COLS; c++) {
          const x = (c / COLS - 0.5) * 14 + camX.value;
          const h = heightAt(x, wz);
          const sx = W / 2 + ((x - camX.value) / z) * f;
          const sy = horizon - ((h - camH) / z) * f * 0.55;
          if (c) ctx.lineTo(sx, sy); else ctx.moveTo(sx, sy);
        }
        ctx.lineTo(W + 20, H + 20); ctx.lineTo(-20, H + 20); ctx.closePath();
        ctx.fillStyle = `rgba(6,7,13,${0.86 + fade * 0.14})`; // occludes rows behind
        ctx.fill();
        const k = r / ROWS;
        ctx.strokeStyle = `rgba(${Math.round(lerp(240, 110, k * 1.4 > 1 ? 1 : k * 1.4))},${Math.round(lerp(40, 125, Math.min(k * 1.4, 1)))},${Math.round(lerp(140, 255, Math.min(k * 1.4, 1)))},${0.22 + fade * 0.7})`;
        ctx.lineWidth = 0.6 + fade * 1.1;
        ctx.stroke();
      }
      return visible;
    }
    const loop = (dt) => draw(dt);
    new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (!visible) return; if (reduceMotion) draw(0); else addTask(loop); }).observe(canvas);

    frame.addEventListener('pointermove', (e) => {
      const r = frame.getBoundingClientRect();
      const nx = (e.clientX - r.left) / r.width - 0.5, ny = (e.clientY - r.top) / r.height - 0.5;
      camX.target = nx * 3; camY.target = -ny * 0.9;
      if (e.buttons || e.pointerType !== 'mouse') boost = Math.min(boost + Math.abs(e.movementX || 0) * 0.02, 4);
      if (reduceMotion && visible) draw(0.016);
    });
    frame.addEventListener('pointerleave', () => { camX.target = 0; camY.target = 0; });
  })();

  /* --------------------------------------------------------------- clocks */
  (function clocks() {
    const items = $$('.clock');
    const status = $('#officeStatus');
    if (!items.length) return;
    const fmts = new Map();
    function update() {
      const now = new Date();
      items.forEach((c) => {
        const tz = c.dataset.tz;
        if (!fmts.has(tz)) fmts.set(tz, new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }));
        $('.time', c).textContent = fmts.get(tz).format(now);
      });
      const parts = new Intl.DateTimeFormat('en-US', { timeZone: 'Asia/Kathmandu', hour: 'numeric', hour12: false, weekday: 'short' }).formatToParts(now);
      const hour = +parts.find((p) => p.type === 'hour').value % 24, wd = parts.find((p) => p.type === 'weekday').value;
      const open = wd !== 'Sat' && hour >= 9 && hour < 18;
      status.textContent = open ? '● In the office' : '○ Back at 9:00 NPT';
      status.classList.toggle('off', !open);
    }
    update();
    setTimeout(() => { update(); setInterval(update, 60000); }, (60 - new Date().getSeconds()) * 1000);
  })();

  /* -------------------------------------------------------------- marquee */
  $$('.marquee-track').forEach((track, ti) => {
    const colors = ['#5661ff', '#f0066b', '#a88fff', '#12a150', '#f59e0b'];
    const items = track.dataset.items.split(',');
    const make = (hidden) => items.map((t, i) => h('span', { class: 'pill', 'aria-hidden': hidden ? 'true' : null }, h('i', { style: { '--c': colors[(i + ti) % colors.length] } }), t));
    track.append(...make(false), ...make(true)); // duplicate for a seamless loop
  });

  /* ------------------------------------------------------------- blog */
  (function blog() {
    const track = $('#blogTrack');
    if (!track) return;
    const card = () => ($('.blog-card', track)?.offsetWidth || 400) + 24;
    $$('[data-blog]').forEach((b) => b.addEventListener('click', () => track.scrollBy({ left: +b.dataset.blog * card(), behavior: reduceMotion ? 'auto' : 'smooth' })));
    if (!finePointer) return;
    // Mouse drag with momentum
    let down = false, sx = 0, sl = 0, v = 0, lx = 0, lt = 0, moved = 0;
    track.addEventListener('pointerdown', (e) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      down = true; moved = 0; sx = lx = e.clientX; sl = track.scrollLeft; v = 0; lt = performance.now();
    });
    addEventListener('pointermove', (e) => {
      if (!down) return;
      const now = performance.now();
      moved = Math.max(moved, Math.abs(e.clientX - sx));
      if (moved > 5) track.classList.add('dragging');
      track.scrollLeft = sl - (e.clientX - sx);
      v = lerp(v, (e.clientX - lx) / Math.max(now - lt, 1), 0.4);
      lx = e.clientX; lt = now;
    });
    addEventListener('pointerup', () => {
      if (!down) return;
      down = false;
      if (moved <= 5) { track.classList.remove('dragging'); return; }
      let vel = v * 16;
      const glide = () => {
        track.scrollLeft -= vel; vel *= 0.92;
        if (Math.abs(vel) > 0.5) return true;
        track.classList.remove('dragging'); // snap resumes and settles on a card
        return false;
      };
      addTask(glide);
    });
    track.addEventListener('click', (e) => { if (moved > 5) e.preventDefault(); }, true);
  })();

  /* ----------------------------------------------------------- scroll fx */
  const pulseWin = $('#pulseWindow');
  const pulseP = new Spring(0, { stiffness: 80, damping: 20 });
  const wms = $$('.cap-wm').map((el) => ({ el, row: el.parentElement }));
  let ticking = false;
  function onScroll() {
    ticking = false;
    const y = scrollY, vh = innerHeight;
    nav.classList.toggle('scrolled', y > 10);
    if (!doc.classList.contains('drawer-open')) nav.classList.toggle('hidden', y > 500 && y > lastY + 2 && !nav.matches(':focus-within'));
    if (y < lastY - 2) nav.classList.remove('hidden');
    lastY = y;
    const max = document.documentElement.scrollHeight - vh;
    progressBar.style.transform = `scaleX(${max > 0 ? y / max : 0})`;
    updateWords();
    if (!reduceMotion) {
      wms.forEach(({ el, row }) => {
        const r = row.getBoundingClientRect();
        if (r.bottom < -200 || r.top > vh + 200) return;
        el.style.transform = `translate3d(0, ${(r.top + r.height / 2 - vh / 2) * -0.18}px, 0)`;
      });
      if (pulseWin) {
        const r = pulseWin.getBoundingClientRect();
        pulseP.target = clamp((vh - r.top) / (vh * 0.75), 0, 1);
        addTask(pulseTask);
      }
    }
  }
  const pulseTask = (dt) => {
    const moving = pulseP.step(dt);
    const p = clamp(pulseP.value, 0, 1.02);
    if (innerWidth > 1024) pulseWin.style.transform = `rotateX(${(1 - p) * 26}deg) rotateY(${(1 - p) * -8}deg) translateY(${(1 - p) * 50}px) scale(${0.9 + 0.1 * p})`;
    else pulseWin.style.transform = '';
    return moving;
  };
  addEventListener('scroll', () => { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  addEventListener('resize', onScroll);
  onScroll();

  /* ---------------------------------------------------------------- chat */
  (function chat() {
    const root = $('#chat'), launch = $('.chat-launch', root), panel = $('#chatPanel'), body = $('#chatBody'),
      chips = $('#chatChips'), form = $('#chatForm'), input = $('#chatInput'), closeBtn = $('.chat-close', root);
    let greeted = false;
    // Messages are arrays of parts: strings, { b } for bold, { a, t } for links. Built as DOM, never HTML.
    const mail = (addr, subject) => ({ a: `mailto:${addr}${subject ? `?subject=${encodeURIComponent(subject)}` : ''}`, t: addr });
    const render = (parts) => [].concat(parts).map((p) => (typeof p === 'string' ? p : p.a ? h('a', { href: p.a }, p.t) : h('b', null, p.b)));
    const add = (parts, who = 'bot') => {
      body.appendChild(h('div', { class: `msg ${who}` }, who === 'me' ? String(parts) : render(parts)));
      body.scrollTop = body.scrollHeight;
    };
    const typing = () => {
      const t = h('div', { class: 'msg bot typing', 'aria-label': 'Assistant is typing' }, h('i'), h('i'), h('i'));
      body.appendChild(t); body.scrollTop = body.scrollHeight;
      return t;
    };
    const reply = (parts, delay = 700) => {
      const t = typing();
      setTimeout(() => { t.remove(); add(parts); }, reduceMotion ? 150 : delay);
    };
    const answers = [
      [/\b(quote|price|pricing|cost|budget|estimate)/i, ['Happy to scope it. Most projects start with a free 30-minute call where we map goals, users and timeline. Send a short brief to ', mail('hello@kasinfotech.com.np', 'Project quote'), ' and we reply within one working day.']],
      [/\b(services?|offer|what do you)/i, ['Four things, done as one system: ', { b: 'custom software' }, ', ', { b: 'web & mobile apps' }, ', ', { b: 'cloud & DevOps' }, ' and ', { b: 'AI & automation' }, '. Which one is closest to what you need?']],
      [/\b(careers?|jobs?|hiring|intern)/i, ['We hire engineers, designers and interns in Kathmandu year-round. Send your CV and a link to something you built to ', mail('careers@kasinfotech.com.np', 'Application'), '.']],
      [/\b(human|person|call|talk|meet)/i, ['Of course. Email ', mail('hello@kasinfotech.com.np'), ' with a time that suits you and someone from the team will set up a call. We overlap with Asian, European and US mornings.']],
      [/\b(ai|chatbots?|llms?|gpt|nepali|automation|ocr)\b/i, 'We build assistants that understand Nepali and English, plus document automation for invoices, forms and IDs. We usually start with one workflow, measure it, then expand.'],
      [/\b(apps?|mobile|ios|android|website|web|e-?commerce)\b/i, 'We design and build websites and iOS/Android apps, including payments with eSewa, Khalti and Fonepay. Do you have designs already, or should we start with discovery?'],
      [/\b(cloud|aws|azure|gcp|servers?|devops|hosting|kubernetes)\b/i, 'We handle migrations, CI/CD, monitoring and cost tuning on AWS, Azure and Google Cloud. Every client gets KAS Pulse to see uptime and deploys in real time.'],
      [/\b(namaste|hello|hi|hey)\b/i, 'Namaste! What are you building?'],
    ];
    function respond(text) {
      const hit = answers.find(([re]) => re.test(text));
      reply(hit ? hit[1] : ['Thanks! The fastest way to a detailed answer is ', mail('hello@kasinfotech.com.np'), '. Tell us a little about the project and we reply within one working day.']);
    }
    ['Get a quote', 'Our services', 'Careers', 'Talk to a human'].forEach((c) => {
      const b = h('button', { type: 'button' }, c);
      b.addEventListener('click', () => { add(c, 'me'); respond(c); });
      chips.appendChild(b);
    });
    function open() {
      panel.hidden = false;
      requestAnimationFrame(() => requestAnimationFrame(() => root.classList.add('open')));
      launch.setAttribute('aria-expanded', 'true');
      if (!greeted) { greeted = true; reply('Namaste! I’m the KAS assistant. Ask about services, pricing or careers, or tell us what you’re building.', 500); }
      setTimeout(() => input.focus({ preventScroll: true }), 60);
    }
    function close() {
      root.classList.remove('open');
      launch.setAttribute('aria-expanded', 'false');
      setTimeout(() => { panel.hidden = true; }, 220);
      launch.focus({ preventScroll: true });
    }
    launch.addEventListener('click', open);
    closeBtn.addEventListener('click', close);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && root.classList.contains('open')) close(); });
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const v = input.value.trim();
      if (!v) return;
      add(v, 'me'); input.value = ''; respond(v);
    });
  })();

  $('#year').textContent = new Date().getFullYear();
})();
