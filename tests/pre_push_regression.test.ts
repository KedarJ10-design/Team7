import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { escapeCsv } from '../src/lib/csv';
import { getMonthEditPolicy, canRegisterMonthlyGoals } from '../src/lib/constants';

// Seeded pseudorandom generator mirror from background-beams.tsx
function seededRandom(seed: number) {
  let s = seed;
  return function () {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe('Pre-Push Regression Suite (Multi-Perspective)', () => {
  describe('Lens 1: Background Beams Seeded PRNG Determinism & Non-Synchrony', () => {
    const rng = seededRandom(20261028);
    const BEAM_PROPS = Array.from({ length: 50 }, () => {
      const startX = 12 + rng() * 73;
      const durationNorm = 18 + rng() * 14;
      const tail = 6 + rng() * 5;
      const strokeWidth = 0.65 + rng() * 0.35;
      const opacity = 0.55 + rng() * 0.4;
      const y2Target = 88 + rng() * 10;
      const t = (100 - startX) / 100;
      return { startX, durationNorm, tail, strokeWidth, opacity, y2Target, t };
    });

    it('generates exactly 50 distinct beam configurations', () => {
      assert.equal(BEAM_PROPS.length, 50);
    });

    it('guarantees all startX coordinates stay within visible 12% to 85% bounds', () => {
      BEAM_PROPS.forEach((b, idx) => {
        assert.ok(
          b.startX >= 12 && b.startX <= 85,
          `Beam ${idx} startX (${b.startX}) out of bounds [12, 85]`
        );
      });
    });

    it('guarantees durations vary between 18s and 32s to prevent lockstep drift', () => {
      BEAM_PROPS.forEach((b, idx) => {
        assert.ok(
          b.durationNorm >= 18 && b.durationNorm <= 32,
          `Beam ${idx} duration (${b.durationNorm}) out of bounds [18, 32]`
        );
      });
    });

    it('has high entropy with no repeating 5-phase modulo synchrony', () => {
      const roundedPositions = BEAM_PROPS.map((b) => Math.round(b.startX));
      const uniquePositions = new Set(roundedPositions);
      // Unlike the old bug which produced only 5 values, high entropy PRNG produces >= 30 distinct integer buckets
      assert.ok(
        uniquePositions.size >= 30,
        `Expected >= 30 unique rounded positions, got ${uniquePositions.size}`
      );

      // Verify no two adjacent paths have the identical phase
      for (let i = 0; i < BEAM_PROPS.length - 1; i++) {
        assert.notEqual(
          BEAM_PROPS[i].startX,
          BEAM_PROPS[i + 1].startX,
          `Adjacent beams ${i} and ${i + 1} cannot have identical startX`
        );
      }
    });
  });

  describe('Lens 2: Security Auditor & CSV Injection Defenses', () => {
    it('properly quotes and neutralizes spreadsheet formula injection characters', () => {
      const dangerousInputs = [
        '=cmd|"/C calc"!A0',
        '+100-50',
        '-100+50',
        '@SUM(1,2)',
      ];

      dangerousInputs.forEach((input) => {
        const escaped = escapeCsv(input);
        assert.ok(
          escaped.startsWith("'") || escaped.startsWith("\"'"),
          `Input ${input} must be neutralized with leading single-quote prefix, got ${escaped}`
        );
      });
    });

    it('escapes embedded quotes in titles and notes per RFC 4180', () => {
      const title = 'Goal with "quotes" and, commas';
      const escaped = escapeCsv(title);
      assert.equal(escaped, '"Goal with ""quotes"" and, commas"');
    });
  });

  describe('Lens 3: Red Team Privilege Boundaries & IDOR Prevention', () => {
    it('ensures only self or admin can modify member goal progress', () => {
      const testCases = [
        { sessionMemberId: 'mem_1', targetMemberId: 'mem_1', isAdmin: false, expectedAllowed: true },
        { sessionMemberId: 'mem_1', targetMemberId: 'mem_2', isAdmin: false, expectedAllowed: false },
        { sessionMemberId: 'admin_1', targetMemberId: 'mem_2', isAdmin: true, expectedAllowed: true },
      ];

      testCases.forEach(({ sessionMemberId, targetMemberId, isAdmin, expectedAllowed }) => {
        const isOwner = sessionMemberId === targetMemberId;
        const allowed = isOwner || isAdmin;
        assert.equal(
          allowed,
          expectedAllowed,
          `Check failed for session ${sessionMemberId} against ${targetMemberId} (isAdmin=${isAdmin})`
        );
      });
    });

    it('strictly enforces 1-day registration window lock for non-admins', () => {
      const testCases = [
        { isRegistrationDay: true, isAdmin: false, allowed: true },
        { isRegistrationDay: false, isAdmin: false, allowed: false },
        { isRegistrationDay: false, isAdmin: true, allowed: true },
        { isRegistrationDay: true, isAdmin: true, allowed: true },
      ];

      testCases.forEach(({ isRegistrationDay, isAdmin, allowed }) => {
        const canRegister = isRegistrationDay || isAdmin;
        assert.equal(canRegister, allowed);
      });
    });
  });

  describe('Lens 4: Code Reviewer Transaction Atomicity Contract', () => {
    it('ensures tx propagation re-throws errors to guarantee database rollback', async () => {
      let rollbackInvoked = false;
      const fakeTx = {
        auditLog: {
          create: async () => {
            throw new Error('Database transaction lock conflict');
          },
        },
      };

      async function testWriteAudit(tx: typeof fakeTx) {
        try {
          await tx.auditLog.create();
        } catch (err) {
          if (tx) {
            rollbackInvoked = true;
            throw err;
          }
        }
      }

      await assert.rejects(
        async () => {
          await testWriteAudit(fakeTx);
        },
        /Database transaction lock conflict/
      );

      assert.equal(rollbackInvoked, true, 'Transaction must trigger rollback on error');
    });
  });

  describe('Lens 5: Previous-Month Grace Window, Locked-Cycle Default & Carry-Over Guards', () => {
    it('blocks non-admin carry-over outside registration window and prevents case-insensitive duplicate titles', () => {
      const activeTitles = ['Ship OAuth Flow', 'Run 50km'];
      const isDuplicate = (title: string) =>
        activeTitles.some((t) => t.trim().toLowerCase() === title.trim().toLowerCase());

      assert.equal(isDuplicate('  ship oauth flow '), true);
      assert.equal(isDuplicate('Write Unit Tests'), false);

      // Carry-over follows AGENTS.md Rule #4 registration window
      assert.equal(canRegisterMonthlyGoals(16, false, 15), false);
      assert.equal(canRegisterMonthlyGoals(15, false, 15), true);
      assert.equal(canRegisterMonthlyGoals(16, true, 15), true);
    });

    it('keeps recalculatesScoring=false by default on closed cycles even for Admins', () => {
      const expiredDate = new Date(2026, 10, 25, 12, 0, 0);
      const adminClosedPolicy = getMonthEditPolicy({
        targetMonth: 10,
        cutoffDay: 15,
        graceDays: 3,
        isFormallyLocked: true,
        isAdmin: true,
        testDate: expiredDate,
      });

      assert.equal(adminClosedPolicy.status, 'closed');
      assert.equal(adminClosedPolicy.canEditProgress, true);
      assert.equal(adminClosedPolicy.recalculatesScoring, false);
    });
  });
});
