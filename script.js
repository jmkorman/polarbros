// ===================================================================
//  POLAR BROS — interactions
// ===================================================================

// --- Nav: cream bar after leaving the hero ---
const nav = document.getElementById('nav');
const heroEl = document.querySelector('.hero, .pagehead');
const setNav = () =>
  nav.classList.toggle('scrolled', window.scrollY > (heroEl ? heroEl.offsetHeight : 0) - 90);
setNav();
window.addEventListener('scroll', setNav, { passive: true });
window.addEventListener('resize', setNav);

// --- Mobile menu ---
const toggle = document.getElementById('navToggle');
const links = document.getElementById('navLinks');
toggle.addEventListener('click', () => {
  const open = toggle.classList.toggle('active');
  links.classList.toggle('open');
  toggle.setAttribute('aria-expanded', open ? 'true' : 'false');
});
links.querySelectorAll('a').forEach((a) =>
  a.addEventListener('click', () => {
    toggle.classList.remove('active');
    links.classList.remove('open');
    toggle.setAttribute('aria-expanded', 'false');
  })
);

// --- Reveal on scroll ---
const observer = new IntersectionObserver(
  (entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add('visible');
        observer.unobserve(entry.target);
      }
    });
  },
  { threshold: 0.12, rootMargin: '0px 0px -60px 0px' }
);
document.querySelectorAll('.reveal').forEach((el) => observer.observe(el));

// --- Offering CTAs pre-select the contact form interest ---
const interestSelect = document.getElementById('interest');
document.querySelectorAll('.index__cta[data-interest]').forEach((cta) =>
  cta.addEventListener('click', () => {
    if (!interestSelect) return;
    const want = cta.getAttribute('data-interest');
    const match = [...interestSelect.options].find((o) => o.value === want || o.text === want);
    if (match) {
      interestSelect.value = match.value;
      interestSelect.dispatchEvent(new Event('change'));
    }
  })
);

// --- Lakewood window: live open/closed status (Thu–Sun 5–9 PM, Mountain Time) ---
(() => {
  const wraps = document.querySelectorAll('[data-window]');
  if (!wraps.length) return;
  const OPEN = 17, CLOSE = 21; // 24h clock, America/Denver
  const fmt = new Intl.DateTimeFormat('en-US', { timeZone: 'America/Denver', weekday: 'short', hour: 'numeric', hourCycle: 'h23' });
  const update = () => {
    const parts = fmt.formatToParts(new Date());
    const day = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.find((p) => p.type === 'weekday').value);
    const hour = Number(parts.find((p) => p.type === 'hour').value);
    const OPEN_DAYS = [4, 5, 6, 0]; // Thu, Fri, Sat, Sun
    const openDay = OPEN_DAYS.includes(day);
    const open = openDay && hour >= OPEN && hour < CLOSE;
    let text;
    if (open) text = 'Open now · till 9 PM';
    else if (openDay && hour < OPEN) text = 'Opens today at 5 PM';
    else if (OPEN_DAYS.includes((day + 1) % 7)) text = 'Opens tomorrow at 5 PM';
    else text = 'Opens Thursday at 5 PM';
    wraps.forEach((w) => {
      w.classList.toggle('is-open', open);
      w.querySelectorAll('[data-window-status]').forEach((el) => (el.textContent = text));
    });
  };
  update();
  setInterval(update, 60 * 1000);
})();

// --- Contact form: reveal fields for the selected interest ---
(() => {
  const form = document.querySelector('.form');
  const select = document.getElementById('interest');
  if (!form || !select) return;
  const groups = form.querySelectorAll('.form__group');
  const subject = form.querySelector('input[name="_subject"]');
  const subjects = {
    'Wholesale': 'New wholesale inquiry',
    'Private Event': 'New private event inquiry',
    'Retail / Pints': 'New retail / pints inquiry',
    'Custom Flavors': 'New custom flavors inquiry',
    'Just saying hi': 'New note from the site',
  };

  const update = () => {
    const val = select.value;
    groups.forEach((g) => {
      const active = g.dataset.interest === val;
      g.hidden = !active;
      // Disabled fields are excluded from both validation and the email payload.
      g.querySelectorAll('input, select, textarea').forEach((f) => {
        f.disabled = !active;
        f.required = active && f.hasAttribute('data-required');
      });
    });
    if (subject) subject.value = subjects[val] || 'New Polar Bros inquiry';
  };

  select.addEventListener('change', update);
  update();

  // Send in the background via FormSubmit's AJAX endpoint. A normal POST lands
  // visitors on FormSubmit's slow "Almost there" CAPTCHA page, and the email is
  // only sent if they finish it. If AJAX fails, fall back to the normal POST.
  const btn = form.querySelector('button[type="submit"]');
  const note = form.querySelector('.form__note');
  const ajaxUrl = form.action.replace('formsubmit.co/', 'formsubmit.co/ajax/');
  const nextUrl = (form.querySelector('input[name="_next"]') || {}).value || 'thanks.html';
  let sending = false;
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (sending) return;
    sending = true;
    const btnText = btn.textContent;
    const noteText = note && note.textContent;
    btn.disabled = true;
    btn.textContent = 'Sending…';
    if (note) note.textContent = 'This can take up to a minute. Please keep this page open.';
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 90000);
    try {
      const res = await fetch(ajaxUrl, {
        method: 'POST',
        headers: { Accept: 'application/json' },
        body: new FormData(form),
        signal: ctrl.signal,
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && String(data.success) === 'true') {
        window.location.href = nextUrl;
        return;
      }
      throw new Error(data.message || 'Send failed');
    } catch (err) {
      btn.textContent = btnText;
      if (note) note.textContent = noteText;
      btn.disabled = false;
      sending = false;
      HTMLFormElement.prototype.submit.call(form);
    } finally {
      clearTimeout(timer);
    }
  });
})();

// --- Hero particle fog (canvas), reacts to scroll ---
(() => {
  const canvas = document.getElementById('fogFx');
  const hero = document.querySelector('.hero');
  if (!canvas || !hero) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const ctx = canvas.getContext('2d');
  let dpr = 1, W = 0, H = 0, puffs = [], running = false, rafId = 0, scrollP = 0;

  // Pre-baked soft puff sprite (radial gradient) — cheap to draw many times.
  const sprite = document.createElement('canvas');
  const S = 256;
  sprite.width = sprite.height = S;
  const sctx = sprite.getContext('2d');
  const g = sctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  g.addColorStop(0, 'rgba(240,245,251,0.42)');
  g.addColorStop(0.35, 'rgba(224,234,247,0.20)');
  g.addColorStop(0.7, 'rgba(210,226,244,0.05)');
  g.addColorStop(1, 'rgba(210,226,244,0)');
  sctx.fillStyle = g;
  sctx.fillRect(0, 0, S, S);

  const rand = (a, b) => a + Math.random() * (b - a);

  function makePuff(seed) {
    const r = rand(W * 0.14, W * 0.34);
    return {
      x: rand(-0.1, 1.1) * W,
      y: seed ? rand(0, H) : rand(H * 0.55, H * 1.25),
      r,
      vx: rand(-6, 6) * (W / 1400),
      vy: -rand(10, 26) * (H / 900),
      sway: rand(0, Math.PI * 2),
      swaySpd: rand(0.006, 0.018),
      alpha: rand(0.5, 1),
    };
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = hero.clientWidth;
    H = hero.clientHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = W < 700 ? 10 : W < 1200 ? 16 : 22;
    puffs = Array.from({ length: count }, () => makePuff(true));
  }

  let last = 0;
  function frame(t) {
    if (!running) return;
    const dt = Math.min((t - last) || 16, 40) / 1000;
    last = t;
    ctx.clearRect(0, 0, W, H);
    // Scroll pours the fog downward and thickens it as the hero exits.
    const downBias = scrollP * 60;
    const thick = 0.55 + scrollP * 0.6;
    ctx.globalCompositeOperation = 'lighter';
    for (const p of puffs) {
      p.sway += p.swaySpd;
      p.x += (p.vx + Math.sin(p.sway) * 8) * dt;
      p.y += (p.vy + downBias) * dt;
      if (p.y + p.r < -20 && downBias < 40) { p.y = H + p.r; p.x = rand(-0.1, 1.1) * W; }
      if (p.y - p.r > H + 40) { p.y = -p.r; p.x = rand(-0.1, 1.1) * W; }
      ctx.globalAlpha = p.alpha * thick;
      ctx.drawImage(sprite, p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
    }
    ctx.globalAlpha = 1;
    rafId = requestAnimationFrame(frame);
  }

  function start() { if (!running) { running = true; last = 0; rafId = requestAnimationFrame(frame); } }
  function stop() { running = false; cancelAnimationFrame(rafId); }

  const onScroll = () => {
    scrollP = Math.max(0, Math.min(1, window.scrollY / (hero.clientHeight || 1)));
  };

  resize();
  onScroll();
  window.addEventListener('resize', resize);
  window.addEventListener('scroll', onScroll, { passive: true });

  // Only animate while the hero is on screen.
  new IntersectionObserver(
    (entries) => entries.forEach((e) => (e.isIntersecting ? start() : stop())),
    { threshold: 0 }
  ).observe(hero);
})();

// --- Site-wide dynamic fog (fixed overlay, reacts to scroll velocity) ---
(() => {
  const canvas = document.getElementById('fogGlobal');
  if (!canvas) return;
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  const ctx = canvas.getContext('2d');
  let dpr = 1, W = 0, H = 0, puffs = [], rafId = 0, running = false;
  let lastY = window.scrollY, targetFlow = 0, flow = 0;

  const sprite = document.createElement('canvas');
  const S = 256;
  sprite.width = sprite.height = S;
  const sctx = sprite.getContext('2d');
  const grad = sctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  grad.addColorStop(0, 'rgba(238,244,251,0.6)');
  grad.addColorStop(0.4, 'rgba(220,231,246,0.28)');
  grad.addColorStop(0.75, 'rgba(208,224,244,0.07)');
  grad.addColorStop(1, 'rgba(208,224,244,0)');
  sctx.fillStyle = grad;
  sctx.fillRect(0, 0, S, S);

  const rand = (a, b) => a + Math.random() * (b - a);

  function makePuff() {
    const r = rand(W * 0.16, W * 0.4);
    return {
      x: rand(-0.1, 1.1) * W,
      y: rand(-0.1, 1.1) * H,
      r,
      vx: rand(-5, 5),
      vy: rand(-8, -2),
      sway: rand(0, Math.PI * 2),
      swaySpd: rand(0.005, 0.015),
      alpha: rand(0.45, 1),
    };
  }

  function resize() {
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    W = window.innerWidth;
    H = window.innerHeight;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const count = W < 700 ? 8 : W < 1200 ? 12 : 16;
    puffs = Array.from({ length: count }, makePuff);
  }

  let last = 0;
  function frame(t) {
    if (!running) return;
    const dt = Math.min((t - last) || 16, 40) / 1000;
    last = t;
    // Ease the scroll-driven flow, and let it decay back to calm.
    flow += (targetFlow - flow) * 0.08;
    targetFlow *= 0.92;
    const activity = Math.min(1, Math.abs(flow) / 22);
    ctx.clearRect(0, 0, W, H);
    for (const p of puffs) {
      p.sway += p.swaySpd;
      p.x += (p.vx + Math.sin(p.sway) * 6) * dt;
      p.y += (p.vy - flow) * dt;
      const m = p.r + 40;
      if (p.y + p.r < -m) { p.y = H + p.r; p.x = rand(-0.1, 1.1) * W; }
      else if (p.y - p.r > H + m) { p.y = -p.r; p.x = rand(-0.1, 1.1) * W; }
      if (p.x + p.r < -m) p.x = W + p.r;
      else if (p.x - p.r > W + m) p.x = -p.r;
      ctx.globalAlpha = p.alpha * (0.16 + activity * 0.22);
      ctx.drawImage(sprite, p.x - p.r, p.y - p.r, p.r * 2, p.r * 2);
    }
    ctx.globalAlpha = 1;
    rafId = requestAnimationFrame(frame);
  }

  function start() { if (!running) { running = true; last = 0; rafId = requestAnimationFrame(frame); } }
  function stop() { running = false; cancelAnimationFrame(rafId); }

  window.addEventListener('scroll', () => {
    const y = window.scrollY;
    targetFlow = Math.max(-40, Math.min(40, targetFlow + (y - lastY) * 0.6));
    lastY = y;
  }, { passive: true });
  window.addEventListener('resize', resize);
  document.addEventListener('visibilitychange', () => (document.hidden ? stop() : start()));

  resize();
  start();
})();

// --- Year ---
const yearEl = document.getElementById('year');
if (yearEl) yearEl.textContent = new Date().getFullYear();

// --- Stockist map (map.html only) ---
const mapEl = document.getElementById('map');
if (mapEl && window.L && Array.isArray(window.POLAR_STOCKISTS)) {
  const map = L.map(mapEl, { scrollWheelZoom: false });
  // Esri Light Gray Canvas (base + labels). Carto's free basemaps started requiring an API key (Oct 2026).
  const esri = 'https://server.arcgisonline.com/ArcGIS/rest/services/Canvas/';
  L.tileLayer(esri + 'World_Light_Gray_Base/MapServer/tile/{z}/{y}/{x}', {
    attribution: 'Tiles &copy; Esri &mdash; Esri, HERE, Garmin, &copy; OpenStreetMap contributors',
    maxZoom: 16,
  }).addTo(map);
  L.tileLayer(esri + 'World_Light_Gray_Reference/MapServer/tile/{z}/{y}/{x}', { maxZoom: 16 }).addTo(map);

  const pin = L.divIcon({
    className: 'pb-pin',
    html: '<span></span>',
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });

  const bounds = [];
  window.POLAR_STOCKISTS.forEach((s) => {
    const q = encodeURIComponent(s.addr);
    const marker = L.marker([s.lat, s.lng], { icon: pin, title: s.name }).addTo(map);
    marker.bindPopup(
      `<strong>${s.name}</strong><br>${s.addr}<br>` +
        `<a href="https://www.google.com/maps/search/?api=1&query=${q}" target="_blank" rel="noopener">Get directions</a>`
    );
    bounds.push([s.lat, s.lng]);
  });

  // Our own window (790 Kipling St, Lakewood — the kitchen): standout pin + label.
  const WINDOW = [39.72907, -105.10959];
  const homePin = L.divIcon({ className: 'pb-pin pb-pin--home', html: '<span></span><em>Polar Bros Window</em>', iconSize: [22, 22], iconAnchor: [11, 11] });
  L.marker(WINDOW, { icon: homePin, title: 'Polar Bros Window', zIndexOffset: 1000 })
    .addTo(map)
    .bindPopup(
      '<strong>Polar Bros Window</strong><br>790 Kipling St, Lakewood<br>Thu–Sun · 5–9 PM<br>' +
        '<a href="https://www.google.com/maps/dir/?api=1&destination=790+Kipling+St%2C+Lakewood%2C+CO+80215" target="_blank" rel="noopener">Get directions</a>'
    );
  bounds.push(WINDOW);

  map.fitBounds(bounds, { padding: [40, 40] });
  map.on('click', () => map.scrollWheelZoom.enable());
  map.on('mouseout', () => map.scrollWheelZoom.disable());
}

// --- Promo pop-up: Thanksgiving 3-Pack (auto-ends Thu 11/26/2026 11:59 PM Mountain) ---
(() => {
  const END = new Date('2026-11-26T23:59:59-07:00'); // MST
  if (Date.now() > END.getTime()) return;
  const KEY_SEEN = 'pb_promo_tg26_seen', KEY_DONE = 'pb_promo_tg26_done', DAY = 864e5;
  const get = (k) => { try { return localStorage.getItem(k); } catch (e) { return null; } };
  const set = (k, v) => { try { localStorage.setItem(k, v); } catch (e) {} };
  if (get(KEY_DONE)) return;                                   // closed it or clicked through: never again
  const seen = Number(get(KEY_SEEN));
  if (seen && Date.now() - seen < DAY) return;                 // max once per 24 hours

  const URL = 'https://order.polarbros.com/product/-/7OQYP225MJYMXMHPUKONB3E3';
  const wrap = document.createElement('div');
  wrap.className = 'promo';
  wrap.hidden = true;
  wrap.innerHTML = `
    <div class="promo__card" role="dialog" aria-modal="true" aria-labelledby="promoTitle">
      <button type="button" class="promo__x" aria-label="Close">&times;</button>
      <img class="promo__img" src="images/promo-thanksgiving-3pack.jpg" alt="Three Polar Bros pints: Madagascar Vanilla, Pumpkin Pie and Peppermint Bark" width="720" height="720" />
      <div class="promo__body">
        <h2 class="promo__title" id="promoTitle">Thanksgiving 3-Pack</h2>
        <p class="promo__sub">Any 3 pints for $24</p>
        <p class="promo__text">Pumpkin Pie, S'mores, Peppermint Bark and Sweet Cream Squash Creme Brulee, or mix in any pint we have in stock. Pick up at our Lakewood trailer, Thursday to Sunday, 5 to 9pm.</p>
        <a class="promo__btn" href="${URL}" target="_blank" rel="noopener">Order for Pickup</a>
        <button type="button" class="promo__no">No thanks</button>
      </div>
    </div>`;
  document.body.appendChild(wrap);

  let shown = false, lastFocus = null;
  const close = () => {
    set(KEY_DONE, '1');
    wrap.classList.remove('is-open');
    setTimeout(() => { wrap.hidden = true; }, 300);
    document.removeEventListener('keydown', onKey);
    if (lastFocus) lastFocus.focus();
  };
  const onKey = (e) => { if (e.key === 'Escape') close(); };
  const show = () => {
    if (shown) return;
    shown = true;
    window.removeEventListener('scroll', onScroll);
    // Don't interrupt someone mid-way through the contact form or with the menu open.
    if (document.activeElement && document.activeElement.closest('form')) return;
    set(KEY_SEEN, String(Date.now()));
    lastFocus = document.activeElement;
    wrap.hidden = false;
    requestAnimationFrame(() => wrap.classList.add('is-open'));
    wrap.querySelector('.promo__btn').focus({ preventScroll: true });
    document.addEventListener('keydown', onKey);
  };
  const onScroll = () => {
    const max = document.documentElement.scrollHeight - innerHeight;
    if (max > 0 && scrollY / max >= 0.4) show();
  };

  wrap.addEventListener('click', (e) => { if (e.target === wrap) close(); });      // click outside
  wrap.querySelector('.promo__x').addEventListener('click', close);
  wrap.querySelector('.promo__no').addEventListener('click', close);
  wrap.querySelector('.promo__btn').addEventListener('click', close);

  setTimeout(show, 3000);
  window.addEventListener('scroll', onScroll, { passive: true });
})();
