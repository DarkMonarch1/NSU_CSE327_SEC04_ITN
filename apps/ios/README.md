# SmartAdvisor NSU — Native iOS App (SwiftUI)

Native iOS 17+ SwiftUI client for **SmartAdvisor NSU**, integrated with `services/api` (`http://localhost:4000`) including real-time Server-Sent Events (`/api/v1/events`).

## Features
- **Dashboard**: Student profile (`Rahim Ahmed`, CGPA, Senior Standing), degree credit progress ring (`96 / 130`), advising clearance, and live audit trail.
- **Course Catalog**: Searchable, department-filterable catalog with live seat counts, prerequisite badges, `RULE-4.2` standing enforcement alerts, and `Section Full` 1-tap alternative switching.
- **Schedule Builder**: Staged courses list, timetable clash detection, 1-tap drop, atomic `Confirm & Lock Schedule`, and official `#RDS-TXN-...` + `SHA256:...` digital receipt.
- **Petitions & Rules**: Live academic exception petitions (`CASE #EX-2025-0841`, etc.) and Senate Rules status.

## Running in Xcode
1. Ensure the backend API is running:
   ```bash
   cd services/api && npm start
   ```
2. Open Xcode (requires full Xcode installed from the Mac App Store) and create a new **iOS App** project (SwiftUI, iOS 17+), or open `apps/ios/Package.swift` in Xcode and add an iOS App executable target pointing to `SmartAdvisorIOSApp`.
3. Run on **iPhone Simulator** (`http://localhost:4000` works out of the box) or on a **physical iPhone** (set your Mac's LAN IP in the gear icon → Connection Settings).
