import { NextResponse } from 'next/server';
import { prisma } from '@/lib/prisma';
import { getSession } from '@/lib/session';
import { resolveAuditActorId, writeAuditLog } from '@/lib/audit';
import { parseJsonObject } from '@/lib/http';
import { isStrictInt, validateThresholds, validatePenaltyPoints } from '@/lib/validation';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const session = await getSession();
    if (!session.isLoggedIn) {
      return NextResponse.json({ error: 'Authentication required' }, { status: 401 });
    }

    const settings = await prisma.teamSettings.findUnique({
      where: { id: 'singleton' },
    });

    if (!settings) {
      return NextResponse.json({ error: 'Settings not initialized' }, { status: 404 });
    }

    // REDACT sensitive bcrypt password hashes before sending to client
    const { passwordHash: _passwordHash, adminPasswordHash: _adminPasswordHash, ...safeSettings } = settings;
    void _passwordHash;
    void _adminPasswordHash;
    return NextResponse.json({ settings: safeSettings });
  } catch (error) {
    console.error('Fetch settings error:', error);
    return NextResponse.json({ error: 'Failed to retrieve settings' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  try {
    const session = await getSession();
    if (!session.isAdmin) {
      return NextResponse.json({ error: 'Admin authorization required' }, { status: 403 });
    }

    const parsed = await parseJsonObject(request);
    if (!parsed.ok) return parsed.response;
    const body = parsed.data;

    // Validate only the fields present in the partial PATCH payload before entering the transaction
    const updateData: {
      cutoffDay?: number;
      graceDays?: number;
      thresholds?: string;
      penaltyPoints?: string;
      penaltyThreshold?: number;
      pinsEnabled?: boolean;
      selfEditOnly?: boolean;
    } = {};

    if (body.cutoffDay !== undefined) {
      if (!isStrictInt(body.cutoffDay, 1, 28)) {
        return NextResponse.json({ error: 'Cutoff day must be an integer between 1 and 28' }, { status: 400 });
      }
      updateData.cutoffDay = body.cutoffDay;
    }

    if (body.graceDays !== undefined) {
      if (!isStrictInt(body.graceDays, 0, 14)) {
        return NextResponse.json({ error: 'Grace window must be an integer between 0 and 14 days' }, { status: 400 });
      }
      updateData.graceDays = body.graceDays;
    }

    if (body.penaltyThreshold !== undefined) {
      if (!isStrictInt(body.penaltyThreshold, 1, 10000)) {
        return NextResponse.json({ error: 'Penalty threshold must be an integer between 1 and 10000' }, { status: 400 });
      }
      updateData.penaltyThreshold = body.penaltyThreshold;
    }

    if (body.pinsEnabled !== undefined) {
      if (typeof body.pinsEnabled !== 'boolean') {
        return NextResponse.json({ error: 'pinsEnabled must be a boolean' }, { status: 400 });
      }
      updateData.pinsEnabled = body.pinsEnabled;
    }

    if (body.selfEditOnly !== undefined) {
      if (typeof body.selfEditOnly !== 'boolean') {
        return NextResponse.json({ error: 'selfEditOnly must be a boolean' }, { status: 400 });
      }
      updateData.selfEditOnly = body.selfEditOnly;
    }

    if (body.thresholds !== undefined) {
      if (!validateThresholds(body.thresholds)) {
        return NextResponse.json(
          { error: 'Thresholds must specify safe > warning >= danger within 0–100' },
          { status: 400 }
        );
      }
      const t = body.thresholds as { safe: number; warning: number; danger: number };
      updateData.thresholds = JSON.stringify({
        safe: t.safe,
        warning: t.warning,
        danger: t.danger,
      });
    }

    if (body.penaltyPoints !== undefined) {
      if (!validatePenaltyPoints(body.penaltyPoints)) {
        return NextResponse.json(
          { error: 'Penalty points must specify integers (0–1000) for safe, warning, danger, and notStarted' },
          { status: 400 }
        );
      }
      const p = body.penaltyPoints as {
        safe: number;
        warning: number;
        danger: number;
        notStarted: number;
      };
      updateData.penaltyPoints = JSON.stringify({
        safe: p.safe,
        warning: p.warning,
        danger: p.danger,
        notStarted: p.notStarted,
      });
    }

    const updated = await prisma.$transaction(async (tx) => {
      const existing = await tx.teamSettings.findUnique({ where: { id: 'singleton' } });
      if (!existing) {
        throw new Error('SETTINGS_NOT_FOUND');
      }

      const upd =
        Object.keys(updateData).length > 0
          ? await tx.teamSettings.update({
              where: { id: 'singleton' },
              data: updateData,
            })
          : existing;

      const actorId = await resolveAuditActorId(tx, session.memberId);
      if (actorId && Object.keys(updateData).length > 0) {
        await writeAuditLog(
          {
            actorId,
            entity: 'settings',
            entityId: 'singleton',
            action: 'override',
            oldValue: {
              cutoffDay: existing.cutoffDay,
              graceDays: existing.graceDays,
              pinsEnabled: existing.pinsEnabled,
              selfEditOnly: existing.selfEditOnly,
              penaltyThreshold: existing.penaltyThreshold,
            },
            newValue: {
              cutoffDay: upd.cutoffDay,
              graceDays: upd.graceDays,
              pinsEnabled: upd.pinsEnabled,
              selfEditOnly: upd.selfEditOnly,
              penaltyThreshold: upd.penaltyThreshold,
            },
          },
          tx
        );
      }

      return upd;
    });

    const { passwordHash: _p, adminPasswordHash: _ap, ...safeUpdated } = updated;
    void _p;
    void _ap;
    return NextResponse.json({ success: true, settings: safeUpdated });
  } catch (error: unknown) {
    if (error instanceof Error && error.message === 'SETTINGS_NOT_FOUND') {
      return NextResponse.json({ error: 'Settings not initialized' }, { status: 404 });
    }
    console.error('Update settings error:', error);
    return NextResponse.json({ error: 'Failed to update settings' }, { status: 500 });
  }
}
