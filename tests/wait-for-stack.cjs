const { setTimeout: delay } = require('node:timers/promises');
const api = (process.env.TEST_API_URL ?? 'http://localhost:3000/api/v1').replace(/\/$/, '');

async function main() {
  const deadline = Date.now() + 60000;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(`${api}/health`, { signal: AbortSignal.timeout(3000) });
      const health = await response.json();
      if (response.ok && health.status === 'ok' && ['db', 'optimizer', 'ocr'].every(key => health[key] === 'up')) {
        console.log('Foundation stack ready: db / optimizer / ocr up');
        return;
      }
    } catch { /* Containers may still be starting. */ }
    await delay(1000);
  }
  throw new Error('Foundation stack did not become healthy within 60 seconds');
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
