function viewer({ host, canvas, player, draw, notice, box, free }) {
  const STILL_MS = 500;
  const made = (tag, attrs = {}, text) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, String(v));
    if (text !== undefined) e.textContent = text;
    return e;
  };
  const wheeled = (e) => e.deltaY * (e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1);
  let timer = null;
  let pressed = null;
  let frame = null;

  const write = () => {
    timer = null;
    if (location.hash.startsWith('#match=') || location.hash.startsWith('#token=')) return;
    player.view_snap();
    const url = new URL(location.href);
    const view = player.view_text();
    url.hash = view && `view=${view}`;
    history.replaceState(history.state, '', url.href);
    draw();
  };
  const moved = () => {
    clearTimeout(timer);
    timer = setTimeout(write, STILL_MS);
  };
  const step = () => {
    frame = null;
    const more = player.view_tick(performance.now());
    draw();
    if (more) frame = requestAnimationFrame(step);
    else moved();
  };
  const glide = () => {
    if (frame === null && player.view_tick(performance.now())) frame = requestAnimationFrame(step);
  };
  const at = (e) => {
    const b = box();
    return [(e.clientX - b.left) / b.k, (e.clientY - b.top) / b.k];
  };
  const take = (kind, e, delta = 0) => {
    const [x, y] = at(e);
    if (!player.view_input(kind, x, y, delta, performance.now())) return;
    draw();
    moved();
  };

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || !free()) return;
    pressed = e.pointerId;
    canvas.setPointerCapture?.(e.pointerId);
    take('down', e);
  });
  canvas.addEventListener('pointermove', (e) => {
    if (pressed === e.pointerId) take('move', e);
  });
  const up = (e) => {
    if (pressed !== e.pointerId) return;
    pressed = null;
    take('up', e);
    glide();
  };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', (e) => {
    if (!free()) return;
    e.preventDefault();
    take('wheel', e, wheeled(e));
  }, { passive: false });
  canvas.addEventListener('keydown', (e) => {
    if (!e.isTrusted || e.repeat || e.metaKey || e.ctrlKey || e.altKey || !free()) return;
    if (!player.view_key(e.key, performance.now(), matchMedia('(prefers-reduced-motion: reduce)').matches)) return;
    e.preventDefault();
    draw();
    clearTimeout(timer);
    glide();
    if (frame === null) moved();
  });

  const bar = made('div', { 'data-deep-view': '', role: 'group', 'aria-label': 'View' });
  const share = made('button', { type: 'button', 'data-deep-share': '' }, 'Share');
  const shared = made('span', { 'data-deep-shared': '', role: 'status' });
  const field = made('input', { type: 'text', readonly: '', 'data-deep-share-link': '', 'aria-label': 'Link to this view' });
  field.hidden = true;
  share.addEventListener('click', async () => {
    if (timer !== null) {
      clearTimeout(timer);
      write();
    }
    const link = location.href;
    try {
      await navigator.clipboard.writeText(link);
      field.hidden = true;
      shared.textContent = 'Link copied. It opens at this view.';
    } catch (e) {
      field.value = link;
      field.hidden = false;
      field.focus();
      field.setSelectionRange(0, link.length);
      shared.textContent = `The browser didn't let the page copy (${e?.name ?? e}), so the link is selected here to copy.`;
    }
  });
  bar.append(share, shared, field);

  if (player.goto_offered()) {
    const place = made('div', { 'data-deep-goto-box': '' });
    const input = made('input', { type: 'search', 'data-deep-goto': '', 'aria-label': 'Go to', placeholder: 'Go to a place', autocomplete: 'off', spellcheck: 'false',
      role: 'combobox', 'aria-autocomplete': 'list', 'aria-expanded': 'false', 'aria-controls': 'deep-goto-list' });
    const list = made('ul', { 'data-deep-goto-list': '', id: 'deep-goto-list', role: 'listbox', 'aria-label': 'Places' });
    let found = [];
    let chosen = 0;
    const mark = () => {
      [...list.children].forEach((li, i) => li.setAttribute('aria-selected', String(i === chosen)));
      const on = list.children[chosen];
      if (on) input.setAttribute('aria-activedescendant', on.id); else input.removeAttribute('aria-activedescendant');
    };
    const go = (i) => {
      const f = found[i];
      if (!f) return;
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (!player.place_go(f.index, performance.now(), reduced)) return;
      input.value = f.name;
      found = [];
      list.replaceChildren();
      input.setAttribute('aria-expanded', 'false');
      mark();
      draw();
      moved();
      glide();
    };
    const show = () => {
      found = JSON.parse(player.places_found(input.value));
      chosen = 0;
      list.replaceChildren(...found.map((f, i) => {
        const li = made('li', { role: 'option', id: `deep-goto-${i}`, 'data-deep-place': f.index }, f.name);
        li.addEventListener('click', () => go(i));
        return li;
      }));
      input.setAttribute('aria-expanded', String(found.length > 0));
      mark();
    };
    input.addEventListener('input', show);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (!found.length) return;
        chosen = (chosen + (e.key === 'ArrowDown' ? 1 : found.length - 1)) % found.length;
        mark();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        go(chosen);
      } else if (e.key === 'Escape') {
        input.value = '';
        show();
      }
    });
    place.append(input, list);
    bar.append(place);
  }
  host.append(bar);

  return {
    read(text) {
      const clamps = JSON.parse(player.view_read(text));
      if (clamps === null) {
        notice(`The link's fragment "view=${text}" isn't a view of this piece; it opens at the start.`, 'link');
        return;
      }
      if (clamps.length) {
        const said = clamps.map((c) => `${c.name} ${c.asked} to ${c.took}`).join(', ');
        notice(`The link's view is past what this piece shows, so it opens clamped: ${said}.`, 'view_clamped');
      }
      draw();
    },
  };
}
