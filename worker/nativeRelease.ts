// The native protocol is gated independently from the public web release.
export function nativeReleaseEnabled(flag: string | undefined, approvedBranches: string | undefined, branchId: string) {
  if (flag !== 'true' || !branchId || !approvedBranches) return false;
  try {
    const ids: unknown = JSON.parse(approvedBranches);
    return Array.isArray(ids) && ids.length > 0 && ids.every(id => typeof id === 'string' && id.length > 0 && id === id.trim() && id !== '*') && ids.includes(branchId);
  } catch { return false; }
}
export function nativeClaimAllowed(version: unknown, enabled: boolean) {
  return version === undefined || (version === 3 && enabled);
}
