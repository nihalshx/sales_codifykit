import * as BackgroundTask from 'expo-background-task';
import * as TaskManager from 'expo-task-manager';
import { flushQueue, loadToken } from './api';
import { syncCallLog } from './calllog';

export const SYNC_TASK = 'ck-calllog-sync';

// Runs even when the app is closed (WorkManager, survives restarts).
TaskManager.defineTask(SYNC_TASK, async () => {
  try {
    if (!(await loadToken())) return BackgroundTask.BackgroundTaskResult.Success;
    await flushQueue();
    await syncCallLog();
    return BackgroundTask.BackgroundTaskResult.Success;
  } catch {
    return BackgroundTask.BackgroundTaskResult.Failed;
  }
});

export async function registerBackgroundSync() {
  const status = await BackgroundTask.getStatusAsync();
  if (status !== BackgroundTask.BackgroundTaskStatus.Available) return;
  if (!(await TaskManager.isTaskRegisteredAsync(SYNC_TASK))) {
    await BackgroundTask.registerTaskAsync(SYNC_TASK, { minimumInterval: 15 });
  }
}

export async function unregisterBackgroundSync() {
  if (await TaskManager.isTaskRegisteredAsync(SYNC_TASK)) await BackgroundTask.unregisterTaskAsync(SYNC_TASK);
}
