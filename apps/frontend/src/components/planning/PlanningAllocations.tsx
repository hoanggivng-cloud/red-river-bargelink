import { useEffect, useRef, useState } from 'react'
import { formatApiError, isAbortError } from '../../api/client'
import { useDataMode } from '../../context/useDataMode'
import {
  hasCompleteAllocationChoice,
  hasLockableMockPlanStatus,
  type F6AllocationViewRecord,
  type F6PlanResultBundle,
  type MockAllocationLockDraft,
} from '../../types/planning'
import { formatDateTimeVn, formatVndString } from '../../utils/formatters'
import { formatPlanShortId } from '../../utils/planningHelpers'
import { StateNotice } from '../ui/StateNotice'
import { StatusBadge } from '../ui/StatusBadge'

export function PlanningAllocations({ bundle }: { bundle: F6PlanResultBundle }) {
  const { dataMode, dataService } = useDataMode()
  const [draft, setDraft] = useState<MockAllocationLockDraft>(() => ({
    planId: bundle.planId,
    lockedAllocationIds: [],
  }))
  const [pendingId, setPendingId] = useState<string | null>(null)
  const [lockError, setLockError] = useState<string | null>(null)
  const pendingRequest = useRef<AbortController | null>(null)

  useEffect(() => () => pendingRequest.current?.abort(), [])

  const isMockPlan = dataMode === 'mock' && dataService.mode === 'mock' && bundle.dataOrigin === 'mock_ui_shape_only'
  const canPreviewLocks = isMockPlan && hasLockableMockPlanStatus(bundle.planStatus) &&
    bundle.allocations.some((row) => row.planId === bundle.planId && hasCompleteAllocationChoice(row))

  const changeLock = async (row: F6AllocationViewRecord, locked: boolean) => {
    if (!canPreviewLocks || row.planId !== bundle.planId || pendingRequest.current) return
    const controller = new AbortController()
    pendingRequest.current = controller
    setPendingId(row.allocationId)
    setLockError(null)

    try {
      const next = await dataService.updateMockAllocationLocks({ draft, allocation: row, locked }, controller.signal)
      if (!controller.signal.aborted) setDraft(next)
    } catch (error: unknown) {
      if (!controller.signal.aborted && !isAbortError(error)) {
        setLockError(formatApiError(error).message)
      }
    } finally {
      if (!controller.signal.aborted) {
        pendingRequest.current = null
        setPendingId(null)
      }
    }
  }

  return (
    <>
      {canPreviewLocks ? (
        <div className="f4-result-stack">
          <div className="f4-result-badges">
            <StatusBadge tone="warning">F8 · Bản nháp Mock</StatusBadge>
            <span role="status">Đã khóa {draft.lockedAllocationIds.length} phân bổ</span>
            <button type="button" className="btn btn--secondary btn--sm" disabled>
              Tối ưu lại
            </button>
          </div>
          <p className="cell-secondary">
            Chọn phân bổ cần giữ nguyên trong bản nháp của kế hoạch đang mở. Tối ưu lại đang chờ API NestJS.
          </p>
          {lockError && (
            <StateNotice kind="error" title="Cập nhật khóa Mock thất bại" description={lockError} />
          )}
        </div>
      ) : (
        <p className="cell-secondary" role="status">
          {bundle.dataOrigin === 'research_base_control'
            ? 'F8 · BASE CONTROL chỉ dùng để đối chiếu dữ liệu nghiên cứu.'
            : isMockPlan
              ? 'F8 · Kế hoạch Mock chưa có phân bổ khả thi với phương thức và chuyến hợp lệ để khóa.'
              : 'F8 · Khóa phân bổ và tối ưu lại đang chờ API NestJS.'}
        </p>
      )}

      {bundle.allocations.length > 0 ? (
        <div className="table-wrap">
          <table className="data-table f4-breakdown-table">
            <thead>
              <tr>
                <th scope="col">Lô hàng / Tuyến</th>
                <th scope="col">Phương thức / Chuyến</th>
                <th scope="col">Cont / TEU</th>
                <th scope="col">Chi phí · CO₂e · Rủi ro</th>
                {canPreviewLocks && <th scope="col">Khóa phân bổ</th>}
              </tr>
            </thead>
            <tbody>
              {bundle.allocations.map((row) => {
                const shipmentLabel = row.shipmentReferenceCode ?? `Lô ${formatPlanShortId(row.shipmentId)}`
                const locked = draft.lockedAllocationIds.includes(row.allocationId)
                return (
                  <tr key={row.allocationId}>
                    <td>
                      <div className="cell-primary">{shipmentLabel}</div>
                      <div className="cell-secondary">
                        {row.originNode && row.destinationNode
                          ? `${row.originNode.name}${row.intermediateNode ? ` → ${row.intermediateNode.name}` : ''} → ${row.destinationNode.name}`
                          : 'Chưa kèm thông tin địa điểm (null)'}
                      </div>
                      <div className="cell-secondary">
                        Tuyến: {row.routeId ?? 'Chưa có trên Read DTO (null)'}
                      </div>
                    </td>
                    <td>
                      <StatusBadge tone={row.mode === 'barge' ? 'info' : 'neutral'}>
                        {row.mode === 'barge' ? 'Sà lan' : 'Xe tải thẳng'}
                      </StatusBadge>
                      <div className="cell-secondary">
                        {row.bargeTripId
                          ? `Chuyến ${formatPlanShortId(row.bargeTripId)}`
                          : row.mode === 'barge' ? 'Chưa có mã chuyến sà lan' : 'Không qua chuyến sà lan'}
                        {row.bargeTripSummary?.departureAt && (
                          <> · ETD {formatDateTimeVn(row.bargeTripSummary.departureAt)}</>
                        )}
                      </div>
                    </td>
                    <td className="cell-mono">
                      {row.containerCount !== null
                        ? `${row.containers20ft ?? 0}×20 · ${row.containers40ft ?? 0}×40 (${row.teuTotal ?? '—'} TEU)`
                        : 'Chờ join F2'}
                    </td>
                    <td className="cell-mono">
                      <div>{row.costVnd !== null ? formatVndString(row.costVnd) : 'Chưa có (null)'}</div>
                      <div className="cell-secondary">
                        {row.co2eKg ?? 'null'} kgCO₂e · p = {row.missProbability ?? 'null'}
                      </div>
                    </td>
                    {canPreviewLocks && (
                      <td>
                        {row.planId !== bundle.planId || !hasCompleteAllocationChoice(row) ? (
                          <span className="cell-secondary">Thiếu dữ liệu phân bổ</span>
                        ) : (
                          <label>
                            <input
                              type="checkbox"
                              checked={locked}
                              disabled={pendingId !== null}
                              aria-label={`Khóa phân bổ ${shipmentLabel}`}
                              onChange={(event) => { void changeLock(row, event.target.checked) }}
                            />{' '}
                            {pendingId === row.allocationId
                              ? <span role="status">Đang cập nhật…</span>
                              : locked ? 'Đã khóa' : 'Chưa khóa'}
                          </label>
                        )}
                      </td>
                    )}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      ) : (
        <StateNotice
          kind="empty"
          title="Kế hoạch không có bản ghi phân bổ (assignments = [])"
          description="Đúng theo contract cho trạng thái đang chờ/đang chạy, vô nghiệm, hết thời gian hoặc lỗi thực thi."
        />
      )}
    </>
  )
}
