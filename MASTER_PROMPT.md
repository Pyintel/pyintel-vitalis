# Master Prompt — PyIntel Personal Healthcare & Full-Body Telemetry App

Copy and paste the prompt below into Google AI Studio, Stitch, or your UI sketch workflow to generate high-fidelity screens and interactive components that align seamlessly with this codebase (`pyintel-vitalis`) and the rest of the PyIntel ecosystem (`pyintel-meridian` / `pyintel-command`):

---

```text
Build a cross-platform (responsive desktop PC + mobile) personal healthcare and body intelligence web application in the PyIntel ecosystem ("PyIntel Vitalis" — or chosen PyIntel name).

VISUAL IDENTITY & DESIGN SYSTEM (PyIntel Organic Tech Harmony):
- Match the calm, clinical-botanical visual language of PyIntel Meridian:
  - Light palette: surface `#f5fcec`, card container `#ffffff`, low container `#eff6e7`, primary `#005313`, secondary `#2a6b2c`, tertiary `#871948`, ink `#171d14`.
  - Dark palette: surface `#0d140e`, card container `#131c14`, low container `#172118`, primary `#7edb7b`, secondary `#68cb6f`, tertiary `#f493b7`, ink `#e6efe3`.
  - Typography: `Montserrat` for UI & headings, `JetBrains Mono` (`tabular-nums`) for all biometrics, BMI scores, weights, and timestamps.
  - Soft 24px–28px rounded cards, subtle emerald ambient radial glows, clean Light/Dark/Auto theme toggle.

PRIMARY HOME SCREEN (FIRST PAGE — ILLUSTRATIVE FULL-BODY TELEMETRY):
- Must open to real PyIntel Auth sign-in (`https://auth.pyintel.cc` SSO/OIDC or API token) when unauthenticated, and clean empty states (`--`) backed solely by real user measurements when authenticated—NEVER pre-fill fake demo data or sample profiles.
- Centerpiece of Page 1 on both PC (left/center column beside metric cards) and Mobile (top focal canvas above stacked cards):
  - A high-craft, illustrative (not photographic) anatomical full-body vector/SVG silhouette (head, chest/cardio, core/abdomen, arms, legs) with a subtle ambient vertical scan line and interactive region hotspots + leader-line callout pins.
  - Clicking or tapping a body region highlights that anatomical zone and updates the focused insight card.
  - Prominent live **BMI** score + CDC/WHO classification badge (`Underweight`, `Healthy Weight`, `Overweight`, `Obesity`), current **Weight**, **Height**, **Healthy Weight Range** for user's height, and optional **Resting Heart Rate** & **Waist** callouts.

NAVIGATION, CHARTS & CROSS-PLATFORM ERGONOMICS:
- Responsive shell: persistent left sidebar + Log CTA on desktop (`lg:`), sticky header + bottom tab bar (`Body`, `Trends`, `Settings`) + quick Log action on mobile.
- Visualizations powered by Recharts with synchronized Light/Dark palettes and Motion animations:
  - BMI & Weight progression area chart with dashed healthy BMI threshold lines (`18.5` and `24.9`).
  - Imperial (`lb`, `ft/in`) and Metric (`kg`, `cm`) toggle in Settings with exact unit conversion and TypeScript unit tests.
- Deployment target: React 19 + Vite + Tailwind CSS v4 on Cloudflare Workers / Pages (`*.pyintel.cc`) with optional Android companion wrapper.
```
