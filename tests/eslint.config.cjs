const js = require('@eslint/js');
const globals = require('globals');

module.exports = [
  { ignores: ['test-results/**', 'playwright-report/**', 'node_modules/**'] },
  js.configs.recommended,
  { languageOptions: { globals: { ...globals.node, ...globals.browser } } },
];
