// This is a rollout gate, not a replacement for authenticated branch keys or payment verification.
export function nativeReleaseEnabled(flag: string | undefined, approvedBranches: string | undefined, branchId: string): boolean {
  if (flag !== 'true' || !branchId || !approvedBranches) return false;
  try {
    const ids: unknown = JSON.parse(approvedBranches);
    if (!Array.isArray(ids) || ids.length === 0 || ids.some(id =>
      typeof id !== 'string' || id.length === 0 || id !== id.trim() || id === '*')) return false;
    return ids.includes(branchId);
  } catch {
    return false;
  }
}

export function nativeClaimAllowed(version: unknown, enabled: boolean): boolean {
  // Existing legacy agents do not send the native protocol field. Their existing
  // authentication and queue eligibility checks remain unchanged during rollout.
  return version === undefined || (version === 3 && enabled);
}
