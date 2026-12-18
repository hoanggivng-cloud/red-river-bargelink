import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { parse } from 'dotenv';
import { localResearchStartEnvironment } from '../src/auth/local-research-start.config';

try {
  const directory = resolve(__dirname, '..');
  const environment = localResearchStartEnvironment(
    process.env,
    parse(readFileSync(resolve(directory, '.env'))),
  );
  if (process.argv.includes('--check')) {
    console.log(
      'Local research configuration verified: authentication=session',
    );
  } else {
    console.log(
      'Starting local research login with the approved .env settings.',
    );
    const child = spawn(
      process.execPath,
      [require.resolve('@nestjs/cli/bin/nest.js'), 'start', '--watch'],
      { cwd: directory, env: environment, stdio: 'inherit' },
    );
    child.on('error', () => {
      console.error('Local research Backend could not start.');
      process.exitCode = 1;
    });
    child.on('exit', (code) => {
      process.exitCode = code ?? 1;
    });
    process.on('SIGINT', () => child.kill('SIGINT'));
    process.on('SIGTERM', () => child.kill('SIGTERM'));
  }
} catch {
  console.error(
    'Local research startup refused: check the approved Backend .env.',
  );
  process.exitCode = 1;
}
