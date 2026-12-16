import { ConflictException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';

type Db = Pick<Prisma.TransactionClient, '$queryRaw'>;

/**
 * The 30 research scenarios (671 synthetic shipments) are pinned by
 * research_scenario.uuidBindings and manifest hashes. Authenticated F1/F2
 * writes must never change or delete them, or the locations they use.
 */
export async function assertShipmentNotResearchBound(
  db: Db,
  shipmentId: string,
): Promise<void> {
  const rows = await db.$queryRaw<Array<{ bound: boolean }>>(Prisma.sql`
    SELECT EXISTS (
      SELECT 1 FROM "research_scenario" r,
        jsonb_each_text(r."uuidBindings" -> 'shipments') b
      WHERE b.value = ${shipmentId}
    ) AS "bound"
  `);
  if (rows[0]?.bound)
    throw new ConflictException({
      code: 'RESEARCH_SHIPMENT_IMMUTABLE',
      message:
        'This shipment belongs to a pinned research scenario and cannot be changed or deleted.',
    });
}

export async function assertLocationMutable(
  db: Db,
  locationId: string,
): Promise<void> {
  const rows = await db.$queryRaw<
    Array<{ tv2: boolean; research: boolean }>
  >(Prisma.sql`
    SELECT
      ("tv2_provenance" IS NOT NULL) AS "tv2",
      EXISTS (
        SELECT 1 FROM "lo_hang" l, "research_scenario" r,
          jsonb_each_text(r."uuidBindings" -> 'shipments') b
        WHERE b.value = l."id"::text
          AND (l."diem_di_id" = d."id" OR l."diem_den_id" = d."id")
      ) AS "research"
    FROM "diem_nut" d WHERE d."id" = ${locationId}::uuid
  `);
  if (rows[0]?.tv2)
    throw new ConflictException({
      code: 'LOCATION_TV2_PROVENANCE_IMMUTABLE',
      message:
        'TV2 locations keep their recorded provenance; they are not edited through the catalog API.',
    });
  if (rows[0]?.research)
    throw new ConflictException({
      code: 'LOCATION_RESEARCH_BOUND_IMMUTABLE',
      message:
        'This location is used by pinned research scenario shipments and cannot be changed or deleted.',
    });
}
