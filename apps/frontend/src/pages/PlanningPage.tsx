import { useAuthSession } from '../context/useAuthSession'
import { hasSessionPermission } from '../context/authSession'
import { useEffect, useState } from 'react'
import { BreakevenPanel } from '../components/planning/BreakevenPanel'
import { WeeklyPlanningPanel } from '../components/planning/WeeklyPlanningPanel'
import { ResearchPlanningPanel } from '../components/planning/ResearchPlanningPanel'
import { ResearchTotalCostPanel } from '../components/planning/ResearchTotalCostPanel'
import { ResearchOptimizerPanel } from '../components/planning/ResearchOptimizerPanel'
import { HybridScenarioExplorer } from '../components/research/HybridScenarioExplorer'
import { StateNotice } from '../components/ui/StateNotice'
import { PageHeader } from '../components/ui/PageHeader'
import { getHashQueryParam, navigateToHash } from '../config/navigation'
import { useDataMode } from '../context/useDataMode'

type PlanningTab = 'f4' | 'f5' | 'hybrid'

function getPlanningTabFromHash(): PlanningTab {
  const tab = getHashQueryParam(window.location.hash, 'tab')
  return tab === 'f5' || tab === 'hybrid' ? tab : 'f4'
}

export function PlanningPage() {
  const auth=useAuthSession(); const showCalculate=auth.kind!=='authenticated'||hasSessionPermission('research:calculate',auth)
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
            ? 'Tính sản lượng hòa vốn giữa xe tải và sà lan.'
            : activeTab === 'hybrid'
              ? 'Duyệt các kịch bản nghiên cứu Hybrid đã kiểm chứng.'
              : 'Chọn lô hàng và cấu hình tối ưu.'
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
              hidden={!showCalculate}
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
              aria-selected={activeTab === 'hybrid'}
              className={
                activeTab === 'hybrid'
                  ? 'segmented__btn segmented__btn--active'
                  : 'segmented__btn'
              }
              onClick={() => navigateToHash('#/planning?tab=hybrid')}
            >
              Nghiên cứu Hybrid
            </button>
          </div>
        }
      />

      {activeTab === 'hybrid' ? (
        <HybridScenarioExplorer />
      ) : (
        <>
          {activeTab === 'f4' ? (
            dataMode === 'api' ? <ResearchTotalCostPanel /> : <BreakevenPanel key={`f4-${dataMode}-${mockVersion}`} />
          ) : (
            dataMode === 'api' ? <ResearchPlanningPanel /> : auth.kind==='authenticated'&&!hasSessionPermission('research:plan:create',auth) ? <StateNotice kind="empty" title="Chỉ xem nghiên cứu" description="Tài khoản không có quyền tạo kế hoạch. Xem các kịch bản đã có ở tab Nghiên cứu Hybrid." /> : <WeeklyPlanningPanel key={`f5-${dataMode}-${mockVersion}`} />
          )}
          {dataMode === 'mock' && showCalculate && <ResearchOptimizerPanel />}
        </>
      )}
    </div>
  )
}
