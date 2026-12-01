export type WorkerRole = 'ASHA' | 'SUPERVISOR' | 'ADMIN';

export interface AuthContext {
  workerId: string;
  role: WorkerRole;
  workerCode: string;
}

/** Supervisors and admins can see every patient; ASHAs only their own. */
export const canSeeAll = (role: WorkerRole) => role === 'SUPERVISOR' || role === 'ADMIN';
