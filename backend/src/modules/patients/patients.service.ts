import type { PrismaClient, Prisma } from '@prisma/client';
import { z } from 'zod';
import { Errors } from '../../lib/errors';
import { canSeeAll, type AuthContext } from '../../types';
import { writeAudit, toJson } from '../audit/audit.service';
import { CreatePatientBody, ListPatientsQuery, UpdatePatientBody } from './patients.schema';

export class PatientsService {
  constructor(private readonly prisma: PrismaClient) {}

  async list(actor: AuthContext, q: z.infer<typeof ListPatientsQuery>) {
    const where: Prisma.PatientWhereInput = {
      ...(canSeeAll(actor.role) ? {} : { workerId: actor.workerId }),
      ...(q.category ? { category: q.category } : {}),
      ...(q.includeDeleted === 'true' ? {} : { deletedAt: null }),
    };
    return this.prisma.patient.findMany({ where, orderBy: { updatedAt: 'desc' }, take: 500 });
  }

  async get(actor: AuthContext, id: string) {
    const p = await this.prisma.patient.findUnique({ where: { id } });
    if (!p || p.deletedAt) throw Errors.notFound('Patient');
    if (!canSeeAll(actor.role) && p.workerId !== actor.workerId) throw Errors.forbidden();
    return p;
  }

  async create(actor: AuthContext, body: z.infer<typeof CreatePatientBody>, requestId?: string) {
    const workerId = body.workerId ?? actor.workerId;
    if (!canSeeAll(actor.role) && workerId !== actor.workerId) throw Errors.forbidden('ASHA workers can only create their own patients');
    return this.prisma.$transaction(async (tx) => {
      const created = await tx.patient.create({
        data: { ...body, workerId, version: 1, createdByWorkerId: actor.workerId },
      });
      await writeAudit(tx, { actorWorkerId: actor.workerId, entityType: 'patient', entityId: created.id, action: 'create', after: created, requestId });
      return created;
    });
  }

  async update(actor: AuthContext, id: string, body: z.infer<typeof UpdatePatientBody>, requestId?: string) {
    const existing = await this.get(actor, id);
    const { version, ...fields } = body;
    const workerId = fields.workerId ?? existing.workerId;
    if (!canSeeAll(actor.role) && workerId !== actor.workerId) throw Errors.forbidden('Cannot reassign patient to another worker');
    if (version !== existing.version) {
      throw Errors.conflict('VERSION_CONFLICT', 'Record was modified by someone else', { serverRecord: toJson(existing) });
    }
    return this.prisma.$transaction(async (tx) => {
      const res = await tx.patient.updateMany({
        where: { id, version },
        data: {
          ...fields,
          workerId,
          // PUT is a full replacement: omitted optional fields are cleared.
          age: fields.age ?? null,
          dateOfBirth: fields.dateOfBirth ?? null,
          phone: fields.phone ?? null,
          householdId: fields.householdId ?? null,
          notes: fields.notes ?? null,
          version: version + 1,
        },
      });
      if (res.count === 0) {
        const current = await tx.patient.findUnique({ where: { id } });
        throw Errors.conflict('VERSION_CONFLICT', 'Record was modified by someone else', { serverRecord: toJson(current) });
      }
      const updated = await tx.patient.findUniqueOrThrow({ where: { id } });
      await writeAudit(tx, { actorWorkerId: actor.workerId, entityType: 'patient', entityId: id, action: 'update', before: existing, after: updated, requestId });
      return updated;
    });
  }
}
