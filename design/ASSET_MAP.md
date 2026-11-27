# Asset map

The design files have been updated to load the logos straight from `design/assets/`. The table shows the original online `/_blob/<id>` names, in case you open the online canvas.

| `/_blob/` id | File | Use |
|---|---|---|
| `f7527b4874354494625293a512ad82a7` | `codifykit-logo-black.svg` | Wordmark on light backgrounds |
| `39a38ef7e8d55fa20645c4e75954d9e1` | `codifykit-logo-white.svg` | Wordmark on blue or dark backgrounds |
| `3e0902679d4eddbe532b821e702f742b` | `codifykit-icon-black.svg` | App icon / mark on light backgrounds |
| `82f0cc3be36cedc092003b388a0d56cd` | `codifykit-icon-white.svg` | Mark on blue or dark backgrounds |

The mark's path data, for animations:

```
viewBox="68.48 69.44 329.04 329.04"
d="M357.45 119.52A144.84 144.84 0 1 0 150.55 322.27L185.84 286.97A94.93 94.93 0 1 1 322.15 154.82ZM184.68 288.05L287.17 185.56L322.43 220.81L255.19 288.05L324.35 357.22L289.1 392.47Z"
```
The first subpath is the "C" ring and the second is the "K" chevron.

## Screens (New style = approved)

| File | Screen |
|---|---|
| `NWebLogin.dc.html` | Admin/Head login (animated cross-grid panel) |
| `NDashboard.dc.html` | Dashboard |
| `NUpload.dc.html` | Upload & assign leads (CSV) |
| `NExec.dc.html` | Executive profile / Team |
| `NAppSplash.dc.html` | App startup animation (3D tumble) |
| `NAppLogin.dc.html` | App login (animated cross-grid header) |
| `NAppToday.dc.html` | App Today |
| `NAppLeads.dc.html` | App My leads |
| `NAppLead.dc.html` | App Lead detail |
| `NAppOutcome.dc.html` | App After the call |
| `NAppFollowups.dc.html` | App Follow-ups |

Targets, Reports and My stats haven't been redrawn in the New style yet. Build them in the New style using the layouts in `old-first-draft/Targets.dc.html`, `Reports.dc.html` and `AppStats.dc.html`.

## References (`design/references/`)
| File | What it inspired |
|---|---|
| `ref-login-mindbloom.png` | Login: soft gradient header, pill inputs, segmented switch, dark pill button |
| `ref-dashboard-sales.png` | Web dashboard: grey frame, white rounded panels, nav pills, big light numbers, lavender + green bars |
| `ref-app-leads-flow.mp4` | App: floating black tab bar, stage filter chips with counts, lead cards, pipeline progress, bottom action bar |
| `ref-splash-hartbeat.mp4` | Early splash idea (not used) |
| `ref-splash-echospace-USED.mp4` | **The startup animation:** a 3D tumble with background colour cuts |
| `ref-login-cross-grid-USED.mp4` | **The login panel animation:** a grid of "×" marks forming shapes (we use white base marks + orange shapes on blue) |

`assets/original-svg_logo.zip` is the original logo pack exactly as the owner supplied it.
