// The authorized installer is injected only when building the private Worker release.
// No executable or signing material belongs in the public GitHub repository.
declare const __KB_SIGNED_INSTALLER_BASE64__: string;
const SHA256 = '09f267f7c582948ebacb14af0f0a5c334194f77d1538aec302293370eda7fa76';
const SIZE = 2829232;
const VERSION = '2.0.1';
let verifiedPayload: Promise<Uint8Array<ArrayBuffer> | null> | undefined;
export function verifiedInstaller() {
  if (!verifiedPayload) verifiedPayload = (async () => {
    try {
      const payload = typeof __KB_SIGNED_INSTALLER_BASE64__ === 'string' ? __KB_SIGNED_INSTALLER_BASE64__ : '';
      if (payload.length !== Math.ceil(SIZE / 3) * 4) return null;
      const binary = atob(payload);
      if (binary.length !== SIZE || binary.slice(0, 2) !== 'MZ') return null;
      const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
      const actual = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), x=>x.toString(16).padStart(2,'0')).join('');
      return actual === SHA256 ? bytes : null;
    } catch { return null; }
  })();
  return verifiedPayload;
}
export async function pcInstallerStatus(approved?: string) {
  const prepared = Boolean(await verifiedInstaller()), available = prepared && approved === 'true';
  return { prepared, available, version: VERSION, sha256: SHA256, message: available ? 'The verified signed Windows installer is ready for owner download. Local publisher approval may still be required; cloud printing activation is separate.' : prepared ? 'The exact signed installer is staged privately. Publisher/security release approval is required before download.' : 'The authorized signed installer is not included in this build.' };
}
