# SwiftDrop AU — Full Local Delivery Platform (Stage 2 + Stage 3)

## Folder Structure
- `backend/`
  - `firestore.rules` — Production Firestore security rules (locks Admin vs Shop vs Driver).
  - `storage.rules` — Firebase Storage rules for Proof of Delivery photos.
- `web-portal/` (Stage 2 — Laptop / Desktop)
  - React + Vite + Tailwind CSS web app: Login, Admin Control Tower, Shop Booking Portal, and Public Customer Tracking.
- `driver-app/` (Stage 3 — Android / iOS Mobile App)
  - React Native (Expo) mobile app for drivers: Available Jobs, atomic job claiming, Camera Barcode Scanner, Live GPS updates, Google Maps navigation, RSA 18+ ID check, Proof of Delivery photo, and Return-to-Sender (RTS).

---

## Prerequisites (Install Once on Your Laptop)
1. **Node.js (LTS version):** Download from https://nodejs.org (includes `npm`).
2. **VS Code:** Open the `delivery-platform` folder in VS Code.
3. **Expo Go App (on your phone):** Install the free **Expo Go** app from Google Play Store or Apple App Store.

---

## Connect Firebase (Stage 1 — Required for Login & Live Data)
Paste your `firebaseConfig` from the Firebase Console into **both**:
1. `web-portal/src/firebase.js`
2. `driver-app/firebase.js`

Also publish `backend/firestore.rules` in Firebase Console -> Firestore -> Rules.

---

## How to Run Stage 2: Web Portal (Admin, Shops & Tracking)
Open a terminal in VS Code:
```bash
cd web-portal
npm install
npm run dev
```
Open the URL shown in the terminal (usually `http://localhost:5173`).

---

## How to Run Stage 3: Driver Mobile App (On Your Phone)
Open a **second** terminal in VS Code:
```bash
cd driver-app
npm install
npx expo start
```
1. Make sure your laptop and phone are on the **same Wi-Fi network**.
2. Open **Expo Go** on your phone and scan the QR code shown in the VS Code terminal.
3. If your Wi-Fi blocks local connections, run:
   ```bash
   npx expo start --tunnel
   ```
