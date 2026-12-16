import { useEffect, useMemo, useState } from 'react'
import { navigateToHash } from '../../config/navigation'
import {
  HybridAllocationEvidenceError,
  loadHybridAllocationEvidence,
  type HybridAllocationEvidence,
  type HybridAllocationScenario,
  type HybridAssignment,
} from '../../data/hybridAllocationEvidence'
import {
  getHybridResearchPreview,
  HYBRID_MODES,
  type HybridMode,
  type HybridResearchPreview,
  type HybridScenarioPreview,
} from '../../data/hybridResearchPreview'
import { formatDateTimeVn, formatVndString } from '../../utils/formatters'
import {
  describeHybridLeg,
  formatKgCo2e,
  getHybridComparisonHash,
  getHybridPlanningHash,
  getHybridResultsHash,
  getWhatIfResearchHash,
  HYBRID_CHECK_LABELS,
  HYBRID_MODE_META,
  HYBRID_OPTION_LABELS,
  resolveHybridScenario,
} from '../../utils/hybridResearch'
import { KpiCard } from '../ui/KpiCard'
import { SectionCard } from '../ui/SectionCard'
import { StateNotice } from '../ui/StateNotice'
import { StatusBadge } from '../ui/StatusBadge'
import {
  AdmissionBadge,
  HybridRejectedNotice,
  HybridResearchBadge,
  HybridResearchDisclaimer,
  HybridScheduleUnavailable,
} from './HybridResearchParts'

type OptionFilter = 'all' | HybridAssignment['option']

const kg = new Intl.NumberFormat('vi-VN')

function formatProbability(value: string | null): string {
  if (value === null) return '—'
  return `${new Intl.NumberFormat('vi-VN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number(value) * 100)}%`
}

function shortSha(value: string): string {
  return `${value.slice(0, 12)}…`
}

/** Pure view of one verified scenario/mode; used by the loader below and by tests. */
export function HybridAllocationDetails({
  evidence,
  scenario,
  mode,
}: {
  evidence: HybridAllocationEvidence
  scenario: HybridAllocationScenario
  mode: HybridMode
}) {
  const [filter, setFilter] = useState<OptionFilter>('all')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const result = scenario.modes[mode]
  const shipments = useMemo(() => new Map(scenario.shipments.map((row) => [row.shipmentId, row])), [scenario])
  const trips = useMemo(() => new Map(scenario.trips.map((row) => [row.tripId, row])), [scenario])
  const loads = new Map(result.tripLoads.map((row) => [row.tripId, row]))
  const rows = result.assignments.filter((row) => filter === 'all' || row.option === filter)
  const road = result.assignments.filter((row) => row.option === 'ROAD').length
  const selected = result.assignments.find((row) => row.shipmentId === selectedId) ?? null
  const selectedShipment = selected ? shipments.get(selected.shipmentId) : undefined
  const selectedTrip = selected?.tripId ? trips.get(selected.tripId) : undefined

  return (
    <>
      <div className="kpi-grid hybrid-kpi-grid">
        <KpiCard label="Tổng chi phí" value={formatVndString(result.totalCostVnd)} hint={HYBRID_MODE_META[mode].label} accent="navy" />
        <KpiCard label="Phát thải" value={formatKgCo2e(result.totalCo2eKg)} accent="green" />
        <KpiCard
          label="Lô ROAD / sà lan"
          value={`${road} / ${result.assignments.length - road}`}
          hint={`${result.assignments.length} lô`}
          accent="cyan"
        />
        <KpiCard label="Chuyến sà lan mở" value={String(result.openedTrips.length)} hint={`${scenario.trips.length} chuyến khả dụng`} />
      </div>

      <details className="hybrid-checks">
        <summary>
          <StatusBadge tone="success">Đối soát đạt {result.checks.length}/{result.checks.length}</StatusBadge>{' '}
          SHA-256 tệp và digest quyết định đã khớp; bấm để xem từng phép kiểm tra.
        </summary>
        <ul>
          {result.checks.map((check) => (
            <li key={check}>✓ {HYBRID_CHECK_LABELS[check] ?? check}</li>
          ))}
        </ul>
      </details>

      <h3 className="hybrid-subheading">Chuyến sà lan</h3>
      <div className="table-wrap">
        <table className="data-table hybrid-trip-table">
          <thead>
            <tr>
              <th scope="col">Chuyến</th>
              <th scope="col">Loại</th>
              <th scope="col">Điểm đầu → cuối</th>
              <th scope="col">Trạng thái</th>
              <th scope="col" className="cell-num">TEU đã xếp / sức chở</th>
              <th scope="col" className="cell-num">Container 40 ft</th>
              <th scope="col" className="cell-num">Tải trọng (kg) / ngân sách</th>
              <th scope="col" className="cell-num">CO₂e</th>
              <th scope="col">Lịch giả định TV2 (giờ VN)</th>
            </tr>
          </thead>
          <tbody>
            {scenario.trips.map((trip) => {
              const load = loads.get(trip.tripId)
              return (
                <tr key={trip.tripId}>
                  <th scope="row" className="cell-mono">{trip.tripId}</th>
                  <td>{trip.chartered ? 'Thuê nguyên chuyến' : 'Mua slot định kỳ'}</td>
                  <td className="cell-mono">{trip.origin} → {trip.destination}</td>
                  <td>{load ? <StatusBadge tone="info">Mở</StatusBadge> : <StatusBadge tone="neutral">Không mở</StatusBadge>}</td>
                  <td className="cell-num">{load?.teu ?? 0} / {trip.capacityTeu}</td>
                  <td className="cell-num">{load?.containers40 ?? 0}</td>
                  <td className="cell-num">{kg.format(load?.grossKg ?? 0)} / {kg.format(trip.capacityGrossKg)}</td>
                  <td className="cell-num">{load ? formatKgCo2e(String(load.kgco2e)) : '—'}</td>
                  <td title={`UTC: ${trip.assumedDepartureAt} → ${trip.assumedArrivalAt}`}>
                    {formatDateTimeVn(trip.assumedDepartureAt)} → {formatDateTimeVn(trip.assumedArrivalAt)}
                    <span className="hybrid-cell-note">ASSUMED (H06), chưa duyệt</span>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <h3 className="hybrid-subheading">Phân bổ từng lô</h3>
      <div className="hybrid-filters">
        <div className="hybrid-filter">
          <span className="hybrid-filter__label">Phương án</span>
          <div className="segmented" role="group" aria-label="Lọc phương án">
            {(
              [
                ['all', 'Tất cả'],
                ['ROAD', 'ROAD'],
                ['MULTIMODAL', 'Sà lan'],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                aria-pressed={filter === value}
                className={filter === value ? 'segmented__btn segmented__btn--active' : 'segmented__btn'}
                onClick={() => setFilter(value)}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>
      <p className="hybrid-note" aria-live="polite">
        Đang hiển thị {rows.length}/{result.assignments.length} lô. Điểm đầu/cuối chỉ là mã định danh; bằng chứng không có hình
        học tuyến đường.
      </p>
      <div className="table-wrap">
        <table className="data-table hybrid-assignment-table">
          <thead>
            <tr>
              <th scope="col">Lô</th>
              <th scope="col">Phương án</th>
              <th scope="col">Chuyến</th>
              <th scope="col">Điểm đầu → cuối</th>
              <th scope="col" className="cell-num">Container</th>
              <th scope="col" className="cell-num">TEU</th>
              <th scope="col" className="cell-num">Tải trọng (kg)</th>
              <th scope="col" className="cell-num">Chi phí</th>
              <th scope="col" className="cell-num">CO₂e</th>
              <th scope="col" className="cell-num">P(lỡ tàu)</th>
              <th scope="col"><span className="hybrid-visually-hidden">Thao tác</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const shipment = shipments.get(row.shipmentId)
              const trip = row.tripId ? trips.get(row.tripId) : undefined
              return (
                <tr key={row.shipmentId} className={row.shipmentId === selectedId ? 'hybrid-row--selected' : undefined}>
                  <th scope="row" className="cell-mono">{row.shipmentId}</th>
                  <td>
                    <StatusBadge tone={row.option === 'ROAD' ? 'warning' : 'info'}>{row.option === 'ROAD' ? 'ROAD' : 'Sà lan'}</StatusBadge>
                  </td>
                  <td className="cell-mono">{row.tripId ?? '—'}</td>
                  <td className="cell-mono">{shipment ? describeHybridLeg(shipment.park, shipment.terminal, trip?.origin ?? null) : '—'}</td>
                  <td className="cell-num">{shipment ? `${shipment.n20}×20' · ${shipment.n40}×40'` : '—'}</td>
                  <td className="cell-num">{shipment?.teu ?? '—'}</td>
                  <td className="cell-num">{shipment ? kg.format(shipment.grossKg) : '—'}</td>
                  <td className="cell-num">{formatVndString(row.assignmentCostVnd)}</td>
                  <td className="cell-num">{formatKgCo2e(row.co2eKg)}</td>
                  <td className="cell-num">{formatProbability(row.missProbability)}</td>
                  <td>
                    <button
                      type="button"
                      className="btn btn--secondary btn--sm"
                      aria-pressed={row.shipmentId === selectedId}
                      onClick={() => setSelectedId(row.shipmentId === selectedId ? null : row.shipmentId)}
                    >
                      Chi tiết
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {selected && selectedShipment && (
        <div className="hybrid-assignment-detail" role="region" aria-label={`Chi tiết lô ${selected.shipmentId}`}>
          <h4 className="hybrid-subheading">Chi tiết lô {selected.shipmentId}</h4>
          <dl className="f7-meta-grid hybrid-meta-grid">
            {[
              ['Phương án (quyết định solver)', HYBRID_OPTION_LABELS[selected.option]],
              ['Chuyến (quyết định solver)', selected.tripId ?? 'Không (đi thẳng bằng xe tải)'],
              [
                'Điểm đầu → cuối (mã)',
                describeHybridLeg(selectedShipment.park, selectedShipment.terminal, selectedTrip?.origin ?? null),
              ],
              [
                'Trạng thái chặng KCN (TV2)',
                Object.entries(scenario.routeStatus[selectedShipment.park] ?? {})
                  .map(([leg, status]) => `${leg}: ${status}`)
                  .join(' · ') || 'Không ghi nhận',
              ],
              ['Container', `${selectedShipment.n20}×20' · ${selectedShipment.n40}×40' (${selectedShipment.teu} TEU)`],
              ['Tải trọng gross (TV2, SYNTHETIC + tare ASSUMED)', `${kg.format(selectedShipment.grossKg)} kg`],
              ['Sẵn sàng (giờ VN)', formatDateTimeVn(selectedShipment.readyAt)],
              ['Cut-off tàu mẹ (giờ VN, ASSUMED)', formatDateTimeVn(selectedShipment.cutoffAt)],
              ['Chi phí phân bổ', formatVndString(selected.assignmentCostVnd)],
              ['CO₂e phân bổ', formatKgCo2e(selected.co2eKg)],
              ['Xác suất lỡ tàu', formatProbability(selected.missProbability)],
            ].map(([label, value]) => (
              <div className="f7-meta-item" key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      <h3 className="hybrid-subheading">Lịch trình (Gantt)</h3>
      <HybridScheduleUnavailable />

      <h3 className="hybrid-subheading">Nguồn gốc bằng chứng</h3>
      <dl className="f7-meta-grid hybrid-meta-grid">
        {[
          ['Định dạng', evidence.format],
          ['SHA-256 tệp (đã khớp giá trị ghim)', shortSha(evidence.artifactSha256)],
          ['Digest quyết định (RFC 8785)', shortSha(result.decisionSha256)],
          ['SHA-256 manifest', shortSha(evidence.manifestSha256)],
          ['Bằng chứng TV1', evidence.evidenceTv1Ref],
          ['Solver', result.solverVersion],
          ['Định nghĩa mục tiêu', result.objectiveDefinition],
          [
            'Tham số mode',
            result.parameters.deltaVnd
              ? `Δ = ${formatVndString(result.parameters.deltaVnd)} (${result.parameters.policyStatus ?? ''})`
              : result.parameters.epsilonKgco2e !== null
                ? `ε = ${formatKgCo2e(String(result.parameters.epsilonKgco2e))} (${result.parameters.policyStatus ?? ''})`
                : 'Không có ε/Δ',
          ],
          ...Object.entries(scenario.inputSha256).map(([name, value]) => [`Đầu vào ${name}`, shortSha(value)]),
        ].map(([label, value]) => (
          <div className="f7-meta-item" key={label}>
            <dt>{label}</dt>
            <dd className={label.startsWith('SHA') || label.startsWith('Digest') || label.startsWith('Đầu vào') ? 'cell-mono' : undefined}>{value}</dd>
          </div>
        ))}
      </dl>
    </>
  )
}

type LoadState =
  | { status: 'loading' }
  | { status: 'ready'; evidence: HybridAllocationEvidence }
  | { status: 'error'; problems: string[] }

function loadPreview(): HybridResearchPreview | null {
  try {
    return getHybridResearchPreview()
  } catch {
    return null
  }
}

export function HybridAllocationView({
  requestedScenarioId,
  requestedMode,
  loadEvidence = loadHybridAllocationEvidence,
}: {
  requestedScenarioId: string | null
  requestedMode: HybridMode | null
  loadEvidence?: (preview: HybridResearchPreview) => Promise<HybridAllocationEvidence>
}) {
  const preview = useMemo(() => loadPreview(), [])
  const [state, setState] = useState<LoadState>({ status: 'loading' })

  useEffect(() => {
    if (!preview) return
    let active = true
    loadEvidence(preview).then(
      (evidence) => active && setState({ status: 'ready', evidence }),
      (error: unknown) =>
        active &&
        setState({
          status: 'error',
          problems: error instanceof HybridAllocationEvidenceError ? error.problems : [String(error)],
        }),
    )
    return () => {
      active = false
    }
  }, [preview, loadEvidence])

  if (!preview) {
    return <StateNotice kind="error" title="Bản xem trước Hybrid không hợp lệ" description="Không đọc được dữ liệu nghiên cứu đã kiểm chứng." />
  }
  const scenario: HybridScenarioPreview | null = resolveHybridScenario(preview, requestedScenarioId)
  const mode = requestedMode ?? 'cheapest'
  const allocation =
    state.status === 'ready' && scenario ? state.evidence.scenarios.find((row) => row.scenarioId === scenario.scenarioId) : undefined

  return (
    <div className="page-stack hybrid-allocation">
      <SectionCard
        title="Phân bổ chi tiết · Nghiên cứu Hybrid (F6)"
        description="Phân bổ từng lô do solver TV1 quyết định, chạy lại offline và đối soát với bằng chứng TV1 đã ghim."
        headerRight={<HybridResearchBadge />}
      >
        <HybridResearchDisclaimer />
        <div className="hybrid-filters">
          <label className="form-field hybrid-select">
            <span>Kịch bản Hybrid</span>
            <select
              className="field-select"
              value={scenario?.scenarioId ?? ''}
              onChange={(event) => navigateToHash(getHybridResultsHash(event.target.value || null, mode))}
            >
              <option value="">-- Chọn kịch bản --</option>
              {preview.scenarios.map((row) => (
                <option key={row.scenarioId} value={row.scenarioId}>
                  {row.scenarioId} · {row.admission.status}
                </option>
              ))}
            </select>
          </label>
          {scenario?.admission.status === 'ADMITTED' && (
            <div className="hybrid-filter">
              <span className="hybrid-filter__label">Mode tối ưu</span>
              <div className="segmented" role="group" aria-label="Mode tối ưu">
                {HYBRID_MODES.map((value) => (
                  <button
                    key={value}
                    type="button"
                    aria-pressed={mode === value}
                    className={mode === value ? 'segmented__btn segmented__btn--active' : 'segmented__btn'}
                    onClick={() => navigateToHash(getHybridResultsHash(scenario.scenarioId, value))}
                  >
                    {HYBRID_MODE_META[value].label}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
        {requestedScenarioId && !scenario && (
          <StateNotice kind="error" title="Mã kịch bản không có trong bộ đã kiểm chứng" description="Chọn lại một trong 30 kịch bản." />
        )}
        {!requestedScenarioId && (
          <StateNotice kind="empty" title="Chưa chọn kịch bản" description="Chọn một kịch bản ADMITTED để xem phân bổ từng lô." />
        )}
      </SectionCard>

      {scenario && (
        <SectionCard
          title={`Kịch bản ${scenario.scenarioId}${scenario.admission.status === 'ADMITTED' ? ` · ${HYBRID_MODE_META[mode].label}` : ''}`}
          headerRight={<AdmissionBadge scenario={scenario} />}
        >
          {scenario.admission.status === 'REJECTED' ? (
            <HybridRejectedNotice scenario={scenario} />
          ) : state.status === 'loading' ? (
            <StateNotice kind="loading" title="Đang kiểm tra bằng chứng phân bổ" description="Đối chiếu SHA-256 và đối soát với bằng chứng TV1…" />
          ) : state.status === 'error' ? (
            <div className="hybrid-evidence-error">
              <StateNotice
                kind="error"
                title="Bằng chứng phân bổ bị từ chối"
                description="Tệp bằng chứng không khớp SHA-256 hoặc không đối soát được với bằng chứng TV1, nên không hiển thị phân bổ nào."
              />
              <ul className="hybrid-unavailable__list">
                {state.problems.slice(0, 8).map((problem) => (
                  <li key={problem}>{problem}</li>
                ))}
              </ul>
            </div>
          ) : allocation ? (
            <HybridAllocationDetails key={`${scenario.scenarioId}/${mode}`} evidence={state.evidence} scenario={allocation} mode={mode} />
          ) : (
            <StateNotice kind="error" title="Thiếu phân bổ cho kịch bản ADMITTED" description="Bằng chứng không có kịch bản này; không thay bằng dữ liệu khác." />
          )}
          <div className="hybrid-actions">
            <button type="button" className="btn btn--secondary" onClick={() => navigateToHash(getHybridPlanningHash(scenario.scenarioId))}>
              Mở trong Lập kế hoạch · Hybrid (F5)
            </button>
            {scenario.admission.status === 'ADMITTED' && (
              <button type="button" className="btn btn--secondary" onClick={() => navigateToHash(getHybridComparisonHash(scenario.scenarioId))}>
                So sánh 3 mode (F7)
              </button>
            )}
            {scenario.admission.status === 'ADMITTED' && (
              <button type="button" className="btn btn--secondary" onClick={() => navigateToHash(getWhatIfResearchHash(scenario.scenarioId, mode))}>
                Đối chiếu với kịch bản khác (F12)
              </button>
            )}
          </div>
        </SectionCard>
      )}
    </div>
  )
}
