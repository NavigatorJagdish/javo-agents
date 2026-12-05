# Javo workspace design — 22 November 2026

Owner direction: bring the website and agent software into the visual language
of the public [Mindhub workspace](https://www.trymindhub.com/workspace).
This replaces the earlier navy/cyan/violet appearance. The implementation is
original Javo code, CSS, system typography and existing Javo artwork. No
Mindhub source, proprietary font, brand asset or account UI was imported.
The project's MIT license and copyright notice are unchanged.

## Visual structure

- Near-black canvas `#09090A`, charcoal surfaces `#111112` / `#19191B`,
  warm ivory `#F4F1EA`, muted text `#9A968E`, borders `#232325` and restrained
  gold `#C8B184` / `#B69B66`.
- Original outlined Javo wordmark above a centered rounded prompt composer,
  mode selector, circular send control and subtle CSS ambient glow.
- Compact website navigation, pill workspace entry and separate responsive
  mobile menu. Website home and `/workspace/` share the same composer.
- Software retains its page sidebar, authenticated runtime controls,
  emergency stop, measured status and development availability notice.
- Warm light theme, keyboard focus, reduced-motion rules and mobile layouts.
  Semantic success/error/warning colors remain distinct.

The shared CSS lives in `packages/design-system/src/workspace.css`. Both
applications import it; builds therefore require the repository checkout, not
only a detached application directory. CI path filters cover this dependency.
Existing color token names remain compatible with their callers.

## Real behavior and privacy

The software composer transfers an editable draft to existing companion,
speech or media editors. Chat accepts 8,000 characters, voice 800, media 2,000.
Switching modes never silently truncates text; an oversized draft is blocked
with a visible explanation. Enter opens the draft, Shift+Enter adds a line.
The mode and text stay in tab memory with a five-minute unconsumed-draft
expiry. Neither is put in URLs, local storage or analytics. The handoff is
consumed after mounting, preserving drafts during React StrictMode/lazy-route
initialization. Opening an editor performs no generation or control POST and
does not bypass its existing review/confirmation requirements.

The public website is an explicitly labelled, browser-only preview. It safely
renders a draft and explains the selected mode's setup requirements. It never
calls a model, transfers text into the desktop app, pretends to generate media
or creates a fake account. The setup link opens the real download/setup page.
Image/video rendering and voice quality still depend on separately installed
models and services; this visual change does not certify their availability.

Touched home, footer, metadata and download copy now distinguish development
availability from completed delivery. GitHub links point to the actual owner
repository. Deeper historic marketing/docs pages still need a full factual
content review; a palette update is not proof of their claims.

## Verification

Both production builds pass locally. Actual Chrome checks cover four draft
handoffs, no automatic mutation requests, no prompt storage or URL leakage,
literal HTML-like text, mode-length boundaries, consumed-draft behavior,
mobile navigation and dark/light layouts. Existing dashboard control/content
and creator review/microphone-cancel flows also pass against isolated runtimes.
These tests do not measure voice quality or generate real images/videos.

```powershell
$env:JAVO_PLAYWRIGHT_MODULE = 'path/to/playwright-core'
python scripts/verify-dashboard.py --scenario workspace
python scripts/verify-website.py
```

`JAVO_CHROME_PATH` can select installed Chrome.
`JAVO_UI_SCREENSHOT_DIR` optionally retains desktop/mobile theme captures.
Website CI runs the static browser checks and retains screenshots; Windows CI
checks draft handoff against the frozen runtime. Final CI results must be read
for the exact source revision before describing a packaged build as verified.
