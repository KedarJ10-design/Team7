# Team 7 Syndicate — Permanent Project Memory & Architectural Context

> **Saved State:** Commit `12b00cc` | Git Tag: `checkpoint-pre-push-stable` | Branch: `main`  
> **Remote Repository:** `https://github.com/KedarJ10-design/Team7.git`  
> **Last Verified:** 2026-10-28 | Test Suite: 68/68 Passing | Vulnerabilities: 0

---

## 1. System Identity & Core Tech Stack

* **Framework**: Next.js 16.4.2 (App Router with Turbopack).
* **UI & React**: React 19.3.0, Motion (`motion/react`), Lucide/custom SVG icons.
* **Styling**: Vanilla CSS Design System with curated tokens (`--bg-primary`, `--accent`, `--status-safe`, `--status-warning`, `--status-critical`), glassmorphism, spring physics, and tabular font numerals.
* **Database & ORM**: Prisma 7.10.1 (`@prisma/client`, `@prisma/adapter-libsql`, `@libsql/client`) targeting SQLite (`dev.db`) locally and Turso in production.
* **Session Management**: `iron-session` 9.0.1 (encrypted, HTTP-only, cookie-based auth).
* **Password/PIN Security**: `bcryptjs` with 10 salt rounds. Sensitive hashes (`passwordHash`, `adminPasswordHash`, `pinHash`) are strictly redacted before returning to clients.

---

## 2. Syndicate Business Rules & Scoring Engine

1. **7-Person Syndicate Accountability**:
   * Exactly 7 designated members (`Alex`, `Sam`, `Elena`, `Marcus`, `Chloe`, `Devon`, `Priya`).
   * Members set 1 Yearly Goal and 1–4 Monthly Goals per cycle.
2. **Dynamic 30-Day Lifecycle (`getCycleInfo`)**:
   * Driven dynamically by admin setting `cutoffDay` ($1\dots28$, default: 15).
   * Cycle runs from `cutoffDay + 1` of previous month to `cutoffDay` of current month.
   * **1-Day Registration Window**: Goal registration is open **only on `cutoffDay`**. Non-admins attempting to register goals outside this window receive HTTP 403.
3. **Scoring & Penalties (Client Spec Section 8)**:
   * **Equal-Weight Average**: $\text{Monthly \%} = \text{round}\left(\frac{\sum \text{goal progress}}{N}\right)$.
   * **Penalty Thresholds**:
     * $\ge 75\% \implies 0$ penalty points (**Safe Zone**).
     * $50\% \dots 74.99\% \implies 5$ penalty points.
     * $0.01\% \dots 49.99\% \implies 10$ penalty points.
     * $0\%$ (no progress recorded) $\implies 25$ penalty points.
   * **Monthly Score**: $\text{Monthly Score} = \text{Monthly \%} - \text{Penalty Points}$. (Can be negative if $0\%$ avg $- 25$ pts $= -25$).
   * **100-Point Party Fund**: Accumulated penalties $\ge 100$ pts triggers an automated team party penalty event.
   * **Team Reward**: If all active members achieve $100\%$, team reward (outing/ride) unlocks.

---

## 3. Critical Component Architecture & Solutions

### A. Full-Screen Aceternity Background Beams (`src/components/ui/background-beams.tsx`)
* **Determinism without Lockstep**:
  * Employs a module-level 32-bit seeded pseudo-random table (`mulberry32`, seed: `20261028`) called `BEAM_PROPS` across all 50 SVG paths.
  * Eliminates synchronized diagonal waves by assigning unique start positions ($12\%\dots85\%$), variable durations ($18\text{s}\dots32\text{s}$), varied tail lengths ($6\%\dots11\%$), and opacities ($0.55\dots0.95$).
* **Hydration Mismatch Immunity**:
  * Renders SVG inside a client-mounted guard (`mounted &&`).
  * Has `suppressHydrationWarning` on SVG, `<linearGradient>`, and `<stop>` elements to prevent DOM attribute injection from browser extensions (e.g., Dark Reader's `data-darkreader-inline-stopcolor`) from triggering React hydration errors.
* **Layout Isolation**:
  * Uses `preserveAspectRatio="none"` and fallback inline styles (`position: absolute; inset: 0; width: 100%; height: 100%`) ensuring it spans full viewport width and height behind cards.

### B. Habit Continuity Rollover (`src/app/goals/register/page.tsx`)
* When opening a new cycle registration, previous cycle goals are loaded automatically.
* Offers 1-click **⚡ Clone All Goals** button and individual pre-fill pills.
* All cloned habits start with clean progress ($0\%$) and are created via atomic database transaction.

### C. Admin Data Export (`src/app/api/export/csv/route.ts`)
* RFC 4180 compliant CSV export featuring 3 structured tables:
  1. Member Cycle Standings & Scores.
  2. Granular Goal-by-Goal Breakdown.
  3. 100-Point Party Fund Accountability Ledger.
* Prepended with UTF-8 BOM (`\uFEFF`) and CRLF (`\r\n`) for automatic Excel compatibility.
* Neutralizes CSV Formula Injection (`=`, `+`, `-`, `@`) by strict quote wrapping.
* Guarded by `session.isAdmin` check.

### D. Transaction Atomicity (`src/lib/audit.ts`)
* All state mutations (month-close, batch rollover, goal progress, and audit logs) accept an optional `tx` transaction client.
* If any step fails, the entire transaction rolls back cleanly, preventing orphan progress records or ledger drift.

---

## 4. Verification Commands

* **Run Full Test Suite** (6 suites, 68 tests):
  ```powershell
  npm test
  ```
* **Run TypeScript Type Check**:
  ```powershell
  npx tsc --noEmit
  ```
* **Run Production Build**:
  ```powershell
  npm run build
  ```
* **Restore to Checkpoint**:
  ```powershell
  git checkout checkpoint-pre-push-stable
  ```
