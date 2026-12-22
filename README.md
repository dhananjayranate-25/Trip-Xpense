<div align="center">

<!-- Animated Wave Header -->
<img src="https://capsule-render.vercel.app/api?type=waving&color=0:0D1B3E,50:1E40AF,100:0D9488&height=210&section=header&text=Trip%20Xpense&fontSize=52&fontColor=ffffff&animation=fadeIn&fontAlignY=38&desc=Plan%20Together.%20Spend%20Smarter.%20Settle%20Easier.&descAlignY=60&descSize=18" width="100%" alt="Trip Xpense Banner" />

<!-- Animated Typing Tagline -->
<a href="https://github.com/dhananjayranate-25/Trip-Xpense">
  <img src="https://readme-typing-svg.demolab.com?font=Plus+Jakarta+Sans&weight=700&size=20&duration=2800&pause=1000&color=14B8A6&center=true&vCenter=true&width=680&lines=Offline-First+Travel+Expense+%26+Group+Fund+PWA;Integer-Paise+Precision+%E2%80%A2+Zero+Rounding+Errors;Cash+%26+Online+Ledger+%E2%80%A2+Marathi-Ready+PDF+Reports;Animated+Responsive+UI+%E2%80%A2+Created+by+Dhananjay+Ranate" alt="Typing SVG" />
</a>

<br />

<!-- Badges -->
![React](https://img.shields.io/badge/React-18.3-0D1B3E?style=for-the-badge&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-1E40AF?style=for-the-badge&logo=typescript&logoColor=white)
![Vite PWA](https://img.shields.io/badge/Vite_PWA-Workbox-0D9488?style=for-the-badge&logo=vite&logoColor=white)
![IndexedDB](https://img.shields.io/badge/Offline-IndexedDB-16A34A?style=for-the-badge&logo=databricks&logoColor=white)
![Author](https://img.shields.io/badge/Created_By-Dhananjay_Ranate-0D9488?style=for-the-badge)

</div>

---

## ✨ Overview

**Trip Xpense** is a modern, **offline-first Progressive Web Application (PWA)** created by **Dhananjay Ranate** using **React, TypeScript, Vite, and IndexedDB**. It is built for friends, families, and travel groups to pool shared money, track every Cash & Online expense, split bills fairly, calculate trip fuel averages, settle balances cleanly, and export professional PDF statements (with full **Marathi / Devanagari** support).

> **Why Trip Xpense?**
> Unlike simple bill splitters, Trip Xpense manages **Common Group Cash**, **Common Group Online Balances**, **Individual Member Contributions**, **Personal Out-of-Pocket Payments**, **Remaining Group Fund Adjustments**, and **Minimum-Cash-Flow Settlements** using exact **integer-paise** arithmetic (`100 paise = ₹1`) with zero floating-point drift.

---

## 🚀 Key Features

| Module | What It Does |
| :--- | :--- |
| **🎨 Animated Responsive UI** | Modern `Plus Jakarta Sans` typography, live drifting **Aurora gradient background**, flowing header/hero gradients, pulsing status dots, smooth page transitions, gloss hover sweeps, floating FAB, and **Light / Dark** themes |
| **📱 Installable Offline PWA** | Workbox Service Worker (`sw.js`), Web App Manifest (`standalone`), Android Chrome **Install App** prompt, and safe-area mobile layout |
| **💾 Offline-First Storage** | 13 normalized **IndexedDB** object stores (`trip_xpense_db`) — works 100% offline with full JSON Backup Export & Import |
| **🏠 Clean Home Dashboard** | Segmented navigation (`Trips`, `Planner`, `Notes`), combined **Total Fund / Total Spent / Balance** overview strip, and status-accented Trip Cards with animated **Fund Usage Progress Bars** |
| **📅 Date-Grouped Expenses** | Expenses are automatically grouped under **`DD/MM/YYYY`** date headers (newest first) with each day's **Total** spend shown right on the header |
| **✂️ Smart Non-Zero Splitting** | Supports **Equal Split**, **Selected Members**, **Custom Split**, **Percentage**, and **Unequal Weight**. Members with **₹0** share are automatically excluded from saved splits, split counts (`₹102 / 3`), and the `Included` member list |
| **💳 Cash & Online Ledger** | Tracks **Common Group Cash** and **Common Group Online** separately, supports **Cash ↔ Online** transfers, and checks reconciliation (`Ledger Reconciled` vs `Discrepancy`) |
| **🤝 Settlement Optimizer + Common Fund Adjustment** | Automatically computes minimum-cash-flow **`Member → Member`** transfers AND displays leftover **`Common Fund → Member`** payouts inside **Optimized Settlement Suggestions** and **WhatsApp Share** |
| **🧮 Open Budget Planner & Fuel Calculator** | Fully accessible to **both Admin & Members** (even in View-Only mode). Includes tentative expense planning, per-person cost estimator, stay/food calculator, and a built-in **Mileage / Average Calculator** (`km/L`, `₹/L`, `Distance` → Fuel & Cost + `+ Add Petrol to Plan`) |
| **📝 Shared Trip & Home Notepad** | Keep checklists, packing reminders, or quick trip notes with completion tracking |
| **🔒 Admin Controls & Archived Trips** | **Admin Login / Logout** with **Show / Hide Password** (`Eye` / `EyeOff`) toggle, ability to update Admin ID & Password, and **Admin-only Archived Trips** management inside **Settings** (archived trips stay hidden from the Home page until Admin unarchives them) |
| **👤 Member Dashboards** | Dedicated statement view for each member with **Personal Payment Report (A)**, **Expense Share Report (B)**, contribution history, and exact `To Pay` / `Receive` balances |
| **📄 Marathi-Ready PDF Reports** | Professional **Complete Trip PDF**, **Member PDF**, and **Budget Plan PDF** (Download & Share). Renders **Marathi / Devanagari** text clearly via a high-DPI Unicode canvas renderer, with `Created by Dhananjay Ranate` in every footer |
| **☁️ Optional Cloud Sync** | Modular Firebase Auth, Firestore, and Storage integration with an idempotent `sync_queue` outbox (plus optional Supabase config) |

---

## 📖 How It Works (Step-by-Step)

1. **Create a Trip (Admin):**
   - Unlock **Admin** using the Lock icon (`🔒`) in the top bar.
   - Tap **`+ New Trip`** to add trip name, destination, dates, currency, and status.
2. **Add Members & Pool Contributions:**
   - Open the trip → go to the **`Funds`** tab.
   - Add all trip members and record each member's **Cash** or **Online** contribution to the Common Fund.
3. **Record Expenses:**
   - Go to the **`Expenses`** tab → tap **`+ Add Expense`**.
   - Choose paid source (**Common Fund** or **Personal Member**), method (**Cash** / **Online**), and split type (**Equal**, **Selected**, **Custom**, **Percentage**, **Weight**).
   - Expenses automatically organize under **`DD/MM/YYYY`** date headers. Any member with **`₹0`** share is excluded from the split count and name list.
4. **Plan Budget & Fuel Average (Admin & Members):**
   - Open **`Budget Planner`** (available on both the Home page and inside each Trip).
   - Anyone can add/edit planned items and calculate fuel cost using the **Mileage / Average Calculator** (`Mileage km/L`, `Petrol Price ₹/L`, `Total Distance km`).
5. **Settle Up & Share:**
   - Open the **`Settlements`** tab to see each member's net balance (`Receive` / `Pay`).
   - Expand **`Optimized Settlement Suggestions`** to see exact **`Member → Member`** transfers and any leftover **`Common Fund → Member`** payouts so everyone and the Group Fund hit **`₹0`**.
   - Tap **`Share on WhatsApp`** or export a **PDF Report** to share with your group.
6. **Archive Completed Trips (Admin Only):**
   - Tap **`Archive`** on a trip card to hide it from the Home page.
   - To view, restore (**`Unarchive`**), or permanently delete archived trips, log in as **Admin** and open **`Settings` (⚙️) → `Archived Trips`**.

---

## 🏗️ Project Architecture

```text
Trip-Xpense/
├── index.html                        # App metadata, author credit, Plus Jakarta Sans font
├── public/icons/                     # 192x192, 512x512 PNG & SVG adaptive app icons
├── src/
│   ├── App.tsx                       # Root shell, animated Aurora backdrop, theme & routing state
│   ├── styles/app.css                # Complete design system, Aurora animations, dark/light themes
│   ├── components/
│   │   ├── AuthView.tsx              # Sign-In / Sign-Up + Offline Local Mode
│   │   ├── TripsHomeView.tsx         # Segmented Home (Trips, Planner, Notes), Admin & Archived Trips modal
│   │   ├── TripDashboardView.tsx     # 7-tab trip workspace (Overview, Expenses, Funds, Settlements, Analytics, Budget Planner, Notepad)
│   │   ├── BudgetPlannerView.tsx     # Tentative planner + Mileage / Average Calculator
│   │   ├── MemberDashboardView.tsx   # Individual member statement (Reports A & B)
│   │   ├── NotepadPanel.tsx          # Home & Trip checklist / notes panel
│   │   └── Charts.tsx                # Responsive SVG category donut chart
│   ├── data/tripRepository.ts        # Transactional IndexedDB repository + audit logs + sync queue
│   ├── db/indexedDb.ts               # 13 IndexedDB object stores & indexes
│   ├── domain/
│   │   ├── splitCalculator.ts        # Deterministic integer-paise split algorithms
│   │   └── financialEngine.ts        # Reconciliation, member summaries & minimum-cash-flow settlements
│   ├── services/
│   │   ├── pdfReports.ts             # jsPDF generator with high-DPI Marathi/Devanagari Unicode rendering
│   │   ├── firebaseSync.ts           # Optional Firebase Auth/Firestore/Storage sync
│   │   └── supabaseSync.ts           # Optional Supabase sync helper
│   ├── utils/                        # Currency formatting (paise) & navigation history helpers
│   └── __tests__/                    # Vitest financial, IndexedDB & helper test suite
├── firebase/                         # Firestore & Storage security rules
├── supabase/                         # Supabase SQL schema
├── render.yaml                       # One-click Render Static Site Blueprint
└── vite.config.ts                    # Vite + Workbox PWA configuration
```

---

## 🛠️ Local Development & Testing

```bash
# 1. Install dependencies
npm install

# 2. Run unit & IndexedDB persistence tests
npm test

# 3. Start local dev server (use --host for mobile preview on same Wi-Fi)
npm run dev -- --host

# 4. Build production PWA bundle
npm run build
npm run preview
```

---

## ❓ Troubleshooting & FAQ

- **Changes are not showing after update?**  
  This app uses a **PWA Service Worker** that caches assets for offline use. Press **`Ctrl + Shift + R`** (hard refresh) or clear site cache in your browser to load the latest version.
- **What does the `Discrepancy` badge mean?**  
  It appears when your manually entered **`Cash + Online`** balance does not match **`Total Group Contributions − Common Fund Expenses`**. Update the manual Cash/Online amounts or record any missing transaction to restore **`Ledger Reconciled`**.
- **How is a leftover `Remaining Group Fund` (e.g., ₹135) settled?**  
  The **`Settlements`** tab automatically computes leftover **`Common Fund → Member`** payouts inside **`Optimized Settlement Suggestions`** (and includes them in **Share on WhatsApp**) so every member and the Group Fund balance to **`₹0`**.
- **Why is Marathi text in exported PDFs sharp to view but not text-selectable?**  
  `jsPDF`'s built-in fonts do not support Devanagari OpenType shaping (ligatures/matras). Trip Xpense renders Marathi cells at **305 DPI** using the browser's native shaping engine so names appear accurately without garbling. English/ASCII text remains selectable vector text.

---

<div align="center">
  <img src="https://capsule-render.vercel.app/api?type=waving&color=0:0D9488,50:1E40AF,100:0D1B3E&height=100&section=footer" width="100%" />
  <sub>Designed &amp; Created by <b>Dhananjay Ranate</b> • <b>Trip Xpense</b></sub>
</div>
