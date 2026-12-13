function figureControls(host, canvas, doc, input) {
  if (doc.profile !== 'figure' || !doc.card || !doc.controls) return;
  const bar = document.createElement('section');
  bar.setAttribute('aria-label', doc.card.title || doc.title);
  bar.style.cssText = 'box-sizing:border-box;display:flex;flex-wrap:wrap;align-items:center;gap:14px 24px;padding:16px clamp(16px,3vw,48px);background:#162326;color:#f9f6ec;font:15px/1.4 system-ui,sans-serif';
  const play = document.createElement('button');
  play.type = 'button';
  play.style.cssText = 'font:inherit;font-weight:650;color:#152226;background:#fadd8b;padding:10px 20px;min-width:100px;border:0;border-radius:24px;cursor:pointer';
  const sync = () => {
    const action = !host.paused ? 'Pause' : host.currentTime >= host.duration ? 'Replay' : 'Play';
    if (play.textContent !== action) play.textContent = action;
  };
  play.onclick = () => {
    if (host.paused) host.play();
    else host.pause();
    sync();
  };
  host.addEventListener('ended', sync);
  host.addEventListener('timeupdate', sync);
  sync();
  const copy = document.createElement('div');
  copy.style.cssText = 'flex:1 1 320px';
  const title = document.createElement('strong');
  title.style.cssText = 'display:block;font-size:18px;letter-spacing:-.02em';
  title.textContent = doc.card.title || doc.title;
  const hint = document.createElement('span');
  const readout = document.createElement('output');
  readout.style.cssText = 'display:block;color:#ffdf8f;font-weight:600;font-variant-numeric:tabular-nums';
  readout.setAttribute('aria-live', 'off');
  copy.append(title, hint, readout);
  bar.append(play, copy);
  for (const [id, spec] of Object.entries(doc.controls)) {
    if (spec.class !== 'document' || spec.kind !== 'slider' || spec.enabled === false || !Array.isArray(spec.range)) continue;
    const label = document.createElement('label');
    label.style.cssText = 'display:grid;gap:4px;flex:0 1 240px;font-weight:550';
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.style.cssText = 'width:100%;margin:0;accent-color:#fadd8b;cursor:pointer';
    slider.min = spec.range[0];
    slider.max = spec.range[1];
    slider.step = spec.increment ?? 'any';
    slider.value = spec.default ?? spec.range[0];
    slider.oninput = e => { if (e.isTrusted) input(id, slider.valueAsNumber); };
    label.append(spec.label || id, slider);
    bar.append(label);
  }
  host.prepend(bar);
  const fit = () => { canvas.style.maxHeight = `max(200px, calc(100dvh - ${bar.offsetHeight}px))`; };
  fit();
  new ResizeObserver(fit).observe(bar);
  const lines = new Map([['card/title', title], ['card/hint', hint], ['card/readout', readout]]);
  return (id, text) => {
    const line = lines.get(id);
    if (line) line.textContent = text;
  };
}
