// DB integration suites (RUN_DB_INTEGRATION_TESTS=1) exercise catalogue and
// shipment writes against their own isolated local database. Writes are
// default-deny on every server, so this explicitly enables them for the jest
// e2e process only. NODE_ENV must stay "test": validateEnvironment refuses the
// flag anywhere else, and the guard also requires loopback clients.
process.env.NODE_ENV = 'test';
process.env.CATALOG_WRITES_ENABLED = 'true';
