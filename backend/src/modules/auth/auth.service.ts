import bcrypt from 'bcryptjs';
import { Errors } from '../../lib/errors';
import { signAccessToken } from '../../lib/jwt';
import { toPublicWorker, WorkerRepository } from '../workers/workers.repository';

// Used to keep timing similar when the worker code does not exist.
const DUMMY_HASH = bcrypt.hashSync('not-a-real-pin', 10);

export class AuthService {
  constructor(
    private readonly workers: WorkerRepository,
    private readonly jwt: { secret: string; expiresIn: string },
  ) {}

  async login(workerCode: string, pin: string) {
    const worker = await this.workers.findByCode(workerCode);
    const ok = await bcrypt.compare(pin, worker?.passwordHash ?? DUMMY_HASH);
    if (!worker || !ok) throw Errors.invalidCredentials();
    const { token, expiresIn } = signAccessToken(
      { sub: worker.id, role: worker.role, workerCode: worker.workerCode },
      this.jwt.secret,
      this.jwt.expiresIn,
    );
    return { accessToken: token, tokenType: 'Bearer' as const, expiresIn, worker: toPublicWorker(worker) };
  }
}
