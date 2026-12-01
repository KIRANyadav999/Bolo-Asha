/**
 * Android background sync via expo-background-task (WorkManager on Android).
 *
 * Platform limitations (documented in docs/SYNC.md):
 *  - Android decides when the task runs: minimum interval 15 min, deferred by Doze, battery saver,
 *    and OEM task killers common on budget phones. It is a best-effort catch-up, not real time.
 *  - Requires network constraints to be met; it does nothing offline (data stays queued).
 *  - In Expo Go background tasks are limited; use a development or release build to test.
 *  - Sync also runs when the app starts, comes to the foreground, or connectivity returns.
 */
import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { getDb } from '@/core/db/client';
import { runFullSync } from './syncService';

export const BACKGROUND_SYNC_TASK = 'bolo-asha-background-sync';

if (process.env.EXPO_OS !== 'web') {
  TaskManager.defineTask(BACKGROUND_SYNC_TASK, async () => {
    try {
      const db = await getDb();
      const r = await runFullSync(db);
      return r.status === 'failed' ? BackgroundTask.BackgroundTaskResult.Failed : BackgroundTask.BackgroundTaskResult.Success;
    } catch {
      return BackgroundTask.BackgroundTaskResult.Failed;
    }
  });
}

export async function registerBackgroundSync(): Promise<boolean> {
  if (process.env.EXPO_OS === 'web') return false;
  try {
    const status = await BackgroundTask.getStatusAsync();
    if (status === BackgroundTask.BackgroundTaskStatus.Restricted) return false;
    if (!(await TaskManager.isTaskRegisteredAsync(BACKGROUND_SYNC_TASK))) {
      await BackgroundTask.registerTaskAsync(BACKGROUND_SYNC_TASK, { minimumInterval: 15 });
    }
    return true;
  } catch {
    return false;
  }
}
