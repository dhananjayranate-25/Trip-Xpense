<div align="center">

<!-- Animated Waving Header -->
<img src="https://capsule-render.vercel.app/api?type=waving&color=0:0B1636,45:1E40AF,100:0D9488&height=230&section=header&text=Trip%20Xpense&fontSize=58&fontColor=ffffff&animation=twinkling&fontAlignY=36&desc=Plan%20Together.%20Spend%20Smarter.%20Settle%20Easier.&descAlignY=59&descSize=19" width="100%" alt="Trip Xpense Animated Banner" />

<!-- Animated Typing Headline -->
<a href="https://github.com/dhananjayranate-25/Trip-Xpense">
  <img src="https://readme-typing-svg.demolab.com?font=Plus+Jakarta+Sans&weight=800&size=21&duration=2600&pause=900&color=14B8A6&center=true&vCenter=true&width=760&lines=%E2%9C%A8+Offline-First+Travel+Expense+%26+Group+Fund+PWA;%F0%9F%92%B0+Integer-Paise+Precision+%E2%80%A2+Zero+Rounding+Errors;%F0%9F%A4%9D+Smart+Settlements+%2B+Common+Fund+Adjustment;%F0%9F%93%84+Marathi+%2F+Devanagari-Ready+PDF+Statements;%F0%9F%9A%80+Animated+Aurora+UI+%E2%80%A2+Created+by+Dhananjay+Ranate" alt="Animated Typing Tagline" />
</a>

<br /><br />

<!-- Animated / Crisp Badges -->
![React](https://img.shields.io/badge/React-18.3-0B1636?style=for-the-badge&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-1E40AF?style=for-the-badge&logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-6.4-0D9488?style=for-the-badge&logo=vite&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-Offline_Ready-14B8A6?style=for-the-badge&logo=pwa&logoColor=white)
![IndexedDB](https://img.shields.io/badge/Database-IndexedDB-10B981?style=for-the-badge&logo=databricks&logoColor=white)
![Creator](https://img.shields.io/badge/Creator-Dhananjay_Ranate-0B1636?style=for-the-badge&logo=github&logoColor=14B8A6)

<br />

<!-- Quick Navigation Links -->
<p>
  <a href="#-overview">Overview</a> •
  <a href="#-how-trip-xpense-works">Workflow</a> •
  <a href="#-key-features">Features</a> •
  <a href="#-screen-by-screen-guide">Screens</a> •
  <a href="#-real-world-settlement-example">Example</a> •
  <a href="#-tech-stack--how-it-works">Tech Stack</a> •
  <a href="#-project-architecture">Architecture</a> •
  <a href="#-quick-start">Setup</a> •
  <a href="#-optional-cloud-sync-env">Cloud Sync</a> •
  <a href="#-faq--troubleshooting">FAQ</a> •
  <a href="#-contributing-license--contact">Contact</a>
</p>

<!-- Animated Divider -->
<img src="https://raw.githubusercontent.com/andreasbm/readme/master/assets/lines/aqua.png" width="100%" alt="divider" />

</div>

## ✨ Overview

<img src="https://readme-typing-svg.demolab.com?font=Plus+Jakarta+Sans&weight=700&size=15&duration=3200&pause=1400&color=0D9488&vCenter=true&width=720&lines=Your+all-in-one+group+travel+finance+companion+%E2%80%94+works+100%25+offline!;Track+every+rupee+in+Cash+%26+Online+without+spreadsheets+or+confusion." alt="Overview animated subtitle" />

**Trip Xpense** is a production-grade, **offline-first Progressive Web Application (PWA)** designed and developed by **Dhananjay Ranate**. It helps friends, families, and travel groups **pool shared funds**, **track every Cash & Online expense**, **split bills fairly**, **calculate fuel averages**, **settle dues cleanly**, and **export sharp PDF reports** (with full **Marathi / Devanagari** rendering).

### 🎯 Problem → Solution

| Common Trip Problem | How Trip Xpense Solves It |
| :--- | :--- |
| Confusing Cash vs Online balances | Separate ledgers for **Common Group Cash** & **Online**, plus **Cash ↔ Online** transfers and auto-reconciliation |
| Rounding mismatches (₹0.33 / ₹1 lost) | **Integer-paise arithmetic** (`100 paise = ₹1`) with deterministic remainder distribution |
| No internet in hills, trains, or highways | **13 IndexedDB object stores** + Workbox Service Worker — works **100% offline** |
| ₹0 share members cluttering expense splits | Automatic **non-zero filtering** — only members with share > ₹0 are saved, counted, and displayed |
| Confusion about leftover Common Fund | **Optimized Settlements** automatically show **`Common Fund → Member`** payouts |
| Garbled Marathi names in exported PDFs | High-DPI **Unicode canvas renderer (305 DPI)** inside `jsPDF` keeps Devanagari crystal clear |

<div align="center">
  <img src="https://raw.githubusercontent.com/andreasbm/readme/master/assets/lines/aqua.png" width="100%" alt="divider" />
</div>

## 🔄 How Trip Xpense Works

```mermaid
flowchart LR
    A["1. Create Trip<br/>(Admin Unlock)"] --> B["2. Add Members<br/>& Pool Fund<br/>(Cash / Online)"]
    B --> C["3. Record Expenses<br/>(Date-Grouped &<br/>Non-Zero Splits)"]
    C --> D["4. Plan Budget<br/>& Fuel Avg<br/>(Open to All)"]
    D --> E["5. Smart Settlements<br/>(Member → Member +<br/>Common Fund → Member)"]
    E --> F["6. Export PDF /<br/>Share on WhatsApp<br/>(Marathi Ready)"]
    F --> G["7. Archive Trip<br/>(Admin Settings)"]
```

<div align="center">
  <img src="https://raw.githubusercontent.com/andreasbm/readme/master/assets/lines/aqua.png" width="100%" alt="divider" />
</div>

## 🚀 Key Features

<img src="https://readme-typing-svg.demolab.com?font=Plus+Jakarta+Sans&weight=700&size=15&duration=2600&pause=1100&color=1E40AF&vCenter=true&width=720&lines=Built+with+modern+animations%2C+exact+math%2C+and+offline+reliability.;Every+feature+crafted+for+mobile+%26+desktop+screens." alt="Features animated line" />

<table>
  <tr>
    <td width="50%">
      <h4>🎨 Animated Aurora UI</h4>
      <ul>
        <li>Live drifting <b>Aurora gradient orbs</b> & flowing header/hero gradients</li>
        <li><b>Plus Jakarta Sans</b> typography with crisp <code>tabular-nums</code></li>
        <li>Smooth page transitions, gloss hover sweeps, pulsing status dots & floating FAB</li>
        <li>Full <b>Light & Dark</b> themes with safe-area mobile layout</li>
      </ul>
    </td>
    <td width="50%">
      <h4>📱 Offline-First PWA</h4>
      <ul>
        <li>Installable on Android Chrome via Workbox Service Worker</li>
        <li><b>13 IndexedDB object stores</b> (<code>trip_xpense_db</code>)</li>
        <li>Zero internet needed during travel</li>
        <li>Full <b>JSON Backup Export & Import</b></li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <h4>📅 Date-Grouped Expenses</h4>
      <ul>
        <li>Grouped automatically by <b><code>DD/MM/YYYY</code></b> (newest first)</li>
        <li>Each date header displays that day's <b>Total</b> spend</li>
        <li>Supports <b>Equal, Selected, Custom, Percentage & Weight</b> splits</li>
        <li><b>₹0 share members</b> are excluded from DB, split count & names list</li>
      </ul>
    </td>
    <td width="50%">
      <h4>🤝 Smart Settlements + Fund Adjustment</h4>
      <ul>
        <li>Minimum-cash-flow <b><code>Member → Member</code></b> suggestions</li>
        <li>Leftover <b><code>Common Fund → Member</code></b> payouts shown automatically</li>
        <li>One-tap <b>Share on WhatsApp</b> includes full settlement breakdown</li>
        <li>Supports full & partial settlement recording</li>
      </ul>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <h4>🧮 Open Budget Planner & Fuel Calculator</h4>
      <ul>
        <li>Fully open to <b>both Admin & Members</b> (even View-Only mode)</li>
        <li>Tentative trip cost estimator, per-head impact, stay & food calculator</li>
        <li>Built-in <b>Mileage / Average Calculator</b> (<code>km/L</code>, <code>₹/L</code>, Distance → Fuel & Cost)</li>
        <li>One-tap <b><code>+ Add Petrol to Plan</code></b></li>
      </ul>
    </td>
    <td width="50%">
      <h4>🔒 Admin Controls & Marathi PDFs</h4>
      <ul>
        <li>Admin Login with <b>Show / Hide Password</b> (<code>Eye</code> / <code>EyeOff</code>) toggle</li>
        <li>Admin-only <b>Archived Trips</b> manager inside <b>Settings</b></li>
        <li>Read-Only shareable link for members</li>
        <li><b>305 DPI Devanagari PDF</b> export with <b>Created by Dhananjay Ranate</b> footer</li>
      </ul>
    </td>
  </tr>
</table>

<div align="center">
  <img src="https://raw.githubusercontent.com/andreasbm/readme/master/assets/lines/aqua.png" width="100%" alt="divider" />
</div>

## 📱 Screen-by-Screen Guide

| Screen | What You Can Do |
| :--- | :--- |
| **🏠 Home Page (`TripsHomeView`)** | Segmented **`Trips / Planner / Notes`** navigation, combined **Total Fund / Total Spent / Balance** strip, status-accented Trip Cards with animated **Fund Usage Progress Bars**, and **Admin Settings** |
| **📊 Overview Tab** | Hero remaining fund card, Cash vs Online split, reconciliation status (`Ledger Reconciled` / `Discrepancy`), and quick actions |
| **💸 Expenses Tab** | Date-grouped (`DD/MM/YYYY`) expense cards with day totals, category filters, receipt viewer, non-zero split info (`i`), edit & delete |
| **🏦 Funds Tab** | Trip members list with exact `Contributed`, `Share`, `To Pay` / `Receive`, plus Contributions & Cash ↔ Online transfers |
| **🤝 Settlements Tab** | Net balance overview, **Optimized Settlement Suggestions** (including `Common Fund → Member`), multi-payer split adjuster, and WhatsApp share |
| **📈 Analytics Tab** | Daily spend breakdown, Cash vs Online summary, and SVG category donut chart |
| **🧮 Budget Planner Tab** | Tentative expenses, per-person forecast, stay/food calculator, and **Mileage / Average Calculator** (open to **all** members) |
| **📝 Notepad Tab** | Shared checklist for packing, tickets, reminders, and quick trip notes |
| **👤 Member Dashboard** | Individual statement with **Personal Payment Report (A)**, **Expense Share Report (B)**, and contribution history |

<div align="center">
  <img src="https://raw.githubusercontent.com/andreasbm/readme/master/assets/lines/aqua.png" width="100%" alt="divider" />
</div>

## 💰 Real-World Settlement Example

Suppose a 4-member trip finishes with **`₹135.00`** left in the **Remaining Group Fund**:

| Member | Contributed | Expense Share | Balance |
| :--- | :---: | :---: | :---: |
| **Dhanu** | ₹4,500 | ₹4,913.44 | 🔴 **To Pay ₹413.44** |
| **Sarthak** | ₹4,000 | ₹4,449.75 | 🔴 **To Pay ₹449.75** |
| **Aditya** | ₹6,100 | ₹5,607.40 | 🟢 **Receive ₹492.60** |
| **Dhiraj** | ₹5,895 | ₹5,389.41 | 🟢 **Receive ₹505.59** |

- **Total To Pay:** `₹413.44 + ₹449.75 = ₹863.19`
- **+ Remaining Group Fund:** `₹135.00`
- **= Total To Receive:** `₹998.19` (`₹492.60 + ₹505.59`)

**Optimized Settlements generated automatically by Trip Xpense:**
1. `Sarthak → Dhiraj`: **₹449.75**
2. `Dhanu → Dhiraj`: **₹55.84** *(Dhiraj settled = ₹0)*
3. `Dhanu → Aditya`: **₹357.60** *(Dhanu settled = ₹0)*
4. `Common Fund → Aditya`: **₹135.00** *(Aditya & Group Fund settled = **₹0.00**!)*

<div align="center">
  <img src="https://raw.githubusercontent.com/andreasbm/readme/master/assets/lines/aqua.png" width="100%" alt="divider" />
</div>

## 🧰 Tech Stack & How It Works

<img src="https://readme-typing-svg.demolab.com?font=Plus+Jakarta+Sans&weight=700&size=15&duration=2600&pause=1100&color=0D9488&vCenter=true&width=720&lines=Every+library+chosen+for+speed%2C+exact+math%2C+and+offline+reliability." alt="Tech stack animated line" />

| Technology | Version | Purpose & How It Works |
| :--- | :---: | :--- |
| **React** | `18.3` | Builds the modular UI across Home, Trip Dashboard, Member Statements, Budget Planner, and Notepad |
| **TypeScript** | `5.7` | Enforces strict typing for trips, members, expenses, integer-paise splits, and sync payloads |
| **Vite** | `6.0` | Ultra-fast local dev server and optimized production bundling |
| **vite-plugin-pwa (Workbox)** | `0.21` | Generates Service Worker (`sw.js`) and Web App Manifest so the app installs on mobile and loads offline |
| **IndexedDB (`idb`)** | `8.0` | Stores all 13 object stores locally in the browser (`trip_xpense_db`) so every action works offline |
| **jsPDF + jspdf-autotable** | `2.5` / `3.8` | Generates Complete Trip, Member, and Budget Plan PDFs with a **305 DPI HTML5 Canvas Unicode renderer** for crisp **Marathi / Devanagari** text |
| **lucide-react** | `0.469` | Lightweight vector icons across navigation, cards, modals, and actions |
| **uuid** | `11.0` | Generates collision-free offline IDs for trips, expenses, contributions, and sync queue entries |
| **Firebase** *(optional)* | `11.1` | Optional Auth, Firestore, and Storage cloud sync via the idempotent `sync_queue` outbox |
| **Supabase** *(optional)* | `2.120` | Optional Postgres/cloud sync backend (`supabase/schema.sql`) |
| **Vitest + fake-indexeddb** | `2.1` / `6.0` | Automated unit and IndexedDB persistence tests covering splits, balances, and reconciliation |

### ⚙️ How Data Flows Inside the App

1. **User Action (UI):** You add a contribution, expense, split, or note in a React view.
2. **Exact Math (`domain/`):** Amounts are parsed to **integer paise** (`₹100.50 → 10050`). `splitCalculator.ts` distributes remainders deterministically and filters out **₹0** shares.
3. **Local Persistence (`data/` + `db/`):** `tripRepository.ts` writes changes atomically into **IndexedDB** along with an `audit_logs` entry and a `sync_queue` record.
4. **Live Reconciliation (`financialEngine.ts`):** Recomputes **Group Fund Cash**, **Online**, **Remaining Fund**, **Member Net Balances**, and minimum-cash-flow **`Settlement Suggestions`** (including leftover **`Common Fund → Member`** payouts).
5. **Exports & Optional Sync (`services/`):** PDF statements are generated entirely client-side with `jsPDF` (+ Devanagari canvas rendering). If Firebase/Supabase keys are configured and the device is online, pending `sync_queue` items sync automatically in the background.

<div align="center">
  <img src="https://raw.githubusercontent.com/andreasbm/readme/master/assets/lines/aqua.png" width="100%" alt="divider" />
</div>

## 🏗️ Project Architecture

```text
Trip-Xpense/
├── index.html                        # Meta tags, author credit, Plus Jakarta Sans font
├── public/icons/                     # 192x192, 512x512 PNG & SVG adaptive app icons
├── src/
│   ├── App.tsx                       # Root shell, animated Aurora backdrop, theme & routing
│   ├── styles/app.css                # Full animated design system, glass UI, dark/light themes
│   ├── components/
│   │   ├── AuthView.tsx              # Sign-In / Sign-Up + Offline Local Mode
│   │   ├── TripsHomeView.tsx         # Home (Trips, Planner, Notes), Admin Login & Archived Trips
│   │   ├── TripDashboardView.tsx     # 7-tab workspace (Overview → Notepad)
│   │   ├── BudgetPlannerView.tsx     # Tentative planner + Mileage / Average Calculator
│   │   ├── MemberDashboardView.tsx   # Individual member statement (Reports A & B)
│   │   ├── NotepadPanel.tsx          # Checklist / notes component
│   │   └── Charts.tsx                # Responsive SVG category donut chart
│   ├── data/tripRepository.ts        # Transactional IndexedDB repository + audit logs + sync queue
│   ├── db/indexedDb.ts               # 13 IndexedDB object stores & indexes
│   ├── domain/
│   │   ├── splitCalculator.ts        # Deterministic integer-paise split algorithms
│   │   └── financialEngine.ts        # Ledger reconciliation & minimum-cash-flow optimizer
│   ├── services/
│   │   ├── pdfReports.ts             # jsPDF generator with 305 DPI Marathi/Devanagari rendering
│   │   ├── firebaseSync.ts           # Optional Firebase Auth/Firestore/Storage sync
│   │   └── supabaseSync.ts           # Optional Supabase sync helper
│   ├── utils/                        # Currency (paise) & navigation history helpers
│   └── __tests__/                    # Vitest financial & IndexedDB persistence test suite
├── firebase/                         # Firestore & Storage security rules
├── supabase/                         # Supabase SQL schema
├── render.yaml                       # One-click Render Static Site Blueprint
└── vite.config.ts                    # Vite + Workbox PWA configuration
```

<div align="center">
  <img src="https://raw.githubusercontent.com/andreasbm/readme/master/assets/lines/aqua.png" width="100%" alt="divider" />
</div>

## ⚡ Quick Start

```bash
# 1. Clone the repository
git clone https://github.com/dhananjayranate-25/Trip-Xpense.git
cd Trip-Xpense

# 2. Install dependencies
npm install

# 3. Run unit & IndexedDB persistence tests
npm test

# 4. Start local dev server (--host enables mobile testing on same Wi-Fi)
npm run dev -- --host

# 5. Build & preview production PWA bundle
npm run build
npm run preview
```

<div align="center">
  <img src="https://raw.githubusercontent.com/andreasbm/readme/master/assets/lines/aqua.png" width="100%" alt="divider" />
</div>

## ☁️ Optional Cloud Sync (`.env`)

<details>
<summary><b>Click to expand Firebase &amp; Supabase setup guide (optional — Offline Local Mode works without this)</b></summary>

<br />

By default, **Trip Xpense runs immediately in Offline Local Mode** using **IndexedDB** — no `.env` file or API keys are required!

If you want optional cloud backup/sync across devices, create a `.env` file in the project root with **either** Firebase or Supabase keys:

```env
# Optional: Firebase Cloud Sync
VITE_FIREBASE_API_KEY=your_api_key
VITE_FIREBASE_AUTH_DOMAIN=your_project.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=your_project_id
VITE_FIREBASE_STORAGE_BUCKET=your_project.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=your_sender_id
VITE_FIREBASE_APP_ID=your_app_id

# Optional: Supabase Cloud Sync
VITE_SUPABASE_URL=https://your-project.supabase.co
VITE_SUPABASE_ANON_KEY=your_anon_key
VITE_SUPABASE_PUBLISHABLE_KEY=your_publishable_key
```

- **Firebase security rules:** Included in `firebase/firestore.rules` and `firebase/storage.rules`.
- **Supabase database schema:** Included in `supabase/schema.sql`.
- **Render deployment blueprint:** Included in `render.yaml`.
- **Never commit your `.env` file** — it is kept local and ignored by Git.

</details>

<div align="center">
  <img src="https://raw.githubusercontent.com/andreasbm/readme/master/assets/lines/aqua.png" width="100%" alt="divider" />
</div>

## 🔐 Admin, Privacy & Backup

<details>
<summary><b>Click to expand Admin & Backup Guide</b></summary>

<br />

- **Admin Lock:** Tap the **Lock icon (`🔒`)** in the top bar and enter your Admin ID & Password (use the **Eye icon** to show/hide password).
- **Change Credentials:** Logged-in Admins can update Admin ID & Password anytime from **`Settings` (⚙️)**.
- **Archived Trips Management:** Clicking **`Archive`** on a trip card hides it from the Home page completely. Only logged-in **Admins** can view, **`Unarchive`** (restore to Home), or permanently delete archived trips from **`Settings` → `Archived Trips`**.
- **Read-Only Member View:** Share a trip link with `?mode=view` so members can inspect balances, view reports, and use **Budget Planner / Mileage Calculator** without accidentally modifying actual expenses.
- **Full JSON Backup:** Export or restore all trips, members, contributions, expenses, splits, and notes anytime via **`Settings` → `Export / Import JSON Backup`**.

</details>

## ❓ FAQ & Troubleshooting

<details>
<summary><b>Click to expand common questions & fixes</b></summary>

<br />

1. **Updated design or changes are not visible?**  
   Because Trip Xpense is an offline-first PWA, Workbox caches older assets. Do a hard refresh (**`Ctrl + Shift + R`**) or clear site cache in your browser.
2. **What does the `Discrepancy` badge mean?**  
   When manual **`Cash + Online`** balance does not equal **`Total Contributions − Common Fund Expenses`**, the app warns you with **`Discrepancy`**. Correct the manual Cash/Online values or add any missing entry to show **`Ledger Reconciled`**.
3. **Why is Marathi text sharp in exported PDFs but not text-selectable?**  
   `jsPDF`'s built-in fonts lack Devanagari OpenType shaping (ligatures/matras). Trip Xpense renders Marathi cells at **305 DPI** using the browser's native shaping engine so every word looks accurate without garbling. English/ASCII text remains selectable vector text.
4. **How do I calculate petrol/fuel cost without maps?**  
   Open **`Budget Planner`** (Home or inside any trip) → scroll to **`Mileage / Average Calculator`** → enter `Mileage (km/L)`, `Petrol Price (₹/L)`, and `Total Distance (km)`.

</details>

<div align="center">
  <img src="https://raw.githubusercontent.com/andreasbm/readme/master/assets/lines/aqua.png" width="100%" alt="divider" />
</div>

## 🤝 Contributing, License & Contact

- **Contributions:** Suggestions, bug reports, and pull requests are welcome!
  1. Fork the repository
  2. Create a feature branch (`git checkout -b feature/your-feature`)
  3. Commit your changes (`git commit -m "Add your feature"`)
  4. Push and open a Pull Request
- **License:** This project is intended for personal and educational use. Feel free to add a `LICENSE` file (e.g., **MIT License**) in the root directory if distributing publicly.
- **Creator & Maintainer:** **Dhananjay Ranate**  
  - GitHub: [@dhananjayranate-25](https://github.com/dhananjayranate-25)  
  - Repository: [Trip-Xpense](https://github.com/dhananjayranate-25/Trip-Xpense)

<br />

<div align="center">

<!-- Animated Typing Appreciation Line -->
<img src="https://readme-typing-svg.demolab.com?font=Plus+Jakarta+Sans&weight=700&size=15&duration=3000&pause=1200&color=14B8A6&center=true&vCenter=true&width=520&lines=%E2%AD%90+Star+this+repo+if+you+like+Trip+Xpense!;Made+with+%E2%9D%A4%EF%B8%8F+by+Dhananjay+Ranate" alt="Footer typing animation" />

<!-- Animated Waving Footer -->
<img src="https://capsule-render.vercel.app/api?type=waving&color=0:0D9488,50:1E40AF,100:0B1636&height=115&section=footer&animation=twinkling&text=Created%20by%20Dhananjay%20Ranate&fontSize=16&fontColor=ffffff&fontAlignY=72" width="100%" alt="Animated Footer" />

</div>
