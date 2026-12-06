import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfigService } from '@nestjs/config';
import { BrevoEmailAdapter } from './brevo-email.adapter.js';

describe('BrevoEmailAdapter', () => {
  const configService = {
    get: vi.fn(() => 'brevo-test-key'),
  };

  const message = {
    from: 'Solaris Malawi <no-reply@example.com>',
    to: 'jane@example.com',
    subject: 'Your login code',
    text: 'Your code is 123456.',
    html: '<p>Your code is <strong>123456</strong>.</p>',
  };

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
  });

  it('sends email through Brevo HTTPS with the configured sender and API key', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 201,
    } as Response);
    vi.stubGlobal('fetch', fetchMock);

    const adapter = new BrevoEmailAdapter(
      configService as unknown as ConfigService,
    );

    await adapter.send(message);

    expect(fetchMock).toHaveBeenCalledWith(
      'https://api.brevo.com/v3/smtp/email',
      expect.objectContaining({
        method: 'POST',
        headers: {
          accept: 'application/json',
          'api-key': 'brevo-test-key',
          'content-type': 'application/json',
        },
        body: JSON.stringify({
          sender: { email: 'no-reply@example.com', name: 'Solaris Malawi' },
          to: [{ email: 'jane@example.com' }],
          subject: 'Your login code',
          textContent: 'Your code is 123456.',
          htmlContent: '<p>Your code is <strong>123456</strong>.</p>',
        }),
      }),
    );
  });

  it('surfaces Brevo HTTP errors as delivery failures', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: false,
      status: 401,
      text: vi.fn().mockResolvedValue('Invalid API key'),
    } as unknown as Response);
    vi.stubGlobal('fetch', fetchMock);

    const adapter = new BrevoEmailAdapter(
      configService as unknown as ConfigService,
    );

    await expect(adapter.send(message)).rejects.toThrow(
      'Brevo email API returned HTTP 401: Invalid API key',
    );
  });
});
