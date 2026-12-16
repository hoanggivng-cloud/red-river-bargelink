import { lazy, Suspense, useEffect, useState } from 'react'
import { EirWorkspace } from '../components/eir/EirWorkspace'
import { LiveEirHistory } from '../components/eir/LiveEirHistory'
import { PageHeader } from '../components/ui/PageHeader'
import { StateNotice } from '../components/ui/StateNotice'
import { getHashQueryParam } from '../config/navigation'
import { useDataMode } from '../context/useDataMode'
import { resolveEirTab, type EirTab } from '../utils/eirTab'

const MockEirTravelTimePanel = lazy(() => import('../components/eir/MockEirTravelTimePanel')
  .then(({ MockEirTravelTimePanel }) => ({ default: MockEirTravelTimePanel })))
const SessionEirTravelTimePanel = lazy(() => import('../components/eir/SessionEirTravelTimePanel')
  .then(({ SessionEirTravelTimePanel }) => ({ default: SessionEirTravelTimePanel })))
const LiveEirTravelTimePanel = lazy(() => import('../components/eir/LiveEirTravelTimePanel')
  .then(({ LiveEirTravelTimePanel }) => ({ default: LiveEirTravelTimePanel })))

export function EirPage() {
  const { dataMode, mockVersion } = useDataMode()
  const [hashTab, setHashTab] = useState(() => getHashQueryParam(window.location.hash, 'tab'))
  const [openedWorkspace, setOpenedWorkspace] = useState(
    () => resolveEirTab(getHashQueryParam(window.location.hash, 'tab'), dataMode) === 'digitize',
  )

  useEffect(() => {
    const handleHashChange = () => setHashTab(getHashQueryParam(window.location.hash, 'tab'))
    window.addEventListener('hashchange', handleHashChange)
    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [])

  const tab: EirTab = resolveEirTab(hashTab, dataMode)
  const view = { statistics: tab === 'statistics', live: tab === 'live' }
  // Keep the workspace mounted once opened so a draft survives tab switches.
  if (tab === 'digitize' && !openedWorkspace) setOpenedWorkspace(true)

  return (
    <div className="page-stack">
      <PageHeader
        title={view.statistics ? 'Thống kê thời gian vận chuyển' : view.live ? 'Lịch sử EIR' : 'Số hóa và đối soát EIR'}
        subtitle={view.statistics
          ? 'Xem mẫu thời gian từ cặp EIR đã xác nhận theo cảng và mùa.'
          : view.live
            ? 'Xem kết quả OCR và lịch sử hồ sơ đã lưu qua Backend.'
            : dataMode === 'api'
              ? 'Luồng synthetic cô lập, chỉ khả dụng khi Backend cho phép; engine OCR được kiểm tra khi xử lý.'
              : 'Kiểm tra chứng từ mẫu, xem trường OCR và rà soát lỗi nhận dạng container.'}
        stageLabel={view.statistics
          ? dataMode === 'mock' ? 'Ví dụ synthetic' : 'Thống kê F10 · Live API'
          : view.live ? 'Lịch sử đã lưu' : dataMode === 'mock' ? 'Dữ liệu mô phỏng' : 'Demo EIR · Backend'}
        stageTone={view.live ? 'info' : dataMode === 'mock' ? 'warning' : 'info'}
        actions={(
          <nav className="segmented" aria-label="Chế độ EIR">
            <a href="#/eir?tab=digitize" aria-current={!view.statistics && !view.live ? 'page' : undefined} className={`segmented__btn${!view.statistics && !view.live ? ' segmented__btn--active' : ''}`}>
              Số hóa EIR
            </a>
            <a href="#/eir?tab=live" aria-current={view.live ? 'page' : undefined} className={`segmented__btn${view.live ? ' segmented__btn--active' : ''}`}>
              Hồ sơ đã lưu
            </a>
            <a href="#/eir?tab=statistics" aria-current={view.statistics ? 'page' : undefined} className={`segmented__btn${view.statistics ? ' segmented__btn--active' : ''}`}>
              Thống kê thời gian
            </a>
          </nav>
        )}
      />

      {openedWorkspace && (
        <div hidden={view.statistics || view.live}>
          <EirWorkspace key={`eir-${dataMode}-${mockVersion}`} />
        </div>
      )}
      {view.live && <LiveEirHistory />}
      {view.statistics && (dataMode === 'mock' ? (
        <Suspense fallback={<StateNotice kind="loading" title="Đang tải ví dụ thống kê EIR…" description="Đang mở dữ liệu mô phỏng." />}>
          <MockEirTravelTimePanel key={mockVersion} />
        </Suspense>
      ) : (
        <Suspense fallback={<StateNotice kind="loading" title="Đang tải thống kê F10…" description="Đang kết nối NestJS Backend." />}>
          <SessionEirTravelTimePanel />
          <LiveEirTravelTimePanel />
        </Suspense>
      ))}
    </div>
  )
}
