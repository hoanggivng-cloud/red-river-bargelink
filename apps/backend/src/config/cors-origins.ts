/** Explicit browser origins; legacy single-origin configuration stays supported. */
export function parseFrontendOrigins(env: Record<string, unknown>): string[] {
  const raw =
    env.FRONTEND_ORIGINS ??
    env.FRONTEND_ORIGIN ??
    'http://localhost:5173,http://127.0.0.1:5173';
  if (typeof raw !== 'string') throw new Error('Invalid FRONTEND_ORIGINS');
  const origins = raw.split(',').map((value) => value.trim());
  for (const value of origins) {
    let url: URL;
    try {
      url = new URL(value);
    } catch {
      throw new Error('Invalid FRONTEND_ORIGINS');
    }
    if (
      !['http:', 'https:'].includes(url.protocol) ||
      url.origin !== value ||
      url.hostname.includes('*') ||
      url.username ||
      url.password
    )
      throw new Error('FRONTEND_ORIGINS must contain exact HTTP(S) origins');
  }
  return [...new Set(origins)];
}

/** EIR demo mutations additionally require a loopback browser origin.
 * Uses the already parsed CORS allowlist, including legacy configuration.
 * General CORS support for LAN/staging does not grant EIR mutation permission.
 */
export function isApprovedLocalDemoOrigin(
  origin: string | undefined,
  approvedOrigins: readonly string[],
): boolean {
  return Boolean(
    origin &&
    approvedOrigins.includes(origin) &&
    ['localhost', '127.0.0.1', '[::1]'].includes(new URL(origin).hostname),
  );
}
