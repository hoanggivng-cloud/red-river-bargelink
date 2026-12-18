/** Explicit opt-in for a named local research database; never production/LAN. */
export function localResearchAuthDatabase(
  env: Record<string, unknown>,
  database: URL,
): boolean {
  const name = decodeURIComponent(database.pathname.slice(1));
  return (
    env.NODE_ENV === 'development' &&
    env.AUTH_LOCAL_RESEARCH_CONFIRM === 'ENABLE_LOCAL_RESEARCH_AUTH' &&
    env.AUTH_LOCAL_RESEARCH_DATABASE === name &&
    /^bargelink_tv2_live_research_\d{8}$/.test(name) &&
    ['postgres:', 'postgresql:'].includes(database.protocol) &&
    database.hostname === '127.0.0.1' &&
    database.port !== '' &&
    !['55434', '55439'].includes(database.port) &&
    database.search === '' &&
    database.hash === ''
  );
}
