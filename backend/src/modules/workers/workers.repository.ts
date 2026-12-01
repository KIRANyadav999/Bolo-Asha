import type { PrismaClient } from '@prisma/client';
import type { WorkerRole } from '../../types';

export interface WorkerRecord {
  id: string;
  workerCode: string;
  name: string;
  phone: string | null;
  passwordHash: string;
  role: WorkerRole;
  village: string | null;
  subcentre: string | null;
  language: string;
}

export interface WorkerRepository {
  findByCode(workerCode: string): Promise<WorkerRecord | null>;
  findById(id: string): Promise<WorkerRecord | null>;
  list(): Promise<WorkerRecord[]>;
}

export class PrismaWorkerRepository implements WorkerRepository {
  constructor(private readonly prisma: PrismaClient) {}
  findByCode(workerCode: string) {
    return this.prisma.ashaWorker.findUnique({ where: { workerCode } });
  }
  findById(id: string) {
    return this.prisma.ashaWorker.findUnique({ where: { id } });
  }
  list() {
    return this.prisma.ashaWorker.findMany({ orderBy: { workerCode: 'asc' } });
  }
}

/** Public projection: never exposes passwordHash. */
export function toPublicWorker(w: WorkerRecord) {
  return {
    id: w.id,
    workerCode: w.workerCode,
    name: w.name,
    role: w.role,
    village: w.village,
    subcentre: w.subcentre,
    language: w.language,
  };
}
