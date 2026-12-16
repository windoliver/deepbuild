function figureControls(host, canvas, doc, chapters, input) {
  if (doc.profile !== 'figure' || !doc.card || !doc.controls) return;
  const bar = document.createElement('section');
  bar.setAttribute('aria-label', doc.card.title || doc.title);
  bar.style.cssText = 'box-sizing:border-box;display:flex;flex-wrap:wrap;align-items:center;gap:14px 24px;padding:16px clamp(16px,3vw,48px);background:#162326;color:#f9f6ec;font:15px/1.4 system-ui,sans-serif';
  if (chapters.length) {
    bar.style.cssText += ';background:#f8f4e9;color:#26392f;padding:14px clamp(16px,2.3vw,38px);gap:14px 20px;font-size:14px';
    host.style.background = '#253b33';
  }
  const play = document.createElement('button');
  play.type = 'button';
  play.style.cssText = 'font:inherit;font-weight:650;color:#152226;background:#fadd8b;padding:10px 20px;min-width:100px;border:0;border-radius:24px;cursor:pointer';
  if (chapters.length) play.style.cssText += ';background:#255846;color:white';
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
  if (chapters.length) title.style.cssText += ';font:600 23px/1.2 Georgia,serif';
  title.textContent = doc.card.title || doc.title;
  const hint = document.createElement('span');
  const readout = document.createElement('output');
  readout.style.cssText = 'display:block;color:#ffdf8f;font-weight:600;font-variant-numeric:tabular-nums';
  if (chapters.length) readout.style.color = '#8a440f';
  readout.setAttribute('aria-live', 'off');
  copy.append(title, hint, readout);
  bar.append(play, copy);
  const menu = (name, options, select) => {
    const label = document.createElement('label');
    label.style.cssText = 'display:grid;gap:4px;font-weight:600';
    const field = document.createElement('select');
    field.style.cssText = 'font:inherit;color:#23382f;background:#fffdf8;border:1px solid #b9bdaf;border-radius:8px;padding:7px 10px;cursor:pointer;max-width:100%';
    for (const [id, text] of options) field.add(new Option(text, id));
    field.onchange = e => { if (e.isTrusted) select(field.value); };
    field.onkeydown = e => {
      if (!e.isTrusted || e.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      const values = Array.from(field.options).filter(option => !option.disabled);
      const at = values.indexOf(field.selectedOptions[0]);
      const to = { Home: 0, End: values.length - 1, ArrowDown: at + 1, ArrowUp: at - 1 }[e.key];
      if (to === undefined) return;
      e.preventDefault();
      if (to === at || !values[to]) return;
      field.value = values[to].value;
      select(field.value);
    };
    label.append(name, field);
    bar.append(label);
    return field;
  };
  if (chapters.length) {
    const options = chapters.map(({ id }) => [id, doc.markers[id].label ?? id[0].toUpperCase() + id.slice(1).replaceAll('_', ' ')]);
    const select = menu('Chapter', options, id => {
      host.pause();
      host.stage = id;
      sync();
    });
    const current = () => { select.value = host.stage ?? ''; };
    host.addEventListener('stagechange', current);
    current();
  }
  for (const [id, spec] of Object.entries(doc.controls)) {
    if (spec.class !== 'document' || spec.enabled === false) continue;
    if (spec.kind === 'choice' && Array.isArray(spec.options)) {
      const variant = doc.variants?.[spec.variant];
      const options = spec.options.map(key => [key, variant?.options?.find(o => o.name === key)?.label ?? key]);
      const choice = menu(spec.label || id, options, value => input(id, value));
      const prompt = new Option('Choose an answer', '');
      prompt.disabled = true;
      choice.add(prompt, 0);
      choice.value = spec.default ?? variant?.default ?? '';
    }
    if (spec.kind !== 'slider' || !Array.isArray(spec.range)) continue;
    const label = document.createElement('label');
    label.style.cssText = 'display:grid;gap:4px;flex:0 1 240px;font-weight:550';
    const slider = document.createElement('input');
    slider.type = 'range';
    slider.style.cssText = 'width:100%;margin:0;accent-color:#fadd8b;cursor:pointer';
    if (chapters.length) {
      label.style.flexBasis = '168px';
      slider.style.accentColor = '#255846';
    }
    slider.min = spec.range[0];
    slider.max = spec.range[1];
    slider.step = spec.increment ?? 'any';
    slider.value = spec.default ?? spec.range[0];
    slider.oninput = e => { if (e.isTrusted) input(id, slider.valueAsNumber); };
    label.append(spec.label || id, slider);
    bar.append(label);
  }
  if (chapters.length) canvas.after(bar);
  else host.prepend(bar);
  const fit = () => { canvas.style.maxHeight = `max(200px, calc(100dvh - ${bar.offsetHeight}px))`; };
  fit();
  new ResizeObserver(fit).observe(bar);
  const lines = new Map([['card/title', title], ['card/hint', hint], ['card/readout', readout]]);
  return (id, text) => {
    const line = lines.get(id);
    if (line) line.textContent = text;
  };
}
