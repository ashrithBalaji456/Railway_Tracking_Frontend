<div align="center">

<img src="https://capsule-render.vercel.app/api?type=waving&color=gradient&customColorList=12,20,24&height=220&section=header&text=RailTrack%20India&fontSize=58&fontColor=ffffff&animation=fadeIn&fontAlignY=36&desc=Frontend%20%C2%B7%20React%20%2B%20TypeScript%20%2B%20Vite&descSize=20&descAlignY=58" alt="RailTrack India Frontend" width="100%"/>

<img src="https://readme-typing-svg.demolab.com?font=Fira+Code&weight=600&size=20&pause=1200&color=38BDF8&center=true&vCenter=true&width=760&lines=%F0%9F%9A%86+Live+Indian+Railway+tracking+UI;%F0%9F%97%BA+Interactive+maps+with+Leaflet;%E2%9A%9B%EF%B8%8F+React+19+%2B+TypeScript+%2B+Vite;%F0%9F%93%B1+Web+on+Vercel+%C2%B7+Android+via+Capacitor" alt="Typing animation"/>

<br/>

![React](https://img.shields.io/badge/React-19-61DAFB?style=for-the-badge&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-6.0-3178C6?style=for-the-badge&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-6-646CFF?style=for-the-badge&logo=vite&logoColor=white)
![Tailwind](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?style=for-the-badge&logo=tailwindcss&logoColor=white)
![Leaflet](https://img.shields.io/badge/Leaflet-1.9-199900?style=for-the-badge&logo=leaflet&logoColor=white)
![Capacitor](https://img.shields.io/badge/Capacitor-8-119EFF?style=for-the-badge&logo=capacitor&logoColor=white)
![Vercel](https://img.shields.io/badge/Deployed_on-Vercel-000000?style=for-the-badge&logo=vercel&logoColor=white)

### 🚆 Indian Railway Live Tracker + RailAI : Frontend

[🌐 **Live App**](https://railway-tracking-frontend.vercel.app/) ·
[🎨 Frontend Repo](https://github.com/ashrithBalaji456/Railway_Tracking_Frontend) ·
[💻 Backend Repo](https://github.com/ashrithBalaji456/Railway_Tracking_Backend)

</div>

---

## 📑 Table of Contents

1. [Overview](#-overview)
2. [Architecture](#-architecture)
3. [Tech Stack](#-tech-stack)
4. [Workflow Charts](#-workflow-charts)
5. [Data Charts](#-data-charts)
6. [Project Structure](#-project-structure)
7. [Environment Variables](#-environment-variables)
8. [Getting Started](#-getting-started)
9. [Android App (Capacitor)](#-android-app-capacitor)
10. [Deployment](#-deployment)
11. [Security & Notes](#-security--notes)
12. [Roadmap & TODOs](#-roadmap--todos)

---

## 🌟 Overview

**RailTrack India Frontend** is the client side of the RailTrack India system. It is a **single-page application** built with **React 19, TypeScript and Vite**, styled with **Tailwind CSS 4**, using **Leaflet** for maps and **React Router** for navigation. It talks to the [Spring Boot backend](https://github.com/ashrithBalaji456/Railway_Tracking_Backend) over HTTP using **Axios**.

The same web build is also packaged as an **Android app** through **Capacitor** (app id `com.railwaytracking.app`, name *Railway Tracking*).

| Item | Value | Source |
|---|---|---|
| Live site | https://railway-tracking-frontend.vercel.app/ | repo "About" link |
| Page title | *RailTrack India - Live Railway Tracking* | live site |
| Backend API | `https://railway-tracking-backend-gwa2.onrender.com` | `.env.example` |
| Android app id | `com.railwaytracking.app` | `capacitor.config.ts` |
| Build output | `dist/` | `capacitor.config.ts` (`webDir`) |

---

## 🏗 Architecture

```mermaid
flowchart LR
    U([👤 User]) --> W[🌐 Browser]
    U --> A[📱 Android App<br/>Capacitor WebView]

    subgraph FE [⚛️ Frontend : React 19 + Vite SPA]
        direction TB
        RT[🧭 React Router 7]
        UI[🎨 Tailwind 4 + lucide-react icons]
        MAP[🗺 Leaflet maps]
        AX[📡 Axios client]
        RT --> UI
        UI --> MAP
        UI --> AX
    end

    W -->|HTTPS| V[▲ Vercel<br/>static hosting]
    V --> FE
    A -->|bundled dist/| FE

    AX -->|REST<br/>VITE_API_BASE_URL| BE[🖥 Spring Boot Backend<br/>Render]
    BE --> DB[(🐘 PostgreSQL)]
    BE --> RR[🚉 RailRadar API]
    BE --> GM[🤖 Gemini API]

    classDef ext fill:#3b2a07,stroke:#f59e0b,color:#fff;
    classDef store fill:#0b3b5c,stroke:#38bdf8,color:#fff;
    class RR,GM ext;
    class DB store;
```

> The Axios → backend → RailRadar/Gemini chain comes from the backend repo's `pom.xml` and `.env.example`. How each page uses it is in `src/`; see [TODOs](#-roadmap--todos).

---

## 🧰 Tech Stack

All versions are copied as declared in `package.json`.

| Layer | Technology | Declared version |
|---|---|---|
| UI library | React / React DOM | `^19.2.8` |
| Language | TypeScript | `~6.0.2` |
| Bundler / dev server | Vite | `^6.0.0` |
| React plugin | `@vitejs/plugin-react` | `^5.0.1` |
| Routing | `react-router-dom` | `^7.18.2` |
| Styling | Tailwind CSS + `@tailwindcss/vite` | `^4.3.3` |
| Icons | `lucide-react` | `^1.31.0` |
| Maps | Leaflet (+ `@types/leaflet`) | `^1.9.4` |
| HTTP client | Axios | `^1.19.0` |
| Mobile wrapper | `@capacitor/core`, `@capacitor/android`, `@capacitor/cli` | `^8.5.3` |
| Linter | Oxlint | `^1.75.0` |
| Hosting | Vercel (SPA rewrite in `vercel.json`) | n/a |

---

## 🔄 Workflow Charts

> 📌 Diagrams 1, 2, 3 and 6 are based on real config files (`package.json`, `vercel.json`, `capacitor.config.ts`, `.env.example`). Diagrams 4, 5 and 7 are **conceptual**: they show the normal flow implied by the dependencies. Compare them with your actual pages and adjust names.

### 1️⃣ Build & Deploy Pipeline

```mermaid
flowchart LR
    DEV[👨‍💻 Developer] -->|git push main| GH[(GitHub)]
    GH -->|auto build| VC[▲ Vercel]
    VC --> B1["npm run build<br/>= tsc -b && vite build"]
    B1 --> DIST[📦 dist/]
    DIST --> LIVE[🌐 railway-tracking-frontend.vercel.app]
    DIST -->|webDir| CAP[🔧 Capacitor sync]
    CAP --> AND[🤖 android/ project]
    AND --> APK[📱 Android build<br/>via Android Studio]
```

### 2️⃣ Single-Page-App Routing on Vercel

`vercel.json` rewrites **every** path to `index.html`, so deep links and page refreshes work.

```mermaid
sequenceDiagram
    autonumber
    actor U as 👤 User
    participant V as ▲ Vercel
    participant B as 🌐 Browser (React Router)

    U->>V: GET /any/deep/route
    Note over V: rewrite "/(.*)" → "/index.html"
    V-->>B: index.html + JS bundle
    B->>B: React Router reads the URL
    B-->>U: Renders the matching page ✅
```

### 3️⃣ Environment Variable Resolution

```mermaid
flowchart TD
    E1[📄 .env.example] -->|copy to| E2[📄 .env]
    E2 --> V[⚡ Vite reads VITE_* variables]
    V --> C[🧩 VITE_API_BASE_URL<br/>available as import.meta.env]
    C --> AX[📡 Axios base URL]
    AX --> R[☁️ Render backend]
    VCS[▲ Vercel dashboard env vars] -.production.-> V
```

### 4️⃣ API Request Lifecycle *(conceptual)*

```mermaid
sequenceDiagram
    autonumber
    actor U as 👤 User
    participant C as ⚛️ React Component
    participant AX as 📡 Axios
    participant BE as 🖥 Backend (Render)
    participant EXT as 🚉 RailRadar

    U->>C: Search a train
    C->>C: set loading = true
    C->>AX: GET request
    AX->>BE: HTTPS to VITE_API_BASE_URL
    BE->>EXT: fetch live data
    EXT-->>BE: telemetry
    BE-->>AX: JSON response
    AX-->>C: data
    C->>C: set loading = false, store data
    C-->>U: Render list + map markers 🗺
```

### 5️⃣ Request State Machine *(conceptual)*

```mermaid
stateDiagram-v2
    [*] --> Idle
    Idle --> Loading: user action
    Loading --> Success: 2xx response
    Loading --> Error: network / 4xx / 5xx
    Success --> Loading: refresh
    Error --> Loading: retry
    Success --> Idle: clear
    Error --> Idle: dismiss
```

### 6️⃣ Web vs Android Delivery

```mermaid
flowchart TB
    SRC[⚛️ One React + Vite codebase] --> BUILD[vite build → dist/]
    BUILD --> WEB[🌐 Web<br/>hosted on Vercel]
    BUILD --> NATIVE[📱 Android<br/>Capacitor webDir: dist<br/>androidScheme: https]
    WEB --> API[☁️ Same Render backend]
    NATIVE --> API
```

### 7️⃣ User Journey *(conceptual)*

```mermaid
flowchart LR
    S([🚆 Start]) --> F

    subgraph F [1 · Find]
        direction TB
        F1[📱 Open the app] --> F2[🔍 Search for a train]
    end

    subgraph T [2 · Track]
        direction TB
        T1[📡 See live status] --> T2[🗺 View position on map]
    end

    subgraph A [3 · Assist]
        direction TB
        A1[🤖 Ask RailAI a question] --> A2[💬 Read the answer]
    end

    F --> T --> A --> E([✅ Journey planned])

    classDef step fill:#1e293b,stroke:#38bdf8,color:#e2e8f0;
    classDef edge fill:#0b3b5c,stroke:#a78bfa,color:#fff;
    class F1,F2,T1,T2,A1,A2 step;
    class S,E edge;
```

---

## 📊 Data Charts

Every number here was counted from `package.json` or the repository's root listing, not estimated.

### 📦 Runtime dependencies by purpose (11)

```mermaid
pie showData title dependencies (11)
    "React and routing" : 3
    "Capacitor (core + android)" : 2
    "Styling (Tailwind)" : 2
    "Maps (Leaflet + types)" : 2
    "HTTP (Axios)" : 1
    "Icons (lucide-react)" : 1
```

### 🛠 Dev dependencies by purpose (8)

```mermaid
pie showData title devDependencies (8)
    "Type definitions" : 3
    "Build tooling (Vite + React plugin)" : 2
    "TypeScript" : 1
    "Linting (Oxlint)" : 1
    "Capacitor CLI" : 1
```

### 📈 Same data as a bar chart

```mermaid
xychart-beta
    title "Dependencies per purpose (runtime + dev)"
    x-axis ["React", "Types", "Capacitor", "Styling", "Maps", "Build", "HTTP", "Icons", "TS", "Lint"]
    y-axis "Packages" 0 --> 5
    bar [3, 3, 3, 2, 2, 2, 1, 1, 1, 1]
```

### 🗂 Repository root contents (16 items)

```mermaid
pie showData title Root items
    "Config files" : 9
    "Folders (android, public, src)" : 3
    "Package files" : 2
    "Docs and entry (README, index.html)" : 2
```

### ⚙️ npm scripts

| Script | Command | Purpose |
|---|---|---|
| `npm run dev` | `vite` | Start dev server with HMR |
| `npm run build` | `tsc -b && vite build` | Type-check, then production build to `dist/` |
| `npm run lint` | `oxlint` | Run the linter |
| `npm run preview` | `vite preview` | Serve the production build locally |

### 🧩 Feature map

```mermaid
mindmap
  root((RailTrack<br/>Frontend))
    Core
      React 19
      TypeScript
      Vite
    UI
      Tailwind CSS 4
      lucide-react
      Leaflet maps
    Data
      Axios
      Render backend
    Navigation
      React Router 7
      Vercel SPA rewrite
    Platforms
      Web on Vercel
      Android via Capacitor
    Quality
      Oxlint
      tsc -b
```

> 📉 **Not included on purpose:** page counts, bundle-size charts, Lighthouse scores and language percentages. I could not read `src/` or run a build, and made-up numbers would mislead. See the TODOs for how to add real ones.

---

## 📁 Project Structure

Root items confirmed from the repository:

```text
Railway_Tracking_Frontend/
├── android/               # Capacitor Android project
├── public/                # Static assets
├── src/                   # React + TypeScript source
├── .env.example           # VITE_API_BASE_URL template
├── .gitignore
├── .oxlintrc.json         # Oxlint config
├── capacitor.config.ts    # appId, appName, webDir, androidScheme
├── index.html             # Vite entry
├── package.json
├── package-lock.json
├── tsconfig.json
├── tsconfig.app.json
├── tsconfig.node.json
├── vercel.json            # SPA rewrite → /index.html
├── vite.config.ts
└── README.md
```

### Source Structure (`src/`)

```text
src/
├── components/            # Reusable UI components
│   ├── AlarmCockpitModal.tsx # Portal-rendered full-screen mobile Alarms & MP3 Ringtone cockpit
│   ├── AndroidBackButtonHandler.tsx # Android native predictive back & gesture handler
│   ├── AnimatedRailIcons.tsx # Animated SVGs for BottomNavDock & Explorer Hub cards
│   ├── BottomNavDock.tsx  # 5-slot floating bottom navigation dock with Alerts badge
│   ├── Footer.tsx         # Responsive full-width footer
│   ├── MetroNetworkMap.tsx # Liquid-glass Leaflet metro map with glowing corridors, directional arrows & node labels
│   ├── Navbar.tsx         # Header navigation, portal modals & mobile drawer with back-gesture dismissal
│   ├── NotificationPreferencesModal.tsx # Portal-rendered full-screen mobile Alerts & Preferences center
│   ├── PermissionPromptBanner.tsx # Android notifications, lock-screen overlay & unrestricted battery prompt
│   ├── ProtectedRoute.tsx # Route authentication guard
│   ├── RailAiWidget.tsx   # Floating interactive Gemini AI Assistant chatbot with back-gesture support
│   ├── RecentSearchesBar.tsx # Quick-tap search query chips
│   ├── RecentSearchesDropdown.tsx # Full recent searches management overlay
│   ├── StationWakeUpAlarmModal.tsx # Dynamic ETA & station landmark alarm configurator with battery check
│   ├── TrainCorridorNearView.tsx # RailJournal-style vertical SVG live corridor & crossing schematic
│   └── TrainRouteMiniMap.tsx # Liquid-glass train route mini-map (supports online + zero-internet GPS mode)
├── context/
│   └── LanguageContext.tsx # Multi-language transliteration & localization provider
├── pages/
│   ├── DisruptionsPage.tsx # Train Disruptions & Alerts Hub with 10-min client cache & filters
│   ├── ExploreHub.tsx     # Full-page categorized feature hub (/explore)
│   ├── Favorites.tsx      # User saved train and station bookmarks
│   ├── Home.tsx           # Clean Hero + Trains Between + Train/Station search
│   ├── JourneyPlanner.tsx # Mobile-first stacked multi-leg journey solver
│   ├── LocalAndMetroPage.tsx # All-India Local/MEMU search + 18-city Metro Guide (/local-metro)
│   ├── Login.tsx          # Full-page mobile / centered desktop JWT sign-in
│   ├── MapTracker.tsx     # Liquid-glass Regional Live Radar & single-train GPS tracking with glowing corridors/arrows
│   ├── Register.tsx       # Account creation & registration
│   ├── SearchHistoryPage.tsx # Synced user search records
│   ├── StationExplorer.tsx# Station boards with URL-synced Live/Timetable state & zero-extra-API Back cache
│   ├── TrainDetails.tsx   # Live timetable with strict hours/mins delay formatting, mini-map, offline GPS & back-safe modals
│   └── TrainsBetweenStations.tsx # Typing-triggered station search, Popular Corridors & cached direct/connecting results
├── services/
│   ├── api.ts             # Axios client, interceptors, 10-min disruptions cache & getViewportRadar
│   ├── searchHistoryService.ts # Hybrid local storage & backend synced history
│   └── stationService.ts  # Station metadata & suggestions cache
├── types/
│   └── index.ts           # Unified TypeScript interfaces and DTO models
├── data/
│   └── metroSystemsData.ts # Offline 854-station / 18-city Indian Metro & RRTS dataset (91/99 interchange platforms verified; 8 safe fallback)
└── utils/
    ├── alarmAudioService.ts # Web Audio alarms, WakeLock & native sound bridge
    ├── liveStatusUtils.ts # Strict hours+minutes delay/duration formatters (formatDelayInHours, formatDurationInHours) & delay color helpers
    ├── metroRouter.ts     # GPS nearest metro finder & multi-route planner (Fewest Exchanges & Fastest / Alternate)
    ├── modalBackGesture.ts # LIFO modal/drawer stack supporting Android native back & mobile browser edge-swipe back
    ├── nativeAlarmBridge.ts # Capacitor NativeAlarm JNI wrapper (adaptive alarms, battery exemption & sendPhoneNotification)
    ├── offlineGpsTrainTracker.ts # Offline route coordinate resolver & GPS-to-track snapper (zero internet)
    ├── runningDaysUtils.ts # Running-days schedule parser & prev/next operating date calculator
    ├── stationSearchHelper.ts # Local catalog + 24h backend train sync hydration
    └── transliteration.ts# Multi-script Indian language transliteration engine
```

---

## 🔑 Environment Variables

| Variable | Purpose | Example in `.env.example` |
|---|---|---|
| `VITE_API_BASE_URL` | Base URL of the backend API | `https://railway-tracking-backend-gwa2.onrender.com` |

For local development against a local backend, set it to `http://localhost:8080` (the backend's default port).

---

## 🚀 Getting Started

### Prerequisites

- Node.js and npm (a version that supports Vite 6 and React 19; check the [Vite docs](https://vite.dev/) for the current minimum)
- A running backend, either the deployed Render one or a local copy of the [backend repo](https://github.com/ashrithBalaji456/Railway_Tracking_Backend)

### Run locally

```bash
git clone https://github.com/ashrithBalaji456/Railway_Tracking_Frontend.git
cd Railway_Tracking_Frontend

npm install
cp .env.example .env        # then edit VITE_API_BASE_URL if needed
npm run dev
```

Vite normally serves on **http://localhost:5173**, which matches the CORS example in the backend's `.env.example`.

### Production build

```bash
npm run build      # type-check + bundle into dist/
npm run preview    # serve dist/ locally
```

---

## 📱 Android App (Capacitor)

The `android/` folder already exists, so the platform has been added. Typical flow:

```bash
npm run build
npx cap sync android
npx cap open android      # opens Android Studio
```

Config in use: app id `com.railwaytracking.app`, app name `Railway Tracking`, web assets from `dist`, `androidScheme: 'https'`.

Native alarm & background sync subsystem (`android/app/src/main/java/com/railwaytracking/app/`):
- `AdaptiveAlarmManager.java` & `AdaptiveSyncReceiver.java`: Doze-exempt `AlarmManager.setAlarmClock()` adaptive polling (`60m → 45m → 20m → 10m → 5m → 3m → 2m → 1m → 45s / 30s` via `computeAdaptivePollIntervalMillis`), remaining-distance approach cadence, Smart Origin Sleep Back-Off (`30–90m` until `30m` before origin start for unstarted trains), atomic cross-poller `tryReserveSyncSlot` deduplication (`90s` window shared with `AdaptiveTrackingService`), and midnight `12:00 AM` / AM-PM / ISO time parsing (`parseHourMinute`).
- `AdaptiveTrackingService.java`: `dataSync` foreground Night Guardian service with `45s` timeouts for Render cold-start resilience and persistent telemetry notifications.
- `NativeAlarmPlugin.java`: Capacitor bridge exposing adaptive arming, exact-alarm checks, notification/overlay permissions, `requestBatteryOptimizationExemption()`, native runtime GPS (`ensureLocationPermission`, `startNativeGpsWatch`, `getNativeGpsLocation`, `stopNativeGpsWatch`) backed by `LocationManager.GPS_PROVIDER`, plus background Metro trip tracking (`startNativeMetroTracking`, `syncNativeMetroProgress`, `stopNativeMetroTracking`).
- `MetroTrackingService.java`: `location` Foreground Service (`START_STICKY` + partial wake lock) that continues watching GPS along the active Metro route when the phone screen is off or the UI is closed, firing high-priority heads-up phone notifications & chimes 1 stop before an interchange or final destination.
- `TrainDetails.tsx`, `TrainRouteMiniMap.tsx` & `RailAiWidget.tsx`: parallel `/details` + `/route` fetching, date-specific `/live` guarded by `runningDaysUtils.ts`, on-demand **Check Punctuality Stats** (`/delay`), timetable **Day 1 / Day 2 / Day 3 transition dividers** with calendar dates, draggable/expandable live journey bottom sheet (distance covered/left on glowing progress track, speed, origin/destination/next-stop ETAs, circular refresh), enlarged `w-14 h-8` offline GPS inside-train slider drawer, isolated `z-10` mini-map stacking context, and `requestAnimationFrame` persistent-marker arrow smoothing.
- `LocalAndMetroPage.tsx`, `MetroTrackingPage.tsx`, `MetroNetworkMap.tsx`, `metroRouter.ts` & `metroNearbyTransit.ts`: collapsible line station accordions on the main Metro directory, **Track My Train** redirect to `/metro/track` (top Current ➔ Next Station cards with arrows, compact live mini-map with smoothly gliding arrow, vertical colored line timeline across all stops with smooth train icon slider, draggable bottom live speed/stops/distance dock with interchange buffer ETHs, 1-stop pre-arrival alerts both in-app & on Android status bar, and nearby Bus Stops & Indian Railway stations beside each stop), plus simplified plain-English notification copy across JS and Android Java services.
- **Mobile UI Polish, Portal Full-Screen Modals, Back-Gesture Navigation & Strict Hours Formatting** (`Navbar.tsx`, `AlarmCockpitModal.tsx`, `NotificationPreferencesModal.tsx`, `modalBackGesture.ts`, `StationExplorer.tsx`, `TrainDetails.tsx`, `TrainsBetweenStations.tsx`, `JourneyPlanner.tsx`, `MapTracker.tsx`, `liveStatusUtils.ts`, `App.tsx`):
  - **Portal Full-Screen Mobile Modals:** Moved Alarms, Preferences, Sound Manager, Lock-Screen Tester, Wake-Up Alarm, Food on Track, Disruption Alert, and Welcome Guide modals into `document.body` React Portals (`100dvh` full-screen on mobile) so they are never clipped in half by `<nav>`'s `backdrop-blur` containing block.
  - **Unified Back Gesture & Zero-Extra-API Back Return:** LIFO `useModalBackGesture` hook handles both Capacitor Android hardware/edge-swipe back and mobile browser `popstate` back gestures to close open modals/drawers cleanly; `StationExplorer.tsx` syncs `mode` (`LIVE`/`SCHEDULED`/`FOOD`/`FACILITIES`) and `hours` (`2`/`4`/`6`/`8`) in URL query params with cached weather, favorites, timetable, and live-board data (and cached results in `TrainsBetweenStations.tsx` and `JourneyPlanner.tsx`) so clicking **Track Live** from Live Station Board and pressing Back stays on Live Station Board with zero duplicate API calls.
  - **Strict Hours Formatting & Semantic Delay Colors:** Standardized all delays, delayed starts, halts, durations, layovers, and ETAs to `Xh Ym` (`formatDelayInHours` / `formatDurationInHours`) across UI, notifications, and WhatsApp shares, and ensured delayed trains (including Delayed Start and small 1–10m delays) never display in green (`getDelayTextColorClass`).
  - **Edge-to-Edge Full-Width Pages:** Removed excess outer horizontal padding (`px-0` on mobile `<main>`) and restrictive mobile `max-w-*` wrappers across all pages.
- Reliable Alarm Screen Wake, 0-API Doze GPS, Phantom-Alarm Guard, Awake Notification & Lock-Screen Dismissal (`AdaptiveAlarmManager.java`, `AlarmReceiver.java`, `AdaptiveSyncReceiver.java`, `AdaptiveTrackingService.java`, `AlarmForegroundService.java`, `StopAlarmReceiver.java`, `MainActivity.java`, `ActiveAlarmBanner.tsx`, `RingingAlarmOverlay.tsx`): silent `IMPORTANCE_LOW` telemetry notifications (`TELEMETRY_CHANNEL_ID`) with distance-estimated ETA when a past clock ETA is exceeded, distance-driven Landmark polling (`2m` at ~10 km → `60s` ≤5 km → `30s` ≤2 km) + 0-API background `evaluateOfflineGpsForAlarm()` when onboard GPS mode is enabled, `START_NOT_STICKY` + `BOOT_COMPLETED` / blank-intent / `ACTION_PREWAKE` / legacy-`8801` cleanup preventing phantom blank alarms on app open, instant `"✅ You're Awake • Alarm Stopped"` confirmation notification when dismissed, and scoped `setShowWhenLocked` + `MainActivity.dismissFromLockScreenIfLocked()` so stopping/snoozing a ringing alarm while the phone is locked returns directly to the Android lock screen.
- Dec 25, 2026 Accuracy & Locked-Screen Hardening (`26d6790`):
  - **Direct In-Service Locked-Screen Ringing:** `MetroTrackingService.java` (`CHANNEL_ALARM_RING_ID = "railtrack_metro_alarm_ring_v1"`, `ALARM_NOTIFICATION_ID = 8905`, `alarmScreenWakeLock`, forward segment-projection snapping `<= 0.60 km`, `firedKeys.add(key)` only after `audioStarted = true`), `AdaptiveTrackingService.java` (conditional `onboardGpsListener` only when `onboard_gps_mode_*` is true + direct in-service `CATEGORY_ALARM` notification & `AlarmSoundPlayer` start without stopping tracking while ringing), and `AdaptiveSyncReceiver.java` (`triggerAlarmNow()` `catch` fallback persists `ringing_*`, wakes screen, posts silent `CATEGORY_ALARM` notification, and plays alarm audio) — avoiding Android 14–16 background FGS-to-FGS `mediaPlayback` blocks.
  - **Fresh GPS Provider & Scoped Stop Cleanup:** `NativeAlarmPlugin.java` (`GPS_PROVIDER` `1000L, 1f`, preferring fresh `GPS_PROVIDER` `<= 15s` over `NETWORK_PROVIDER`, clearing `8905`) and `AdaptiveAlarmManager.java` (`<= 60s` `GPS_PROVIDER` preference); `StopAlarmReceiver.java` and `NativeAlarmPlugin.stopAlarm` keep active mainline alarms running when dismissing a `METRO` alarm.
  - **Smooth GPS Hysteresis, Full Partial Cancels & Metro Crossing:** `offlineGpsTrainTracker.ts` (`GpsMotionState`, `pendingArrMs`/`pendingDepMs`, smoothed haversine delta speed fallback for slow `4–9 km/h` starts, no fabricated future `Act:` times), `TrainDetails.tsx` (bubble anchored to `gpsSnap.segmentStartCode`, zero-speed fresh-departure hold guard, `At <Station>` headline, `?refresh=true` on manual refresh), `liveStatusUtils.ts` (lookahead `spanMatch` regex preventing `→ K` partial-cancel truncation), and `MetroTrackingPage.tsx` (`isDepartedFromCurrent` flipping crossed stops from `YOU ARE HERE` to `Crossed`, native state sync on mount/`visibilitychange`, duplicate `"towards"` text removed).
  - **Verified Metro Interchange Platforms (`91 / 99` Mapped, Zero Guessing):** Verified platform numbers across Delhi NCR, Hyderabad (`Ameerpet` Red P1/P2 & Blue P3/P4, `MGBS`, `JBS Parade Ground`), Bengaluru (`Majestic`, `RV Road`, `Jayadeva Hospital` Yellow/Pink), Mumbai (Lines 1/2A/3/7), Kolkata (`Esplanade`, `Noapara`, `Kavi Subhash`), Chennai, Pune, Ahmedabad, Nagpur, Kochi, and NCR Namo Bharat RRTS in `metroSystemsData.ts`. Replaced guessed `Platform 1 / Platform 2` fallbacks in `metroRouter.ts` with `"Towards <Terminal> — check station board"` for the **8** entries with genuine source conflicts or undocumented platform numbering.
- **`Near / Crossings` Live Corridor Schematic (`TrainCorridorNearView.tsx`, `TrainDetails.tsx`, `api.ts`):**
  - Added top **`Running` | `Near / Crossings`** segmented tab switcher inside `TrainDetails.tsx` (keeping the `Running` timeline mounted hidden for instant `0`-API switch-back, resetting on train change).
  - Calls `GET /api/v1/trains/{trainNumber}/corridor` with `radius = 5` (skipped entirely with **`0` API calls** and tailored sky/amber/rose/slate notices via `CorridorInactiveReason` + `inactiveDetail` for `COMPLETED` / short-terminated, `CANCELLED`, `FUTURE_DATE`, `NOT_STARTED`, `RESCHEDULED_WAITING`, `SHORT_ORIGIN_WAITING`, and off-route `DIVERTED` rakes) (`<= 2` distance-aware boards + up to `8` parallel `train:live` probes + warm `live-station` cache reuse + PostgreSQL corridor direction + non-blocking India-wide OSM `1 / 2 / 3 / 4` block-section track counts) and renders a dark liquid-glass vertical SVG schematic with distance-proportional `sqrt`-scaled gaps (clean `km`-only distance labels — no `1L/2L/3L/4L` text along the rails or legend), dynamic `1–4` corridor rails smoothly transitioning into `2–6` station loops via continuous cubic S-curve turnouts (`buildTurnoutPairs`, zero dead-end stubs or floating center loops), rail-snapped arrow pins (`▲` same direction, `▼` crossing) with 2D horizontal + vertical pill de-collision (all 13 train numbers visible), `MMTS`/`SUB` badges, `Boards: <Behind> + <Ahead>` dual-anchor pill, `• branch` junction labels, distinct **`LIVE`** (exact train, sky) / **`AT STN`** (board-confirmed at or just left hub, amber) / **`EST`** (timetable, slate) pills & legend, `CARD_MIN_GAP = 104` / `CARD_TOP_MIN_Y = 54` / `min-h-[84px]` cards (no bottom-line mobile clipping), `12h AM/PM` clocks, `Xh Ym` delays, non-green delay colors, and tap-to-track navigation.
- **Overnight Rake-Date & Chronological Live Board Fix (Dec 26, 2026):** Fixed `StationExplorer.tsx` Timetable day-filter off-by-one (`arrivalDay > 1 ? arrivalDay - 1 : 0`), added `getTimetableDisruptionMeta(...)` to show exact affected station dates (`Starts 26 Dec • arrives MCI 27 Dec (12:39 AM)`) on `All Days` while keeping `Today`/`Tomorrow` clean when only tomorrow's rake is cancelled, and guarded Live Board Row 4 against stale `→ EXP`, `Delayed by ...`, and `PF` badges on full cancels (chronologically ordered by Backend bucket `3`).
- **Full-Stack Audit Hardening — Batches A, B, C & P3 (Dec 26, 2026):**
  - **Runtime, IST & Mobile Fixes (Batch A):** Fixed `clean.length` TypeError in `TrainDetails.tsx`, wired `MapTracker.tsx` `live-update` SSE listener, matched mobile `Near / Crossings` SVG width `1:1` with `viewBox` + overflow pill spreading + request sequence guard, lifted `LockScreenTestAlarmModal` toast above `BottomNavDock`, added stale-request/reset guards (`TrainFullDelay`, `TrainsBetweenStations`, `JourneyPlanner`, `RailAiWidget`), removed fake `num % 55` / `|| 35` delays, converted `intermediateCities` to 1-tap `Leg 1 / Leg 2` stopovers, and centralized IST helpers (`getIstDateYmd`, `shiftIstDateYmd`, `getIstClockParts`, `getWeekdayCodeForIstYmd`) in `liveStatusUtils.ts`.
  - **Android 14–16 Alarm Hardening (Batch B):** Added `onTimeout(int, int)` to `AdaptiveTrackingService` & `MetroTrackingService`, fixed `±12h` clock wrap, added ISO-offset-preserving `parseIsoInstantMillis()` + `IST_TZ`, added `USE_FULL_SCREEN_INTENT` runtime check, fixed `isMetroSnooze` + `fixedSnoozeTargetMillis`, namespaced `lastKnownDistanceKm_<trainNumber>` under `SYNC_COORD_LOCK`, removed `USE_EXACT_ALARM`, `SYSTEM_ALERT_WINDOW`, `SCREEN_BRIGHT_WAKE_LOCK`, and invalid `PARTIAL_WAKE_LOCK | ACQUIRE_CAUSES_WAKEUP`, added `backup_rules.xml`/`data_extraction_rules.xml`, tightened sync HTTP timeouts (`15s`/`15s`) + `try/finally` + `goAsync()` + shared fallback/email helpers, hardened `AlarmSoundPlayer` watchdog/phone-call focus/`VibratorManager`, removed duplicate 3× plugin registration, capped custom audio at `10 MB` on a background executor, fixed `firedKeys` exact token matching, and retained Landmark alarms on `BOOT_COMPLETED`.
  - **Lazy Bundle Split (Batch C):** Created `src/utils/staticDataLoader.ts` to lazy-load `allStationsMeta.json` (`781.86 kB`), `allTrainsMeta.json` (`611.36 kB`), and `stationCoordinates.json` (`367.52 kB`), lazy-loaded `RailAiWidget` (`21.05 kB`) and `stationGastronomy` (`55.01 kB`), and removed global `leaflet/dist/leaflet.css` from `main.tsx` — cutting initial entry `index-*.js` from **`2,121.93 kB` (`583 kB` gzip) down to `493.53 kB` (`145.02 kB` gzip, -76.7%)**.
  - **Formatting & UI Polish (P3):** Added `Rake: <dd MMM>` labels on disrupted `TrainsBetweenStations` (direct & connecting) and `LocalAndMetroPage` cards, formatted `LocalAndMetroPage` `lineTag` arrivals and `DisruptionsPage` alt-train times in `12h AM/PM` (`Xh Ym` durations), delegated `formatTimeToAMPM` to `formatClock12hWithDelay`, fixed `RailAiWidget` `"18:30 PM"`/`"23:30 PM"`/`"15:50 PM"`/`"21:15 PM"` fallback text, replaced green states in `Favorites`/`TrainFullDelay` with neutral slate / `getDelayTextColorClass`, fixed `formatDelayVerbose` for early arrivals, and fixed nested `<button>` inside `<div role="button">` on nearest metro cards.
  - **RailAI `journeyDate` Context (`01:43 AM IST`):** `RailAiWidget.tsx` now forwards `?journeyDate=...` from the active URL to `/api/v1/railai/chat` alongside the expanded 14-tool backend assistant.
  - **Departed Headline, Zero-Speed Hold & Blinking-Dot Fixes (`02:13 AM IST`):** `TrainDetails.tsx` normalizes legacy `"departed at ..."` → `"Departed from ..."`, excludes departed/passed/between strings from `isAtCurrentBubbleStation` (no false `"At <Station>"`), expires the `0 km/h` hold 5 min after `actualArrival + halt` (or `expectedDeparture`) when `actualDeparture` is missing, derives elapsed section progress from `actualArrival + halt` (delay-adjusting scheduled arrival), and disables `animate-ping` on departed stopping and passed non-stopping station dots.
  - **Instant-Open SWR Caches & Parallel Cold Fetches (`12:08 PM IST`):** `TrainDetails.tsx` paints `loadOfflineTrainSnapshot(trainNumber)` immediately (`0 ms`) while refreshing quietly and kicks off `/live` **in parallel** with `/details` & `/route` (saving `~4–6s` cold, guarded against duplicates & non-running dates); `StationExplorer.tsx` persists `stationTimetableCache` (`30m` TTL) and `stationLiveBoardCache` (`5m` TTL) in `sessionStorage`; and `api.ts` caches `getDisruptionDates()` (`10m` TTL + in-flight dedupe). Verified `tsc -b && vite build` (`10.97s`, `index-BjKqCXKF.js` `493.70 kB` / `145.06 kB` gzip).
  - **Corridor Labels, Platform Guard & Origin-Reschedule Honesty (`07:45 PM–08:06 PM IST`):** `TrainCorridorNearView.tsx` guards platform-lane snapping with `pfMatchesStation` (preventing `MMZ`'s `PF 4` from leaking to `RVKH`), flips departed stops from `CURRENT LOCATION` → **`LAST PASSED`** and adds **`APPROACHING`** on the next stop when `corridorPos >= currentIdx + 0.65`, and generalizes the quiet-window empty message; `StationExplorer.tsx` labels unprobed `SCHEDULED` + `RESCHEDULED` stopping rows `(origin • check live)` and appends `• origin, check live` inside `(Sch ...)` on matching `PASSES THROUGH` rows. Verified `tsc -b && vite build` (`index-Dre_j9zC.js`, `StationExplorer-BHbKkgTK.js`).
  - **Onboard GPS Corridor Overlay & Smooth Sliding Window (`10:41 PM IST`):** `TrainDetails.tsx` passes `gpsOverride` (`segmentStartCode`, `segmentEndCode`, `segmentProgress`, `isAtStation`, `speedKmph`, `estimatedDelayMinutes`) to `TrainCorridorNearView.tsx`, which glides your arrow/pill/card at 60fps via `transform: translate(...)` (`650ms`, **`GPS Live`** top badge + cyan **`GPS`** card badge, `0` extra API calls), dynamically updates `Ahead`/`Behind`/`Crossing`/`Crossed`/`LAST PASSED`/`APPROACHING`, silently slides the `±5` window only when reaching `<= 1` stop from either edge (once per stop, no blank flash, zero idle polling timer), and keeps the last loaded tracks visible with a non-blocking banner if mobile signal drops. Verified `tsc -b && vite build` (`index-Tru3s5Yh.js`, `TrainDetails-DyWTRzgj.js`).
  - **Angled Multi-Branch Junction Spurs & Pinch-to-Zoom (`01:04 AM IST`, Dec 27, 2026):** `TrainCorridorNearView.tsx` renders fanned curved amber spurs per branch line (`[-44, +40]` for 2, `[-52, 0, +52]` for 3 per side) using dynamic SVG wings (`viewBox` expands **only** when branches exist so plain lines stay compact inside `390px`), clickable train pills on spurs, a scrollable **Junction Branches** chip bar displaying `→ <Merge>`/`← <Merge>`, branch label, real station, text-only cyan `mergeEtaNote`, delay, and `LIVE` badge, plus two-finger pinch-to-zoom and `−`/`100%`/`+` controls (`75%–200%`). Verified `tsc -b && vite build` (`index-jJkSm8lS.js`, `TrainDetails-BHcRaIs7.js`).
  - **Real Steel-Rail Junction Turnouts & Compact Branch Cards (`11:06 AM IST`, Dec 27, 2026):** Upgraded `TrainCorridorNearView.tsx` branch rendering from floating dashed yellow lines to parallel steel double rails + wooden cross-tie sleepers snapped directly to each junction's actual outer platform rail (`loopXs[0]` / `loopXs[last]`, zero gap), ending at a branch station node (`⊙`) with real side label and a compact clickable `foreignObject` info card (`→<Junction>`, train number/name, real station, delay, `LIVE` badge) on active branches; dynamic wings size automatically (`88px` structural, `138px` active cards, `0px` plain corridors). Verified `tsc -b && vite build` (`index-ChN0D8nk.js`, `TrainDetails-LuMNGqeV.js`).
- **Live Site Audit Fixes (Dec 25, 2026 Evening / Night):** Fitted mobile `Near / Crossings` cleanly inside `390px` (`min-w-[358px]`, responsive SVG `viewBox`, full right-side times without swipe), cleaned mobile `DURATION`/`HALTS`/`AVG`/`MAX` stat cards and dangling `•` in `TrainDetails.tsx`, compacted mobile `RailAiWidget.tsx` FAB (`p-2.5 right-2`), allowed long `StationExplorer.tsx` live-board origin/dest names to wrap cleanly (showing `(SKZR)`), switched Local & MEMU tab times to **12h `AM`/`PM`** with full `getStationDisplayName` names (`SIPT` → `Siddipet (SIPT)`) and Metro/Food durations to **`Xh Ym`**, added `Safe 0h 10m+ Halts` / `12h AM/PM` / `Escape` close in `FoodOnTrackModal.tsx`, added `8s` SSE→REST fallback + semantic delay pill colors in `TrainDetails.tsx`, removed fake `55 km/h` / `108 km` fallbacks in `TrainsBetweenStations.tsx` & `JourneyPlanner.tsx`, auto-closed opposite `Home.tsx` dropdowns, and hid `BottomNavDock.tsx` on `lg+` desktop (`Disruptions` label).

> ⚠️ The `cap` commands above are the standard Capacitor CLI workflow. Verify them against the [Capacitor docs](https://capacitorjs.com/docs) for version 8.

---

## ☁️ Deployment

| Part | Platform | Evidence |
|---|---|---|
| Frontend | Vercel | live URL + `vercel.json` |
| Backend | Render | URL in `.env.example` |
| Mobile | Android build via Capacitor | `capacitor.config.ts`, `android/` |

Set `VITE_API_BASE_URL` in the Vercel project's environment variables, then redeploy. Vite reads these at **build time**, so changing the value needs a new build.

---

## 🔒 Security & Notes

- Anything prefixed `VITE_` is **embedded in the public JavaScript bundle**. Never put API keys or secrets in it. The backend keeps RailRadar and Gemini keys server-side.
- The backend must allow this frontend's origin in its `FRONTEND_URL` CORS list (the Vercel URL, and `http://localhost:5173` for dev).
- With `androidScheme: 'https'`, the Android app may send requests from a different origin than the website. If the Android build gets CORS errors, check the origin it uses and add it to the backend's `FRONTEND_URL`. I have not tested this, so please verify.
- The repo's current `README.md` is the default Vite template text. Replace it with this file.

---

## 🗺 Roadmap & TODOs

- [ ] Fill the real **`src/` tree** (pages, components, services)
- [ ] Add a **routes table** (path → page) from React Router config
- [ ] Add **screenshots / GIFs** of the live app
- [ ] Add **real build stats** (`vite build` prints bundle sizes) and a Lighthouse report
- [ ] Add a **CI badge** after setting up GitHub Actions
- [ ] Add a `LICENSE` file

---

<div align="center">

<img src="https://capsule-render.vercel.app/api?type=waving&color=gradient&customColorList=12,20,24&height=100&section=footer" width="100%" alt="footer"/>

Made with ☕ and 🚆 by **[ashrithBalaji456](https://github.com/ashrithBalaji456)**

⭐ Star the repo if it helped you.

</div>
