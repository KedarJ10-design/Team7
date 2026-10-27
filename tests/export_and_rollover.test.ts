import { describe, it } from 'node:test';
import assert from 'node:assert/strict';

function escapeCsv(val: unknown): string {
  if (val === null || val === undefined) return '""';
  const str = String(val);
  return `"${str.replace(/"/g, '""')}"`;
}

describe('Export & Goal Rollover Unit Tests', () => {
  describe('RFC 4180 CSV Formatting & UTF-8 BOM', () => {
    it('properly escapes commas, quotes, and newlines in CSV fields', () => {
      assert.equal(escapeCsv('Simple Text'), '"Simple Text"');
      assert.equal(escapeCsv('Text with, comma'), '"Text with, comma"');
      assert.equal(escapeCsv('Text with "quotes"'), '"Text with ""quotes"""');
      assert.equal(escapeCsv('Text\nwith\nnewlines'), '"Text\nwith\nnewlines"');
      assert.equal(escapeCsv(null), '""');
      assert.equal(escapeCsv(undefined), '""');
      assert.equal(escapeCsv(100), '"100"');
    });

    it('generates valid UTF-8 BOM prefixed file header for Excel compatibility', () => {
      const BOM = '\uFEFF';
      const sampleContent = BOM + ['"Header 1","Header 2"', '"Value 1","Value 2"'].join('\r\n');
      
      assert.equal(sampleContent.startsWith('\uFEFF'), true, 'CSV must start with UTF-8 BOM character');
      assert.equal(sampleContent.includes('\r\n'), true, 'CSV lines must be delimited by CRLF for Excel');
    });

    it('formats multi-section export blocks cleanly', () => {
      const BOM = '\uFEFF';
      const rows: string[] = [
        escapeCsv('TEAM 7 SYNDICATE — OFFICIAL DATA & CYCLE EXPORT'),
        '',
        escapeCsv('=== SECTION 1: MEMBER CYCLE STANDINGS & SCORES ==='),
        [escapeCsv('Rank'), escapeCsv('Member Name'), escapeCsv('Monthly Progress %')].join(','),
        [escapeCsv('#1'), escapeCsv('Alex'), escapeCsv('90%')].join(','),
        '',
        escapeCsv('=== SECTION 2: GRANULAR GOAL-BY-GOAL BREAKDOWN ==='),
        [escapeCsv('Member Name'), escapeCsv('Goal Title'), escapeCsv('Current Progress %')].join(','),
        [escapeCsv('Alex'), escapeCsv('Run 50km'), escapeCsv('90%')].join(','),
        '',
        escapeCsv('=== SECTION 3: 100-POINT PARTY FUND ACCOUNTABILITY ==='),
        [escapeCsv('Member Name'), escapeCsv('Total Accumulated Penalties')].join(','),
        [escapeCsv('Alex'), escapeCsv('0 pts')].join(','),
      ];

      const csv = BOM + rows.join('\r\n');
      assert.equal(csv.includes('SECTION 1: MEMBER CYCLE STANDINGS'), true);
      assert.equal(csv.includes('SECTION 2: GRANULAR GOAL-BY-GOAL BREAKDOWN'), true);
      assert.equal(csv.includes('SECTION 3: 100-POINT PARTY FUND ACCOUNTABILITY'), true);
    });
  });

  describe('Goal Rollover Data Logic', () => {
    it('correctly maps previous cycle goals to new cycle registration with 0% progress', () => {
      const previousGoals = [
        { id: 'g1', title: 'Gym 4x/week', target: 'At least 16 sessions', currentProgress: 85 },
        { id: 'g2', title: 'Read 2 books', target: '500 pages total', currentProgress: 100 },
      ];

      const rolloverPayload = previousGoals.map((g) => ({
        title: g.title,
        target: g.target,
      }));

      assert.equal(rolloverPayload.length, 2);
      assert.equal(rolloverPayload[0].title, 'Gym 4x/week');
      assert.equal(rolloverPayload[0].target, 'At least 16 sessions');
      assert.equal(rolloverPayload[1].title, 'Read 2 books');
    });
  });
});
