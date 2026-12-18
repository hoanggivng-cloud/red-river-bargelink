import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { getHashQueryParam, getPageById, navigateToHash } from '../../config/navigation'
import { getHybridResearchPreview, type HybridResearchPreview } from '../../data/hybridResearchPreview'
import {
  DEFAULT_HYBRID_FILTERS,
  HYBRID_SEASON_LABELS,
  HYBRID_TIER_LABELS,
  compareHybridModes,
  describeHybridTradeOff,
  filterHybridScenarios,
  getHybridComparisonHash,
  getHybridPlanningHash,
  getHybridResultsHash,
  getWhatIfResearchHash,
  resolveHybridScenario,
  type HybridFilters,
} from '../../utils/hybridResearch'
import { KpiCard } from '../ui/KpiCard'
import { SectionCard } from '../ui/SectionCard'
import { StateNotice } from '../ui/StateNotice'
import {
  AdmissionBadge,
  HybridModeTable,
  HybridRejectedNotice,
  HybridResearchBadge,
  HybridResearchDisclaimer,
  HybridScenarioMeta,
} from './HybridResearchParts'
import { HybridResearchReportPanel } from './HybridResearchReportPanel'
import { HybridAllocationChart, HybridDesignMatrix, HybridResearchFlowDiagram } from './HybridOverviewCharts'

function subscribeToHash(onChange: () => void) {
  window.addEventListener('hashchange', onChange)
  return () => window.removeEventListener('hashchange', onChange)
}

function readHash() {
  return typeof window === 'undefined' ? '' : window.location.hash
}

type Option<T extends string> = { value: T; label: string }

function FilterGroup<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string
  value: T
  options: Option<T>[]
  onChange: (value: T) => void
}) {
  return (
    <div className="hybrid-filter">
      <span className="hybrid-filter__label">{label}</span>
      <div className="segmented" role="group" aria-label={label}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={value === option.value}
            className={value === option.value ? 'segmented__btn segmented__btn--active' : 'segmented__btn'}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  )
}

function scrollToDetail(target: HTMLElement | null) {
  if (!target || typeof window === 'undefined') return
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  // Wait one frame so the newly selected scenario has rendered before measuring.
  window.requestAnimationFrame(() => {
    target.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'start' })
    target.focus({ preventScroll: true })
  })
}

function loadPreview(): { preview: HybridResearchPreview | null; error: string | null } {
  try {
    return { preview: getHybridResearchPreview(), error: null }
  } catch (error) {
    return { preview: null, error: error instanceof Error ? error.message : 'Không đọc được bản xem trước Hybrid.' }
  }
}

export function HybridScenarioExplorer() {
  const { preview, error } = useMemo(() => loadPreview(), [])
  const hash = useSyncExternalStore(subscribeToHash, readHash, readHash)
  const [filters, setFilters] = useState<HybridFilters>(DEFAULT_HYBRID_FILTERS)
  const detailRef = useRef<HTMLDivElement | null>(null)
  const pendingScroll = useRef<string | null>(null)
  const selectedId = preview ? (resolveHybridScenario(preview, getHashQueryParam(hash, 'scenario'))?.scenarioId ?? null) : null

  // After "Xem" (or a chart click), bring the scenario detail and report into view.
  useEffect(() => {
    if (!selectedId || pendingScroll.current !== selectedId) return
    pendingScroll.current = null
    scrollToDetail(detailRef.current)
  }, [selectedId])

  if (!preview) {
    return (
      <SectionCard title="Nghiên cứu Hybrid F5" headerRight={<HybridResearchBadge />}>
        <StateNotice kind="error" title="Bản xem trước Hybrid không hợp lệ" description={error ?? ''} />
      </SectionCard>
    )
  }

  const requested = getHashQueryParam(hash, 'scenario')
  const selected = resolveHybridScenario(preview, requested)
  const visible = filterHybridScenarios(preview.scenarios, filters)
  const totalTeu = preview.scenarios.reduce((sum, row) => sum + row.teu, 0)
  const comparison = selected ? compareHybridModes(selected) : null
  const openScenario = (scenarioId: string) => {
    if (scenarioId === selected?.scenarioId) {
      scrollToDetail(detailRef.current)
      return
    }
    pendingScroll.current = scenarioId
    navigateToHash(getHybridPlanningHash(scenarioId))
  }
  const setFilter = <K extends keyof HybridFilters>(key: K, value: HybridFilters[K]) =>
    setFilters((current) => ({ ...current, [key]: value }))

  return (
    <div className="page-stack hybrid-explorer">
      <SectionCard
        title="Bộ kịch bản Hybrid (TV2 hybrid-v1)"
        description="30 kịch bản tuần semi-synthetic, chạy offline bằng solver F5 của TV1 và đối chiếu bằng chứng đã ghim."
        headerRight={<HybridResearchBadge />}
      >
        <HybridResearchDisclaimer />
        <div className="kpi-grid hybrid-kpi-grid">
          <KpiCard label="Kịch bản" value={preview.counts.total} accent="navy" />
          <KpiCard label="ADMITTED" value={preview.counts.admitted} accent="green" hint="Giải được cả 3 mode" />
          <KpiCard label="REJECTED" value={preview.counts.rejected} accent="amber" hint="Bị TV1 từ chối ở admission" />
          <KpiCard label="Tổng TEU" value={new Intl.NumberFormat('vi-VN').format(totalTeu)} unit="TEU" accent="teal" />
        </div>
      </SectionCard>

      <HybridDesignMatrix preview={preview} selectedId={selected?.scenarioId ?? null} onOpen={openScenario} />
      <HybridAllocationChart preview={preview} onOpen={openScenario} />
      <HybridResearchFlowDiagram preview={preview} />

      <SectionCard
        title="Danh sách 30 kịch bản"
        description="Lọc theo mức nhu cầu, mùa và admission; bấm Xem để mở chi tiết và báo cáo."
      >
        <div className="hybrid-filters">
          <FilterGroup
            label="Mức nhu cầu"
            value={filters.tier}
            onChange={(value) => setFilter('tier', value)}
            options={[
              { value: 'ALL', label: 'Tất cả' },
              { value: 'LOW', label: 'LOW' },
              { value: 'MEDIUM', label: 'MEDIUM' },
              { value: 'HIGH', label: 'HIGH' },
            ]}
          />
          <FilterGroup
            label="Mùa"
            value={filters.season}
            onChange={(value) => setFilter('season', value)}
            options={[
              { value: 'ALL', label: 'Tất cả' },
              { value: 'dry', label: 'Khô' },
              { value: 'wet', label: 'Lũ' },
            ]}
          />
          <FilterGroup
            label="Admission"
            value={filters.admission}
            onChange={(value) => setFilter('admission', value)}
            options={[
              { value: 'ALL', label: 'Tất cả' },
              { value: 'ADMITTED', label: 'ADMITTED' },
              { value: 'REJECTED', label: 'REJECTED' },
            ]}
          />
        </div>
        <p className="hybrid-note" aria-live="polite">
          Đang hiển thị {visible.length}/{preview.counts.total} kịch bản.
        </p>
        {visible.length === 0 ? (
          <StateNotice kind="empty" title="Không có kịch bản phù hợp" description="Thử bỏ bớt điều kiện lọc." />
        ) : (
          <div className="table-wrap">
            <table className="data-table hybrid-scenario-table">
              <thead>
                <tr>
                  <th scope="col">Kịch bản</th>
                  <th scope="col">Mức</th>
                  <th scope="col">Mùa</th>
                  <th scope="col" className="cell-num">Seed</th>
                  <th scope="col" className="cell-num">Lô</th>
                  <th scope="col" className="cell-num">Container</th>
                  <th scope="col" className="cell-num">TEU</th>
                  <th scope="col">Admission</th>
                  <th scope="col"><span className="hybrid-visually-hidden">Thao tác</span></th>
                </tr>
              </thead>
              <tbody>
                {visible.map((row) => (
                  <tr
                    key={row.scenarioId}
                    className={row.scenarioId === selected?.scenarioId ? 'hybrid-row--selected' : undefined}
                    aria-selected={row.scenarioId === selected?.scenarioId}
                  >
                    <th scope="row" className="cell-mono">{row.scenarioId}</th>
                    <td>{HYBRID_TIER_LABELS[row.demandTier]}</td>
                    <td>{HYBRID_SEASON_LABELS[row.season]}</td>
                    <td className="cell-num cell-mono">{row.seed}</td>
                    <td className="cell-num">{row.shipmentCount}</td>
                    <td className="cell-num">{row.containerCount}</td>
                    <td className="cell-num">{row.teu}</td>
                    <td><AdmissionBadge scenario={row} /></td>
                    <td>
                      <button
                        type="button"
                        className="btn btn--secondary btn--sm"
                        onClick={() => openScenario(row.scenarioId)}
                      >
                        Xem
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </SectionCard>

      {requested && !selected && (
        <StateNotice
          kind="error"
          title="Mã kịch bản không có trong bộ đã kiểm chứng"
          description="Chỉ chọn được 30 kịch bản trong bản xem trước Hybrid. Hãy chọn lại từ bảng."
        />
      )}
      {!requested && (
        <StateNotice kind="empty" title="Chưa chọn kịch bản" description="Chọn một kịch bản trong bảng để xem chi tiết." />
      )}

      <div ref={detailRef} className="hybrid-detail-anchor page-stack" tabIndex={-1} aria-label="Chi tiết kịch bản đã chọn">
      {selected && (
        <SectionCard
          title={`Kịch bản ${selected.scenarioId}`}
          description="Metadata, nguồn gốc và kết quả solver offline đã kiểm chứng."
          headerRight={<AdmissionBadge scenario={selected} />}
        >
          <HybridScenarioMeta scenario={selected} />
          <HybridRejectedNotice scenario={selected} />
          {comparison && (
            <>
              <h3 className="hybrid-subheading">Kết quả theo mode</h3>
              <HybridModeTable comparison={comparison} />
              <p className="hybrid-note">{describeHybridTradeOff(comparison)}</p>
              <div className="hybrid-actions">
                <button
                  type="button"
                  className="btn btn--secondary"
                  onClick={() => navigateToHash(getHybridComparisonHash(selected.scenarioId))}
                >
                  So sánh 3 mode (F7)
                </button>
                {!getPageById('what-if').hidden && <button
                  type="button"
                  className="btn btn--secondary"
                  onClick={() => navigateToHash(getWhatIfResearchHash(selected.scenarioId))}
                >
                  Đối chiếu với kịch bản khác (F12)
                </button>}
              </div>
            </>
          )}
          <h3 className="hybrid-subheading">Phân bổ chi tiết (F6)</h3>
          {comparison ? (
            <>
              <p className="hybrid-note">
                Phân bổ từng lô của 3 mode lấy từ chính quyết định của solver TV1 (chạy lại offline), chỉ hiển thị sau khi
                khớp SHA-256 và đối soát với bằng chứng TV1 đã ghim. Không có lịch trình đã xác minh nên không vẽ Gantt.
              </p>
              <div className="hybrid-actions">
                <button
                  type="button"
                  className="btn btn--secondary"
                  onClick={() => navigateToHash(getHybridResultsHash(selected.scenarioId, 'cheapest'))}
                >
                  Xem phân bổ chi tiết (F6)
                </button>
              </div>
            </>
          ) : (
            <p className="hybrid-note">
              Không có phân bổ: kịch bản bị TV1 từ chối ở bước admission nên không mode nào được giải. Không thay bằng BASE
              CONTROL.
            </p>
          )}
        </SectionCard>
      )}

      {selected && <HybridResearchReportPanel preview={preview} scenario={selected} />}
      </div>
    </div>
  )
}
