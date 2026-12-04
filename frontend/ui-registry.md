# UI Registry

## Hosted checkout

File: `src/components/HostedCheckout.tsx`
Styles: `src/components/HostedCheckout.css`
Last updated: 2026-11-21

| Property | Pattern |
| --- | --- |
| Background | `var(--color-background)` page; `var(--color-card)` surface |
| Border | `1px solid var(--color-border)` |
| Border radius | `1.75rem` main card; `1rem` inner panels |
| Text — primary | `var(--color-foreground)` |
| Text — secondary | `var(--color-muted-foreground)` |
| Typography | Inherited Plus Jakarta Sans; bold, tight-tracked headings; monospace for references and crypto details |
| Spacing | `2rem` card header; `1.5rem` body; `1rem` inner panels |
| Hover state | Copy control uses the muted surface; payment action follows the shared primary-button pattern |
| Shadow | `var(--shadow-soft)` |
| Accent usage | Existing `--color-accent` blue for the crypto denomination and informational marks |

**Pattern notes:** The receipt-style summary makes the server-saved amount and denomination the visual anchor. Preserve the saved crypto asset and network; never invent QR codes, provider choices, or payment-success states. Final status is not refreshed by this page.
