// Private package placeholder is replaced ONLY inside the owner-controlled deployed
// Worker bundle. Never commit the plaintext executable to the public repository.
const PAYLOAD = 'KB_PRIVATE_SIGNED_INSTALLER_PAYLOAD_V1';
const SHA256 = '09f267f7c582948ebacb14af0f0a5c334194f77d1538aec302293370eda7fa76';
const SIZE = 2829232;
const VERSION = '2.0.1';
let verifiedPayload: Promise<Uint8Array | null> | undefined;

export function verifiedInstaller(): Promise<Uint8Array | null> {
  if (!verifiedPayload) verifiedPayload = (async () => {
    try {
      if (PAYLOAD.length !== Math.ceil(SIZE / 3) * 4) return null;
      const binary = atob(PAYLOAD);
      if (binary.length !== SIZE || binary.slice(0, 2) !== 'MZ') return null;
      const bytes = Uint8Array.from(binary, c => c.charCodeAt(0));
      const digest = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), x => x.toString(16).padStart(2, '0')).join('');
      return digest === SHA256 ? bytes : null;
    } catch { return null; }
  })();
  return verifiedPayload;
}

export async function pcInstallerStatus(approved?: string) {
  const prepared = Boolean(await verifiedInstaller());
  const available = prepared && approved === 'true';
  return { prepared, available, version: VERSION, sha256: SHA256,
    message: available
      ? 'The verified signed Windows installer is ready for owner download. Local publisher approval may still be required; cloud printing activation is separate.'
      : prepared
        ? 'The exact signed installer is staged privately. Publisher/security release approval is still required before download; live printing remains separately gated.'
        : 'The approved installer is not yet staged. Existing working agents and printer settings are unchanged.' };
}
