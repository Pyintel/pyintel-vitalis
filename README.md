# PyIntel Vitalis

Cross-platform (PC & Mobile) personal healthcare and body intelligence app in the PyIntel ecosystem.

## Features
- **Illustrative Full-Body Home Screen**: Interactive anatomical SVG map with region hotspots (`head`, `chest`, `core`, `arms`, `legs`) and live BMI, weight, height, healthy range, and resting heart rate readouts.
- **Meridian Design Language**: PyIntel Organic Tech Harmony light/dark theme tokens (`Montserrat` + `JetBrains Mono`), Recharts trend visualization, and Motion animations.
- **PyIntel Auth & Real-Data Architecture**: Opens to `https://auth.pyintel.cc` sign-in when unauthenticated and clean empty states when no user measurements exist yet.
- **Master Prompt**: See [`MASTER_PROMPT.md`](./MASTER_PROMPT.md) to sketch or extend the UI in AI Studio or Stitch.

## Development
```bash
npm install
npm test
npm run lint
npm run build
npm run dev
```
