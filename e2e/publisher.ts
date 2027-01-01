import { randomInt } from 'node:crypto';
import {
  createServer,
  request as forward,
  type IncomingMessage,
  type ServerResponse,
} from 'node:http';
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
  // Made up, in a range that no network uses: limits for each address count these visitors alone.
  const visitors = `198.18.${String(randomInt(256))}.${String(randomInt(256))}`;
  /** What browsers sent to the analytics addresses, also what never got through. */
  const sent: { url: string; body: string }[] = [];
  const rules: { part: string; cut: boolean; released?: Promise<void> }[] = [];
  const until = (rule: (typeof rules)[number], done?: () => void) => {
    rules.push(rule);
    return () => {
      rules.splice(rules.indexOf(rule), 1);
      done?.();
    };
  };
  const answerTo = async (request: IncomingMessage, response: ServerResponse) => {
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
    const held = rules.find(({ part }) => url.pathname.includes(part));
    const chunks: Buffer[] = [];
    if (url.pathname.includes('/public/analytics/') && request.method === 'POST') {
      for await (const chunk of request) {
        chunks.push(chunk as Buffer);
      }
      sent.push({ url: request.url ?? '', body: Buffer.concat(chunks).toString() });
    }
    if (held?.cut) {
      request.socket.destroy();
      return;
    }
    await held?.released;
    const passed = forward(
      {
        host: '127.0.0.1',
        port: stack.port,
        method: request.method,
        path: url.pathname + url.search,
        headers: { ...request.headers, host: stack.host, 'x-forwarded-for': visitors },
      },
      (answer) => {
        response.writeHead(answer.statusCode ?? 502, answer.headers);
        answer.pipe(response);
      },
    );
    passed.on('error', () => response.destroy());
    if (request.readableEnded) {
      passed.end(Buffer.concat(chunks));
    } else {
      request.pipe(passed);
    }
  };
  const server = createServer((request, response) => void answerTo(request, response));
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address() as AddressInfo;
  return {
    proxy: { server: `http://127.0.0.1:${port}` },
    sent,
    /** Requests to addresses with this part fail, until the returned function is called. */
    cut: (part: string) => until({ part, cut: true }),
    /** They wait, until the returned function lets them go on. */
    hold: (part: string) => {
      let release = () => {};
      const released = new Promise<void>((resolve) => {
        release = resolve;
      });
      return until({ part, cut: false, released }, release);
    },
    stop: () => {
      server.closeAllConnections();
      server.close();
    },
  };
};
