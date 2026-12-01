/** Service container: one instance of each service per database connection. */
import type { Db } from '@/core/db/types';
import { SettingsRepository } from '@/core/db/settingsRepository';
import { PatientService } from '@/features/patients/patientService';
import { VisitService } from '@/features/visits/visitService';
import { AlertService, FollowUpService } from '@/features/alerts/alertService';
import { AuthService } from '@/features/auth/authService';
import { AudioService } from '@/features/speech/audioService';

export interface Services {
  db: Db;
  settings: SettingsRepository;
  patients: PatientService;
  visits: VisitService;
  alerts: AlertService;
  followUps: FollowUpService;
  auth: AuthService;
  audio: AudioService;
}

export function createServices(db: Db): Services {
  return {
    db,
    settings: new SettingsRepository(db),
    patients: new PatientService(db),
    visits: new VisitService(db),
    alerts: new AlertService(db),
    followUps: new FollowUpService(db),
    auth: new AuthService(db),
    audio: new AudioService(db),
  };
}
