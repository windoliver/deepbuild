(() => {
  if (globalThis.__deepJourney) return;
  const ROLE_MAP = { A: 'link', BUTTON: 'button', IMG: 'img', H1: 'heading', H2: 'heading', H3: 'heading', H4: 'heading', P: 'paragraph', INPUT: 'textbox', TEXTAREA: 'textbox', SELECT: 'combobox', NAV: 'navigation', MAIN: 'main', ARTICLE: 'article', SECTION: 'region', LI: 'listitem', UL: 'list', DIALOG: 'dialog', FOOTER: 'contentinfo', HEADER: 'banner', FORM: 'form', TIME: 'time', TD: 'cell', TH: 'columnheader', LABEL: 'generic', SPAN: 'generic', DIV: 'generic' };
  const roleOf = (el) => el.getAttribute('role') || (el.tagName === 'INPUT' ? ({ checkbox: 'checkbox', radio: 'radio', submit: 'button', button: 'button' })[el.type] || 'textbox' : ROLE_MAP[el.tagName]) || 'generic';
  const nameOf = (el) => (el.getAttribute('aria-label') || el.getAttribute('alt') || (el.labels && el.labels[0] && el.labels[0].textContent) || el.getAttribute('title') || el.getAttribute('placeholder') || (el.textContent || '')).trim().replace(/\s+/g, ' ').slice(0, 80);
  const control = (el) => ({ role: roleOf(el), name: nameOf(el), testId: el.getAttribute('data-testid') });

  const recorder = () => {
    const seen = new WeakSet(); const log = []; window.__deepAnimations = log;
    const collect = () => {
      for (const a of document.getAnimations()) {
        if (seen.has(a)) continue; seen.add(a);
        const t = a.effect && a.effect.getTiming ? a.effect.getTiming() : {}; const target = a.effect && a.effect.target;
        const frames = a.effect && a.effect.getKeyframes ? a.effect.getKeyframes() : [];
        const props = [...new Set(frames.flatMap((f) => Object.keys(f).filter((k) => !['offset', 'computedOffset', 'easing', 'composite'].includes(k))))];
        const easing = t.easing && t.easing !== 'linear' ? t.easing : (frames[0] && frames[0].easing) || t.easing || 'linear';
        for (const p of props) log.push({ at: performance.now(), target: target ? control(target) : null, property: p, from: String(frames[0] ? frames[0][p] : ''), to: String(frames.length ? frames[frames.length - 1][p] : ''), duration: t.duration == null ? null : Number(t.duration), delay: t.delay == null ? 0 : Number(t.delay), easing });
      }
    };
    window.__deepCollect = collect;
    const take = () => { collect(); requestAnimationFrame(take); };
    take();
    document.addEventListener('animationstart', collect, true); document.addEventListener('transitionstart', collect, true);
  };

  const controls = () => {
    const out = [];
    for (const el of document.querySelectorAll('a[href],button,input,textarea,select,summary,[role]')) {
      const r = el.getBoundingClientRect(); if (r.width === 0 && r.height === 0) continue;
      if (el.hidden || getComputedStyle(el).visibility === 'hidden') continue;
      out.push({ ...control(el), state: JSON.stringify([!!el.disabled || el.getAttribute('aria-disabled') === 'true', el.checked ?? el.getAttribute('aria-checked'), el.getAttribute('aria-expanded'), ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName) ? String(el.value ?? '').length : null, document.activeElement === el]) });
    }
    return out;
  };
  const dom = () => {
    const lines = [];
    const walk = (el, depth) => {
      const id = el.id ? '#' + el.id : ''; const cls = el.className && typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).join('.') : '';
      const text = [...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).filter(Boolean).join(' ').slice(0, 60);
      const attrs = [...el.attributes].filter((a) => !['id', 'class', 'style'].includes(a.name)).map((a) => a.name + '=' + JSON.stringify(a.value)).join(' ');
      lines.push(' '.repeat(depth) + el.tagName.toLowerCase() + id + cls + ' role=' + roleOf(el) + ' ' + JSON.stringify(nameOf(el)) + (attrs ? ' ' + attrs : '') + (text ? ' text=' + JSON.stringify(text) : ''));
      for (const c of el.children) if (c.tagName !== 'SCRIPT' && c.tagName !== 'STYLE') walk(c, depth + 1);
    };
    walk(document.body, 0);
    return lines;
  };
  const elements = () => {
    const out = [];
    for (const el of document.body.querySelectorAll('*')) {
      if (['SCRIPT', 'STYLE'].includes(el.tagName)) continue;
      const r = el.getBoundingClientRect(); if (r.width <= 0 || r.height <= 0) continue;
      const x = Math.floor(r.x), y = Math.floor(r.y);
      out.push({ ...control(el), label: el.getAttribute('aria-label'), explicitRole: el.getAttribute('role'), tag: el.tagName.toLowerCase(), box: { x, y, width: Math.ceil(r.right) - x, height: Math.ceil(r.bottom) - y } });
      if (out.length >= 3000) break;
    }
    return out;
  };

  const pen = () => (pen.ctx ??= document.createElement('canvas').getContext('2d', { willReadFrequently: true }));
  const color = (v) => {
    const m = /^rgba?\(([\d.]+),\s*([\d.]+),\s*([\d.]+)(?:,\s*([\d.]+))?\)$/.exec(v);
    if (m) return [+m[1], +m[2], +m[3], m[4] === undefined ? 1 : +m[4]];
    if (!v || !CSS.supports('color', v)) return null;
    const p = pen();
    p.clearRect(0, 0, 1, 1); p.fillStyle = v; p.fillRect(0, 0, 1, 1);
    const d = p.getImageData(0, 0, 1, 1).data;
    return [d[0], d[1], d[2], d[3] / 255];
  };
  const layoutBox = (r) => ({ x: Math.round(r.left), y: Math.round(r.top), width: Math.round(r.right) - Math.round(r.left), height: Math.round(r.bottom) - Math.round(r.top) });
  const locked = (v) => v === 'hidden' || v === 'clip';
  const reachable = (el) => {
    const r = el.getBoundingClientRect();
    const box = { X: [r.left, r.right], Y: [r.top, r.bottom] };
    let fixed = getComputedStyle(el).position === 'fixed';
    for (let a = el.parentElement; a && a !== document.body && a !== document.documentElement; a = a.parentElement) {
      const cs = getComputedStyle(a), ar = a.getBoundingClientRect();
      if (cs.position === 'fixed') fixed = true;
      for (const [axis, overflow, lo, hi, scrolled, size] of [['X', cs.overflowX, ar.left, ar.right, a.scrollLeft, a.scrollWidth], ['Y', cs.overflowY, ar.top, ar.bottom, a.scrollTop, a.scrollHeight]]) {
        const [from, to] = box[axis];
        if (locked(overflow)) { if (from < lo - 1 || to > hi + 1) return false; }
        else if (overflow === 'auto' || overflow === 'scroll') {
          if (from < lo - scrolled - 1 || to > lo - scrolled + size + 1) return false;
          box[axis] = [lo, lo + Math.min(to - from, hi - lo)];
        }
      }
    }
    const root = document.scrollingElement || document.documentElement;
    const h = getComputedStyle(document.documentElement), b = getComputedStyle(document.body);
    const lockX = fixed || locked(h.overflowX) || locked(b.overflowX), lockY = fixed || locked(h.overflowY) || locked(b.overflowY);
    const [minX, maxX] = lockX ? [0, document.documentElement.clientWidth] : [-scrollX, root.scrollWidth - scrollX];
    const [minY, maxY] = lockY ? [0, document.documentElement.clientHeight] : [-scrollY, root.scrollHeight - scrollY];
    return box.X[0] >= minX - 1 && box.X[1] <= maxX + 1 && box.Y[0] >= minY - 1 && box.Y[1] <= maxY + 1;
  };
  const shown = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && Number(cs.opacity) > 0; };
  const squash = (s) => (s || '').trim().replace(/\s+/g, ' ');
  const explicitName = (el) => squash((el.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean).map((id) => document.getElementById(id)?.textContent || '').join(' ') || el.getAttribute('aria-label') || el.getAttribute('title'));
  const buttonValue = (el) => (el.tagName === 'INPUT' ? (['submit', 'button', 'reset'].includes(el.type) ? el.value || ({ submit: 'Submit', reset: 'Reset' })[el.type] || '' : el.type === 'image' ? el.alt : '') : '');
  const content = (el) => [...el.childNodes].map((n) => (n.nodeType === 3 ? n.textContent : n.nodeType === 1 ? (n.tagName === 'IMG' ? n.alt || '' : n.tagName.toLowerCase() === 'svg' ? n.querySelector('title')?.textContent || '' : content(n)) : '')).join(' ');
  const accName = (el) => squash(explicitName(el) || buttonValue(el) || (el.labels && [...el.labels].map((l) => l.textContent).join(' ')) || el.getAttribute('alt') || (['SELECT', 'TEXTAREA', 'INPUT'].includes(el.tagName) ? '' : content(el)) || el.getAttribute('placeholder'));
  const CONTROL = 'a[href],button,input:not([type=hidden]),textarea,select,summary,[role=button],[role=link],[role=checkbox],[role=radio],[role=switch],[role=tab],[role=menuitem],[role=textbox],[role=combobox],[role=slider]';
  const fillsOf = (el) => {
    const fills = [];
    for (let a = el; a; a = a.parentElement) {
      const cs = getComputedStyle(a);
      if (cs.backgroundImage && cs.backgroundImage !== 'none') { fills.push('picture'); return fills; }
      const c = color(cs.backgroundColor);
      if (!c) { fills.push('picture'); return fills; }
      if (c[3] > 0) fills.push(c);
      if (c[3] >= 1) return fills;
    }
    const dark = (getComputedStyle(document.documentElement).colorScheme + ' ' + (document.querySelector('meta[name=color-scheme]')?.content || '')).includes('dark') && matchMedia('(prefers-color-scheme: dark)').matches;
    fills.push(dark ? [18, 18, 18, 1] : [255, 255, 255, 1]);
    return fills;
  };
  const layout = () => {
    const controls = [];
    const all = [...document.querySelectorAll(CONTROL)].filter(shown);
    for (const el of all) controls.push({ role: roleOf(el), testId: el.getAttribute('data-testid'), name: accName(el).slice(0, 80), box: layoutBox(el.getBoundingClientRect()), rects: [...el.getClientRects()].map(layoutBox), inside: all.filter((o) => o !== el && o.contains(el)).map((o) => all.indexOf(o)) });
    const texts = [];
    for (const el of document.body.querySelectorAll('*')) {
      if (['SCRIPT', 'STYLE', 'NOSCRIPT'].includes(el.tagName) || !shown(el)) continue;
      const own = squash([...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' '));
      if (!own) continue;
      const cs = getComputedStyle(el);
      const r = el.getBoundingClientRect();
      const clipped = r.width > 1 && r.height > 1 && ((locked(cs.overflowX) && el.scrollWidth > el.clientWidth + 1) || (locked(cs.overflowY) && el.scrollHeight > el.clientHeight + 1));
      const owner = el.closest(CONTROL);
      texts.push({ role: roleOf(el), testId: el.getAttribute('data-testid'), name: nameOf(el), text: squash(el.textContent).slice(0, 500), label: squash(explicitName(el) + ' ' + (owner ? accName(owner) : '')), box: layoutBox(r), clipped, ink: color(cs.color), fills: fillsOf(el) });
      if (texts.length >= 2000) break;
    }
    return { viewport: { width: document.documentElement.clientWidth, height: document.documentElement.clientHeight }, controls, texts };
  };

  const CHROMIUM_ROLE = { img: ['image'], banner: ['banner'], contentinfo: ['contentinfo'], none: ['none', 'presentation'], presentation: ['none', 'presentation'] };
  const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  const matches = (text, want, exact) => (exact ? norm(text) === norm(want) : norm(text).toLowerCase().includes(norm(want).toLowerCase()));
  const hiddenForAria = (el) => {
    if (el.closest('[aria-hidden="true"]')) return true;
    if (!el.checkVisibility({ visibilityProperty: true })) return getComputedStyle(el).display !== 'contents';
    return false;
  };
  const labelsOf = (el) => {
    const out = [];
    const by = (el.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean).map((id) => document.getElementById(id)).filter(Boolean);
    if (by.length) out.push(by.map((n) => n.textContent).join(' '));
    for (const l of el.labels || []) out.push(l.textContent);
    const aria = el.getAttribute('aria-label');
    if (aria) out.push(aria);
    return out;
  };
  const own = (scope, l) => {
    const all = [...document.querySelectorAll('*')].filter((el) => !scope || scope.some((s) => s !== el && s.contains(el)));
    if (l.testId) return all.filter((el) => el.getAttribute('data-testid') === l.testId);
    if (l.label) return all.filter((el) => labelsOf(el).some((t) => matches(t, l.label, false)));
    if (l.role) {
      const roles = CHROMIUM_ROLE[l.role] ?? [l.role];
      return all.filter((el) => roles.includes(el.computedRole) && !hiddenForAria(el) && (l.name === undefined || matches(el.computedName, l.name, false)));
    }
    if (l.name) return all.filter((el) => labelsOf(el).some((t) => matches(t, l.name, true)));
    throw Error(`a locator names a role and name, a label, a test ID or text: ${JSON.stringify(l)}`);
  };
  const find = (l) => own(l.container ? find(l.container) : null, l);
  const visible = (el) => { const r = el.getBoundingClientRect(); return r.width > 0 && r.height > 0 && el.checkVisibility() && getComputedStyle(el).visibility === 'visible'; };
  const round = (r) => ({ x: Math.round(r.x), y: Math.round(r.y), width: Math.round(r.width), height: Math.round(r.height) });
  const boxOf = (el) => (el.getClientRects().length ? round(el.getBoundingClientRect()) : null);
  const enabled = (el) => !(el.disabled || el.closest('[aria-disabled="true"]') || el.closest('fieldset:disabled'));
  const editable = (el) => enabled(el) && !el.readOnly && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName));
  const probe = (l) => {
    const found = find(l);
    const el = found[0];
    return { count: found.length, visible: !!el && visible(el), enabled: !!el && enabled(el), editable: !!el && editable(el), box: el ? boxOf(el) : null, type: el ? (el.getAttribute('type') || 'text').toLowerCase() : null, text: el ? el.textContent : null };
  };
  const point = (l) => {
    const [el] = find(l);
    if (!el) return null;
    el.scrollIntoViewIfNeeded ? el.scrollIntoViewIfNeeded(true) : el.scrollIntoView({ block: 'center', inline: 'center' });
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2, y = r.top + r.height / 2;
    const hit = document.elementFromPoint(x, y);
    return { x, y, hit: !!hit && (el === hit || el.contains(hit) || hit.contains(el) && hit.tagName === 'LABEL') };
  };
  const scrollTo = (l) => { const [el] = find(l); if (!el) return false; el.scrollIntoViewIfNeeded ? el.scrollIntoViewIfNeeded(true) : el.scrollIntoView({ block: 'center' }); return true; };
  const clear = (l) => {
    const [el] = find(l);
    el.focus();
    if (el.isContentEditable) { const s = getSelection(); s.selectAllChildren(el); return; }
    if (typeof el.select === 'function') el.select();
  };
  const empty = (l) => {
    const [el] = find(l);
    if (el.isContentEditable) el.textContent = ''; else el.value = '';
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const firstFrame = (l) => {
    const [el] = find(l);
    if (!el) return null;
    return new Promise((done) => {
      const read = () => requestAnimationFrame(() => { const cs = getComputedStyle(el); done({ opacity: Number(cs.opacity), transform: cs.transform }); });
      const io = new IntersectionObserver((es) => { if (es.some((e) => e.isIntersecting)) { io.disconnect(); read(); } }, { rootMargin: '0px 0px -15% 0px', threshold: 0 });
      io.observe(el);
      setTimeout(() => { io.disconnect(); done(null); }, 8000);
    });
  };
  const used = (l) => {
    const found = find(l);
    if (!found.length) return null;
    const box = boxOf(found[0]);
    return { box, reachable: box ? reachable(found[0]) : null, count: box ? found.length : 0 };
  };
  const ready = async () => {
    try { await document.fonts?.ready; } catch {}
    await Promise.all([...document.images].filter((i) => !i.complete).map((i) => new Promise((r) => { i.onload = i.onerror = r; })));
  };
  const until = async (expression, equals) => {
    let value = (0, eval)(expression);
    if (typeof value === 'function') value = value();
    value = await value;
    return { holds: String(value) === String(equals), gave: JSON.stringify(value) };
  };
  const snapshot = () => {
    const lines = [];
    const q = (s) => JSON.stringify(s);
    const walk = (el, depth) => {
      if (hiddenForAria(el) || ['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE'].includes(el.tagName)) return;
      const role = el.computedRole;
      const named = role && !['generic', 'none', 'presentation', 'LabelText', 'paragraph', 'StaticText'].includes(role);
      const kids = [...el.childNodes];
      const text = norm(kids.filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' '));
      const inner = named ? depth + 1 : depth;
      if (named) {
        const name = norm(el.computedName);
        const value = ['INPUT', 'TEXTAREA'].includes(el.tagName) && el.value ? `: ${q(el.value)}` : '';
        const only = !value && !el.children.length && text && text !== name ? `: ${q(text)}` : '';
        lines.push(`${'  '.repeat(depth)}- ${role === 'image' ? 'img' : role}${name ? ' ' + q(name) : ''}${value || only}`);
        if (only) return;
      } else if (text && !el.children.length) { lines.push(`${'  '.repeat(depth)}- text: ${q(text)}`); return; }
      for (const n of kids) {
        if (n.nodeType === 1) walk(n, inner);
        else if (n.nodeType === 3 && el.children.length && norm(n.textContent)) lines.push(`${'  '.repeat(inner)}- text: ${q(norm(n.textContent))}`);
      }
    };
    if (document.body) walk(document.body, 0);
    return lines.join('\n');
  };
  const tabbable = () => {
    const each = (root) => [...root.querySelectorAll('*')].flatMap((el) => [el, ...(el.shadowRoot ? each(el.shadowRoot) : [])]);
    return each(document).filter((el) => el.matches('a[href],area[href],button,input:not([type=hidden]),select,textarea,iframe,summary,audio[controls],video[controls],[contenteditable]:not([contenteditable=false]),[tabindex]') && el.tabIndex >= 0 && !el.disabled && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden').length;
  };
  const focused = (l) => {
    const [el] = find(l);
    for (let a = document.activeElement; el && a; a = a.shadowRoot?.activeElement ?? null) if (a === el) return true;
    return false;
  };
  const role = (l) => { const [el] = find(l); return el ? roleOf(el) : ''; };
  const mark = (animations) => ({ controls: controls(), now: performance.now(), ...(animations ? (window.__deepCollect && window.__deepCollect(), { animations: window.__deepAnimations ?? [] }) : {}) });
  Object.defineProperty(globalThis, '__deepJourney', { value: { controls, dom, elements, layout, probe, point, scrollTo, clear, empty, firstFrame, used, ready, until, snapshot, mark, tabbable, focused, role, count: (l) => find(l).length }, enumerable: false });
  if (document.documentElement) recorder();
  else document.addEventListener('readystatechange', recorder, { once: true });
})();
