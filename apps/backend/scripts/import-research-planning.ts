import { createHash } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../src/prisma/prisma.service';
import { Prisma } from '../src/generated/prisma/client';
import {
  Bindings,
  jsonHash,
  loadResearchPackage,
  MANIFEST_SHA256,
  PACKAGE_ID,
} from '../src/research-planning/research-package';

function stableId(key: string): string {
  const hash = createHash('sha256')
    .update(`${PACKAGE_ID}:${key}`)
    .digest('hex');
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-a${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

async function main() {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is required');
  const target = new URL(databaseUrl);
  if (
    target.hostname !== '127.0.0.1' ||
    !target.pathname.startsWith('/bargelink_tv2_live_')
  )
    throw new Error(
      'Import requires an isolated loopback bargelink_tv2_live_* database',
    );
  const registry = loadResearchPackage();
  const prisma = new PrismaService(
    new ConfigService({ DATABASE_URL: databaseUrl }),
  );
  try {
    let imported = 0;
    let skipped = 0;
    for (const id of registry.ids) {
      const files = registry.readScenario(id);
      await prisma.$transaction(
        async (tx) => {
          const existing = await tx.researchScenario.findUnique({
            where: { id },
          });
          if (existing) {
            if (
              existing.manifestSha256 !== MANIFEST_SHA256 ||
              jsonHash(existing.sourceSnapshot) !== jsonHash(files)
            )
              throw new Error(`Scenario conflict: ${id}`);
            skipped++;
            return;
          }
          const nodes = await tx.diemNut.findMany({
            select: { id: true, code: true },
          });
          const node = (code: string) => {
            const found = nodes.find((n) => n.code === code);
            if (!found)
              throw new Error(`Import TV2 coordinates first: ${code}`);
            return found.id;
          };
          const sourceName = `${PACKAGE_ID}/${id}; SYNTHETIC; NOT_VERIFIED_RESEARCH_ONLY`;
          const route = await tx.tuyen.upsert({
            where: { code: 'HYBRID_RESEARCH_ICD001_PORT001_BERTH' },
            update: {},
            create: {
              id: stableId('waterway-route'),
              code: 'HYBRID_RESEARCH_ICD001_PORT001_BERTH',
              originNodeId: node('ICD001_BERTH'),
              destinationNodeId: node('PORT001_BERTH'),
              mode: 'waterway',
              distanceKm: null,
              durationHours: null,
              dataLabel: 'synthetic',
              sourceName: `${PACKAGE_ID}; research only; no approved route geometry`,
            },
          });
          const bindings: Bindings = { shipments: {}, trips: {} };
          for (const s of files.input.model.shipments) {
            const uuid = stableId(s.id);
            await tx.loHang.create({
              data: {
                id: uuid,
                referenceCode: s.id,
                originNodeId: node(s.park),
                // Explicit research mapping: source terminal PORT001 → catalog road gate.
                destinationNodeId: node('PORT001_GATE'),
                containers20ft: s.n20,
                containers40ft: s.n40,
                readyAt: new Date(s.ready_at),
                cutoffAt: new Date(s.cutoff_at),
                dataLabel: 'synthetic',
                sourceName,
              },
            });
            bindings.shipments[s.id] = uuid;
          }
          for (const t of files.input.model.trips) {
            const uuid = stableId(t.id);
            await tx.chuyenSaLan.create({
              data: {
                id: uuid,
                code: t.id,
                routeId: route.id,
                departsAt: new Date(t.departure_at),
                arrivesAt: new Date(t.arrival_at),
                capacityTeu: t.capacity_teu,
                season: files.scenario.season,
                fullCharter: t.chartered,
                dataLabel: 'synthetic',
                sourceName,
              },
            });
            bindings.trips[t.id] = uuid;
          }
          const validFrom = new Date(files.scenario.week_start_utc);
          const validTo = new Date(validFrom.getTime() + 7 * 86400000);
          const prices = [
            ...files.input.model.shipments.map((s) => ({
              code: `${s.id}:ROAD`,
              amount: s.truck_vnd_per_container,
              mode: 'road' as const,
              basis: 'per_container' as const,
              kind: 'linehaul' as const,
            })),
            ...files.input.model.pairs.map((p) => ({
              code: `${p.shipment}:${p.trip.split('_').at(-1)}:BARGE`,
              amount: p.multimodal_vnd_per_container,
              mode: 'waterway' as const,
              basis: 'per_container' as const,
              kind: 'variable' as const,
            })),
            ...files.input.model.trips.map((t) => ({
              code: `${t.id}:FIXED`,
              amount: t.fixed_vnd,
              mode: 'waterway' as const,
              basis: 'per_trip' as const,
              kind: 'fixed_trip' as const,
            })),
          ];
          for (const price of prices) {
            await tx.bieuPhi.create({
              data: {
                id: stableId(price.code),
                code: price.code,
                name: `Research scenario coefficient ${price.code}`,
                mode: price.mode,
                basis: price.basis,
                feeKind: price.kind,
                amountVnd: price.amount,
                dataLabel: 'synthetic',
                sourceName,
                validFrom,
                validTo,
              },
            });
          }
          await tx.researchScenario.create({
            data: {
              id,
              packageId: PACKAGE_ID,
              manifestSha256: MANIFEST_SHA256,
              sourceSnapshot: JSON.parse(
                JSON.stringify(files),
              ) as Prisma.InputJsonObject,
              uuidBindings: bindings as unknown as Prisma.InputJsonObject,
            },
          });
          imported++;
        },
        { timeout: 30000 },
      );
    }
    console.log(
      JSON.stringify({ imported, skipped, scenarios: registry.ids.length }),
    );
  } finally {
    await prisma.$disconnect();
  }
}
main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
