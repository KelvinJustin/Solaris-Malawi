import { afterEach, describe, expect, it, vi } from 'vitest';
import { BadRequestException, ForbiddenException, ServiceUnavailableException, type ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { TurnstileService } from './turnstile.service.js';
import { TurnstileGuard } from './turnstile.guard.js';

const context = (value: unknown) => ({ switchToHttp: () => ({ getRequest: () => ({ body: { turnstileToken: value }, ip: '127.0.0.1' }) }) }) as unknown as ExecutionContext;

afterEach(() => vi.unstubAllGlobals());

describe('Turnstile guard', () => {
  it('rejects missing, blank, non-string and oversized tokens before verification', async () => {
    const verify = vi.fn();
    const guard = new TurnstileGuard({ verify } as unknown as TurnstileService);
    for (const value of [undefined, '', '   ', 3, 'x'.repeat(2049)]) {
      await expect(guard.canActivate(context(value))).rejects.toBeInstanceOf(BadRequestException);
    }
    expect(verify).not.toHaveBeenCalled();
  });
  it('allows valid tokens and rejects unsuccessful verification', async () => {
    const verify = vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const guard = new TurnstileGuard({ verify } as unknown as TurnstileService);
    await expect(guard.canActivate(context('valid'))).resolves.toBe(true);
    expect(verify).toHaveBeenCalledWith('valid', '127.0.0.1');
    await expect(guard.canActivate(context('invalid'))).rejects.toBeInstanceOf(ForbiddenException);
  });
  it('propagates service outages', async () => {
    const guard = new TurnstileGuard({ verify: vi.fn().mockRejectedValue(new ServiceUnavailableException()) } as unknown as TurnstileService);
    await expect(guard.canActivate(context('valid'))).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});

describe('Turnstile Siteverify', () => {
  const service = (secret?: string) => new TurnstileService({ get: () => secret } as unknown as ConfigService);
  it('fails closed when the secret is missing', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    await expect(service().verify('token')).rejects.toBeInstanceOf(ServiceUnavailableException);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('submits the response and IP and accepts only success true', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({ ok: true, json: async () => ({ success: true }) }).mockResolvedValueOnce({ ok: true, json: async () => ({ success: false }) });
    vi.stubGlobal('fetch', fetchMock);
    await expect(service('test-secret').verify('response', '127.0.0.1')).resolves.toBe(true);
    const [url, options] = fetchMock.mock.calls[0] as [string, { body: URLSearchParams }];
    expect(url).toBe('https://challenges.cloudflare.com/turnstile/v0/siteverify');
    expect(options.body.get('secret')).toBe('test-secret');
    expect(options.body.get('response')).toBe('response');
    expect(options.body.get('remoteip')).toBe('127.0.0.1');
    await expect(service('test-secret').verify('bad')).resolves.toBe(false);
    expect((fetchMock.mock.calls[1]![1] as { body: URLSearchParams }).body.has('remoteip')).toBe(false);
  });
  it('fails closed on HTTP errors, malformed responses and network errors', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce({ ok: false, status: 500 }).mockResolvedValueOnce({ ok: true, json: async () => { throw new Error('bad JSON'); } }).mockRejectedValueOnce(new Error('offline'));
    vi.stubGlobal('fetch', fetchMock);
    for (let i = 0; i < 3; i++) await expect(service('test-secret').verify('token')).rejects.toBeInstanceOf(ServiceUnavailableException);
  });
});
