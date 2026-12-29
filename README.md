# CARE ROUTE

**CARE ROUTE** is a healthcare coordination prototype for finding an appropriate hospital, coordinating referrals, and tracking a patient journey. It is designed to help demonstrate how clinical requirements, hospital capabilities, resource availability, distance, estimated travel time, and capacity forecasts can be considered together.

> **Prototype notice:** This project currently uses simulated hospital, capacity, specialist, referral, and account data. It is an interactive demonstration, not a clinical decision system or emergency service. Do not use it to make real patient-care or transfer decisions.

## What the application demonstrates

The product is organized around a care coordination flow:

1. **Describe care needs.** A patient or referrer enters the care requirements, urgency, and location through the Find Care flow.
2. **Check hospital eligibility.** The matching logic checks distance, emergency operating status when relevant, required resources, and required specialists.
3. **Compare suitable options.** Eligible hospitals are ranked using distance, estimated travel time, information freshness and confidence, and—in supported cases—predicted capacity at arrival.
4. **Coordinate a referral.** Referrers can create and review referrals; hospital staff can review requests and accept or decline them in the demo workflow.
5. **Follow the journey.** Journey screens present referral progress, route information, and rerouting suggestions when the simulated network changes.
6. **Explore network operations.** Hospital and administrator areas expose capacity, referral, event, resource, specialist, and network views. The what-if demo illustrates how changes may affect recommendations.

The recommendation screens expose reasons behind eligibility and ranking so a user can inspect why an option was considered suitable or excluded.

## Main areas

| Area | Example routes | What you can explore |
| --- | --- | --- |
| Public site | `/`, `/about` | Product overview, matching concept, capacity forecasting, referral flow, and network visualization |
| Patient care | `/care`, `/find-care`, `/find-care/results` | Care requirement entry, hospital recommendations, and route results |
| Journey | `/journey`, `/journey/[id]`, `/care-route/live/[journeyId]` | Referral journey status, live journey presentation, and rerouting experience |
| Referrer | `/referrer/dashboard`, `/referrer/patients`, `/referrer/referrals`, `/referrer/network` | Referral creation and tracking, patient list, and network views |
| Hospital | `/hospital/dashboard`, `/hospital/capacity`, `/hospital/referrals`, `/hospital/resources`, `/hospital/specialists` | Simulated hospital operations, incoming referrals, and resource information |
| Administration | `/admin/dashboard`, `/admin/hospitals`, `/admin/capacity`, `/admin/network`, `/admin/what-if` | Simulated network oversight, hospital and resource management views, events, alerts, and what-if analysis |
| Account and demo | `/login`, `/register`, `/auth/role`, `/rerouting-demo` | Mock account flows, role selection, and an example rerouting comparison |

Dynamic routes such as `/admin/hospitals/[id]` and `/referrer/referrals/[id]` display an individual record from the demo state.

## Technology

- [Next.js](https://nextjs.org/) App Router (Next.js 16)
- [React](https://react.dev/) 19 and TypeScript
- Tailwind CSS 4
- Leaflet and React Leaflet for maps
- Three.js and React Three Fiber for selected 3D/network visuals
- Framer Motion for interface animation
- Lucide React for icons

## Run locally

### Prerequisites

- Node.js compatible with the installed Next.js version (Node.js 20.9 or newer is recommended)
- npm (the repository includes `package-lock.json`)

### Install and start

```bash
git clone https://github.com/Ashwin605/Edge-care.git
cd Edge-care
npm install
npm run dev
```

Open [http://localhost:3000](http://localhost:3000).

If you already have the source folder, start at `npm install` and then run `npm run dev` from the project root.

### Optional map and routing configuration

The app has browser-facing defaults for OpenStreetMap tiles and the public OSRM routing endpoint. To customize them, copy the example file:

```bash
cp .env.example .env.local
```

Available variables:

| Variable | Purpose | Default |
| --- | --- | --- |
| `NEXT_PUBLIC_MAP_TILE_URL` | Raster tile URL template used by map views | `https://tile.openstreetmap.org/{z}/{x}/{y}.png` |
| `NEXT_PUBLIC_MAP_TILE_ATTRIBUTION` | Attribution HTML displayed with the tiles | OpenStreetMap contributors attribution |
| `NEXT_PUBLIC_ROUTING_URL` | Base URL for the OSRM-compatible driving route endpoint | `https://router.project-osrm.org/route/v1/driving` |

These are public values exposed in the browser. Never put private credentials or secret API keys in a `NEXT_PUBLIC_*` variable. Follow the selected tile and routing providers' usage and attribution terms when deploying.

## Useful commands

```bash
npm run dev     # Start the local development server
npm run build   # Create a production build
npm run start   # Serve the production build
npm run lint    # Run ESLint
```

## Project layout

```text
src/
  app/          App Router pages and layouts
  components/   UI grouped by product area (admin, hospital, journey, etc.)
  contexts/     Client-side account, hospital, and network demo state
  data/         Seed data for hospitals, capacity, specialists, referrals, events
  hooks/        Reusable client hooks
  lib/          Matching, forecasting, journey, routing, and referral logic
  types/        TypeScript models used across the application
public/         Static assets, icons, and demo media
```

### Matching and decision support modules

- `src/lib/intelligence/eligibilityEngine.ts` checks the care requirements against hospital distance, emergency status, resources, and specialists.
- `src/lib/intelligence/rankingEngine.ts` scores eligible options using distance, estimated travel time, data confidence and freshness, and a capacity forecast for supported core resources.
- `src/lib/intelligence/capacityForecast.ts` provides the capacity forecast used by matching and capacity views.
- `src/lib/intelligence/totalTimeToCare.ts` estimates time beyond driving, including modeled intake and care-readiness components.
- `src/lib/intelligence/networkAnalyzer.ts` assembles network-level candidate and recommendation information for the interface.
- `src/lib/intelligence/rerouteEngine.ts` compares the current destination with eligible alternatives using the current simulated network state.
- `src/lib/referrals/lifecycleEngine.ts` applies referral status transitions and builds activity events.
- `src/lib/demo/roadRouting.ts` and `src/lib/location/` contain routing and browser-location helpers.

The UI is composed from route-level pages in `src/app/` and reusable area components in `src/components/`. Shared client state is provided by the contexts in `src/contexts/`.

## Demo data and persistence

The current implementation is a front-end prototype. Seed records live in `src/data/`, and the account helpers in `src/lib/auth.ts` are mock flows rather than a production identity service. Role-based screens are intended to demonstrate patient, referrer, hospital staff, and administrator experiences.

Some browser state is kept in `localStorage` so a demo can continue across reloads. For example, account state uses `care_route_mock_user`, hospital state uses `care_route_hospital_state`, and journey/care flows store their demo requirements and active journey. This state is local to one browser and is not synchronized to a server or other users. Use the reset controls provided in the demo where available, or clear the site's local storage to start fresh.

## Current scope and production work

The repository demonstrates interface flows and decision logic with seeded data. Before any real-world use, it would need a secure backend and identity provider, validated clinical and operational data integrations, authorization and audit controls, privacy and security review, monitoring, reliability engineering, and clinical governance. The routing and capacity estimates are illustrative and should not be treated as guaranteed service levels or clinical recommendations.

## Contributing

1. Create a branch for your change.
2. Install dependencies with `npm install`.
3. Make the change and run the relevant checks (`npm run lint` and/or `npm run build`).
4. Commit with a clear message and open a pull request describing the change.

## License

No license file is currently included. Unless a license is added, the source should not be assumed to be available for reuse under an open-source license.
