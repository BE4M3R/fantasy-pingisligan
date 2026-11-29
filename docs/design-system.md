# Fantasy Pingisligan design system

This file records the approved visual palette for the public landing page and
the logged-in app. The CSS custom properties in `app/globals.css` are the
implementation source of truth. This document explains what each color means.

The logo artwork contains gradients, so its pixels are not a reliable color
reference. Use the solid companion colors below when building UI.

## Core brand palette

| Token | Value | Use |
| --- | --- | --- |
| `--pf-navy` | `#01213c` | Primary dark brand surface: cards, header and navigation |
| `--pf-navy-deep` | `#00172b` | Deepest surface, overlays and dark text on bright buttons |
| `--pf-navy-elevated` | `#062a4a` | Raised or nested content on navy cards |
| `--pf-brand-blue` | `#2587ef` | Primary interactive accent: links, selected states and main app actions |
| `--pf-brand-blue-hover` | `#51a2f5` | Hover/highlight partner for brand blue |
| `--pf-logo-gold` | `#ffc329` | Logo companion gold, landing-page primary CTA and headline accent |
| `--pf-logo-gold-hover` | `#ffd04a` | Hover state for gold actions |
| `--pf-fantasy-yellow` | `#febe1f` | Rank, captain and special fantasy highlights in the logged-in app |
| `--pf-rank-gold` | `#ffe45e` | Bright first-place leaderboard rank treatment |
| `--pf-rank-silver` | `#cbd5e1` | Second-place leaderboard rank treatment |
| `--pf-rank-bronze` | `#b8662f` | Third-place leaderboard rank treatment |
| `--pf-text` | `#f2f6f8` | Main text on dark backgrounds |
| `--pf-text-muted` | `#9fb8c6` | Secondary descriptions and metadata |

Gold is intentionally prominent on the public landing page. The closely
related fantasy yellow records the slightly warmer highlight already used in
the logged-in app. Silver and bronze complete the leaderboard medal hierarchy.
Use these rank colors sparingly: the app's normal interactive color is brand
blue, keeping medal colors available for rank and other special fantasy
moments.

## Site icons and link previews

Browser tabs and search results use `app/favicon.ico` (16–256px) and
`public/branding/icon-96.png`. Apple home-screen bookmarks use
`public/branding/apple-touch-icon.png` (180px). These square assets reuse
`pingisligan-fantasy-mark-transparent-v2.png` with its transparent padding trimmed,
contained at 94% of the icon's width/height on the `--pf-navy` background. Browser
icons have transparent corners with a radius of 22% of the icon size. Apple icons
keep an opaque background so the device can apply its own home-screen mask.
Keep the mark readable at small sizes; use the full
`pingisligan-fantasy-logo.png` for Open Graph and Twitter previews.
The install manifest uses `pwa-icon-192.png` and `pwa-icon-512.png` for standard
app icons and `pwa-maskable-512.png` for launcher masks. These icons use the
same mark on opaque navy. The maskable artwork sits inside a centered circle
with a radius of 40% of the canvas so launchers can crop the outer background.
The shared document metadata supplies icons and fallback previews for both
language roots. Public pages supply their own titles, descriptions and URLs.
Keep icon URLs stable so search engines can refresh the same assets.

Installed iPhone web apps use startup images with the existing Fantasy mark
centered on `--pf-page-blue`. Shared document metadata selects an image for the
phone's dimensions, pixel ratio and launch orientation. To regenerate the PNGs
after changing the mark, color or supported sizes, run
`node scripts/generate-apple-startup-images.mjs`.

## Public landing page

The public page uses the same blue table-tennis court surface as the logged-in
app. Reuse the `--pf-page-blue*` background tokens and court-line treatment so
the experience has one consistent color profile. Use logo gold for the public
primary CTA and key headline accent. Use white or `--pf-text` for primary copy
and `--pf-text-muted` for supporting copy.

Below the signup button, show a muted “Proudly sponsored by” caption (localized
in Swedish) and `public/branding/yasaka-grey.png`, contained without cropping on
a black `--pf-sponsor-logo-bg` tile. Center
the sponsorship on phones and align it with the signup action on wider screens.

Start-page competition promotions share a rounded navy panel with a bordered
header and a centered white invitation to compete for Gameweek prizes,
larger than the card copy.
Competition copy and optional value sit
below it, with the destination arrow at the bottom right. These cards omit prize
images and sponsor names; the Yasaka sponsorship stays beside the signup area.
Competition links brighten on hover and visibly press inward with a blue surface
and inset gold ring while clicked or tapped. Their arrows move right on hover
and press. Reduced-motion preferences disable the movement; keyboard focus keeps
the visible gold outline.

## Logged-in app

The app page background resembles a blue table-tennis court shared with the
public landing page, while content sits on navy cards.

| Token | Value | Use |
| --- | --- | --- |
| `--pf-page-blue` | `#0a4d86` | Main shared page background |
| `--pf-page-blue-bright` | `#10619f` | Bright end of the shared page gradient |
| `--pf-page-blue-deep` | `#084778` | Deep end of the shared page gradient |
| `--pf-table-blue` | `#0b6fb5` | Explicit table/court surfaces |
| `--pf-table-blue-deep` | `#07558c` | Dark table/court variation |
| `--pf-card-border` | `#123a55` | Default border on navy cards |
| `--pf-brand-blue-soft` | `#0b3762` | Subtle blue selected or hover background |
| `--pf-brand-blue-border` | `#18558d` | Interactive or emphasized border |
| `--pf-sponsor-logo-bg` | `#000000` | Black background behind sponsor logos in Home competition banners and the start-page Yasaka tile |

## Semantic colors

| Token | Value | Use |
| --- | --- | --- |
| `--pf-coral` | `#ff6568` | Errors, destructive actions and states requiring attention |
| `--pf-coral-hover` | `#ff7c7f` | Hover state for coral actions |
| `--pf-coral-soft` | `#3a2130` | Subtle error/attention background |
| `--pf-coral-text` | `#ffcaca` | Readable text on a coral-soft background |

Framework colors such as Tailwind's emerald and amber may be used for familiar
success and warning messages. They are semantic feedback, not brand colors.

## Responsive layout and interaction

Reuse layout and component patterns from `app/dashboard/` and routed pages in
`app/(default)/dashboard/` before adding new variants. The court surface and navy
cards establish the hierarchy; preserve existing spacing, type sizes, radii and
button treatments in the surrounding view. This guide does not introduce a
second component library or spacing scale.

- Check narrow phones (320px), a typical phone (390px), tablet (768px), desktop
  (1440px), and widths just around any breakpoint changed. These are review
  sizes, not a requirement to change the application's breakpoints.
- Long player/club/team names, points and prices must wrap or truncate
  deliberately without hiding essential actions. Keep overflow within intended
  scrollable tables/lists; the document itself should not scroll horizontally.
- The dashboard reserves space for fixed bottom navigation and safe-area insets
  in `app/globals.css`. Verify the last row and dialog actions remain reachable
  at short viewport heights. Dialogs should scroll internally when needed,
  restore body scrolling on close, and retain usable focus/keyboard behavior.
- Keep touch actions comfortably tappable and separated. Mobile form controls
  use at least 16px text to avoid iOS focus zoom; preserve the existing global
  rule. Check focus visibility, labels and readable foreground/background pairs;
  do not rely on color alone for status.
- Loading, empty, error, disabled, selected and success states belong to the
  same component design. Check them explicitly where affected; keep loading
  feedback visible without allowing duplicate submissions. Preserve useful
  content during refresh failures where the existing flow does so.
- Respect reduced-motion preferences; live indicators already provide an
  example in `app/globals.css`. Review animation as well as a still image.

Use the [rendered UI inspection procedure](automated-testing.md#rendered-ui-inspection)
and `$verify-ui` to capture **and open** mobile/desktop screenshots. Inspect
normal and interactive states against the token roles above and neighboring
components. Keep review evidence under ignored `test-results/browser/`.

## Rules for contributors and AI

1. Reuse an existing `--pf-*` token whenever its meaning matches the UI role.
2. Do not add raw hex colors in components for normal brand UI.
3. Do not recolor or sample the PNG logo to derive new UI colors; use the core
   brand palette above.
4. Keep public primary actions yellow and logged-in primary actions blue unless
   a deliberate design change updates this guide.
5. Coral means an error, destructive action, or attention-needed state. Do not
   use it as decoration.
6. When adding a genuinely new palette color, name it by role, define it in
   `app/globals.css`, and document its value and purpose here.
