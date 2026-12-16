export type OtpEmailKind = 'login';

interface OtpEmailOptions {
  kind: OtpEmailKind;
  code: string;
}

interface VerificationEmailOptions {
  verificationUrl: string;
}

export interface LoginAlertEmailOptions {
  signedInAt: Date;
  userAgent: string | null;
}

const htmlEntities: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

const copyByKind: Record<
  OtpEmailKind,
  { label: string; title: string; intro: string; safety: string }
> = {
  login: {
    label: 'SECURE SIGN-IN',
    title: 'Your login code',
    intro: 'Enter this code to finish signing in to your Solaris account.',
    safety: "If you did not try to sign in, secure your account.",
  },
};

function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (character) => htmlEntities[character]);
}

export function renderOtpEmail({ kind, code }: OtpEmailOptions): string {
  const copy = copyByKind[kind];
  const safeCode = escapeHtml(code);
  const safeLabel = escapeHtml(copy.label);
  const safeTitle = escapeHtml(copy.title);
  const safeIntro = escapeHtml(copy.intro);
  const safeSafety = escapeHtml(copy.safety);

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="light">
    <title>${safeTitle}</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f1efeb;color:#302d2b;font-family:Arial,Helvetica,sans-serif;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">
      ${safeTitle} — use the one-time code in this email to continue.
    </div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background-color:#f1efeb;">
      <tr>
        <td align="center" style="padding:36px 16px;">
          <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;border-collapse:separate;border-spacing:0;background-color:#ffffff;border-radius:12px;overflow:hidden;">
            <tr>
              <td style="padding:24px 32px;background-color:#302d2b;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td style="font-size:15px;font-weight:700;letter-spacing:2px;color:#f7f6f1;">
                      SOLARIS
                    </td>
                    <td align="right" style="font-size:10px;font-weight:700;letter-spacing:2px;color:#f17b4b;">
                      MALAWI
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:36px 32px 32px;">
                <p style="margin:0 0 12px;color:#bd6a42;font-size:11px;font-weight:700;letter-spacing:1.6px;line-height:1.4;">
                  ${safeLabel}
                </p>
                <h1 style="margin:0 0 14px;color:#302d2b;font-family:Georgia,'Times New Roman',serif;font-size:28px;font-weight:400;line-height:1.2;">
                  ${safeTitle}
                </h1>
                <p style="margin:0 0 26px;color:#6b6763;font-size:15px;line-height:1.65;">
                  ${safeIntro}
                </p>
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background-color:#302d2b;border-radius:8px;">
                  <tr>
                    <td align="center" style="padding:22px 18px 20px;">
                      <p style="margin:0 0 8px;color:#c9c4bd;font-size:10px;font-weight:700;letter-spacing:2px;line-height:1.4;">
                        YOUR ONE-TIME CODE
                      </p>
                      <p style="margin:0;color:#f7f6f1;font-family:'Courier New',Courier,monospace;font-size:30px;font-weight:700;letter-spacing:8px;line-height:1.4;">
                        ${safeCode}
                      </p>
                      <p style="margin:9px 0 0;color:#f17b4b;font-size:11px;font-weight:700;letter-spacing:1px;line-height:1.4;">
                        EXPIRES IN 10 MINUTES
                      </p>
                    </td>
                  </tr>
                </table>
                <p style="margin:22px 0 0;color:#6b6763;font-size:13px;line-height:1.6;">
                  Enter this code in the Solaris app. For your security, do not share it with anyone.
                </p>
              </td>
            </tr>
            <tr>
              <td style="padding:20px 32px;background-color:#f6f4f0;">
                <p style="margin:0 0 7px;color:#57534f;font-size:12px;line-height:1.55;">
                  ${safeSafety}
                </p>
                <p style="margin:0;color:#89837c;font-size:11px;line-height:1.5;">
                  Solaris Malawi · Account security
                </p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export function renderPasswordResetEmail({
  resetUrl,
}: {
  resetUrl: string;
}): string {
  const safeUrl = escapeHtml(resetUrl);

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="light">
    <meta name="referrer" content="no-referrer">
    <title>Reset your password</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f1efeb;color:#302d2b;font-family:Arial,Helvetica,sans-serif;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">
      Reset your Solaris password using this secure single-use link.
    </div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background-color:#f1efeb;">
      <tr>
        <td align="center" style="padding:36px 16px;">
          <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;border-collapse:separate;border-spacing:0;background-color:#ffffff;border-radius:12px;overflow:hidden;">
            <tr>
              <td style="padding:24px 32px;background-color:#302d2b;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td style="font-size:15px;font-weight:700;letter-spacing:2px;color:#f7f6f1;">SOLARIS</td>
                    <td align="right" style="font-size:10px;font-weight:700;letter-spacing:2px;color:#f17b4b;">MALAWI</td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:36px 32px 32px;">
                <p style="margin:0 0 12px;color:#bd6a42;font-size:11px;font-weight:700;letter-spacing:1.6px;line-height:1.4;">PASSWORD RESET</p>
                <h1 style="margin:0 0 14px;color:#302d2b;font-family:Georgia,'Times New Roman',serif;font-size:28px;font-weight:400;line-height:1.2;">Reset your password</h1>
                <p style="margin:0 0 26px;color:#6b6763;font-size:15px;line-height:1.65;">Open the link below to choose a new password for your Solaris merchant account.</p>
                <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td align="center" style="border-radius:8px;background-color:#bd6a42;">
                      <a href="${safeUrl}" style="display:inline-block;padding:14px 24px;color:#ffffff;font-size:14px;font-weight:700;line-height:1.4;text-decoration:none;">Reset password</a>
                    </td>
                  </tr>
                </table>
                <p style="margin:24px 0 0;color:#6b6763;font-size:13px;line-height:1.6;">This link expires in 15 minutes and can only be used once. If the button does not work, copy this address into your browser:</p>
                <p style="margin:10px 0 0;word-break:break-all;color:#6b6763;font-size:12px;line-height:1.6;">${safeUrl}</p>
              </td>
            </tr>
            <tr>
              <td style="padding:20px 32px;background-color:#f6f4f0;">
                <p style="margin:0 0 7px;color:#57534f;font-size:12px;line-height:1.55;">If you did not request a password reset, you can ignore this email.</p>
                <p style="margin:0;color:#89837c;font-size:11px;line-height:1.5;">Solaris Malawi · Account security</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export function renderVerificationEmail({
  verificationUrl,
}: VerificationEmailOptions): string {
  const safeUrl = escapeHtml(verificationUrl);

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="light">
    <meta name="referrer" content="no-referrer">
    <title>Verify your email</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f1efeb;color:#302d2b;font-family:Arial,Helvetica,sans-serif;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">
      Confirm your email address to continue with Solaris.
    </div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background-color:#f1efeb;">
      <tr>
        <td align="center" style="padding:36px 16px;">
          <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;border-collapse:separate;border-spacing:0;background-color:#ffffff;border-radius:12px;overflow:hidden;">
            <tr>
              <td style="padding:24px 32px;background-color:#302d2b;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td style="font-size:15px;font-weight:700;letter-spacing:2px;color:#f7f6f1;">SOLARIS</td>
                    <td align="right" style="font-size:10px;font-weight:700;letter-spacing:2px;color:#f17b4b;">MALAWI</td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:36px 32px 32px;">
                <p style="margin:0 0 12px;color:#bd6a42;font-size:11px;font-weight:700;letter-spacing:1.6px;line-height:1.4;">EMAIL VERIFICATION</p>
                <h1 style="margin:0 0 14px;color:#302d2b;font-family:Georgia,'Times New Roman',serif;font-size:28px;font-weight:400;line-height:1.2;">Verify your email</h1>
                <p style="margin:0 0 26px;color:#6b6763;font-size:15px;line-height:1.65;">Confirm that this is your email address to finish setting up your Solaris account.</p>
                <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td align="center" style="border-radius:8px;background-color:#bd6a42;">
                      <a href="${safeUrl}" style="display:inline-block;padding:14px 24px;color:#ffffff;font-size:14px;font-weight:700;line-height:1.4;text-decoration:none;">Verify email</a>
                    </td>
                  </tr>
                </table>
                <p style="margin:24px 0 0;color:#6b6763;font-size:13px;line-height:1.6;">This link expires in 10 minutes and can only be used once. If the button does not work, copy this address into your browser:</p>
                <p style="margin:10px 0 0;word-break:break-all;color:#6b6763;font-size:12px;line-height:1.6;">${safeUrl}</p>
              </td>
            </tr>
            <tr>
              <td style="padding:20px 32px;background-color:#f6f4f0;">
                <p style="margin:0 0 7px;color:#57534f;font-size:12px;line-height:1.55;">If you did not request this, you can ignore this email.</p>
                <p style="margin:0;color:#89837c;font-size:11px;line-height:1.5;">Solaris Malawi · Account security</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export function renderLoginAlertEmail({
  signedInAt,
  userAgent,
}: LoginAlertEmailOptions): string {
  const safeSignedInAt = escapeHtml(
    signedInAt.toLocaleString('en-MW', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: 'Africa/Blantyre',
    }),
  );
  const safeUserAgent = escapeHtml(userAgent || 'Not available');

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <meta name="color-scheme" content="light">
    <title>New sign-in to your Solaris account</title>
  </head>
  <body style="margin:0;padding:0;background-color:#f1efeb;color:#302d2b;font-family:Arial,Helvetica,sans-serif;">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">
      A successful sign-in was just completed to your Solaris account.
    </div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;background-color:#f1efeb;">
      <tr>
        <td align="center" style="padding:36px 16px;">
          <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px;border-collapse:separate;border-spacing:0;background-color:#ffffff;border-radius:12px;overflow:hidden;">
            <tr>
              <td style="padding:24px 32px;background-color:#302d2b;">
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
                  <tr>
                    <td style="font-size:15px;font-weight:700;letter-spacing:2px;color:#f7f6f1;">SOLARIS</td>
                    <td align="right" style="font-size:10px;font-weight:700;letter-spacing:2px;color:#f17b4b;">MALAWI</td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:36px 32px 32px;">
                <p style="margin:0 0 12px;color:#bd6a42;font-size:11px;font-weight:700;letter-spacing:1.6px;line-height:1.4;">ACCOUNT SECURITY</p>
                <h1 style="margin:0 0 14px;color:#302d2b;font-family:Georgia,'Times New Roman',serif;font-size:28px;font-weight:400;line-height:1.2;">New sign-in detected</h1>
                <p style="margin:0 0 24px;color:#6b6763;font-size:15px;line-height:1.65;">A successful sign-in was just completed to your Solaris account. Here are the details:</p>
                <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;border:1px solid #e8e4de;border-radius:8px;">
                  <tr>
                    <td style="padding:16px 18px;border-bottom:1px solid #e8e4de;">
                      <p style="margin:0 0 5px;color:#89837c;font-size:11px;font-weight:700;letter-spacing:1px;">TIME</p>
                      <p style="margin:0;color:#302d2b;font-size:14px;line-height:1.5;">${safeSignedInAt}</p>
                    </td>
                  </tr>
                  <tr>
                    <td style="padding:16px 18px;">
                      <p style="margin:0 0 5px;color:#89837c;font-size:11px;font-weight:700;letter-spacing:1px;">BROWSER OR DEVICE</p>
                      <p style="margin:0;word-break:break-word;color:#302d2b;font-size:14px;line-height:1.5;">${safeUserAgent}</p>
                    </td>
                  </tr>
                </table>
              </td>
            </tr>
            <tr>
              <td style="padding:20px 32px;background-color:#f6f4f0;">
                <p style="margin:0 0 7px;color:#57534f;font-size:12px;line-height:1.55;">If this was not you, change your password and review the passkeys and two-factor authentication on your account.</p>
                <p style="margin:0;color:#89837c;font-size:11px;line-height:1.5;">Solaris Malawi · Account security</p>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}
