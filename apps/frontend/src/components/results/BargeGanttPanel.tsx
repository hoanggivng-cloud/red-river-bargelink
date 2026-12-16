import { useState } from 'react'
import { formatDateTimeVn } from '../../utils/formatters'
import type {
  F6GanttModel,
  F6TripCapacitySummary,
} from '../../utils/resultsViewHelpers'
import { AnchorIcon, InfoIcon } from '../icons/AppIcons'
import { StateNotice } from '../ui/StateNotice'
import { StatusBadge } from '../ui/StatusBadge'
import { formatPercentVi, formatTeu } from '../../utils/numberFormat'

type BargeGanttPanelProps = {
  ganttModel: F6GanttModel
  tripSummaries: F6TripCapacitySummary[]
  selectedTripId: string | 'all' | 'none'
  selectedShipmentId: string | null
  onSelectTrip: (tripId: string | 'all' | 'none') => void
  onSelectShipment: (shipmentId: string) => void
}

const SCHEDULE_SOURCE_LABEL: Record<
  F6TripCapacitySummary['scheduleSource'],
  string
> = {
  f5_input_trips: 'Từ f5_input.json (trips)',
  plan_snapshot: 'Từ snapshot kế hoạch',
  missing_null: 'Thiếu ETD/ETA (null)',
}

export function BargeGanttPanel({
  ganttModel,
  tripSummaries,
  selectedTripId,
  selectedShipmentId,
  onSelectTrip,
  onSelectShipment,
}: BargeGanttPanelProps) {
  const [showShipmentWindows, setShowShipmentWindows] = useState(false)

  if (tripSummaries.length === 0 && ganttModel.shipmentWindows.length === 0) {
    return (
      <StateNotice
        kind="empty"
        title="Không có chuyến sà lan hoặc cửa sổ thời gian trong kế hoạch này"
        description="Kế hoạch hiện chưa có phân bổ gắn chuyến sà lan (hoặc ở trạng thái chưa sinh phân bổ)."
      />
    )
  }

  return (
    <div className="page-stack">
      <div className="f6-gantt-head">
        <div className="cell-secondary">
          Múi giờ <strong>Asia/Ho_Chi_Minh</strong>
          {ganttModel.axisStartIso && ganttModel.axisEndIso && (
            <>
              {' · Khung trục: '}
              <span title={ganttModel.axisStartIso}>
                {formatDateTimeVn(ganttModel.axisStartIso)}
              </span>{' '}
              →{' '}
              <span title={ganttModel.axisEndIso}>
                {formatDateTimeVn(ganttModel.axisEndIso)}
              </span>
            </>
          )}
        </div>

        <div className="catalog-actions">
          {selectedTripId !== 'all' && (
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={() => onSelectTrip('all')}
            >
              Hiển thị tất cả chuyến
            </button>
          )}
          {ganttModel.shipmentWindows.length > 0 && (
            <button
              type="button"
              className="btn btn--secondary btn--sm"
              onClick={() => setShowShipmentWindows((v) => !v)}
            >
              {showShipmentWindows
                ? 'Ẩn cửa sổ ready → cut-off của lô'
                : `Xem cửa sổ lô hàng (${ganttModel.shipmentWindows.length})`}
            </button>
          )}
        </div>
      </div>

      {tripSummaries.length > 0 ? (
        <div className="f6-gantt-split-grid">
          <div className="f6-gantt-panel-col">
            <div className="f6-subpanel-head">
              <strong>Lịch trình Gantt sà lan</strong>
              {ganttModel.axisStartIso && ganttModel.axisEndIso && (
                <span className="cell-secondary">
                  {formatDateTimeVn(ganttModel.axisStartIso)} — {formatDateTimeVn(ganttModel.axisEndIso)}
                </span>
              )}
            </div>

            {ganttModel.scheduledBars.length > 0 && ganttModel.axisStartIso && ganttModel.axisEndIso && (
              <div className="f6-gantt-axis" aria-hidden="true">
                <span>{formatDateTimeVn(ganttModel.axisStartIso)}</span>
                <span>{formatDateTimeVn(ganttModel.axisEndIso)}</span>
              </div>
            )}

            <div className="f6-gantt-list">
              {ganttModel.scheduledBars.map((bar) => {
                const { trip } = bar
                const isSelected = selectedTripId === trip.tripId
                return (
                  <button
                    key={trip.tripId}
                    type="button"
                    className={
                      isSelected
                        ? 'f6-gantt-row f6-gantt-row--active'
                        : 'f6-gantt-row'
                    }
                    onClick={() =>
                      onSelectTrip(isSelected ? 'all' : trip.tripId)
                    }
                  >
                    <div className="f6-gantt-row__meta">
                      <div className="f6-gantt-row__title">
                        <AnchorIcon size={15} />
                        <strong title={trip.tripId}>{trip.code}</strong>
                      </div>
                      <div className="cell-secondary">
                        {trip.icdName && trip.terminalName
                          ? `${trip.icdName} → ${trip.terminalName}`
                          : 'Tuyến sà lan'}{' '}
                        · {SCHEDULE_SOURCE_LABEL[trip.scheduleSource]}
                      </div>
                    </div>

                    <div className="f6-gantt-track-wrap">
                      <div className="f6-gantt-track">
                        <div
                          className="f6-gantt-bar"
                          style={{
                            left: `${bar.leftPercent.toFixed(2)}%`,
                            width: `${bar.widthPercent.toFixed(2)}%`,
                          }}
                          title={`Chuyến ${trip.code} | ETD: ${formatDateTimeVn(trip.departureAt)} | ETA: ${formatDateTimeVn(trip.arrivalAt)}`}
                        >
                          <span>{trip.code}</span>
                        </div>
                      </div>
                      <div className="f6-gantt-times">
                        <span title={trip.departureAt ?? undefined}>
                          ETD: {formatDateTimeVn(trip.departureAt)}
                        </span>
                        <span title={trip.arrivalAt ?? undefined}>
                          ETA: {formatDateTimeVn(trip.arrivalAt)}
                        </span>
                      </div>
                    </div>
                  </button>
                )
              })}

              {ganttModel.unscheduledTrips.map((trip) => {
                const isSelected = selectedTripId === trip.tripId
                return (
                  <button
                    key={trip.tripId}
                    type="button"
                    className={
                      isSelected
                        ? 'f6-gantt-row f6-gantt-row--active'
                        : 'f6-gantt-row'
                    }
                    onClick={() =>
                      onSelectTrip(isSelected ? 'all' : trip.tripId)
                    }
                  >
                    <div className="f6-gantt-row__meta">
                      <div className="f6-gantt-row__title">
                        <AnchorIcon size={15} />
                        <strong title={trip.tripId}>{trip.code}</strong>
                        <StatusBadge tone="warning">
                          Thiếu ETD/ETA
                        </StatusBadge>
                      </div>
                    </div>

                    <div className="f6-gantt-missing">
                      Chưa có giờ khởi hành/đến (ETD/ETA) đã xác minh nên không vẽ thanh Gantt.
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="f6-cap-panel-col">
            <div className="f6-subpanel-head">
              <strong>Mức sử dụng sức chứa từng chuyến</strong>
              <span className="cell-secondary">{tripSummaries.length} chuyến</span>
            </div>
            <div className="f6-cap-list">
              {tripSummaries.map((trip) => {
                const isSelected = selectedTripId === trip.tripId
                const fillPct =
                  trip.utilizationPercent !== null
                    ? Math.min(100, Math.max(0, trip.utilizationPercent))
                    : 0
                return (
                  <button
                    key={trip.tripId}
                    type="button"
                    className={
                      isSelected
                        ? 'f6-cap-item f6-cap-item--active'
                        : 'f6-cap-item'
                    }
                    onClick={() =>
                      onSelectTrip(isSelected ? 'all' : trip.tripId)
                    }
                  >
                    <div className="f6-cap-item__head">
                      <div>
                        <strong title={trip.tripId}>{trip.code}</strong>
                        <span className="cell-secondary">
                          {trip.shipmentCount} lô ({trip.containers20ft ?? '—'}×20ft ·{' '}
                          {trip.containers40ft ?? '—'}×40ft)
                        </span>
                      </div>
                      <StatusBadge tone={trip.utilizationPercent !== null ? 'info' : 'warning'}>
                        {trip.utilizationPercent !== null
                          ? `${formatPercentVi(trip.utilizationPercent, 1)}`
                          : 'Chưa rõ %'}
                      </StatusBadge>
                    </div>
                    <div className="f6-cap-item__bar-row">
                      <div className="f6-gantt-cap-meter" aria-hidden="true">
                        <span
                          className="f6-gantt-cap-meter__fill"
                          style={{ width: `${fillPct}%` }}
                        />
                      </div>
                      <span className="f6-cap-item__teu">
                        {trip.capacityTeu !== null
                          ? `${trip.usedTeu ?? '—'}/${trip.capacityTeu} TEU`
                          : `Tải ${formatTeu(trip.usedTeu, 'chưa rõ')} · Sức chứa chưa có`}
                      </span>
                    </div>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      ) : (
        <StateNotice
          kind="empty"
          title="Kế hoạch không sử dụng chuyến sà lan nào"
          description="Không có lô nào trong kế hoạch được phân cho một chuyến sà lan cụ thể."
        />
      )}

      {showShipmentWindows && ganttModel.shipmentWindows.length > 0 && (
        <div className="f6-windows-box">
          <div className="f4-stale-banner" role="note">
            <InfoIcon size={16} />
            <span>
              <strong>Cửa sổ thời gian lô hàng (ready_at → cutoff_at):</strong>{' '}
              Đây là mốc sẵn sàng và cut-off yêu cầu của từng lô hàng —{' '}
              <strong>không phải</strong> thời điểm khởi hành hoặc đến thực tế
              của xe tải hay sà lan.
            </span>
          </div>

          <div className="f6-windows-list">
            {ganttModel.shipmentWindows.map((win) => {
              const isSelected = selectedShipmentId === win.shipmentId
              return (
                <button
                  key={win.shipmentId}
                  type="button"
                  className={
                    isSelected
                      ? 'f6-window-row f6-window-row--active'
                      : 'f6-window-row'
                  }
                  onClick={() => onSelectShipment(win.shipmentId)}
                >
                  <div className="f6-window-row__label">
                    <strong>{win.label}</strong>
                    <StatusBadge
                      tone={win.mode === 'barge' ? 'info' : 'neutral'}
                    >
                      {win.mode === 'barge'
                        ? 'Đa phương thức'
                        : 'Xe tải trực tiếp'}
                    </StatusBadge>
                  </div>
                  <div className="f6-gantt-track f6-gantt-track--slim">
                    {win.leftPercent !== null && win.widthPercent !== null && (
                      <div
                        className="f6-window-bar"
                        style={{
                          left: `${win.leftPercent.toFixed(2)}%`,
                          width: `${win.widthPercent.toFixed(2)}%`,
                        }}
                        title={`Ready: ${win.readyAt} | Cutoff: ${win.cutoffAt}`}
                      />
                    )}
                  </div>
                  <div className="cell-secondary cell-num">
                    {formatDateTimeVn(win.readyAt)} →{' '}
                    {formatDateTimeVn(win.cutoffAt)}
                  </div>
                </button>
              )
            })}
          </div>
        </div>
      )}
    </div>
  )
}
