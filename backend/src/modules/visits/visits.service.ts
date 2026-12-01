import type { PrismaClient } from '@prisma/client';
import { Errors } from '../../lib/errors';
import { canSeeAll, type AuthContext } from '../../types';
import { writeAudit } from '../audit/audit.service';
import type { CreateVisitBody } from './visits.schema';

export class VisitsService {
  constructor(private readonly prisma: PrismaClient) {}

  private async assertPatientAccess(actor: AuthContext, patientId: string) {
    const p = await this.prisma.patient.findUnique({ where: { id: patientId }, select: { workerId: true, deletedAt: true } });
    if (!p || p.deletedAt) throw Errors.notFound('Patient');
    if (!canSeeAll(actor.role) && p.workerId !== actor.workerId) throw Errors.forbidden();
  }

  /** Returns { visit, duplicate }. A repeated dedupeKey returns the existing visit (idempotent). */
  async create(actor: AuthContext, body: CreateVisitBody, requestId?: string) {
    await this.assertPatientAccess(actor, body.patientId);
    const workerId = body.workerId ?? actor.workerId;
    if (!canSeeAll(actor.role) && workerId !== actor.workerId) throw Errors.forbidden();

    if (body.dedupeKey) {
      const existing = await this.prisma.visit.findUnique({ where: { dedupeKey: body.dedupeKey } });
      if (existing) {
        await this.assertPatientAccess(actor, existing.patientId);
        return { visit: await this.get(actor, existing.id), duplicate: true };
      }
    }

    const { vitals, symptoms, ...visitFields } = body;
    const meta = { version: 1, createdByWorkerId: actor.workerId };
    await this.prisma.$transaction(async (tx) => {
      const visit = await tx.visit.create({ data: { ...visitFields, workerId, ...meta } });
      if (vitals.length) await tx.vital.createMany({ data: vitals.map((v) => ({ ...v, visitId: visit.id, ...meta })) });
      if (symptoms.length) await tx.symptom.createMany({ data: symptoms.map((s) => ({ ...s, visitId: visit.id, ...meta })) });
      await writeAudit(tx, {
        actorWorkerId: actor.workerId,
        entityType: 'visit',
        entityId: visit.id,
        action: 'create',
        after: { ...visit, transcript: visit.transcript ? '[stored]' : null, vitals, symptoms },
        requestId,
      });
    });
    return { visit: await this.get(actor, body.id), duplicate: false };
  }

  async get(actor: AuthContext, id: string) {
    const visit = await this.prisma.visit.findUnique({
      where: { id },
      include: {
        vitals: { where: { deletedAt: null }, orderBy: { createdAt: 'asc' } },
        symptoms: { where: { deletedAt: null }, orderBy: { createdAt: 'asc' } },
        patient: { select: { workerId: true } },
      },
    });
    if (!visit || visit.deletedAt) throw Errors.notFound('Visit');
    if (!canSeeAll(actor.role) && visit.patient.workerId !== actor.workerId) throw Errors.forbidden();
    const { patient: _p, ...rest } = visit;
    return rest;
  }
}
