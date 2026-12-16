import { useEffect, useState } from 'react'
import { BreakevenPanel } from '../components/planning/BreakevenPanel'
import { WeeklyPlanningPanel } from '../components/planning/WeeklyPlanningPanel'
import { ResearchPlanningPanel } from '../components/planning/ResearchPlanningPanel'
import { ResearchTotalCostPanel } from '../components/planning/ResearchTotalCostPanel'
import { ResearchOptimizerPanel } from '../components/planning/ResearchOptimizerPanel'
import { HybridScenarioExplorer } from '../components/research/HybridScenarioExplorer'
import { PageHeader } from '../components/ui/PageHeader'
import { getHashQueryParam, navigateToHash } from '../config/navigation'
import { useDataMode } from '../context/useDataMode'

type PlanningTab = 'f4' | 'f5' | 'hybrid'

function getPlanningTabFromHash(): PlanningTab {
  const tab = getHashQueryParam(window.location.hash, 'tab')
  return tab === 'f4' || tab === 'hybrid' ? tab : 'f5'
}

export function PlanningPage() {
  const { dataMode, mockVersion } = useDataMode()
  const [activeTab, setActiveTab] = useState<PlanningTab>(getPlanningTabFromHash)

  useEffect(() => {
    const handleHashChange = () => {
      setActiveTab(getPlanningTabFromHash())
    }
    window.addEventListener('hashchange', handleHashChange)
    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [])

  return (
    <div className="page-stack">
      <PageHeader
        title="Lập kế hoạch vận tải"
        subtitle={
          activeTab === 'f4'
            ? 'So chi phí xe tải và sà lan cho các lô đã chọn. Bước này không tạo kế hoạch và không bắt buộc trước khi lập kế hoạch tuần.'
            : activeTab === 'hybrid'
              ? 'Xem kết quả nghiên cứu đã lưu sẵn. Thay lựa chọn ở đây không chạy tối ưu mới.'
              : 'Chọn hàng cần giao, đặt mục tiêu rồi tạo phương án: lô nào đi xe tải, lô nào ghép chuyến sà lan.'
        }
        stageLabel={
          activeTab === 'hybrid'
            ? 'Nghiên cứu offline'
            : activeTab === 'f4'
            ? dataMode === 'mock'
              ? 'Dữ liệu mô phỏng'
              : 'Hòa vốn'
            : dataMode === 'mock'
              ? 'Dữ liệu mô phỏng'
              : 'Kế hoạch nghiên cứu có lưu'
        }
        stageTone={activeTab === 'hybrid' ? 'info' : dataMode === 'mock' ? 'warning' : 'info'}
        actions={
          <div className="segmented" role="tablist" aria-label="Chế độ lập kế hoạch">
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'f5'}
              className={
                activeTab === 'f5'
                  ? 'segmented__btn segmented__btn--active'
                  : 'segmented__btn'
              }
              onClick={() => navigateToHash('#/planning?tab=f5')}
            >
              Kế hoạch tuần
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'f4'}
              className={
                activeTab === 'f4'
                  ? 'segmented__btn segmented__btn--active'
                  : 'segmented__btn'
              }
              onClick={() => navigateToHash('#/planning?tab=f4')}
            >
              Hòa vốn nhanh
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === 'hybrid'}
              className={
                activeTab === 'hybrid'
                  ? 'segmented__btn segmented__btn--active'
                  : 'segmented__btn'
              }
              onClick={() => navigateToHash('#/planning?tab=hybrid')}
            >
              Xem mẫu nghiên cứu
            </button>
          </div>
        }
      />

      <p className="field-hint">
        Kế hoạch tuần tạo phương án phân bổ. Hòa vốn nhanh giúp so chi phí của một lựa chọn. Xem mẫu nghiên cứu dùng kết quả có sẵn.
        {dataMode === 'mock' && ' Bạn đang ở Mô phỏng: các thao tác minh họa không tạo kế hoạch trên Backend.'}
      </p>

      {activeTab === 'hybrid' ? (
        <HybridScenarioExplorer />
      ) : (
        <>
          {activeTab === 'f4' ? (
            dataMode === 'api' ? <ResearchTotalCostPanel /> : <BreakevenPanel key={`f4-${dataMode}-${mockVersion}`} />
          ) : (
            dataMode === 'api' ? <ResearchPlanningPanel /> : <WeeklyPlanningPanel key={`f5-${dataMode}-${mockVersion}`} />
          )}
          {dataMode === 'mock' && <ResearchOptimizerPanel />}
        </>
      )}
    </div>
  )
}
