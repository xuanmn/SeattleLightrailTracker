# 🚆 Seattle Light Rail Tracker

Real-time departure countdowns and station tracking for Seattle's Sound Transit Link Light Rail (1 Line & 2 Line).

[![Open Live Tracker](https://img.shields.io/badge/🚀_Open_Live_Tracker-008542?style=for-the-badge&logoColor=white)](https://xuanmn.github.io/SeattleLightrailTracker/)

---

## ✨ Features

- **Real-Time Live Departures**: Direct client-side integration with Puget Sound OneBusAway for arrival countdowns, platform statuses, and scheduled vs. predicted indicators.
- **Live Service Alerts**: Dedicated Alerts tab powered by Sound Transit's GTFS-RT alerts feed with Link route filtering, active-line sort priority, line/severity/effect badges, affected-station chips, and hourly `:00`-aligned refresh.
- **Full 1 Line & 2 Line Coverage**: Support for all Sound Transit Link Light Rail stations across King and Snohomish counties, including Lynnwood Link, Federal Way Link, and East Link extensions.
- **Station Dashboard**: Side-by-side platform views, dynamic approach track animations, directional filtering, and customizable 12h/24h clock, live refresh interval (`30s`/`60s`/`2m`), and departures-per-platform (`2`/`3`/`4`) settings.
- **Favorites & Station Discovery**: Star daily commuter stations for instant startup access (`My Stations`), browse the full corridor (`All Stations`), or search and filter stops in the lazy-loaded station picker when starting from an empty board.
- **Interactive System Map & Transit Guide**: Built-in SVG vector schematic map with touch, mouse/trackpad (drag & wheel), and keyboard pan/zoom plus line highlights, alongside an in-app Transit Guide (fares, ORCA tapping rules, pet policy, and customer support links).
- **Mobile-First PWA**: Installable on iOS, Android, and desktop with offline asset caching, swipe-to-dismiss bottom-sheet modals, 44px touch targets, safe-area inset support, and background polling pause.
- **Glassmorphic UI & Performance**: Dynamic line theming (Emerald 1 Line / Cobalt 2 Line), lazy-loaded modal/map/alerts chunks, self-hosted variable fonts, and `prefers-reduced-motion` accessibility.

---

## 🚀 Development

Requires Node.js 22.22.2+ (or 24.15+ / 26+) and npm:

```bash
npm install
npm run dev        # Start local Vite dev server
npm test           # Run Vitest unit & integration suite
npm run typecheck  # Run TypeScript type checker (tsc)
npm run build      # Typecheck and build production bundle to dist/
npm run preview    # Preview production build locally
```

---

## 🛠️ Tech Stack

- **Language**: TypeScript (Strict Mode)
- **Bundler & Build**: Vite
- **Styling**: Vanilla CSS with design tokens, lazy-loaded component stylesheets, and self-hosted variable fonts (`Inter`, `Outfit`)
- **Testing**: Vitest + jsdom
- **Deployment**: GitHub Pages (Automated via GitHub Actions)

---

## 🙏 Credits & Data Sources

- [OneBusAway Puget Sound](https://onebusaway.org/) — Real-time arrival predictions and vehicle tracking API.
- [Sound Transit](https://www.soundtransit.org/) — Link Light Rail GTFS-RT service alerts feed, schedule data, and transit guides.
- [Transit Tracker API](https://github.com/tjhorner/transit-tracker-api) — Inspiration for departure board concepts.

---

## 📄 License

This project is open source and available under the [MIT License](LICENSE).

