# Bug Report — Team 7 Goal Tracker (`team-goal-tracker`) — 2026-12-29

## Summary
- Critical: 0 open, 8 fixed
- Intermediate: 0 open, 28 fixed
- Normal: 0 open, 24 fixed

---

## 🔴 Critical
*(None open — all 8 critical issues resolved below.)*

## 🟡 Intermediate
*(None open — all 28 intermediate issues resolved below.)*

## 🟢 Normal
*(None open — all 24 normal issues resolved below.)*

---

## ✅ Resolved

### BUG-001: Paid-Party Settlement Reset Credits (`points < 0`) Are Silently Dropped During the Active Cycle
- **Severity:** Critical
- **Files:** `src/app/api/admin/penalties/[id]/pay/route.ts`, `src/app/api/members/route.ts`, `src/app/api/members/[id]/route.ts`, `src/app/api/export/csv/route.ts`
- **Resolution:** Updated `pastPenalties` filters across `/api/members`, `/api/members/[id]`, and `/api/export/csv` to exclude only active-year positive active-cycle entries (`!(p.points > 0 && p.month === cycleMonth && p.yearId === activeYear.id)`), preserving negative paid-party credits immediately. Updated `/api/admin/penalties/[id]/pay` to stamp IST `cycleMonth` and resolved `Year` via `getOrCreateYearByLabel`.
- **Status:** Fixed (2026-12-29)

### BUG-002: Admin Privilege Escalation via `POST /api/auth/verify-pin`
- **Severity:** Critical
- **Files:** `src/app/api/auth/verify-pin/route.ts`, `src/app/api/auth/session/route.ts`
- **Resolution:** `POST /api/auth/verify-pin` now always sets `session.isAdmin = false` on profile selection/switch; Admin controls strictly require passing `POST /api/auth/admin` (`adminPasswordHash`). `GET /api/auth/session` now returns `isAdmin: Boolean(session.isAdmin)`.
- **Status:** Fixed (2026-12-29)

### BUG-003: Registration-Day (`cutoffDay`) Bypass, Past-Month Goal Injection & Corrupt Batch Writes in `POST /api/goals`
- **Severity:** Critical
- **Files:** `src/app/api/goals/route.ts`
- **Resolution:** Validated `type` (`'MONTHLY' | 'YEARLY'`), strict integer `month` (`1..12`), `target` (≤ 500 chars), `deadline` (≤ 40 chars), and `batchGoals` items before branching. Rejected `batchGoals` unless `type === 'MONTHLY'` and enforced `targetMonth === cycleMonth` for non-admins.
- **Status:** Fixed (2026-12-29)

### BUG-004: Year-Boundary Deadlock (`Jan 1–17`): Single `Year.isActive` Flag Breaks Cross-Year Cycles and Drops December From `availableMonths`
- **Severity:** Critical
- **Files:** `src/lib/year.ts`, `src/app/api/members/route.ts`, `src/app/api/members/[id]/route.ts`, `src/app/api/goals/route.ts`, `src/app/api/goals/[id]/carry-over/route.ts`, `src/app/api/cron/month-close/route.ts`
- **Resolution:** Added `getOrCreateYearByLabel(client, yearNumber)` so active, previous, and selected cycles resolve exact `Year` rows (`2026` vs `2027`) dynamically. Removed `if (cycleMonth > 1)` so Month 12 (`Dec`) stays accessible in January, added `?year=` support, and sorted `availableMonths` chronologically across year rollover.
- **Status:** Fixed (2026-12-29)

### BUG-005: `getMonthEditPolicy` Ignores `yearId` and `isFormallyLocked` on Active Cycle, Allowing Lock Bypasses
- **Severity:** Critical
- **Files:** `src/lib/constants.ts`, `src/app/api/goals/[id]/progress/route.ts`, `src/app/api/goals/[id]/carry-over/route.ts`
- **Resolution:** Extended `getMonthEditPolicy` with `targetYear?: number`, enforced `if (params.isFormallyLocked)` priority before active-cycle checks, matched both `(month, year)`, and checked `sourceGoal.yearId === activeYear.id` in `carry-over`.
- **Status:** Fixed (2026-12-29)

### BUG-006: Duplicate "Previous Cycle Grace Window" Input Rendered in `/admin` Settings Form
- **Severity:** Intermediate
- **Files:** `src/app/admin/page.tsx`
- **Resolution:** Removed the duplicate second `graceDays` input block from the Cycle Configuration form.
- **Status:** Fixed (2026-12-29)

### BUG-007: `validatePenaltyPoints` Omits `'safe'` Key & `penaltyThreshold: 0.1 / Infinity` Corrupts Scoring to `NaN` or Crashes Prisma
- **Severity:** Intermediate
- **Files:** `src/lib/validation.ts`, `src/app/api/admin/settings/route.ts`, `src/lib/scoring.ts`
- **Resolution:** Required non-negative integer `'safe'` in `validatePenaltyPoints`, enforced monotonic `safe > warning >= danger` in `validateThresholds`, required strict integer `1..10000` for `penaltyThreshold`, whitelisted serialized JSON keys in `admin/settings`, and removed the dead `if (percent > 0)` shadow in `calculatePenalty`.
- **Status:** Fixed (2026-12-29)

### BUG-008: `cutoffDay = 1` Produces a Broken 2-Month Cycle (`Jan 1 – Feb 28`, `Feb 1 – Mar 31`)
- **Severity:** Intermediate
- **Files:** `src/lib/constants.ts`, `tests/cycle.test.ts`
- **Resolution:** Fixed `cutoffDay === 1` in `getCycleInfo` and `getCycleLabelForMonth` to produce true single calendar months (`Jan 1 – Jan 31`, `Feb 1 – Feb 28`) and updated unit test assertions in `tests/cycle.test.ts`.
- **Status:** Fixed (2026-12-29)

### BUG-009: Archived Goals Can Be Mutated via `POST /api/goals/[id]/progress`
- **Severity:** Intermediate
- **Files:** `src/app/api/goals/[id]/progress/route.ts`
- **Resolution:** Rejected archived goals (`!goal || goal.archivedAt`) with HTTP `404` and locked goals (`goal.lockedAt` for non-admins) with HTTP `403`.
- **Status:** Fixed (2026-12-29)

### BUG-010: Unpaid `PenaltyEvent` Never Revoked on Grace Recovery & Post-Payment Override Creates Negative Penalty Balance
- **Severity:** Intermediate
- **Files:** `src/lib/reconcile.ts`, `src/app/api/cron/month-close/route.ts`, `src/app/api/admin/penalties/[id]/pay/route.ts`
- **Resolution:** Revoked dangling unpaid `PenaltyEvent` rows (`paidAt: null`) whenever `totalPoints < penaltyThreshold` in `reconcile.ts` and `month-close`. Offset paid party settlements by `-Math.min(totalPoints, penaltyThreshold)` and clamped displayed running balances at `>= 0`.
- **Status:** Fixed (2026-12-29)

### BUG-011: TOCTOU Concurrency Races & Unhandled `P2025` in `month-close`, `carry-over`, `progress`, and `activity/react`
- **Severity:** Intermediate
- **Files:** `src/app/api/cron/month-close/route.ts`, `src/app/api/goals/[id]/carry-over/route.ts`, `src/app/api/goals/[id]/progress/route.ts`, `src/app/api/activity/react/route.ts`
- **Resolution:** Moved `tx.member.findMany`, duplicate-title checks, and `oldValue` reads inside `prisma.$transaction(async (tx) => ...)`, and replaced `delete({ where: { id } })` in `activity/react` with atomic `tx.auditLog.deleteMany(...)`.
- **Status:** Fixed (2026-12-29)

### BUG-012: Fuzzing HTTP `500` Crashes on Malformed Types, `null` JSON Bodies, Invalid `month`, and Huge `page`
- **Severity:** Intermediate
- **Files:** `src/lib/http.ts`, `src/app/api/members/[id]/route.ts`, `src/app/api/goals/route.ts`, `src/app/api/auth/{login,admin,verify-pin}/route.ts`, `src/app/api/activity/{route,react/route,cheer/route}.ts`, `src/app/api/admin/{settings/route,penalties/[id]/pay/route}.ts`, `src/app/api/cron/month-close/route.ts`, `src/app/api/goals/[id]/progress/route.ts`
- **Resolution:** Added shared `parseJsonObject(request, { allowEmpty })` returning HTTP `400` on malformed JSON, `null`, arrays, or primitives; added strict `typeof === 'string'` checks before `.trim()` and Prisma queries; strictly validated `?month=` and capped `page <= 10000`.
- **Status:** Fixed (2026-12-29)

### BUG-013: Member Profile Fails to Reset State on `/member/A` → `/member/B` Navigation & Leaks Stale Data on 404
- **Severity:** Intermediate
- **Files:** `src/app/member/[id]/page.tsx`
- **Resolution:** Reset transient per-member state (`loading`, `member`, `loadError`, `selectedMonth`, `selectedGoal`, `isEditingProfile`, `editError`, `recentLogs`) whenever `[id]` changes, and explicitly set `member = null` with retryable error UI on `!memberRes.ok`.
- **Status:** Fixed (2026-12-29)

### BUG-014: Out-of-Order Async Fetch Races on Rapid Month / Filter / Member Switching
- **Severity:** Intermediate
- **Files:** `src/app/dashboard/page.tsx`, `src/app/member/[id]/page.tsx`, `src/app/activity/page.tsx`, `src/app/goals/register/page.tsx`
- **Resolution:** Added `AbortController` and monotonic `requestIdRef` cancellation guards to all async page loaders so superseded responses are ignored.
- **Status:** Fixed (2026-12-29)

### BUG-015: "Carry Over" Button Enabled for Non-Admins Outside `cutoffDay` (Guaranteed HTTP `403`)
- **Severity:** Intermediate
- **Files:** `src/app/dashboard/page.tsx`, `src/app/member/[id]/page.tsx`
- **Resolution:** Gated **Carry Over** buttons on `canCarryOver = cycleInfo.isRegistrationDay || Boolean(session?.isAdmin)` with explanatory tooltips outside the registration window.
- **Status:** Fixed (2026-12-29)

### BUG-016: Dashboard Party Fund Meter Mixes Historical Month Progress With Active Season Totals
- **Severity:** Intermediate
- **Files:** `src/app/dashboard/page.tsx`, `src/app/api/members/route.ts`, `src/types/index.ts`
- **Resolution:** Returned `activePenalty` and `lockedPenaltyPoints` from `/api/members` and drove the Dashboard Party Fund meter exclusively from active-cycle penalties and configured `penaltyThreshold`.
- **Status:** Fixed (2026-12-29)

### BUG-017: `/api/export/csv` Diverges From `/api/members` on Historical Months & Dashboard CSV Link Ignores `selectedMonth`
- **Severity:** Intermediate
- **Files:** `src/app/api/export/csv/route.ts`, `src/app/dashboard/page.tsx`
- **Resolution:** Updated Dashboard CSV export link to append `?month=${displayMonth}&year=${displayYear}` and aligned `/api/export/csv` with `/api/members` (strict `?month=`/`?year=`, locked snapshot fidelity, active-cycle season totals, `getCycleLabelForMonth`, and configured thresholds).
- **Status:** Fixed (2026-12-29)

### BUG-018: Premature `Math.round` in `calculateMonthlyPercent` Unlocks 100% Team Reward on Incomplete Goals & Misclassifies `0.01%–0.49%` as Not Started (25 pts)
- **Severity:** Intermediate
- **Files:** `src/lib/scoring.ts`, `src/lib/reconcile.ts`, `src/app/api/cron/month-close/route.ts`, `src/app/api/members/route.ts`, `src/app/api/members/[id]/route.ts`, `src/app/api/export/csv/route.ts`
- **Resolution:** Added `calculateRawMonthlyPercent` for exact penalty/status boundary evaluation (`[1,0,0]` → `10` pts, `[74,75]` → `5` pts) while preserving rounded `calculateMonthlyPercent` for display, and enforced `isAllGoalsComplete` (every goal literally `100%`) for 7/7 Team Reward.
- **Status:** Fixed (2026-12-29)

### BUG-019: State-Machine Asymmetries in `month-close` Default Month, Global vs. Per-Member `isLocked`, and Unbounded Auth Rate-Limit Bypass
- **Severity:** Intermediate
- **Files:** `src/app/api/cron/month-close/route.ts`, `src/app/api/goals/[id]/progress/route.ts`, `src/lib/rateLimit.ts`, `src/app/api/auth/{login,admin,verify-pin}/route.ts`, `src/app/admin/page.tsx`, `src/app/member/[id]/page.tsx`
- **Resolution:** Defaulted omitted `month` in `month-close` to `previousMonth`/`previousYear` when `!isEvaluationDay`, synced `/admin` `selectedCloseMonth` on settings load, checked per-member `MonthlySnapshot.isLocked`, added global auth rate-limit buckets + `x-real-ip`/rightmost-hop IP selection + active-lockout protection during store eviction, and added inline `editError` display in the Edit Profile modal.
- **Status:** Fixed (2026-12-29)

### BUG-020: ESLint Fails With 20 Errors & 23 Warnings
- **Severity:** Normal
- **Files:** `src/app/{dashboard,activity,admin,goals/register,member/[id]}/page.tsx`, `src/components/{AppShell,CommandPalette,ProgressModal,SocialRecapModal,ThemeProvider}.tsx`, `src/components/three/SyndicateOrbitalCanvas.tsx`, `src/components/ui/RollingNumber.tsx`, `src/hooks/useFormDraft.ts`, `src/lib/{audit,constants}.ts`, `src/app/api/{activity/route,admin/penalties/[id]/pay/route,admin/settings/route}.ts`, `tests/{logical_audit,security}.test.ts`
- **Resolution:** Resolved all 20 ESLint errors and 23 warnings (`npm run lint` now exits `0` with **0 errors and 0 warnings**).
- **Status:** Fixed (2026-12-29)

### BUG-021: Middleware Checks Cookie Existence Only & `iron-session` Seal TTL Mismatch (14d vs 7d)
- **Severity:** Normal
- **Files:** `src/lib/sessionConfig.ts`, `src/lib/session.ts`, `src/middleware.ts`
- **Resolution:** Set explicit `ttl: 60 * 60 * 24 * 7` in `sessionConfig.ts`/`session.ts` and updated `src/middleware.ts` to cryptographically unseal and verify `session.isLoggedIn` via `iron-session` `unsealData`.
- **Status:** Fixed (2026-12-29)

### BUG-022: Loose Type Coercion & Invalid Calendar Dates Accepted Across Mutating Routes
- **Severity:** Normal
- **Files:** `src/lib/validation.ts`, `src/app/api/goals/[id]/progress/route.ts`, `src/app/api/cron/month-close/route.ts`, `src/app/api/admin/settings/route.ts`, `src/app/api/admin/penalties/[id]/pay/route.ts`, `src/app/api/goals/route.ts`
- **Resolution:** Enforced exact primitive type checks (`typeof === 'number'`, `typeof === 'boolean'`, `Number.isInteger`), strict calendar round-trip validation in `isValidDateString`, and max length caps on `target` and settlement `note`.
- **Status:** Fixed (2026-12-29)

### BUG-023: Pre-PIN PII Exposure (`email`, `phone`, `dob`) on `/api/members`
- **Severity:** Normal
- **Files:** `src/app/api/members/route.ts`
- **Resolution:** Omitted `email`, `phone`, and `dob` from `GET /api/members` responses when `pinsEnabled && !session.memberId && !session.isAdmin`.
- **Status:** Fixed (2026-12-29)

### BUG-024: Audit Attribution Impersonation / Omission for Unbound Admin Sessions (`session.memberId === null`)
- **Severity:** Normal
- **Files:** `src/lib/audit.ts`, `src/app/api/admin/{settings/route,penalties/[id]/pay/route}.ts`, `src/app/api/cron/month-close/route.ts`, `src/app/api/goals/[id]/carry-over/route.ts`, `src/components/{AppShell,Navbar}.tsx`
- **Resolution:** Added `resolveAuditActorId` so unbound Admin mutations always write accurate audit records; exposed `isLoggedIn` and `isAdmin` on `AppShell` so `Navbar` displays `ADMIN`, `Pick Profile`, and `Exit` instead of `"Sign In"`, and wrapped logout in `try/catch/finally`.
- **Status:** Fixed (2026-12-29)

### BUG-025: Dashboard `SocialRecapModal` Prints Unsorted Ranks (`01..07`) & Has Uncleared Timers / Unhandled Clipboard Rejection
- **Severity:** Normal
- **Files:** `src/app/dashboard/page.tsx`, `src/components/SocialRecapModal.tsx`
- **Resolution:** Passed `rankedMembers` into `SocialRecapModal`, tracked and cleared `copiedTimerRef` on re-click/unmount, and wrapped `navigator.clipboard.writeText` in `try/catch`.
- **Status:** Fixed (2026-12-29)

### BUG-026: Member Profile Mixes Active Cycle & Selected Historical Month in Achievements and Hardcoded Thresholds Across UI
- **Severity:** Normal
- **Files:** `src/app/api/members/{route,[id]/route}.ts`, `src/app/{dashboard,leaderboard,member/[id]}/page.tsx`, `src/components/{ProgressBar,ProgressModal,CheerButton}.tsx`
- **Resolution:** Returned `activeGoalCount`, `activePenalty`, `lockedPenaltyPoints`, `thresholds`, `penaltyPoints`, and `penaltyThreshold` from member APIs and wired them into achievements, standings badges, `ProgressBar`, `ProgressModal`, and Party Fund meters.
- **Status:** Fixed (2026-12-29)

### BUG-027: Silent Failures on `CheerButton`, `ActivityReactions` Dual-Mount Desync, and Unchecked `res.ok` Page Loaders
- **Severity:** Normal
- **Files:** `src/components/CheerButton.tsx`, `src/components/activity/ActivityReactions.tsx`, `src/app/{activity,dashboard,leaderboard,pick-profile,admin,member/[id]}/page.tsx`, `src/app/api/activity/{cheer,react}/route.ts`
- **Resolution:** Hid `CheerButton` when unbound and added visible error feedback; added `pendingEmoji` lock, parent synchronization (`onReactionChange`), and error display to `ActivityReactions`; added `res.ok` checks and retryable error banners across all page loaders; fixed `60 * 1000` `blockDurationMs` on cheer/react rate limiters.
- **Status:** Fixed (2026-12-29)

### BUG-028: Minor Calendar, CSV Formula & Zero-Goal Registration-Day Edge Cases
- **Severity:** Normal
- **Files:** `src/lib/constants.ts`, `src/lib/csv.ts`, `src/app/api/members/route.ts`, `src/app/dashboard/page.tsx`
- **Resolution:** Replaced DST-sensitive `getDaysUntilCutoff` with `Math.max(0, cutoffDay - day)`, added `'future'` status to `getMonthEditPolicy`, added `\t` and `\r` to `FORMULA_TRIGGERS`, projected `0` penalty on `isRegistrationDay` for zero-goal members, used server `selectedYear` for Dashboard `displayYear`, and passed `?month=` on Admin Leader & Radar links.
- **Status:** Fixed (2026-12-29)

### BUG-029: Minor UI Mismatches (`pick-profile`, `goals/register`, `CommandPalette`, SSR `new Date()`)
- **Severity:** Normal
- **Files:** `src/app/pick-profile/page.tsx`, `src/app/goals/register/page.tsx`, `src/components/CommandPalette.tsx`
- **Resolution:** Deferred cycle telemetry pill on `/pick-profile` until client fetch and skipped PIN modal when `pinsEnabled === false`; cleared `deadline`, displayed saved Yearly goals, and converted radio cards to `<label>` on `/goals/register`; re-fetched members when `CommandPalette` opens (later deleted unused `CommandPalette` per user request).
- **Status:** Fixed (2026-12-29)

### BUG-030: TOCTOU Race in `POST /api/goals/[id]/progress` + `reconcileMemberMonth` Can Unlock Formally Closed Snapshots (`isLocked: true → false`)
- **Severity:** Critical
- **Files:** `src/app/api/goals/[id]/progress/route.ts`, `src/lib/reconcile.ts`
- **Resolution:** Re-checked `freshGoal.lockedAt` and `tx.monthlySnapshot.findUnique` inside `prisma.$transaction` (returning `403` for non-admins), and guarded `reconcileMemberMonth` to throw `SNAPSHOT_LOCKED` rather than downgrading `isLocked: true → false`.
- **Status:** Fixed (2026-12-29)

### BUG-031: `MonthlySnapshot.percent` Persists Rounded `monthlyPercent` Instead of `rawPercent`
- **Severity:** Critical
- **Files:** `src/app/api/cron/month-close/route.ts`, `src/lib/reconcile.ts`
- **Resolution:** Persisted exact `rawPercent` in `MonthlySnapshot.percent` (`Float`) across `month-close` and `reconcileMemberMonth`, keeping `score = calculateScore(monthlyPercent, penalty)` and rounded display values.
- **Status:** Fixed (2026-12-29)

### BUG-032: `POST /api/cron/month-close` Locks Future Months & Cross-Year `targetMonth > cycleMonth` Misrouting
- **Severity:** Critical
- **Files:** `src/app/api/cron/month-close/route.ts`, `src/app/admin/page.tsx`, `src/app/api/goals/route.ts`, `src/app/api/members/route.ts`, `src/app/api/members/[id]/route.ts`, `src/app/api/export/csv/route.ts`
- **Resolution:** Rejected future cycles `(targetYear, targetMonth) > (cycleYear, cycleMonth)` with `400` in `month-close`; fixed omitted-year historical wrap to `cycleYear - 1` (and `targetMonth === 12 && cycleMonth === 1 ? cycleYear - 1 : cycleYear` plus optional Admin `year` in `POST /api/goals`); updated `/admin` to display and send explicit `year`.
- **Status:** Fixed (2026-12-29)

### BUG-033: Active-Cycle Season Totals & Penalty Ledger Ignore `activeSnap.isLocked`
- **Severity:** Intermediate
- **Files:** `src/app/api/members/route.ts`, `src/app/api/members/[id]/route.ts`, `src/app/api/export/csv/route.ts`, `src/app/dashboard/page.tsx`
- **Resolution:** Checked `activeSnap?.isLocked` across all three read endpoints; when locked, summed full ledger into `lockedPenaltyPoints`, set `activePenalty = 0`, and used `activeSnap.score` / `Math.round(activeSnap.percent)`. Computed Dashboard `projectedBarWidth` from `Math.max(0, highestRiskTotal - highestRiskLocked)`.
- **Status:** Fixed (2026-12-29)

### BUG-034: `GET /api/goals` Ignores `?type=YEARLY`
- **Severity:** Intermediate
- **Files:** `src/app/api/goals/route.ts`, `src/app/goals/register/page.tsx`
- **Resolution:** Added strict `?type=MONTHLY|YEARLY` validation (`400` on invalid) and Prisma filtering in `GET /api/goals`, and updated `/goals/register` to find `g.type === 'YEARLY'`.
- **Status:** Fixed (2026-12-29)

### BUG-035: Read-Only `GET` Endpoints Pollute the `Year` Table on Unbounded `?year=`
- **Severity:** Intermediate
- **Files:** `src/lib/validation.ts`, `src/lib/year.ts`, `src/app/api/members/route.ts`, `src/app/api/members/[id]/route.ts`, `src/app/api/goals/route.ts`, `src/app/api/export/csv/route.ts`
- **Resolution:** Added `parseStrictYearParam` (`2020..2100`) and read-only `findYearByLabel` for user-supplied `?year=` in all 4 `GET` routes, and checked member existence before resolving years in `GET /api/members/[id]`.
- **Status:** Fixed (2026-12-29)

### BUG-036: `GET /api/members/[id]` Omits Pre-PIN PII Redaction (`hidePii`)
- **Severity:** Intermediate
- **Files:** `src/app/api/members/[id]/route.ts`
- **Resolution:** Applied `hidePii = pinsEnabled && !session.memberId && !session.isAdmin` redacting `email`, `phone`, and `dob` to `null` pre-PIN.
- **Status:** Fixed (2026-12-29)

### BUG-037: Auth Rate-Limit Gaps (Global GC `windowMs` Wipe + Concurrent `bcrypt` Burst Bypass)
- **Severity:** Intermediate
- **Files:** `src/lib/rateLimit.ts`, `src/app/api/auth/{login,admin,verify-pin}/route.ts`
- **Resolution:** Stored `windowMs` per `RateLimitRecord` for accurate GC/eviction and reserved attempts synchronously right before `await bcrypt.compare(...)` (clearing on success).
- **Status:** Fixed (2026-12-29)

### BUG-038: Fail-Open PIN Bypass in `POST /api/auth/verify-pin` When `TeamSettings` Is Missing
- **Severity:** Intermediate
- **Files:** `src/app/api/auth/verify-pin/route.ts`
- **Resolution:** Returned HTTP `500` (`System settings not initialized`) if `!settings`.
- **Status:** Fixed (2026-12-29)

### BUG-039: `POST /api/admin/penalties/[id]/pay` Missing Conditional Claim Guard & Follow-Up Overflow `PenaltyEvent`
- **Severity:** Intermediate
- **Files:** `src/app/api/admin/penalties/[id]/pay/route.ts`
- **Resolution:** Claimed payment atomically with `tx.penaltyEvent.updateMany({ where: { id, paidAt: null }, ... })` and queued a follow-up `'party'` `PenaltyEvent` when `totalPoints - resetPoints >= penaltyThreshold`.
- **Status:** Fixed (2026-12-29)

### BUG-040: Stale `session.memberId` Causes Silent Data Loss in `POST /api/activity/cheer` & Unhandled `P2003` HTTP `500`s
- **Severity:** Intermediate
- **Files:** `src/lib/audit.ts`, `src/app/api/activity/{cheer,react}/route.ts`
- **Resolution:** Verified `sessionMemberId` exists in `Member` inside `resolveAuditActorId` and inside `cheer`/`react` (returning `401` if stale), and wrote cheers directly via `prisma.auditLog.create`.
- **Status:** Fixed (2026-12-29)

### BUG-041: Frontend Standing Badges, Safe Filters & Achievements Recompute Tiers From Rounded `monthlyPercent`
- **Severity:** Intermediate
- **Files:** `src/app/api/members/{route,[id]/route}.ts`, `src/app/{dashboard,member/[id],leaderboard}/page.tsx`
- **Resolution:** Drove Dashboard, Leaderboard, and Member Profile badges, Safe/Needs-Push filters, Cheer triggers, and Safe Zone / Century Club achievements directly from backend `status`, `monthPenalty`, `activeStatus`, and `isAllActiveComplete`.
- **Status:** Fixed (2026-12-29)

### BUG-042: Frontend Cross-Year `?year=` Link/Fetch Drift & Mixed-Year Labels on `/dashboard` and `/member/[id]`
- **Severity:** Intermediate
- **Files:** `src/app/dashboard/page.tsx`, `src/app/member/[id]/page.tsx`
- **Resolution:** Parsed and forwarded `&year=` on API fetches and non-live `/member/[id]` links, derived `isViewingLiveCycle` from `cycleState.isActiveCycle`, and separated `activeCycleYear` from `selectedYear` on `/member/[id]`.
- **Status:** Fixed (2026-12-29)

### BUG-043: Desktop Navbar Overflows on `769px–960px` & Light-Mode `"Back to Live Cycle →"` Hover Contrast
- **Severity:** Intermediate
- **Files:** `src/app/globals.css`, `src/app/dashboard/page.tsx`
- **Resolution:** Compacted `.navbar-member-pill` to avatar-only at `<= 1024px`, switched to mobile nav at `<= 900px`, and applied `hero-utility-btn-accent` to `"Back to Live Cycle →"`.
- **Status:** Fixed (2026-12-29)

### BUG-044: `POST /api/auth/login` Retains Prior Session Claims & Dual Rate Limiters Show Stale Wait Time
- **Severity:** Normal
- **Files:** `src/lib/rateLimit.ts`, `src/app/api/auth/{login,admin,verify-pin}/route.ts`
- **Resolution:** Reset `memberId`, `memberName`, and `isAdmin = false` in `login/route.ts`, and added `getBlockedResetTime` computing lockout wait strictly over disallowed limiters.
- **Status:** Fixed (2026-12-29)

### BUG-045: Locked Active-Cycle Polish (`goals`, `carry-over`, `progress` Audit Action)
- **Severity:** Normal
- **Files:** `src/app/api/goals/route.ts`, `src/app/api/goals/[id]/{carry-over,progress}/route.ts`
- **Resolution:** Blocked non-admin monthly goal creation/carry-over when `MonthlySnapshot.isLocked === true` (`403`) and checked `policy.status === 'active'` for `auditAction` in `progress/route.ts`.
- **Status:** Fixed (2026-12-29)

### BUG-046: Mobile `body` Bottom Void, `/goals/register` Load/Switch Errors & `/pick-profile` Loading Guards
- **Severity:** Normal
- **Files:** `src/app/globals.css`, `src/app/goals/register/page.tsx`, `src/app/pick-profile/page.tsx`
- **Resolution:** Removed mobile `body { padding-bottom }`, added `loadError` + stale-goal clearing on `/goals/register`, and guarded `/pick-profile` tile clicks & modal dismissal with `loading` + updated stale aria-label.
- **Status:** Fixed (2026-12-29)

### BUG-047: Export Edge Cases (`SocialRecapModal` Empty PNG & `escapeCsv` Leading `\n`)
- **Severity:** Normal
- **Files:** `src/components/SocialRecapModal.tsx`, `src/lib/csv.ts`
- **Resolution:** Guarded `members.length > 0` in `allSafe` and added `'\n'` to `FORMULA_TRIGGERS`.
- **Status:** Fixed (2026-12-29)

### BUG-048: Accessibility & Navigation Polish (Form Labels, Radar `aria-label`, Reduced Motion, `?redirect=`, Same-Member Query Clear)
- **Severity:** Normal
- **Files:** `src/app/{page,pick-profile,activity,admin,goals/register,dashboard}/page.tsx`, `src/app/member/[id]/page.tsx`, `src/components/charts/{TeamRadar,PersonalRadar}.tsx`
- **Resolution:** Associated `<label htmlFor>` across forms, added `role="img"` + `aria-label` on both radar charts, honored `prefersReducedMotion` on remaining springs, forwarded validated relative `?redirect=` paths through login/PIN, and subscribed `member/[id]` to `useSearchParams()`.
- **Status:** Fixed (2026-12-29)

### BUG-049: `POST /api/goals` Hardcodes `targetMonth === 12 && cycleMonth === 1` Cross-Year Wrap & Ignores `year` for `YEARLY` Goals
- **Severity:** Intermediate
- **Files:** `src/app/api/goals/route.ts`
- **Resolution:** Generalized omitted-year wrapping to `targetMonth > cycleMonth ? cycleYear - 1 : cycleYear` (matching all 5 sibling routes) and validated optional `year` consistently across both `MONTHLY` and `YEARLY` goals (restricting non-admins to `cycleYear`).
- **Status:** Fixed (2026-12-29)

### BUG-050: `POST /api/goals/[id]/progress` Pre-Transaction `policy` Evaluation Causes Admin Grace-Window `SNAPSHOT_LOCKED` 403 TOCTOU & Stale Audit Metadata
- **Severity:** Intermediate
- **Files:** `src/app/api/goals/[id]/progress/route.ts`
- **Resolution:** Re-read `freshSnap.isLocked` inside `prisma.$transaction` for all monthly progress updates (including Admins), derived `effectiveClosed`, `resolvedCycleStatus`, `effectiveDefaultNote`, and `effectiveAuditAction` in-transaction, and passed `lockSnapshot: effectiveClosed` to `reconcileMemberMonth`.
- **Status:** Fixed (2026-12-29)

### BUG-051: Dashboard `7/7 Team Prize` Dots Evaluate Rounded `monthlyPercent === 100` Instead of Exact Completion, Contradicting `rewardProgress`
- **Severity:** Intermediate
- **Files:** `src/app/api/members/route.ts`, `src/types/index.ts`, `src/app/dashboard/page.tsx`
- **Resolution:** Exposed `isCompleteForPrize: boolean` on each member summary returned by `GET /api/members` and updated Dashboard prize dots to evaluate `m.isCompleteForPrize` instead of rounded `monthlyPercent === 100`.
- **Status:** Fixed (2026-12-29)

### BUG-052: `GET /api/export/csv` Reports `'Not Started (0%)'` on Registration Day for Zero-Goal Members
- **Severity:** Normal
- **Files:** `src/app/api/export/csv/route.ts`
- **Resolution:** Propagated `isPendingReg: !useLockedSnapshot && targetPendingReg` into `memberSummaries` and output `'Registration Pending (0% — Safe)'` on registration day, aligning with `0 pts` and `/api/members`.
- **Status:** Fixed (2026-12-29)

### BUG-053: `PATCH /api/admin/settings` Reads `existing` Outside `prisma.$transaction`, Enabling Lost Updates Across Concurrent Partial `PATCH`es
- **Severity:** Normal
- **Files:** `src/app/api/admin/settings/route.ts`
- **Resolution:** Validated only provided fields into a partial `updateData` payload before entering `prisma.$transaction`, moved `tx.teamSettings.findUnique` inside the transaction, updated only provided columns, and logged fresh in-transaction `oldValue`/`newValue`.
- **Status:** Fixed (2026-12-29)

### BUG-054: Stale `session.memberId` With `selfEditOnly: false` Bypasses Actor Verification & Attributes Mutations to `primaryAdmin`
- **Severity:** Normal
- **Files:** `src/lib/audit.ts`, `src/app/api/goals/route.ts`, `src/app/api/goals/[id]/carry-over/route.ts`
- **Resolution:** Verified `session.memberId` exists in `Member` (returning `401` for stale non-admin sessions) in `POST /api/goals` and `POST /api/goals/[id]/carry-over`, and prevented `resolveAuditActorId` from falling back to `primaryAdmin` when an explicit `sessionMemberId` is missing from DB.
- **Status:** Fixed (2026-12-29)

### BUG-055: `/pick-profile` Hardcodes `monthlyPercent >= 75` Instead of Consuming Authoritative Backend `m.status`
- **Severity:** Normal
- **Files:** `src/app/pick-profile/page.tsx`
- **Resolution:** Styled the member standing badge on `/pick-profile` using authoritative `m.status === 'safe'` (with `>= 75` fallback only if `status` is absent).
- **Status:** Fixed (2026-12-29)

### BUG-056: `SocialRecapModal`, `TeamRadar`, `PersonalRadar`, and Dashboard Copy Hardcode `75%` / `50%` Thresholds
- **Severity:** Normal
- **Files:** `src/components/SocialRecapModal.tsx`, `src/components/charts/TeamRadar.tsx`, `src/components/charts/PersonalRadar.tsx`, `src/app/dashboard/page.tsx`, `src/app/leaderboard/page.tsx`, `src/app/member/[id]/page.tsx`
- **Resolution:** Passed `thresholds`, `pointsConfig`, `penaltyThreshold`, and backend `status`/`monthPenalty`/`penalty`/`isCompleteForPrize` into `SocialRecapModal`, `TeamRadar`, and `PersonalRadar` from all callers, and interpolated dynamic thresholds/points across all helper copy, tooltips, rings, and PNG/WhatsApp exports.
- **Status:** Fixed (2026-12-29)

### BUG-057: Missing `/favicon.ico` Asset Referenced by `public/manifest.json` & Browsers
- **Severity:** Normal
- **Files:** `public/favicon.ico`, `src/app/icon.svg`
- **Resolution:** Added valid 32×32 PNG-in-ICO `public/favicon.ico` and branded `src/app/icon.svg` so browser icon requests and `manifest.json` icons return HTTP `200`.
- **Status:** Fixed (2026-12-29)

### BUG-058: Admin Authorization Password Input Lacks Accessible `<label>` / `aria-label` & `autoComplete`
- **Severity:** Normal
- **Files:** `src/app/admin/page.tsx`
- **Resolution:** Added `<label htmlFor="admin-password-input">`, `id`, `aria-label="Admin Password"`, and `autoComplete="current-password"` to the Admin Authorization password field.
- **Status:** Fixed (2026-12-29)

### BUG-059: Long Member Names Overflow `.profile-tile` Cards in `/pick-profile`
- **Severity:** Normal
- **Files:** `src/app/pick-profile/page.tsx`, `src/app/globals.css`
- **Resolution:** Added `overflow: 'hidden'` + `textOverflow: 'ellipsis'` + `title={m.name}` on profile tile text and `overflow: hidden` on `.profile-tile`.
- **Status:** Fixed (2026-12-29)

### BUG-060: `SocialRecapModal` Opens External WhatsApp URL Without `noopener,noreferrer`
- **Severity:** Normal
- **Files:** `src/components/SocialRecapModal.tsx`
- **Resolution:** Passed `'noopener,noreferrer'` as the third argument to `window.open` in `handleOpenWhatsApp`.
- **Status:** Fixed (2026-12-29)
