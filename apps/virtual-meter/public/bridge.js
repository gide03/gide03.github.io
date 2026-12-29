// SPDX-License-Identifier: GPL-2.0-only
/* Lets a DLMS client on this computer, such as GXDLMSDirector, read the meter in the page.
 * A page cannot open a TCP port, so this program does, and passes the bytes on.
 *
 *   client  <-- TCP 4059 -->  bridge.js  <-- HTTP 4060 -->  page
 *
 * Run: node bridge.js [origin of the page, when it is not on localhost]
 * Both ports accept connections from this computer only.
 *
 * The modules are loaded with import(), so the file runs the same in a folder
 * with "type": "module" in package.json and in one without. */
Promise.all([import('node:http'), import('node:net')]).then(([http, net]) => {
  const HOST = '127.0.0.1', TCP = 4059, HTTP = 4060, extra = process.argv[2];

  const allowed = origin => !!origin && (origin === extra || /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin));
  let page = null, client = null; // the event stream to the page, the TCP connection
  const tell = (event, data = '') => { if (page) page.write(`event: ${event}\ndata: ${data}\n\n`); };
  const say = s => console.log(`${new Date().toTimeString().slice(0, 8)}  ${s}`);

  http.createServer((req, res) => {
    const origin = req.headers.origin;
    if (!allowed(origin)) { res.writeHead(403).end(); return; }
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    if (req.method === 'GET' && req.url === '/meter') {
      if (page) { tell('replaced'); page.end(); }
      if (client) client.destroy();
      page = res;
      res.writeHead(200, { 'Content-Type':'text/event-stream', 'Cache-Control':'no-store' });
      tell('ready');
      say(`The meter page is connected. Clients can use ${HOST}:${TCP}.`);
      res.on('close', () => {
        if (page !== res) return;
        page = null;
        if (client) client.destroy();
        say('The meter page is gone.');
      });
    } else if (req.method === 'POST' && req.url === '/reply') {
      let body = '';
      req.setEncoding('utf8');
      req.on('data', d => { body += d; if (body.length > 65536) req.destroy(); });
      req.on('end', () => {
        if (client && /^([0-9a-f]{2})+$/i.test(body)) client.write(Buffer.from(body, 'hex'));
        res.writeHead(204).end();
      });
    } else res.writeHead(404).end();
  }).on('error', failed(HTTP)).listen(HTTP, HOST);

  net.createServer(socket => {
    socket.on('error', () => {});
    if (!page) { say('A client was refused: open the page and press "Connect to the bridge" first.'); socket.destroy(); return; }
    if (client) { say('A second client was refused: the meter serves one at a time.'); socket.destroy(); return; }
    client = socket;
    socket.setNoDelay(true);
    say('Client connected.');
    tell('client');
    socket.on('data', d => tell('bytes', d.toString('hex')));
    socket.on('close', () => { client = null; tell('gone'); say('Client disconnected.'); });
  }).on('error', failed(TCP)).listen(TCP, HOST, () => say('Waiting for the meter page. Stop with Ctrl+C.'));

  function failed(port) {
    return e => { console.error(e.code === 'EADDRINUSE' ? `Port ${port} is already in use. Is the bridge running already?` : e.message); process.exit(1); };
  }
});
