<div align="center">

<!-- Animated Wave Header -->
<img src="https://capsule-render.vercel.app/api?type=waving&color=0:0D1B3E,50:1E40AF,100:0D9488&height=210&section=header&text=Trip%20Xpense&fontSize=52&fontColor=ffffff&animation=fadeIn&fontAlignY=38&desc=Plan%20Together.%20Spend%20Smarter.%20Settle%20Easier.&descAlignY=60&descSize=18" width="100%" alt="Trip Xpense Banner" />

<!-- Animated Typing Tagline -->
<a href="https://github.com/dhananjayranate-25/Trip-Xpense">
  <img src="https://readme-typing-svg.demolab.com?font=Inter&weight=700&size=20&duration=2800&pause=1000&color=14B8A6&center=true&vCenter=true&width=640&lines=Offline-First+Travel+Expense+%26+Group+Fund+PWA;Integer-Paise+Precision+%E2%80%A2+Zero+Rounding+Errors;Cash+%26+Online+Ledger+%E2%80%A2+Instant+PDF+Reports;Installable+on+Android+Chrome+via+HTTPS" alt="Typing SVG" />
</a>

<br />

<!-- Badges -->
![React](https://img.shields.io/badge/React-18.3-0D1B3E?style=for-the-badge&logo=react&logoColor=61DAFB)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-1E40AF?style=for-the-badge&logo=typescript&logoColor=white)
![Vite PWA](https://img.shields.io/badge/Vite_PWA-Workbox-0D9488?style=for-the-badge&logo=vite&logoColor=white)
![IndexedDB](https://img.shields.io/badge/Offline-IndexedDB-16A34A?style=for-the-badge&logo=databricks&logoColor=white)
![Vitest](https://img.shields.io/badge/Tests-7%2F7_Passing-16A34A?style=for-the-badge&logo=vitest&logoColor=white)

</div>

---

## ✨ Overview

**Trip Xpense** is a production-grade, **offline-first Progressive Web Application (PWA)** built with **React, TypeScript, Vite, and IndexedDB** for friends, families, and travel groups to manage shared trip funds, cash & online balances, smart expense splitting, settlements, and PDF statements.

> **Why Trip Xpense?**
> Unlike simple bill splitters, Trip Xpense tracks **Common Group Cash**, **Common Group Online Balances**, **Individual Member Contributions**, **Personal Out-of-Pocket Payments**, and **Minimum-Cash-Flow Settlements** using exact **integer-paise** arithmetic.

---

## 🚀 Key Features

| Module | Capabilities |
| :--- | :--- |
| **📱 Installable PWA** | Workbox Service Worker (`sw.js`), Web App Manifest (`standalone`), Android Chrome **Install App** prompt, Light & Dark themes |
| **💾 Offline-First Storage** | 13 normalized **IndexedDB** object stores (`trip_xpense_db`) — works 100% offline in trains, hills, or flights |
| **🧮 Integer-Paise Engine** | Exact integer arithmetic (`100 paise = ₹1`) with deterministic remainder distribution — zero floating-point drift |
| **✂️ Smart Expense Splitting** | **Equal Split**, **Selected Members**, and **Custom Split** + custom typed or preset categories + duplicate expense warnings |
| **💳 Cash & Online Ledger** | Separate tracking for **Common Group Cash**, **Common Group Online**, **Cash ↔ Online** transfers, and ledger reconciliation |
| **👤 Member Dashboards** | Separate **Personal Payment Report (A)**, **Expense Share Report (B)**, remaining budget, and single Owner/Admin enforcement |
| **🤝 Settlement Optimizer** | Minimum-cash-flow settlement suggestions (`Tejas → Dhanu: ₹500`) with full & partial settlement recording |
| **📄 PDF Reports & Receipts** | Crisp **Complete Trip PDF** and **Individual Member PDF** with both **Download** and **Share** buttons + cached receipt images |
| **☁️ Optional Cloud Sync** | Modular Firebase Auth, Firestore, and Storage integration with an idempotent `sync_queue` outbox |

---

## 🏗️ Project Architecture

```text
Trip-Xpense/
├── public/icons/               # 192x192, 512x512 PNG & SVG adaptive app icons
├── src/
│   ├── components/
│   │   ├── AuthView.tsx        # Email/Google Sign-In + Offline Local Mode
│   │   ├── TripsHomeView.tsx   # Multi-trip dashboard, filters, JSON backup, PWA install
│   │   ├── TripDashboardView.tsx # 5-tab workspace (Overview, Expenses, Funds, Settlements, Analytics)
│   │   ├── MemberDashboardView.tsx # Individual member Statement (Reports A & B)
│   │   └── Charts.tsx          # Responsive SVG category donut chart
│   ├── data/tripRepository.ts  # Transactional IndexedDB repository + audit logs + sync queue
│   ├── db/indexedDb.ts         # 13 IndexedDB object stores & indexes
│   ├── domain/
│   │   ├── splitCalculator.ts  # Deterministic integer-paise split algorithms
│   │   └── financialEngine.ts  # Ledger reconciliation & minimum-cash-flow settlements
│   ├── services/
│   │   ├── pdfReports.ts       # jsPDF Trip & Member statement generator (Download & Share)
│   │   └── firebaseSync.ts     # Optional Firebase Auth/Firestore/Storage sync
│   └── __tests__/              # Vitest financial & IndexedDB persistence test suite
├── firebase/                   # Firestore & Storage security rules
├── render.yaml                 # One-click Render Static Site Blueprint
└── vite.config.ts              # Vite + Workbox PWA configuration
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

## 🌐 Deploy on Render (Free HTTPS + Android Install)

This repository includes a ready-to-use [`render.yaml`](render.yaml) blueprint:

1. Push this repository to GitHub.
2. Go to [Render](https://render.com) → **New +** → **Blueprint** (or **Static Site**).
3. Connect `dhananjayranate-25/Trip-Xpense`:
   - **Build Command:** `npm install && npm run build`
   - **Publish Directory:** `dist`
4. Open your deployed `https://...onrender.com` URL in **Google Chrome on Android** and tap **Install App**.

---

<div align="center">
  <img src="https://capsule-render.vercel.app/api?type=waving&color=0:0D9488,50:1E40AF,100:0D1B3E&height=100&section=footer" width="100%" />
  <sub>Built with ❤️ for smarter group travel • <b>Trip Xpense</b></sub>
</div>
