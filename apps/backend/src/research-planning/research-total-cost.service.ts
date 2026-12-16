import {
  BadGatewayException,
  BadRequestException,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  F4Response,
  parseLosslessJson,
  validateF4Request,
  validateF4Response,
} from '../integrations/f4-wire';
import { ResearchPlanningService } from './research-planning.service';
import {
  TotalCostCalculationDto,
  TotalCostSelectionDto,
} from './research-total-cost.dto';
import {
  buildTotalCost,
  TLC_MANIFEST,
  TLC_PACKAGE,
  TlcVariant,
} from './research-total-cost';
import { researchTripEligibility } from './research-breakeven-eligibility';
import {
  jsonHash,
  MANIFEST_SHA256,
  PACKAGE_ID,
  ResearchFiles,
} from './research-package';
import { researchBreakevenAssessment } from './research-breakeven-result';
import { admittedCostScenario } from './research-cost-registry';

@Injectable()
export class ResearchTotalCostService {
  constructor(
    private readonly planning: ResearchPlanningService,
    private readonly config: ConfigService,
  ) {}

  private eligibility(
    files: ResearchFiles,
    ids: string[],
    tripId: string,
    betaBps: number,
  ) {
    const t = files.input.model.trips.find((t) => t.id === tripId)!;
    const lots = files.input.model.shipments.filter((s) => ids.includes(s.id));
    const perLot = ids.map((id) => ({
      id,
      ...researchTripEligibility(files, id, tripId, betaBps),
    }));
    const teu = lots.reduce((sum, s) => sum + s.n20 + 2 * s.n40, 0);
    const external = files.prechecks.external_checks as {
      shipment_gross: Record<string, { kg_per_lot: number }>;
      trip_weight_budgets: Record<
        string,
        { available_container_gross_kg: number }
      >;
    };
    const gross = ids.reduce(
      (sum, id) => sum + external.shipment_gross[id]?.kg_per_lot,
      0,
    );
    const budget =
      external.trip_weight_budgets[tripId]?.available_container_gross_kg;
    const reasons = perLot.flatMap((s) =>
      s.reasons.map((r) => `${s.id}: ${r}`),
    );
    if (new Set(lots.map((s) => s.park)).size !== 1)
      reasons.push(
        'f4.1: Tập lô phải cùng KCN/tuyến giá; tập khác tuyến cần TV1 thống nhất contract.',
      );
    if (teu > t.capacity_teu)
      reasons.push('Tổng TEU tập lô vượt chuyến đã chọn.');
    if (!Number.isFinite(gross) || !Number.isFinite(budget) || gross > budget)
      reasons.push('Tổng gross tập lô thiếu hoặc vượt ngân sách nghiên cứu.');
    return {
      selectable: reasons.length === 0,
      reasons,
      perLot,
      totalTeu: teu,
      grossKg: gross,
      scope: 'RESEARCH_COHORT_ONE_SAILING',
    };
  }

  async options(dto: TotalCostSelectionDto) {
    const { files, bindings, ids } = await this.planning.totalCostContext(dto);
    return {
      scenarioId: dto.scenarioId,
      shipmentIds: dto.shipmentIds,
      betaBps: dto.betaBps,
      trips: files.input.model.trips.map((t) => ({
        id: bindings.trips[t.id],
        code: t.id,
        fullCharter: t.chartered,
        departureAt: t.departure_at,
        capacityTeu: t.capacity_teu,
        ...this.eligibility(files, ids as string[], t.id, dto.betaBps),
      })),
    };
  }

  private async solve(
    built: ReturnType<typeof buildTotalCost>,
  ): Promise<F4Response> {
    validateF4Request(built.request);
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
          body: JSON.stringify(built.request),
        },
      );
      if (!response.ok) throw new Error(`Upstream F4 ${response.status}`);
      return validateF4Response(
        parseLosslessJson(await response.text()),
        built.request,
      );
    } catch {
      throw new BadGatewayException(
        'Không nhận được kết quả TLC hợp lệ từ lõi F4; không thay bằng Mock.',
      );
    }
  }

  async calculate(dto: TotalCostCalculationDto) {
    const { files, bindings, ids } = await this.planning.totalCostContext(dto);
    const tripId = Object.keys(bindings.trips).find(
      (id) => bindings.trips[id] === dto.tripId,
    );
    if (!tripId)
      throw new BadRequestException('Chuyến không thuộc scenario đã chọn.');
    const sourceIds = ids as string[];
    if (dto.costModelId) {
      try {
        admittedCostScenario(dto.scenarioId);
      } catch (error) {
        throw new BadRequestException(
          error instanceof Error ? error.message : 'Scenario not admitted',
        );
      }
    }
    const eligibility = this.eligibility(files, sourceIds, tripId, dto.betaBps);
    if (!eligibility.selectable)
      throw new BadRequestException({
        message: 'Tập lô/chuyến không đáp ứng điều kiện.',
        reasons: eligibility.reasons,
      });
    const baseline = buildTotalCost(files, sourceIds, tripId, dto.betaBps);
    const variants: TlcVariant[] = baseline.trip.chartered
      ? [
          'FX_LOW',
          'FX_HIGH',
          'TOLLS_SEPARATE',
          'STORAGE_DOUBLE',
          'CHARTER_LOW',
          'CHARTER_HIGH',
          ...(baseline.request.containers['20FT'] &&
          baseline.request.containers['40FT']
            ? []
            : ['CAPACITY_STEP' as const]),
        ]
      : [
          'FX_LOW',
          'FX_HIGH',
          'TOLLS_SEPARATE',
          'STORAGE_DOUBLE',
          'BUNDLED_LIFTS',
          'ROAD_TERMINAL_BUNDLED',
        ];
    const builtCases = [
      baseline,
      ...variants.map((variant) =>
        buildTotalCost(
          files,
          sourceIds,
          tripId,
          dto.betaBps,
          variant,
          baseline.profile,
        ),
      ),
    ];
    // Small bounded set, sequential to keep internal service load predictable.
    const outcomes = [];
    for (const built of builtCases) {
      if (dto.costModelId) {
        // Exact expectation aggregation at the selected quantity; not a new MC
        // probability and not a change to f4.1 or the MILP objective.
        const containers = built.selected.reduce(
          (n, s) => n + s.n20 + s.n40,
          0,
        );
        const weightedBps = built.selected.reduce(
          (n, s) =>
            n +
            (s.n20 + s.n40) *
              files.input.model.pairs.find(
                (p) => p.shipment === s.id && p.trip === tripId,
              )!.p_bps,
          0,
        );
        const microNumerator = weightedBps * 100;
        if (microNumerator % containers !== 0)
          throw new BadRequestException(
            'Exact per-pair expectation cannot be represented by f4.1 probability precision for this cohort. Split lots; TV1 contract decision required. No rounded recommendation.',
          );
        built.request.risk.miss_probability = (
          microNumerator /
          containers /
          1000000
        ).toFixed(6);
        built.risk.probabilityBps = weightedBps / containers;
        built.risk.source =
          'Exact container-weighted expectation from original per-pair p; not a new miss probability simulation. Threshold does not generalize to a changed cohort mix.';
      }
      const result = await this.solve(built);
      const assessment = researchBreakevenAssessment(
        result,
        built.missing,
        built.trip.capacity_teu,
        built.request.containers['40FT'] ?? 0,
        built.request.containers['20FT'] ?? 0,
      );
      const heterogeneousRisk =
        dto.costModelId &&
        new Set(
          built.selected.map(
            (s) =>
              files.input.model.pairs.find(
                (p) => p.shipment === s.id && p.trip === tripId,
              )!.p_bps,
          ),
        ).size > 1;
      if (heterogeneousRisk) {
        assessment.breakevenMinContainers = null;
        assessment.breakevenContinuous = null;
        assessment.thresholdWithinSelectedTrip = null;
        assessment.thresholdUnit = 'HETEROGENEOUS_RISK_NO_SCALAR';
        assessment.notes.push(
          'Exact cohort total uses per-pair expected risk. No scalar threshold is published for heterogeneous risk; changes in lot mix require a new calculation/TV1 decision.',
        );
      }
      outcomes.push({
        variant: built.variant,
        inputHash: jsonHash(built.request),
        request: built.request,
        result,
        assessment,
      });
    }
    const first = outcomes[0];
    const contribution = new Map(
      first.result.breakdown.map((r) => [r.item_id, r]),
    );
    const ledger = baseline.lines.map((line) => ({
      ...line,
      contributionVnd:
        line.wireItemId && line.unitAmountVnd !== null
          ? String(
              BigInt(line.unitAmountVnd) *
                BigInt(
                  line.containerFt === null
                    ? (first.result.barge_trips ?? 0)
                    : line.quantity,
                ),
            )
          : null,
      quantity:
        line.containerFt === null ? first.result.barge_trips : line.quantity,
      wireTotalVnd: line.wireItemId
        ? (contribution.get(line.wireItemId)?.line_total_vnd.toString() ?? null)
        : null,
    }));
    // Fail closed if the ledger drops/duplicates a charge while folding to f4.1.
    if (first.result.status !== 'INSUFFICIENT_DATA') {
      for (const [id, row] of contribution) {
        if (id === 'risk_expected_penalty') continue;
        if (
          baseline.request.cost_items.find((item) => item.item_id === id)
            ?.applicability !== 'APPLIES'
        )
          continue;
        const mapped = ledger.filter((line) => line.wireItemId === id);
        if (
          mapped.length === 0 ||
          mapped.some((line) => line.contributionVnd === null) ||
          mapped.reduce(
            (sum, line) => sum + BigInt(line.contributionVnd!),
            0n,
          ) !== row.line_total_vnd
        )
          throw new BadGatewayException(`TLC ledger does not reconcile: ${id}`);
      }
    }
    const riskLine = contribution.get('risk_expected_penalty');
    ledger.push({
      ...ledger[0],
      id: 'RISK_EXPECTED',
      mode: 'MULTIMODAL',
      name: dto.costModelId
        ? 'Chi phí rủi ro kỳ vọng — tổng theo từng cặp lô/chuyến'
        : 'Chi phí rủi ro kỳ vọng — theo p lớn nhất trong tập lô',
      basis: 'PER_CONTAINER',
      unit: 'VND/container',
      containerFt: null,
      quantity: baseline.selected.reduce((n, s) => n + s.n20 + s.n40, 0),
      unitAmountVnd:
        (baseline.risk.penaltyVndPerContainer * baseline.risk.probabilityBps) /
        10000,
      status: 'DERIVED',
      inclusion: 'SEPARATE_ASSUMPTION',
      includedIn: null,
      sourceIds: ['TLC1_HYBRID_PENALTY_VND_PER_CONTAINER'],
      assumptionIds: ['TLC1_RISK_SCOPE'],
      conditions: baseline.risk.source,
      wireItemId: 'risk_expected_penalty',
      contributionVnd: riskLine?.line_total_vnd.toString() ?? null,
      wireTotalVnd: riskLine?.line_total_vnd.toString() ?? null,
    });
    if (first.result.status !== 'INSUFFICIENT_DATA') {
      const sum = (mode: 'ROAD' | 'MULTIMODAL') =>
        ledger
          .filter((line) => line.mode === mode || line.mode === 'COMMON')
          .reduce(
            (n, line) =>
              n +
              (line.contributionVnd === null
                ? 0n
                : BigInt(line.contributionVnd)),
            0n,
          );
      const road = sum('ROAD'),
        multimodal = sum('MULTIMODAL');
      if (
        road !== first.result.road_cost_vnd ||
        multimodal !== first.result.multimodal_cost_vnd ||
        road - multimodal !== first.result.delta_vnd
      )
        throw new BadGatewayException(
          'Tổng tiền F4 không khớp bảng chi phí truy vết; không công bố kết luận.',
        );
    }
    const response = {
      scenarioId: dto.scenarioId,
      shipmentIds: dto.shipmentIds,
      tripId: dto.tripId,
      scope: 'RESEARCH_TOTAL_LOGISTICS_COST',
      verificationStatus: 'ASSUMED_NOT_VERIFIED',
      dataLabel: 'synthetic',
      logisticsReady: false,
      serviceType: baseline.trip.chartered
        ? 'FULL_CHARTER_COHORT'
        : 'SCHEDULED_SLOT',
      profileId: dto.profileId,
      costModelId: dto.costModelId ?? null,
      boundary: baseline.profile.boundary,
      cohort: {
        origin: baseline.selected[0].park,
        lotCount: baseline.selected.length,
        containers20ft: baseline.request.containers['20FT'],
        containers40ft: baseline.request.containers['40FT'],
        totalTeu: eligibility.totalTeu,
        allocationRule: 'NONE_COHORT_TOTAL_ONLY',
      },
      eligibility,
      assessment: first.assessment,
      breakevenMinTeu:
        first.assessment.breakevenMinContainers === null
          ? null
          : first.assessment.breakevenMinContainers *
            (baseline.request.containers['40FT'] ? 2 : 1),
      result: first.result,
      ledger,
      risk: {
        ...baseline.risk,
        costVnd: riskLine?.line_total_vnd.toString() ?? null,
      },
      fixedTripCostVnd: first.result.trip_fixed_cost_vnd?.toString() ?? null,
      assumptions: baseline.profile.assumptions,
      riskPolicyOverride: dto.costModelId
        ? 'Experimental aligned model overrides TLC1_RISK_SCOPE maximum proxy with exact per-pair expectation at selected demand. Original source profile and default flow preserved.'
        : null,
      sourceGaps: baseline.profile.source_gaps,
      sources: baseline.profile.sources,
      sensitivity: outcomes.slice(1),
      provenance: {
        packageId: PACKAGE_ID,
        datasetVersion: 'hybrid-v1',
        manifestSha256: MANIFEST_SHA256,
        overlayPackageId: TLC_PACKAGE,
        overlayManifestSha256: TLC_MANIFEST,
        sourceInputHash: jsonHash(files.input),
        inputHash: first.inputHash,
        calculationInput: first.request,
      },
      limitations: [
        'Kết quả đủ số trong phạm vi giả định nghiên cứu, không phải báo giá hoặc dữ liệu đã xác minh.',
        'Luồng qua bãi ICD: nhận từ xe → lưu bãi → xếp sà lan; không đồng thời cộng luồng giao thẳng xe–sà lan.',
        'Nguồn MISSING/UNVERIFIED không biến thành SOURCE_BASED khi chọn giả định bao gồm hoặc không phát sinh.',
        'Giá 2024–2026 được giữ cho tuần Hybrid năm 2027 bằng giả định; phí/VAT/miễn giảm không được xác nhận hiệu lực.',
        'n_min chỉ áp dụng khi giữ nguyên loại container/tuyến/đơn giá/risk. Tập 20ft+40ft không có một ngưỡng scalar; không tự lấy trung bình.',
        'Chi phí nhảy bậc khi tăng số chuyến: không suy mọi lượng ≥ n_min đều tiết kiệm. Kiểm tra chi phí tại lượng cụ thể.',
        'Charter được so ở cấp tập lô; không chia phí xuống lô. Không cộng đồng thời slot và phí thuê chuyến.',
        'n_min vượt sức chứa không phải lượng đặt được trên chuyến hiện tại; lặp chuyến trong công thức là tham chiếu kinh tế, chưa có lịch đặt thêm.',
        'Chi phí ngoài điểm nhận bãi TC-HICT hoặc sự kiện bổ sung thực tế cần hồ sơ mới; kết quả này không điều chỉnh F5.',
      ],
    };
    return JSON.parse(
      JSON.stringify(response, (_k: string, value: unknown) =>
        typeof value === 'bigint' ? value.toString() : value,
      ),
    ) as unknown;
  }
}
