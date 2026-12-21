import { canVisitPage } from './context/roleExperience'
import { RoleOverview } from './components/overview/RoleOverview'
import { Component, lazy, Suspense, useEffect, useState, type ReactNode } from 'react'
import { AppShell } from './components/layout/AppShell'
import { StateNotice } from './components/ui/StateNotice'
import {
  getHashForPage,
  getPageById,
  getPageFromHash,
  type PageId,
} from './config/navigation'
import type { UiSession } from './context/authSession'
import { useAuthSession } from './context/useAuthSession'
import { startAuthentication, signIn, signOut, enterDemoPreview, restoreAuthentication } from './context/authController'
import { DataModeProvider } from './context/DataModeContext'
import { useDataMode } from './context/useDataMode'
import { useHealthStatus } from './hooks/useHealthStatus'
import { LoginPage } from './pages/LoginPage'
import { OverviewPage } from './pages/OverviewPage'
import { SystemStatusPage } from './pages/SystemStatusPage'
import { readStoredDataMode } from './context/dataModePreference'
import './App.css'

const CatalogPage = lazy(() => import('./pages/CatalogPage').then(({ CatalogPage }) => ({ default: CatalogPage })))
const ComparisonPage = lazy(() => import('./pages/ComparisonPage').then(({ ComparisonPage }) => ({ default: ComparisonPage })))
const EirPage = lazy(() => import('./pages/EirPage').then(({ EirPage }) => ({ default: EirPage })))
const PlanningPage = lazy(() => import('./pages/PlanningPage').then(({ PlanningPage }) => ({ default: PlanningPage })))
const ResultsPage = lazy(() => import('./pages/ResultsPage').then(({ ResultsPage }) => ({ default: ResultsPage })))
const ShipmentsPage = lazy(() => import('./pages/ShipmentsPage').then(({ ShipmentsPage }) => ({ default: ShipmentsPage })))
const WhatIfPage = lazy(() => import('./pages/WhatIfPage').then(({ WhatIfPage }) => ({ default: WhatIfPage })))

function isLoginHash(hash: string): boolean {
  return hash.replace(/^#\/?/, '').split('?')[0].trim() === 'login'
}

function isSystemStatusHash(hash: string): boolean {
  return hash.replace(/^#\/?/, '').split('?')[0].trim() === 'system-status'
}

class PageErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }

  static getDerivedStateFromError() {
    return { failed: true }
  }

  render() {
    if (!this.state.failed) return this.props.children
    return (
      <StateNotice
        kind="error"
        title="Không thể mở màn hình"
        description="Hãy tải lại trang hoặc chọn màn hình khác trong menu."
        actionLabel="Tải lại trang"
        onAction={() => window.location.reload()}
      />
    )
  }
}

function AppContent() {
  const auth = useAuthSession()
  const uiSession:UiSession|null = auth.session
  const [hash, setHash] = useState<string>(() => window.location.hash)
  const { setDataMode } = useDataMode()
  const { state: healthState, refresh: refreshHealth } = useHealthStatus()

  const activePage: PageId = getPageFromHash(hash)
  const showSystemStatus = isSystemStatusHash(hash)
  const isBrowser = typeof document !== 'undefined'
  const showLoginScreen = (isLoginHash(hash) && uiSession === null) || (isBrowser && uiSession === null)

  useEffect(() => {
    if (!window.location.hash) {
      const initialHash = uiSession ? getHashForPage(activePage) : '#/login'
      window.history.replaceState(null, '', initialHash)
    }

    const handleHashChange = () => {
      setHash(window.location.hash)
    }

    window.addEventListener('hashchange', handleHashChange)
    return () => window.removeEventListener('hashchange', handleHashChange)
  }, [activePage, uiSession])

  const currentPage = getPageById(activePage)

  useEffect(() => {
    document.title = showLoginScreen
      ? 'Đăng nhập · Điều phối Vận tải'
      : `${showSystemStatus ? 'Trạng thái hệ thống' : currentPage.name} · Điều phối Vận tải`
  }, [currentPage.name, showLoginScreen, showSystemStatus])

  const navigateAfterLogin = () => {
    if (!hash || isLoginHash(hash)) {window.location.hash='#/overview';setHash('#/overview')}
  }
  const handleEnterDemo = () => {enterDemoPreview();setDataMode('mock');navigateAfterLogin()}
  const handleLogin = async (username:string,password:string) => {await signIn(username,password);setDataMode('api');navigateAfterLogin()}
  const handleLogout = () => {void signOut().then(()=>{window.location.hash='#/login';setHash('#/login')}).catch(()=>{})}

  const renderPage = () => {
    if (showSystemStatus) {
      return <SystemStatusPage healthState={healthState} onRefresh={refreshHealth} />
    }
    if (!canVisitPage(activePage,hash,uiSession)) return <StateNotice kind="error" title="Không có quyền truy cập" description="Phiên hiện tại không được phép sử dụng chức năng này." actionLabel="Về tổng quan" onAction={()=>{window.location.hash='#/overview'}} />
    switch (activePage) {
      case 'overview':
        return <><RoleOverview /><OverviewPage /></>
      case 'shipments':
        return <ShipmentsPage />
      case 'eir':
        return <EirPage />
      case 'planning':
        return <PlanningPage />
      case 'results':
        return <ResultsPage />
      case 'comparison':
        return <ComparisonPage />
      case 'what-if':
        return <WhatIfPage />
      case 'catalog':
        return <CatalogPage />
    }
  }

  return showLoginScreen ? (
    <LoginPage onEnterDemo={handleEnterDemo} onLogin={auth.kind==='unavailable' ? undefined : handleLogin} busy={auth.busy} sessionMessage={auth.message} onRetry={() => { void restoreAuthentication(true) }} />
  ) : (
    <AppShell
      activePage={activePage}
      currentPage={currentPage}
      isSystemStatus={showSystemStatus}
      healthState={healthState}
      session={uiSession}
      onLogout={handleLogout}
      authBusy={auth.busy}
      onRefreshSession={() => { void restoreAuthentication(true) }}
    >
      {uiSession?.kind==='demo_preview' && <p className="auth-preview-notice" role="status">Mô phỏng · Danh tính chưa xác minh. Chế độ Demo không cấp quyền ghi Backend.</p>}
      {auth.message && uiSession?.kind==='authenticated' && <p className="auth-preview-notice" role="alert">{auth.message}</p>}
      <PageErrorBoundary key={activePage}>
        <Suspense fallback={
          <StateNotice
            kind="loading"
            title={`Đang mở ${currentPage.name}…`}
            description="Đang tải màn hình đã chọn."
          />
        }>
          {renderPage()}
        </Suspense>
      </PageErrorBoundary>
    </AppShell>
  )
}

export default function App() {
  useEffect(() => startAuthentication(), [])
  return <DataModeProvider initialMode={readStoredDataMode() ?? 'api'}><AppContent /></DataModeProvider>
}
