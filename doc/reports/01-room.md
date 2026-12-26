# Listening room checks

2026-12-26 on macOS ARM64, Node 24.14 and installed Chrome 159.0.8154.113 using Playwright 1.66.1. Tested the AS-01 React and extension changes on testing after c2217c7. The test scripts and changes are committed with this report.

Eight browser scenarios passed on the development server. Real browser decoding, play/pause and speed used silent WAV files generated in memory. An outbound-request assertion saw no external transfer during that test. Tested local metadata and playlist updates, failed imports, timer changes, queue selection, episode skips, keyboard handling inside search fields, preservation across reload, isolated preview preferences, alternate tabs and entry/exit. A Spicetify double permitted one command, declined Next and returned to zero listeners and zero menu controls. The desktop client was not opened.

The first browser batch failed three generous negative margins and a keyboard event sent before the lazy component mounted. Removed the overshoot, and made the scenario wait for a visible song before pressing a key. Axe then identified a visible-label mismatch on the mini player. Removing its overriding accessible name lets assistive technology read its rendered name and artist. A separate visual check corrected an overlaid record label and hover contrast on the active tab.

Automated accessibility scans used WCAG A and AA rules through 2.2 on selected screens. Layout checks covered 320×568, 844×390 and 1440×900. Manually inspected screenshots of desktop web, 390×844 mobile web and a browser host fixture. No screen-reader user test, real mobile installation, real-client behavior, native target, release artifact or verification of every supported language is implied. Remaining checks are in [TO_CHECK](../TO_CHECK.md).

## Hash navigation regression

2026-12-26 Chrome 159 after bca0933. Two Sing scenarios exposed stale in-document fragments and reloading the wrong route. The web entry had only read the initial fragment. Tested browser back and forward, reloading the current page, transitioning from a loaded local queue to preview and back, and the absence of source names and identifiers in history state. All 16 targeted room, tour and Sound desk scenarios passed after the routing change.
