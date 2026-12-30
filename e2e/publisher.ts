import { createServer, request as forward } from 'node:http';
import type { AddressInfo } from 'node:net';
import { formsOrigin } from './stack';

/**
 * The business's website, played by the test: real pages, a real redirect and real navigation, on
 * the seed's verified domain. Browsers reach it through this proxy, which passes requests for the
 * test stack on and refuses every other address, so nothing leaves this machine. It also gives
 * every browser the forms host, which not every one resolves (`*.localhost`).
 */
export const startPublisher = async (
  hostname: string,
  { trackingId, embed, formLink }: { trackingId: string; embed: string; formLink: string },
) => {
  const page = (title: string, body = '') => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${title}</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<script async src="${formsOrigin}/assets/analytics/v1.js" data-tracking-id="${trackingId}"></script>
</head><body><h1>${title}</h1>
<button id="accept" onclick="localStorage.setItem('choice','granted');nithly('consent','granted')">Accept analytics</button>
<button id="refuse" onclick="localStorage.setItem('choice','denied');nithly('consent','denied')">Refuse analytics</button>
<script>
// The business's own consent tool: it remembers the choice and repeats it on every page.
window.nithly=window.nithly||function(){(window.nithly.q=window.nithly.q||[]).push(arguments)};
if(localStorage.getItem('choice'))nithly('consent',localStorage.getItem('choice'));
</script>
<nav><a href="/about">About</a> <a href="/contact">Contact</a> <a href="${formLink}">Our form</a></nav>
${body}</body></html>`;
  const stack = new URL(formsOrigin);
  const server = createServer((request, response) => {
    const url = new URL(request.url ?? '/', `http://${request.headers.host ?? hostname}`);
    if (url.hostname === hostname) {
      // An old address that moved: the business's own redirect, which keeps the query.
      if (url.pathname === '/go') {
        response.writeHead(302, { Location: `/offer${url.search}` }).end();
        return;
      }
      const body = url.pathname === '/contact' ? page('Contact', embed) : page('Shop');
      response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }).end(body);
      return;
    }
    if (url.host !== stack.host) {
      response.writeHead(502).end();
      return;
    }
    const passed = forward(
      {
        host: '127.0.0.1',
        port: stack.port,
        method: request.method,
        path: url.pathname + url.search,
        headers: { ...request.headers, host: stack.host },
      },
      (answer) => {
        response.writeHead(answer.statusCode ?? 502, answer.headers);
        answer.pipe(response);
      },
    );
    passed.on('error', () => response.destroy());
    request.pipe(passed);
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    proxy: { server: `http://127.0.0.1:${port}` },
    stop: () => {
      server.closeAllConnections();
      server.close();
    },
  };
};
