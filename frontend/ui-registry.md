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

### Authentication pages

File: `src/components/ui/auth-09.tsx`
Last updated: 2026-12-15

| Property         | Class / pattern |
| ---------------- | --------------- |
| Background       | `bg-white`; image-led split panel |
| Border           | `border-neutral-200` |
| Border radius    | `rounded-lg` |
| Text — primary   | `text-neutral-900` |
| Text — secondary | `text-neutral-500` and `text-neutral-600` |
| Spacing          | `p-6 sm:p-12`; form fields use `gap-4` |
| Hover state      | `hover:bg-blue-700`; secondary controls use `hover:bg-neutral-50` |
| Shadow           | `shadow-sm` on primary actions |
| Accent usage     | `bg-blue-600`, `focus:ring-blue-600` |

**Pattern notes:** The split image/form composition uses the local Solaris analytics visual and a restrained blue action color. Keep authentication controls fully opaque while requests are pending; prevent duplicate submits without dimming the buttons.
