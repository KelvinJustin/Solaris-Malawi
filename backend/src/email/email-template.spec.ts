import { describe, expect, it } from 'vitest';
import {
  renderLoginAlertEmail,
  renderOtpEmail,
  renderVerificationEmail,
} from './email-template.js';

describe('renderOtpEmail', () => {
  it('renders the login message using the Solaris email palette', () => {
    const html = renderOtpEmail({ kind: 'login', code: '654321' });

    expect(html).toContain('Your login code');
    expect(html).toContain('654321');
    expect(html).toContain('#302d2b');
    expect(html).toContain('#f17b4b');
    expect(html).toContain('style="');
    expect(html).not.toContain('border-top');
    expect(html).not.toContain('border-left');
    expect(html).not.toContain('width="5"');
  });

});

describe('renderVerificationEmail', () => {
  it('renders a Solaris verification link and warns that it is single-use', () => {
    const html = renderVerificationEmail({
      verificationUrl: 'https://solaris.example/verify-email?token=abc123',
    });

    expect(html).toContain('Verify email');
    expect(html).toContain('https://solaris.example/verify-email?token=abc123');
    expect(html).toContain('can only be used once');
    expect(html).toContain('#302d2b');
    expect(html).toContain('no-referrer');
  });

  it('escapes the link before inserting it into HTML', () => {
    const html = renderVerificationEmail({
      verificationUrl: 'https://solaris.example/verify-email?token=a&next="home"',
    });

    expect(html).toContain('token=a&amp;next=&quot;home&quot;');
    expect(html).not.toContain('token=a&next="home"');
  });
});

describe('renderLoginAlertEmail', () => {
  it('renders the sign-in time and escapes browser details', () => {
    const signedInAt = new Date('2026-12-06T10:00:00.000Z');
    const html = renderLoginAlertEmail({
      signedInAt,
      userAgent: '<script>alert(1)</script>',
    });

    expect(html).toContain('New sign-in detected');
    expect(html).toContain('TIME');
    expect(html).toContain(
      signedInAt.toLocaleString('en-MW', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: 'Africa/Blantyre',
      }),
    );
    expect(html).toContain('BROWSER OR DEVICE');
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).not.toContain('<script>alert(1)</script>');
  });
});
