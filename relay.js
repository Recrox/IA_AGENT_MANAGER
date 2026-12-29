// Links this computer to the office on the Internet (cloud/worker.js): the connection starts from here, so no port is opened.
const CHUNK = 64 * 1024;
const KEPT = ['content-type', 'cache-control', 'x-content-type-options', 'content-security-policy'];

export function goOnline({ url, key, port, log = console.log }) {
  let socket;
  let stopped = false;
  let told = false;

  function connect() {
    const running = new Map();
    const mine = socket = new WebSocket(`${url.replace(/^http/, 'ws')}/relay`, ['relay', key]);
    mine.binaryType = 'arraybuffer';
    let heard = Date.now();
    let over = false;
    const beat = setInterval(() => {
      // Silence means a dead line, for instance after the computer slept.
      if (Date.now() - heard > 75_000) return end();
      if (mine.readyState === WebSocket.OPEN) mine.send('ping');
    }, 30_000);
    function end(code) {
      if (over) return;
      over = true;
      clearInterval(beat);
      for (const stop of running.values()) stop.abort();
      mine.close();
      if (stopped) return;
      if (code === 4000) return log("L'accès en ligne est passé à un autre serveur lancé sur ce compte.");
      if (told) log('Accès en ligne coupé, nouvelle tentative…');
      told = false;
      setTimeout(() => stopped || connect(), 5000);
    }
    const send = (message) => { if (mine.readyState === WebSocket.OPEN) mine.send(message); };

    async function answer({ id, method, path, type, body }) {
      const stop = new AbortController();
      running.set(id, stop);
      try {
        // The address is glued, never resolved: whatever the path, the request stays on this computer's office.
        const response = await fetch(`http://127.0.0.1:${port}${path}`, { method, headers: type ? { 'content-type': type } : {}, body: body || undefined, redirect: 'manual', signal: stop.signal });
        send(JSON.stringify({ id, status: response.status, headers: Object.fromEntries(KEPT.filter((name) => response.headers.has(name)).map((name) => [name, response.headers.get(name)])) }));
        for await (const part of response.body ?? []) {
          for (let at = 0; at < part.length; at += CHUNK) {
            const piece = part.subarray(at, at + CHUNK);
            const frame = new Uint8Array(piece.length + 4);
            new DataView(frame.buffer).setUint32(0, id);
            frame.set(piece, 4);
            send(frame);
          }
        }
        send(JSON.stringify({ id, end: true }));
      } catch {
        if (!stop.signal.aborted) send(JSON.stringify({ id, error: true }));
      } finally { running.delete(id); }
    }

    mine.onopen = () => { told = true; log(`En ligne : ${url}`); };
    mine.onmessage = ({ data }) => {
      heard = Date.now();
      if (data === 'pong') return;
      const message = JSON.parse(data);
      if (message.cancel) running.get(message.id)?.abort();
      else answer(message);
    };
    mine.onclose = ({ code }) => end(code);
    mine.onerror = () => end();
  }
  connect();
  return { close() { stopped = true; socket.close(); } };
}
