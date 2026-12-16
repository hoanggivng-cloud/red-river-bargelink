import { useState } from 'react'
import type { DataMode } from '../../services/dataService'
import type { F6PlanDataOrigin, F6PlanResultBundle } from '../../types/planning'
import { resolveBargeCostTrip } from '../../utils/bargeCostAllocation'
import { formatDateTimeVn, formatNullableMetric, formatVndString } from '../../utils/formatters'
import type { F6TripCapacitySummary } from '../../utils/resultsViewHelpers'
import { EntityIdPill } from '../ui/EntityIdPill'
import { KpiCard } from '../ui/KpiCard'
import { SectionCard } from '../ui/SectionCard'
import { StateNotice } from '../ui/StateNotice'
import { StatusBadge } from '../ui/StatusBadge'
import { formatPercentVi } from '../../utils/numberFormat'

const SOURCE_LABEL: Record<F6PlanDataOrigin, string> = {
  research_base_control: 'TV1 BASE CONTROL · synthetic',
  mock_ui_shape_only: 'Mock · synthetic',
  real_read_api: 'NestJS · Planning Read API',
}

type TripDetails = Extract<ReturnType<typeof resolveBargeCostTrip>, { kind: 'ready' }>

export function BargeCostTripDetails({ details }: { details: TripDetails }) {
  const { trip, usedTeu, capacityTeu, utilizationPercent, exceedsCapacity, openedFixedCostVnd } = details
  return (
    <>
      <div className="page-stack cell-secondary" style={{ overflowWrap: 'anywhere' }}>
        <div className="f4-result-badges">
          <EntityIdPill id={trip.tripId} label={`Chuyến ${trip.code}`} />
          <EntityIdPill id={trip.planId} label="Plan ID" />
        </div>
        <div>ETD {formatDateTimeVn(trip.departureAt)} · ETA {formatDateTimeVn(trip.arrivalAt)} (Asia/Ho_Chi_Minh)</div>
        <div>{trip.shipmentCount} lô · Số doanh nghiệp chưa có dữ liệu</div>
      </div>
      {trip.shipmentCount === 0 && (
        <p role="status">Chuyến này chưa có lô hàng được phân bổ.</p>
      )}
      {exceedsCapacity && (
        <StateNotice
          kind="error"
          title="TEU phân bổ vượt sức chứa trong dữ liệu nguồn"
          description="Cần đối chiếu sức chứa và các lô được phân bổ trước khi hiển thị tỷ lệ lấp đầy."
        />
      )}
      <div className="kpi-grid">
        <KpiCard
          label="TEU theo phân bổ"
          value={formatNullableMetric(usedTeu, 'TEU')}
          accent="cyan"
        />
        <KpiCard
          label="Sức chứa chuyến"
          value={formatNullableMetric(capacityTeu, 'TEU')}
          accent="teal"
        />
        <KpiCard
          label="Tỷ lệ lấp đầy"
          value={formatPercentVi(utilizationPercent, 1)}
          accent="navy"
          hint={
            utilizationPercent !== null ? (
              <span className="f6-gantt-cap-meter" aria-hidden="true" style={{ display: 'block', marginTop: '4px' }}>
                <span
                  className="f6-gantt-cap-meter__fill"
                  style={{ width: `${Math.min(100, Math.max(0, utilizationPercent))}%` }}
                />
              </span>
            ) : undefined
          }
        />
        <KpiCard
          label="Chi phí cố định mở chuyến"
          value={openedFixedCostVnd === null ? 'Chưa có dữ liệu' : formatVndString(openedFixedCostVnd)}
          accent="amber"
          hint={openedFixedCostVnd !== null ? 'Kết quả TV1 · opened_trip_costs' : undefined}
        />
      </div>
      <StateNotice
        kind="empty"
        title="Chưa có phân bổ chi phí theo doanh nghiệp"
        description="Thiếu định danh doanh nghiệp, cước và các khoản được duyệt để chia theo TEU."
      />
      <p className="cell-secondary">Đối chứng xe tải cùng phạm vi chi phí theo từng doanh nghiệp chưa được cung cấp.</p>
    </>
  )
}

export function BargeCostAllocationPanel({ bundle, dataMode, tripSummaries }: {
  bundle: F6PlanResultBundle | null
  dataMode: DataMode
  tripSummaries: readonly F6TripCapacitySummary[]
}) {
  const [selectedTripId, setSelectedTripId] = useState('')
  const trips = bundle
    ? tripSummaries.filter((trip) => trip.planId === bundle.planId && trip.dataOrigin === bundle.dataOrigin)
    : []
  const details = bundle ? resolveBargeCostTrip(bundle, trips, selectedTripId) : null
  const isApi = dataMode === 'api'

  return (
    <SectionCard
      title="F9 · Chia chi phí chuyến sà lan theo TEU"
      headerRight={<StatusBadge tone="warning">{isApi ? 'F9 API · BLOCKED' : 'Chờ kết quả F9'}</StatusBadge>}
    >
      <div className="page-stack">
        {bundle && <div className="cell-secondary">{SOURCE_LABEL[bundle.dataOrigin]}</div>}
        {isApi && <div className="cell-secondary">Chưa có endpoint và DTO F9 được xác nhận.</div>}
        {!bundle ? (
          <StateNotice
            kind="empty"
            title="Chưa có kế hoạch để xem chi phí chuyến"
            description="Chọn kế hoạch trong phần Kết quả để xem các chuyến của kế hoạch đó."
          />
        ) : trips.length > 0 ? (
          <label className="form-field">
            <span>Chuyến sà lan để xem chi phí</span>
            <select
              className="field-select"
              value={selectedTripId}
              onChange={(event) => setSelectedTripId(event.target.value)}
            >
              <option value="">Chọn chuyến sà lan</option>
              {trips.map((trip) => <option key={trip.tripId} value={trip.tripId}>{trip.code}</option>)}
            </select>
          </label>
        ) : (
          <StateNotice
            kind="empty"
            title="Kế hoạch chưa có chuyến sà lan để xem chi phí"
            description="Phần này dùng các chuyến có định danh trong kết quả F6 của kế hoạch đang mở."
          />
        )}
        {details?.kind === 'mismatch' && (
          <StateNotice
            kind="error"
            title="Không đối chiếu được chuyến đã chọn"
            description="Hãy kiểm tra Plan ID, Barge Trip ID và danh sách lô hoặc chọn lại chuyến."
          />
        )}
        {details?.kind === 'ready' && <BargeCostTripDetails details={details} />}
      </div>
    </SectionCard>
  )
}
