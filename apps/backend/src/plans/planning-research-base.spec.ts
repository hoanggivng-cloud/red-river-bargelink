import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  prepareBaseResearchArtifacts,
  prepareBaseResearchRun,
} from './planning-research-base';
import {
  researchRoot,
  researchSelection,
} from './planning-research-base.test-fixture';
import { pinnedF5Input } from './planning-preparation.test-fixture';

describe('pinned BASE research integration', () => {
  it('prepares the exact approved export and retains the verified evidence digest', async () => {
    const { sourcePackage, prepared } = await prepareBaseResearchRun(
      researchRoot,
      researchSelection(),
    );
    expect(sourcePackage.f5_input).toEqual(pinnedF5Input());
    expect(prepared.snapshot.f5Input).toEqual(pinnedF5Input());
    expect(sourcePackage.source_bindings).toHaveLength(53);
    expect(
      prepared.snapshot.sourceLineage.sourceLock['base-research-package.v1'],
    ).toBe(sourcePackage.package_sha256);
  });
  it.each(['UNKNOWN', 'TV1_BASE_REVIEW_20261124'])(
    'rejects scenario %s',
    async (scenarioId) => {
      await expect(
        prepareBaseResearchRun(researchRoot, {
          ...researchSelection(),
          scenarioId,
        }),
      ).rejects.toThrow('scope or scenario');
    },
  );
  it('rejects production usage', async () => {
    await expect(
      prepareBaseResearchRun(researchRoot, {
        ...researchSelection(),
        usage: 'production' as 'research',
      }),
    ).rejects.toThrow('scope or scenario');
  });
  it.each([
    ['manifest.json', 'research_approved', 'self_approved'],
    ['f5_input.json', '5850000', '5850000.1'],
    ['tv1_input.approved.json', 'road_times', 'no_road_times'],
    [
      'tv1_parameters.approved.csv',
      'APPROVED_RESEARCH_ONLY',
      'PROPOSED_NOT_SIGNED',
    ],
    ['source_lock.json', 'sha256', 'other'],
  ])('rejects altered %s at its hash boundary', async (name, from, to) => {
    const read = async (path: string) => {
      const bytes = await readFile(join(researchRoot, path));
      if (
        !path.includes('/runs/base-control-approved') ||
        !path.endsWith('/' + name)
      )
        return bytes;
      const changed = bytes.toString().replace(from, to);
      expect(changed).not.toBe(bytes.toString());
      return Buffer.from(changed);
    };
    await expect(
      prepareBaseResearchArtifacts(read, researchSelection()),
    ).rejects.toThrow('SHA-256 mismatch');
  });
  it('rejects missing decision evidence', async () => {
    await expect(
      prepareBaseResearchArtifacts((path) => {
        if (path.endsWith('/decision.json'))
          throw new Error('missing decision');
        return readFile(join(researchRoot, path));
      }, researchSelection()),
    ).rejects.toThrow('missing decision');
  });
  it('requires a binding for every external ID', async () => {
    const options = researchSelection();
    delete options.uuidBindings.trips.SYN_J1;
    await expect(prepareBaseResearchRun(researchRoot, options)).rejects.toThrow(
      'UUID',
    );
  });
  it('rejects a valid UUID bound to the wrong trip', async () => {
    const options = researchSelection();
    const trips = options.uuidBindings.trips;
    [trips.SYN_J1, trips.SYN_J2] = [trips.SYN_J2, trips.SYN_J1];
    await expect(prepareBaseResearchRun(researchRoot, options)).rejects.toThrow(
      'incorrect research UUID',
    );
  });
});
