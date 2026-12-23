import { describe, expect, it } from 'vitest';
import {
  ApiOriginError,
  checkPreviewTarget,
  connectSources,
  previewHeaderCsp,
  readApiOrigin,
} from '@/api/api-origin';

// Synthetic origins on reserved domains.
describe('VITE_API_ORIGIN', () => {
  it('accepts an HTTPS origin, or plain HTTP on this machine', () => {
    expect(readApiOrigin('https://api.example.test')).toBe('https://api.example.test');
    expect(readApiOrigin('https://api.example.test:8443')).toBe('https://api.example.test:8443');
    expect(readApiOrigin('http://localhost:3000')).toBe('http://localhost:3000');
    expect(readApiOrigin('http://127.0.0.1:3000')).toBe('http://127.0.0.1:3000');
  });

  it('fails clearly when missing or invalid, naming the variable but never the value', () => {
    const cases: [unknown, RegExp][] = [
      [undefined, /is not set/],
      ['', /is not set/],
      ['   ', /is not set/],
      ['api.example.test', /not a valid URL/],
      ['https://api.example.test/', /origin only/],
      ['https://api.example.test/api/v1', /origin only/],
      ['https://api.example.test?x=1', /origin only/],
      ['https://user:secret-value@api.example.test', /origin only/],
      ['HTTPS://API.example.test', /origin only/],
      ['ftp://api.example.test', /origin only/],
      ['javascript:alert(1)', /origin only/],
      ['http://api.example.test', /HTTPS/],
      ['http://10.0.0.5:3000', /HTTPS/],
      ['http://localhost.example.test', /HTTPS/],
    ];
    for (const [value, message] of cases) {
      expect(() => readApiOrigin(value), String(value)).toThrow(message);
      try {
        readApiOrigin(value);
      } catch (error) {
        expect(error).toBeInstanceOf(ApiOriginError);
        expect((error as Error).message).toMatch(/VITE_API_ORIGIN/);
        expect((error as Error).message).not.toContain('secret-value');
      }
    }
  });

  it('refuses a preview build aimed at the production API, and nothing else', () => {
    const preview = { environment: 'preview', productionHost: 'app.example.test' };
    for (const api of ['https://api.example.test', 'https://app.example.test']) {
      expect(() => checkPreviewTarget(api, preview), api).toThrow(/production API/);
    }
    expect(() =>
      checkPreviewTarget('https://API.example.test', {
        ...preview,
        productionHost: 'APP.example.test',
      }),
    ).toThrow(/production API/);
    // The staging API, one level down, is what previews should use.
    expect(() => checkPreviewTarget('https://api.staging.example.test', preview)).not.toThrow();
    // Production builds, local builds, and projects without a production domain are not previews
    // of anything to compare.
    const api = 'https://api.example.test';
    expect(() => checkPreviewTarget(api, { ...preview, environment: 'production' })).not.toThrow();
    expect(() => checkPreviewTarget(api, {})).not.toThrow();
    expect(() => checkPreviewTarget(api, { environment: 'preview' })).not.toThrow();
    expect(() =>
      checkPreviewTarget(api, { environment: 'preview', productionHost: 'nithly-web.vercel.app' }),
    ).not.toThrow();
  });

  it('connects to the dashboard’s own origin and the API only', () => {
    expect(connectSources('https://api.example.test')).toBe("'self' https://api.example.test");
  });

  it('adds a local HTTP API to the preview header only', () => {
    const csp = "default-src 'self'; connect-src 'self' https:; object-src 'none'";
    expect(previewHeaderCsp(csp, 'http://localhost:3100')).toBe(
      "default-src 'self'; connect-src 'self' https: http://localhost:3100; object-src 'none'",
    );
    expect(previewHeaderCsp(csp, 'https://api.example.test')).toBe(csp);
  });
});
