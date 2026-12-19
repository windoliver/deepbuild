function hostJoin({ player, url, redraw, lags, prompt }) {
  const ws = new WebSocket(url);
  ws.binaryType = 'arraybuffer';
  let timer = 0;
  let lagsDue = 0;
  const tick = () => {
    const now = performance.now();
    const said = player.host_tick(now);
    if (said && ws.readyState === WebSocket.OPEN) ws.send(said);
    if (player.net_moved()) redraw();
    if (now >= lagsDue) {
      lagsDue = now + 1000;
      lags(JSON.parse(player.net_overlay(now)));
    }
  };
  ws.addEventListener('message', (e) => {
    const now = performance.now();
    if (typeof e.data !== 'string') {
      player.net_receive(new Uint8Array(e.data), now);
      tick();
      return;
    }
    if (JSON.parse(player.net_control(e.data, now)).close) ws.close();
    prompt();
  });
  const keys = (e) => {
    if (e.isTrusted && player.net_key(e.key)) e.preventDefault();
  };
  ws.addEventListener('open', () => {
    ws.send(player.host_hello(performance.now()));
    timer = setInterval(tick, 8);
    window.addEventListener('keydown', keys);
  });
  ws.addEventListener('close', () => {
    clearInterval(timer);
    window.removeEventListener('keydown', keys);
    player.net_disconnected();
    lags([]);
    prompt();
  });
  return ws;
}
