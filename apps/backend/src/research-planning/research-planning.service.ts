import {
  grossAdmissionSnapshot,
  admissionFingerprint,
  checkGrossAdmission,
  checkStoredAdmission,
  CONSERVATIVE_GROSS,
  type AdmissionSnapshot,
} from './gross-admission';
import {
  BadGatewayException,
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  Optional,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SavedAllRoadService } from './saved-all-road.service';
import { randomUUID } from 'node:crypto';
import { isUUID } from 'class-validator';
import { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { PlansService } from '../plans/plans.service';
import { CreateResearchPlanDto } from './research-plan.dto';
import {
  Bindings,
  digest,
  jsonHash,
  loadResearchPackage,
  MANIFEST_SHA256,
  PACKAGE_ID,
  ResearchFiles,
  researchPrices,
  selectResearchInput,
} from './research-package';
import {
  validateResearchReply,
  validateAlignmentComparison,
  ResearchReply,
} from './research-result';
import { parseExactVnd, toDatabaseVnd } from '../plans/planning-primitives';
import {
  parseLosslessJson,
  validateF4Response,
  validateF4Request,
} from '../integrations/f4-wire';
import {
  ResearchBreakevenDto,
  ResearchBreakevenOptionsDto,
} from './research-plan.dto';
import { buildResearchBreakeven } from './research-breakeven';
import { researchTripEligibility } from './research-breakeven-eligibility';
import { researchBreakevenAssessment } from './research-breakeven-result';
import {
  alignedResearchInput,
  ALIGNMENT_ID,
  ALIGNMENT_VARIANTS,
} from './research-cost-alignment';
import {
  loadCostRegistry,
  costRegistrySettings,
  REGISTRY_DIRECTORY,
  REGISTRY_SHA,
} from './research-cost-registry';

const json = (value: unknown) =>
  JSON.parse(JSON.stringify(value)) as Prisma.InputJsonObject;

@Injectable()
export class ResearchPlanningService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly plans: PlansService,
    @Optional() private readonly allRoad?: SavedAllRoadService,
  ) {}

  async costComparison(planId: string) {
    const plan = await this.prisma.keHoach.findUnique({
      where: { id: planId },
    });
    if (!plan) throw new NotFoundException('Plan not found');
    if (jsonHash(plan.inputSnapshot) !== plan.inputSnapshotSha256)
      throw new ConflictException('Stored input snapshot digest mismatch');
    const snapshot = plan.inputSnapshot as unknown as {
      costAlignment?: Record<string, unknown>;
      f5Input: import('./research-package').F5Input;
      inputHash: string;
      request: CreateResearchPlanDto;
      admissionPolicy?: AdmissionSnapshot;
      sourceSnapshot?: ResearchFiles;
    };
    const output = plan.outputSnapshot as unknown as ResearchReply;
    if (!snapshot.costAlignment || !output?.cost_comparison)
      throw new NotFoundException(
        'This plan has no experimental TLC comparison; legacy costs are preserved.',
      );
    if (snapshot.f5Input?.data_status !== 'synthetic')
      throw new ConflictException(
        'Only synthetic research comparisons are readable.',
      );
    if (
      jsonHash(snapshot.f5Input) !== snapshot.inputHash ||
      output.input_sha256 !== snapshot.inputHash
    )
      throw new ConflictException('Stored comparison input mismatch');
    const admissionPolicyVersion = checkStoredAdmission(snapshot, output);
    validateAlignmentComparison(
      output,
      snapshot.f5Input,
      snapshot.request.epsilonKgco2e,
      snapshot.request.deltaVnd,
    );
    const ledger = snapshot.costAlignment.ledger as {
      shipment: string;
      trip: string;
      lines: {
        id: string;
        mode: string;
        basis: string;
        wireItemId?: string;
        quantity: number;
        unitAmountVnd: number;
        name: string;
        sourceIds: string[];
        status: string;
        inclusion: string;
        includedIn: string | null;
      }[];
    }[];
    const details = (
      assignments: NonNullable<ResearchReply['result']['plan']>['assignments'],
    ) =>
      assignments.flatMap((a) => {
        const evidence = ledger.find(
          (e) =>
            e.shipment === a.shipment_id &&
            (a.trip_id === null || e.trip === a.trip_id),
        );
        if (!evidence)
          throw new ConflictException('Stored cost ledger missing');
        const rows = evidence.lines
          .filter(
            (l) =>
              l.wireItemId &&
              l.basis !== 'PER_TRIP' &&
              (l.mode === 'COMMON' ||
                l.mode === (a.option === 'ROAD' ? 'ROAD' : 'MULTIMODAL')),
          )
          .map((l) => ({
            shipmentId: a.shipment_id,
            tripId: a.trip_id,
            ...l,
            amountVnd: String(l.unitAmountVnd * l.quantity),
          }));
        const s = snapshot.f5Input.model.shipments.find(
          (s) => s.id === a.shipment_id,
        )!;
        const p = snapshot.f5Input.model.pairs.find(
          (p) => p.shipment === s.id && p.trip === a.trip_id,
        );
        if (p)
          rows.push({
            shipmentId: s.id,
            tripId: a.trip_id,
            id: 'EXPECTED_RISK',
            name: 'Expected miss penalty (per-pair p)',
            mode: 'MULTIMODAL',
            basis: 'PER_CONTAINER',
            quantity: s.n20 + s.n40,
            unitAmountVnd: (s.penalty_vnd_per_container * p.p_bps) / 10000,
            amountVnd: String(
              ((s.n20 + s.n40) * s.penalty_vnd_per_container * p.p_bps) / 10000,
            ),
            sourceIds: ['Hybrid pair p + scenario penalty assumption'],
            status: 'ASSUMED',
            inclusion: 'SEPARATE',
            includedIn: null,
          });
        return rows;
      });
    return {
      planId,
      scenarioId: snapshot.request.scenarioId,
      inputHash: snapshot.inputHash,
      metadata: { ...snapshot.costAlignment, admissionPolicyVersion },
      admissionPolicyVersion,
      comparison: output.cost_comparison,
      milp: output.result,
      costDetails: {
        allRoad: details(output.cost_comparison.all_road.assignments),
        milp: output.result.plan ? details(output.result.plan.assignments) : [],
        fixedTrips: output.result.plan?.opened_trip_costs ?? [],
      },
      counts: {
        lots: snapshot.f5Input.model.shipments.length,
        containers: snapshot.f5Input.model.shipments.reduce(
          (n, s) => n + s.n20 + s.n40,
          0,
        ),
        teu: snapshot.f5Input.model.shipments.reduce(
          (n, s) => n + s.n20 + 2 * s.n40,
          0,
        ),
      },
    };
  }

  async listScenarios() {
    const registry = loadCostRegistry();
    // Source admission stays separate from the optional experimental TLC policy.
    const sourceAdmission = loadCostRegistry({
      directory: REGISTRY_DIRECTORY,
      sha: REGISTRY_SHA,
      proposed: false,
    });
    const source = loadResearchPackage();
    const records = await this.prisma.researchScenario.findMany({
      where: { packageId: PACKAGE_ID },
      orderBy: { id: 'asc' },
    });
    const seen = new Set<string>();
    const verified = records.map((row) => {
      if (!source.ids.includes(row.id))
        throw new ConflictException('Unknown imported research scenario.');
      const files = source.readScenario(row.id);
      if (
        row.manifestSha256 !== MANIFEST_SHA256 ||
        jsonHash(row.sourceSnapshot) !== jsonHash(files)
      )
        throw new ConflictException(
          'Research snapshot differs from pinned source.',
        );
      const bindings = row.uuidBindings as unknown as Bindings;
      for (const [kind, ids] of [
        ['shipments', files.input.model.shipments.map((s) => s.id)],
        ['trips', files.input.model.trips.map((t) => t.id)],
      ] as const) {
        const values = bindings?.[kind];
        if (
          !values ||
          typeof values !== 'object' ||
          Array.isArray(values) ||
          Object.keys(values).length !== ids.length
        )
          throw new ConflictException('Invalid research UUID bindings.');
        for (const id of ids) {
          const uuid = values[id];
          if (typeof uuid !== 'string' || !isUUID(uuid) || seen.has(uuid))
            throw new ConflictException(
              'Invalid or duplicate research UUID binding.',
            );
          seen.add(uuid);
        }
      }
      return { row, files, bindings };
    });
    const allIds = verified.flatMap(({ bindings }) =>
      Object.values(bindings.shipments),
    );
    const lots = await this.prisma.loHang.findMany({
      where: { id: { in: allIds }, dataLabel: 'synthetic' },
      include: {
        originNode: { select: { code: true } },
        destinationNode: { select: { code: true } },
      },
    });
    const trips = await this.prisma.chuyenSaLan.findMany({
      where: {
        id: {
          in: verified.flatMap(({ bindings }) => Object.values(bindings.trips)),
        },
        dataLabel: 'synthetic',
      },
      include: {
        route: { include: { originNode: true, destinationNode: true } },
      },
    });
    return verified.map(({ row, files, bindings }) => {
      const sourceName = `${PACKAGE_ID}/${row.id}; SYNTHETIC; NOT_VERIFIED_RESEARCH_ONLY`;
      const selectedLots = files.input.model.shipments.map((s) => {
        const lot = lots.find((l) => l.id === bindings.shipments[s.id]);
        if (
          !lot ||
          lot.dataLabel !== 'synthetic' ||
          lot.sourceName !== sourceName ||
          lot.referenceCode !== s.id ||
          lot.originNode.code !== s.park ||
          lot.destinationNode.code !== 'PORT001_GATE' ||
          lot.containers20ft !== s.n20 ||
          lot.containers40ft !== s.n40 ||
          lot.readyAt.getTime() !== Date.parse(s.ready_at) ||
          lot.cutoffAt.getTime() !== Date.parse(s.cutoff_at)
        )
          throw new ConflictException(
            'An imported research lot is missing or changed.',
          );
        return lot;
      });
      if (
        files.input.model.trips.some((t) => {
          const trip = trips.find((r) => r.id === bindings.trips[t.id]);
          return (
            !trip ||
            trip.dataLabel !== 'synthetic' ||
            trip.sourceName !== sourceName ||
            trip.code !== t.id ||
            trip.capacityTeu !== t.capacity_teu ||
            trip.fullCharter !== t.chartered ||
            trip.season !== files.scenario.season ||
            trip.departsAt.getTime() !== Date.parse(t.departure_at) ||
            trip.arrivesAt.getTime() !== Date.parse(t.arrival_at) ||
            trip.route.dataLabel !== 'synthetic' ||
            trip.route.code !== 'HYBRID_RESEARCH_ICD001_PORT001_BERTH' ||
            trip.route.originNode.code !== 'ICD001_BERTH' ||
            trip.route.destinationNode.code !== 'PORT001_BERTH'
          );
        })
      )
        throw new ConflictException(
          'An imported research trip is missing or changed.',
        );
      const rejected = sourceAdmission.rejected.find((s) => s.id === row.id);
      const admitted = sourceAdmission.scenarios.find((s) => s.id === row.id);
      if (!rejected && admitted?.sourceInputHash !== jsonHash(files.input))
        throw new ConflictException(
          'Source admission metadata is unavailable.',
        );
      return {
        id: row.id,
        demandTier: files.scenario.demand_level,
        seed: files.scenario.random_seed,
        admission: rejected
          ? {
              status: 'REJECTED' as const,
              reason: rejected.reason,
              policyVersion: CONSERVATIVE_GROSS,
            }
          : {
              status: 'ADMITTED' as const,
              reason: null,
              policyVersion: CONSERVATIVE_GROSS,
            },
        tlc: {
          available:
            registry.scenarios.some(
              (s) =>
                s.id === row.id && s.sourceInputHash === jsonHash(files.input),
            ) &&
            row.packageId === PACKAGE_ID &&
            row.manifestSha256 === MANIFEST_SHA256,
          reason:
            registry.rejected.find((s) => s.id === row.id)?.reason ?? null,
          modelId: ALIGNMENT_ID,
          datasetVersion: registry.datasetVersion,
          registrySha256: costRegistrySettings().sha,
          variants: costRegistrySettings().proposed
            ? ['BASE']
            : [...ALIGNMENT_VARIANTS],
        },
        dataLabel: 'synthetic',
        logisticsReady: false,
        verificationStatus: files.scenario.verification_status,
        weekStart: files.scenario.week_start_utc,
        season: files.scenario.season,
        parameters: files.prechecks.solver_mode_parameters,
        trips: files.input.model.trips.map((t) => ({
          id: bindings.trips[t.id],
          code: t.id,
          departureAt: t.departure_at,
          arrivalAt: t.arrival_at,
          capacityTeu: t.capacity_teu,
          fullCharter: t.chartered,
        })),
        shipments: selectedLots.map((s) => ({
          id: s.id,
          referenceCode: s.referenceCode,
          origin: s.originNode.code,
          containers20ft: s.containers20ft,
          containers40ft: s.containers40ft,
          readyAt: s.readyAt.toISOString(),
          cutoffAt: s.cutoffAt.toISOString(),
        })),
      };
    });
  }

  private async prepare(
    dto: Pick<CreateResearchPlanDto, 'scenarioId' | 'shipmentIds' | 'betaBps'>,
  ) {
    const source = await this.prisma.researchScenario.findUnique({
      where: { id: dto.scenarioId },
    });
    if (!source)
      throw new NotFoundException('Import the research scenario first.');
    const files = loadResearchPackage().readScenario(dto.scenarioId);
    if (
      source.packageId !== PACKAGE_ID ||
      source.manifestSha256 !== MANIFEST_SHA256 ||
      jsonHash(source.sourceSnapshot) !== jsonHash(files)
    )
      throw new ConflictException(
        'Research snapshot differs from pinned source.',
      );
    const bindings = source.uuidBindings as unknown as Bindings;
    const ids = dto.shipmentIds.map((uuid) =>
      Object.keys(bindings.shipments).find(
        (id) => bindings.shipments[id] === uuid,
      ),
    );
    if (ids.some((id) => !id))
      throw new BadRequestException(
        'Selected lots must belong to one scenario.',
      );
    const input = selectResearchInput(
      files.input,
      ids as string[],
      dto.betaBps,
    );
    const actual = await this.prisma.loHang.findMany({
      where: { id: { in: dto.shipmentIds } },
      include: { originNode: true, destinationNode: true },
    });
    if (
      actual.length !== dto.shipmentIds.length ||
      input.model.shipments.some((s) => {
        const row = actual.find((row) => row.id === bindings.shipments[s.id]);
        return (
          !row ||
          row.referenceCode !== s.id ||
          row.dataLabel !== 'synthetic' ||
          row.containers20ft !== s.n20 ||
          row.containers40ft !== s.n40 ||
          row.originNode.code !== s.park ||
          row.destinationNode.code !== 'PORT001_GATE' ||
          row.readyAt.getTime() !== Date.parse(s.ready_at) ||
          row.cutoffAt.getTime() !== Date.parse(s.cutoff_at)
        );
      })
    )
      throw new ConflictException(
        'A selected DB lot changed since import; revalidate its research input.',
      );
    const trips = await this.prisma.chuyenSaLan.findMany({
      where: { id: { in: Object.values(bindings.trips) } },
      include: {
        route: { include: { originNode: true, destinationNode: true } },
      },
    });
    if (
      files.input.model.trips.some((t) => {
        const row = trips.find((row) => row.id === bindings.trips[t.id]);
        return (
          !row ||
          row.code !== t.id ||
          row.dataLabel !== 'synthetic' ||
          row.capacityTeu !== t.capacity_teu ||
          row.fullCharter !== t.chartered ||
          row.season !== files.scenario.season ||
          row.route.code !== 'HYBRID_RESEARCH_ICD001_PORT001_BERTH' ||
          row.route.originNode.code !== 'ICD001_BERTH' ||
          row.route.destinationNode.code !== 'PORT001_BERTH' ||
          row.departsAt.getTime() !== Date.parse(t.departure_at) ||
          row.arrivesAt.getTime() !== Date.parse(t.arrival_at)
        );
      })
    )
      throw new ConflictException('DB trip differs from research schedule.');
    const expectedPrices = researchPrices(files.input);
    const prices = await this.prisma.bieuPhi.findMany({
      where: { code: { in: expectedPrices.map((p) => p.code) } },
    });
    const weekStartMs = Date.parse(files.scenario.week_start_utc);
    if (
      prices.length !== expectedPrices.length ||
      expectedPrices.some((p) => {
        const row = prices.find((row) => row.code === p.code);
        return (
          !row ||
          row.dataLabel !== 'synthetic' ||
          row.amountVnd.toString() !== String(p.amount) ||
          row.mode !== p.mode ||
          row.basis !== p.basis ||
          row.feeKind !== p.kind ||
          row.validFrom.getTime() !== weekStartMs ||
          row.validTo?.getTime() !== weekStartMs + 7 * 86400000
        );
      })
    )
      throw new ConflictException(
        'DB research cost coefficients differ from pinned source.',
      );
    return { files, bindings, ids, input, actual, trips, prices };
  }

  async breakevenOptions(dto: ResearchBreakevenOptionsDto) {
    const { files, bindings, ids } = await this.prepare({
      scenarioId: dto.scenarioId,
      shipmentIds: [dto.shipmentId],
      betaBps: dto.betaBps,
    });
    return {
      scenarioId: dto.scenarioId,
      shipmentId: dto.shipmentId,
      betaBps: dto.betaBps,
      trips: files.input.model.trips.map((t) => ({
        id: bindings.trips[t.id],
        code: t.id,
        departureAt: t.departure_at,
        arrivalAt: t.arrival_at,
        capacityTeu: t.capacity_teu,
        fullCharter: t.chartered,
        ...researchTripEligibility(files, ids[0]!, t.id, dto.betaBps),
      })),
    };
  }

  /** Read-only DB/source reconciliation reused by the additive TLC adapter. */
  async totalCostContext(
    dto: Pick<CreateResearchPlanDto, 'scenarioId' | 'shipmentIds' | 'betaBps'>,
  ) {
    return this.prepare(dto);
  }

  async breakeven(dto: ResearchBreakevenDto) {
    const { files, bindings, ids } = await this.prepare({
      scenarioId: dto.scenarioId,
      shipmentIds: [dto.shipmentId],
      betaBps: dto.betaBps,
    });
    const tripId = Object.keys(bindings.trips).find(
      (id) => bindings.trips[id] === dto.tripId,
    );
    if (!tripId)
      throw new BadRequestException(
        'Selected trip must belong to the selected scenario.',
      );
    const {
      request,
      comparison,
      limitations,
      components,
      eligibility,
      blockers,
      serviceType,
    } = buildResearchBreakeven(files, ids[0]!, tripId, dto.betaBps);
    if (!eligibility.selectable)
      throw new BadRequestException({
        message: 'Chuyến không đáp ứng điều kiện F4 của lô.',
        reasons: eligibility.reasons,
      });
    validateF4Request(request);
    let result;
    try {
      const response = await fetch(
        new URL(
          '/v1/breakeven',
          this.config.getOrThrow<string>('OPTIMIZER_URL'),
        ),
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal: AbortSignal.timeout(10000),
          body: JSON.stringify(request),
        },
      );
      if (!response.ok) throw new Error(`F4 upstream HTTP ${response.status}`);
      result = validateF4Response(
        parseLosslessJson(await response.text()),
        request,
      );
    } catch {
      throw new BadGatewayException(
        'Không đọc được kết quả F4 hợp lệ từ Optimizer.',
      );
    }
    return JSON.parse(
      JSON.stringify(
        {
          scenarioId: dto.scenarioId,
          shipmentId: dto.shipmentId,
          tripId: dto.tripId,
          dataLabel: 'synthetic',
          logisticsReady: false,
          serviceType,
          eligibility,
          provenance: {
            packageId: PACKAGE_ID,
            datasetVersion: (
              files.scenario as ResearchFiles['scenario'] & {
                scenario_version?: string;
              }
            ).scenario_version,
            manifestSha256: MANIFEST_SHA256,
            inputHash: jsonHash(request),
            sourceInputHash: jsonHash(files.input),
            sourceFiles: [
              `data/research/${PACKAGE_ID}/scenarios/${dto.scenarioId}/f5_input.json`,
              `data/research/${PACKAGE_ID}/scenarios/${dto.scenarioId}/tv1_prechecks.json`,
              `data/research/${PACKAGE_ID}/parameters.csv`,
              `data/research/${PACKAGE_ID}/provenance.csv`,
              `data/research/${PACKAGE_ID}/assumptions.csv`,
            ],
          },
          assessment: researchBreakevenAssessment(
            result,
            blockers,
            request.barge_capacity_teu!,
            request.containers['40FT'] ?? 0,
            request.containers['20FT'] ?? 0,
          ),
          comparison,
          limitations,
          components,
          result,
        },
        (_key: string, value: unknown) =>
          typeof value === 'bigint' ? value.toString() : value,
      ),
    ) as unknown;
  }

  async create(dto: CreateResearchPlanDto) {
    if (
      (dto.mode === 'balanced') !== (dto.epsilonKgco2e !== undefined) ||
      (dto.mode === 'green') !== (dto.deltaVnd !== undefined)
    )
      throw new BadRequestException(
        'balanced requires epsilon; green requires delta; other parameters must be absent.',
      );
    const {
      files,
      bindings,
      ids,
      input: originalInput,
      actual,
      trips,
      prices,
    } = await this.prepare(dto);
    if (dto.costVariant && !dto.costModelId)
      throw new BadRequestException(
        'Cost variant requires experimental cost model',
      );
    let alignment: ReturnType<typeof alignedResearchInput> | undefined;
    try {
      if (dto.costModelId === ALIGNMENT_ID)
        alignment = alignedResearchInput(
          files,
          ids as string[],
          dto.betaBps,
          dto.costVariant ?? 'BASE',
        );
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : 'Invalid cost overlay',
      );
    }
    const input = alignment?.input ?? originalInput;
    const inputHash = jsonHash(input);
    let admissionPolicy: AdmissionSnapshot | null;
    try {
      admissionPolicy = grossAdmissionSnapshot(
        input,
        files,
        inputHash,
        alignment ? ALIGNMENT_ID : undefined,
        alignment?.metadata.registrySha256,
      );
    } catch (error) {
      throw new BadRequestException(
        error instanceof Error ? error.message : 'Invalid gross admission',
      );
    }
    const fingerprint = jsonHash({
      ...admissionFingerprint(admissionPolicy),
      inputHash,
      mode: dto.mode,
      epsilon: dto.epsilonKgco2e ?? null,
      delta: dto.deltaVnd ?? null,
    });
    const scope = alignment ? ALIGNMENT_ID : 'research-planning.v1';
    const keyHash = digest(dto.idempotencyKey);
    const where = {
      idempotencyScope_idempotencyKeySha256: {
        idempotencyScope: scope,
        idempotencyKeySha256: keyHash,
      },
    };
    const replay = async () => {
      const previous = await this.prisma.keHoach.findUnique({ where });
      if (!previous || previous.requestFingerprint !== fingerprint)
        throw new ConflictException('Idempotency key conflict.');
      if (
        previous.status === 'running' &&
        previous.leaseExpiresAt &&
        previous.leaseExpiresAt.getTime() < Date.now()
      ) {
        await this.prisma.$transaction(async (tx) => {
          const changed = await tx.keHoach.updateMany({
            where: {
              id: previous.id,
              status: 'running',
              leaseExpiresAt: { lt: new Date() },
            },
            data: {
              status: 'failed',
              finalizedAt: new Date(),
              leaseOwner: null,
              leaseExpiresAt: null,
              activeRequestId: null,
              outputSnapshot: {
                error:
                  'Execution outcome unknown after restart; no automatic redispatch.',
              },
            },
          });
          if (changed.count)
            await tx.keHoachAttempt.updateMany({
              where: { planId: previous.id, status: 'running' },
              data: {
                status: 'failed',
                finishedAt: new Date(),
                errorCode: 'EXECUTION_OUTCOME_UNKNOWN',
              },
            });
        });
      }
      return this.plans.findOne(previous.id);
    };
    if (await this.prisma.keHoach.findUnique({ where })) return replay();
    const snapshot = {
      snapshotVersion: 'research-planning.v1',
      ...(admissionPolicy ? { admissionPolicy } : {}),
      scenarioId: dto.scenarioId,
      data_status: 'synthetic',
      logisticsReady: false,
      manifestSha256: MANIFEST_SHA256,
      f5Input: input,
      uuidBindings: {
        shipments: Object.fromEntries(
          (ids as string[]).map((id) => [id, bindings.shipments[id]]),
        ),
        trips: bindings.trips,
      },
      sourceSnapshot: files,
      request: dto,
      inputHash,
      costAlignment: alignment?.metadata ?? null,
      assumptions:
        'Research only; schedules assumed; gate/berth mapping explicit; no operational approval.',
    };
    const windowStart = new Date(files.scenario.week_start_utc);
    const requestId = randomUUID();
    const leaseExpiresAt = new Date(Date.now() + 90000);
    let plan;
    try {
      plan = await this.prisma.keHoach.create({
        data: {
          status: 'running',
          objectiveMode: dto.mode,
          riskBeta: (dto.betaBps / 10000).toFixed(4),
          emissionLimitKg: dto.epsilonKgco2e,
          windowStart,
          windowEnd: new Date(windowStart.getTime() + 7 * 86400000),
          randomSeed: BigInt(input.seed),
          inputSnapshot: json(snapshot),
          inputSnapshotSha256: jsonHash(snapshot),
          requestFingerprint: fingerprint,
          idempotencyScope: scope,
          idempotencyKeySha256: keyHash,
          attemptCount: 1,
          leaseOwner: 'research-sync',
          leaseExpiresAt,
          activeRequestId: requestId,
          attempts: {
            create: {
              attemptNumber: 1,
              requestId,
              workerId: 'research-sync',
              leaseExpiresAt,
              dispatchStartedAt: new Date(),
            },
          },
        },
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      )
        return replay();
      throw error;
    }
    try {
      const url = new URL(
        '/internal/v1/research-planning/solve',
        this.config.getOrThrow<string>('OPTIMIZER_URL'),
      );
      const response = await fetch(url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(60000),
        body: JSON.stringify({
          scenario_id: dto.scenarioId,
          shipment_ids: ids,
          mode: dto.mode,
          beta_bps: dto.betaBps,
          epsilon_kgco2e: dto.epsilonKgco2e ?? null,
          delta_vnd: dto.deltaVnd ?? null,
          input_sha256: inputHash,
          ...(alignment
            ? {
                cost_model_id: ALIGNMENT_ID,
                cost_variant: dto.costVariant ?? 'BASE',
              }
            : {}),
        }),
      });
      if (!response.ok)
        throw new BadGatewayException(
          `Optimizer HTTP ${response.status}: ${(await response.text()).slice(0, 1000)}`,
        );
      const reply = validateResearchReply(
        await response.json(),
        input,
        files,
        inputHash,
        dto.mode,
        dto.epsilonKgco2e,
        dto.deltaVnd,
      );
      checkGrossAdmission(reply, admissionPolicy, input, files);
      const result = reply.result;
      if (alignment)
        validateAlignmentComparison(
          reply,
          input,
          dto.epsilonKgco2e,
          dto.deltaVnd,
        );
      await this.prisma.$transaction(async (tx) => {
        // Detect a lot/trip edit during the HTTP solve as well.
        const unchangedLots = await tx.loHang.findMany({
          where: { id: { in: dto.shipmentIds } },
        });
        if (
          unchangedLots.length !== actual.length ||
          unchangedLots.some(
            (row) =>
              row.updatedAt.getTime() !==
              actual.find((s) => s.id === row.id)?.updatedAt.getTime(),
          )
        )
          throw new ConflictException('A lot was changed while solving.');
        const unchangedTrips = await tx.chuyenSaLan.findMany({
          where: { id: { in: trips.map((t) => t.id) } },
        });
        if (
          unchangedTrips.length !== trips.length ||
          unchangedTrips.some(
            (row) =>
              row.updatedAt.getTime() !==
              trips.find((t) => t.id === row.id)?.updatedAt.getTime(),
          )
        )
          throw new ConflictException('A trip was changed while solving.');
        const unchangedPrices = await tx.bieuPhi.findMany({
          where: { id: { in: prices.map((p) => p.id) } },
        });
        if (
          unchangedPrices.length !== prices.length ||
          unchangedPrices.some(
            (p) =>
              p.updatedAt.getTime() !==
              prices.find((row) => row.id === p.id)?.updatedAt.getTime(),
          )
        )
          throw new ConflictException('A price was changed while solving.');
        const output = {
          ...reply,
          ...(admissionPolicy ? { optimizerReplySha256: jsonHash(reply) } : {}),
          solve_status: result.status,
          plan_id: plan.id,
          termination_reason:
            result.status === 'OPTIMAL'
              ? 'OPTIMALITY_PROVEN'
              : result.status === 'INFEASIBLE'
                ? 'NO_FEASIBLE_SOLUTION'
                : 'TIME_LIMIT',
        };
        const finalized = await tx.keHoach.updateMany({
          where: {
            id: plan.id,
            status: 'running',
            activeRequestId: requestId,
            leaseExpiresAt: { gt: new Date() },
          },
          data: {
            status:
              result.status === 'OPTIMAL'
                ? 'succeeded'
                : result.status === 'INFEASIBLE'
                  ? 'infeasible'
                  : 'timed_out',
            solverVersion: 'research-planning.v1/SCIP',
            outputSnapshot: json(output),
            finalizedAt: new Date(),
            leaseOwner: null,
            leaseExpiresAt: null,
            activeRequestId: null,
            totalCostVnd: result.plan
              ? toDatabaseVnd(parseExactVnd(result.plan.metrics.total_cost_vnd))
              : null,
            totalCo2eKg: result.plan?.metrics.total_co2e_kg ?? null,
          },
        });
        if (finalized.count !== 1)
          throw new ConflictException(
            'Execution lease expired; result was not saved.',
          );
        await tx.keHoachAttempt.update({
          where: { requestId },
          data: {
            status:
              result.status === 'OPTIMAL'
                ? 'succeeded'
                : result.status === 'INFEASIBLE'
                  ? 'infeasible'
                  : 'timed_out',
            finishedAt: new Date(),
            resultSnapshotSha256: jsonHash(output),
          },
        });
        if (result.plan)
          await tx.phanBo.createMany({
            data: result.plan.assignments.map((a) => ({
              planId: plan.id,
              shipmentId: bindings.shipments[a.shipment_id],
              mode: a.option === 'ROAD' ? 'truck' : 'barge',
              bargeTripId: a.trip_id ? bindings.trips[a.trip_id] : null,
              costVnd: toDatabaseVnd(parseExactVnd(a.assignment_cost_vnd)),
              co2eKg: a.co2e_kg,
              missProbability: a.miss_probability,
            })),
          });
      });
      await this.allRoad?.afterPlanSaved(plan.id);
      return this.plans.findOne(plan.id);
    } catch (error) {
      await this.prisma.$transaction(async (tx) => {
        const changed = await tx.keHoach.updateMany({
          where: { id: plan.id, status: 'running', activeRequestId: requestId },
          data: {
            status: 'failed',
            finalizedAt: new Date(),
            leaseOwner: null,
            leaseExpiresAt: null,
            activeRequestId: null,
            outputSnapshot: {
              solve_status: null,
              error: 'Research execution failed; no allocations saved.',
            },
          },
        });
        if (changed.count)
          await tx.keHoachAttempt.updateMany({
            where: { requestId, status: 'running' },
            data: {
              status: 'failed',
              finishedAt: new Date(),
              errorCode: 'RESEARCH_EXECUTION_FAILED',
            },
          });
      });
      if (
        error instanceof BadGatewayException ||
        error instanceof ConflictException
      )
        throw error;
      throw new BadGatewayException(
        'Research solver failed or returned an invalid result.',
      );
    }
  }
}
