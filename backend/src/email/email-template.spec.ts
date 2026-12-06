import { describe, expect, it } from 'vitest';
import { renderOtpEmail } from './email-template.js';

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

  it('escapes the code before inserting it into HTML', () => {
    const html = renderOtpEmail({ kind: 'verification', code: '<123456>' });

    expect(html).toContain('&lt;123456&gt;');
    expect(html).not.toContain('<123456>');
  });
});
