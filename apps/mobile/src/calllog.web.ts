// The iPhone web app can't read the call log; durations are estimated instead (§9).
export const isCallLogAvailable = () => false;
export const hasCallLogPermission = () => false;
export async function requestCallPermissions() {
  return true;
}
export async function findCall() {
  return null;
}
export async function refreshLeadNumbers(): Promise<string[]> {
  return [];
}
export async function syncCallLog() {
  return 0;
}
