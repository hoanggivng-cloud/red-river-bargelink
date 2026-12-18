import { rolePages, rolePageHash } from '../../context/roleExperience'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import type { HealthState } from '../../api/client'
import {
  NAV_GROUPS,
  type NavPage,
  type PageId,
} from '../../config/navigation'
import type { UiSession } from '../../context/authSession'
import { useDataMode } from '../../context/useDataMode'
import type { MockSimulationBehavior } from '../../services/dataService'
import {
  AnchorIcon,
  BrandMarkIcon,
  ChevronDownIcon,
  CloseIcon,
  InfoIcon,
  LogOutIcon,
  MenuIcon,
  NavIcon,
  RefreshIcon,
  UserIcon,
} from '../icons/AppIcons'
import { StatusBadge } from '../ui/StatusBadge'

type AppShellProps = {
  activePage: PageId
  currentPage: NavPage
  isSystemStatus?: boolean
  healthState: HealthState
  session?: UiSession | null
  onLogout?: () => void
  authBusy?: boolean
  onRefreshSession?: ()=>void
  children: ReactNode
}

function TopbarHealthPill({
  healthState,
  dataMode,
}: {
  healthState: HealthState
  dataMode: 'api' | 'mock'
}) {
  const status: { tone: 'warning' | 'info' | 'danger' | 'success'; label: string; dot: boolean } =
    dataMode === 'mock'
      ? { tone: 'warning', label: 'Mô phỏng', dot: true }
      : healthState.kind === 'loading'
        ? { tone: 'info', label: 'Đang kiểm tra', dot: false }
        : healthState.kind === 'error'
          ? { tone: 'danger', label: 'Mất kết nối', dot: true }
          : healthState.health.status === 'ok'
            ? { tone: 'success', label: 'Hoạt động', dot: true }
            : { tone: 'warning', label: 'Suy giảm', dot: true }
  const sourceLabel = dataMode === 'mock' ? 'Nguồn mô phỏng' : `Máy chủ ${status.label.toLowerCase()}`
  return (
    <a
      href="#/system-status"
      className="topbar-health-link"
      aria-label={`${sourceLabel}. Mở trạng thái hệ thống`}
      title={`${sourceLabel} · Mở trạng thái hệ thống`}
    >
      <StatusBadge tone={status.tone} dot={status.dot}>
        <span className="topbar-health__label">{status.label}</span>
      </StatusBadge>
    </a>
  )
}

export function AppShell({
  activePage,
  currentPage,
  isSystemStatus = false,
  healthState,
  session = null,
  onLogout,
  authBusy=false,
  onRefreshSession,
  children,
}: AppShellProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const [accountMenuOpen, setAccountMenuOpen] = useState(false)
  const accountMenuRef = useRef<HTMLDivElement | null>(null)
  const menuButtonRef = useRef<HTMLButtonElement | null>(null)
  const drawerCloseRef = useRef<HTMLButtonElement | null>(null)
  const drawerWasOpen = useRef(false)
  const {
    dataMode,
    setDataMode,
    mockSimulation,
    setMockSimulation,
    resetMockData,
  } = useDataMode()

  // Mobile drawer: move focus into it on open and back to the menu button on close.
  useEffect(() => {
    if (mobileMenuOpen) {
      drawerWasOpen.current = true
      drawerCloseRef.current?.focus()
    } else if (drawerWasOpen.current) {
      drawerWasOpen.current = false
      menuButtonRef.current?.focus()
    }
  }, [mobileMenuOpen])

  useEffect(() => {
    if (!mobileMenuOpen && !accountMenuOpen) return
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false)
        setAccountMenuOpen(false)
      }
    }
    const handlePointerDown = (event: MouseEvent) => {
      if (
        accountMenuOpen &&
        accountMenuRef.current &&
        !accountMenuRef.current.contains(event.target as Node)
      ) {
        setAccountMenuOpen(false)
      }
    }
    window.addEventListener('keydown', handleKeyDown)
    window.addEventListener('mousedown', handlePointerDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
      window.removeEventListener('mousedown', handlePointerDown)
    }
  }, [mobileMenuOpen, accountMenuOpen])

  return (
    <div className="app-shell">
      {/* Hash routing: move focus instead of changing the URL fragment (AUD-21). */}
      <a
        className="skip-link"
        href="#main-content"
        onClick={(event) => {
          event.preventDefault()
          document.getElementById('main-content')?.focus()
        }}
      >
        Bỏ qua tới nội dung chính
      </a>
      {mobileMenuOpen && (
        <button
          type="button"
          className="sidebar-backdrop"
          aria-label="Đóng menu điều hướng"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      <aside
        id="primary-sidebar"
        className={mobileMenuOpen ? 'sidebar sidebar--open' : 'sidebar'}
        aria-label="Thanh điều hướng chính"
      >
        <div className="sidebar__header">
          <a
            href="#/overview"
            className="brand"
            onClick={() => setMobileMenuOpen(false)}
          >
            <span className="brand__mark" aria-hidden="true">
              <BrandMarkIcon size={22} />
            </span>
            <span className="brand__text">
              <strong>Điều phối Vận tải</strong>
              <small>Container đa phương thức</small>
            </span>
          </a>

          <button
            ref={drawerCloseRef}
            type="button"
            className="sidebar__close"
            aria-label="Đóng menu"
            onClick={() => setMobileMenuOpen(false)}
          >
            <CloseIcon size={18} />
          </button>
        </div>

        <div className="corridor-badge">
          <AnchorIcon size={14} />
          <span>Hành lang xuất khẩu 20/40 ft</span>
        </div>

        <nav className="sidebar__nav" aria-label="Menu chức năng">
          {NAV_GROUPS.map((group) => (
            <div key={group.id} className="nav-group">
              <p className="nav-group__label">{group.label}</p>
              <ul className="nav-list">
                {rolePages(session).filter((page) => page.group === group.id && !page.hidden).map(
                  (page) => {
                    const isActive = !isSystemStatus && activePage === page.id
                    return (
                      <li key={page.id}>
                        <a
                          href={rolePageHash(page.id,session)}
                          className={
                            isActive ? 'nav-item nav-item--active' : 'nav-item'
                          }
                          title={`${page.name} · ${page.stageLabel}`}
                          aria-current={isActive ? 'page' : undefined}
                          onClick={() => setMobileMenuOpen(false)}
                        >
                          <span className="nav-item__icon">
                            <NavIcon pageId={page.id} size={18} />
                          </span>
                          <span className="nav-item__label">{page.name}</span>
                        </a>
                      </li>
                    )
                  },
                )}
              </ul>
            </div>
          ))}
        </nav>

        <footer className="sidebar__footer">
          <p className="sidebar__footer-title">Quy chuẩn vận hành</p>
          <p className="sidebar__footer-meta">
            TEU · VND · kgCO₂e · Asia/Ho_Chi_Minh
          </p>
          <p className="sidebar__footer-phase">Container đa phương thức</p>
        </footer>
      </aside>

      <div className="workspace">
        <header className="topbar">
          <div className="topbar__left">
            <button
              ref={menuButtonRef}
              type="button"
              className="topbar__menu-btn"
              aria-label="Mở menu điều hướng"
              aria-expanded={mobileMenuOpen}
              aria-controls="primary-sidebar"
              onClick={() => setMobileMenuOpen(true)}
            >
              <MenuIcon size={20} />
            </button>
            <div className="breadcrumb" aria-label="Vị trí hiện tại">
              <span className="breadcrumb__root">Điều phối Vận tải</span>
              <span className="breadcrumb__sep" aria-hidden="true">
                /
              </span>
              <span className="breadcrumb__current">{isSystemStatus ? 'Trạng thái hệ thống' : currentPage.name}</span>
            </div>
          </div>

          <div className="topbar__right">
            <span className="topbar__corridor">
              KCN Bắc Ninh → ICD Quế Võ → Hải Phòng / Lạch Huyện
            </span>

            <div
              className="mode-switch"
              role="group"
              aria-label="Nguồn dữ liệu cho mọi màn hình"
            >
              <button
                type="button"
                className={
                  dataMode === 'api'
                    ? 'mode-switch__btn mode-switch__btn--active'
                    : 'mode-switch__btn'
                }
                aria-pressed={dataMode === 'api'}
                title="Đọc dữ liệu thật từ máy chủ NestJS (chỉ đọc)"
                onClick={() => setDataMode('api')}
              >
                Backend
              </button>
              <button
                type="button"
                className={
                  dataMode === 'mock'
                    ? 'mode-switch__btn mode-switch__btn--mock'
                    : 'mode-switch__btn'
                }
                aria-pressed={dataMode === 'mock'}
                title="Dữ liệu synthetic trong trình duyệt, không ghi máy chủ"
                onClick={() => setDataMode('mock')}
              >
                Mô phỏng
              </button>
            </div>

            <TopbarHealthPill healthState={healthState} dataMode={dataMode} />

            <div className="account-menu" ref={accountMenuRef}>
              <button
                type="button"
                className="account-menu__trigger"
                aria-haspopup="menu"
                aria-expanded={accountMenuOpen}
                aria-label="Menu tài khoản"
                onClick={() => setAccountMenuOpen((open) => !open)}
              >
                <span className="account-menu__avatar" aria-hidden="true">
                  <UserIcon size={15} />
                </span>
                <span className="account-menu__name">
                  {session ? session.displayName : 'Xem trước UI'}
                </span>
                <span className="account-menu__tag">{session?.kind==='authenticated' ? 'Backend' : 'Demo'}</span>
                <ChevronDownIcon size={14} className="account-menu__chevron" />
              </button>

              {accountMenuOpen && (
                <div className="account-menu__dropdown" role="menu" aria-label="Tùy chọn tài khoản">
                  <div className="account-menu__summary">
                    <strong>{session ? session.displayName : 'Phiên xem trước'}</strong>
                    <span>
                      {session?.kind==='authenticated' ? `Phiên Backend · ${session.roles.join(', ')}` : 'Xem trước Demo · Danh tính chưa xác minh'}
                    </span>
                  </div>
                  {session?.kind==='authenticated' && <button type="button" role="menuitem" className="account-menu__action" disabled={authBusy} onClick={onRefreshSession}>Kiểm tra phiên</button>}
                  <div className="account-menu__divider" />
                  <button
                    type="button"
                    role="menuitem"
                    className="account-menu__action account-menu__action--danger"
                    disabled={authBusy}
                    onClick={() => {
                      setAccountMenuOpen(false)
                      if (onLogout) {
                        onLogout()
                      } else {
                        window.location.hash = '#/login'
                      }
                    }}
                  >
                    <LogOutIcon size={15} />
                    <span>Đăng xuất</span>
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>

        {dataMode === 'mock' && (
          <div className="mock-banner" role="region" aria-label="Thanh chế độ mô phỏng">
            <div className="mock-banner__info">
              <InfoIcon size={15} />
              <span>
                <strong>Chế độ mô phỏng:</strong> Đang dùng dữ liệu{' '}
                <code>synthetic</code> trên trình duyệt (không ghi Backend).
              </span>
            </div>

            <div className="mock-banner__controls">
              <label className="mock-banner__select-wrap">
                <span>Mô phỏng:</span>
                <select
                  className="field-select field-select--compact"
                  value={mockSimulation}
                  onChange={(e) =>
                    setMockSimulation(e.target.value as MockSimulationBehavior)
                  }
                  aria-label="Chọn trạng thái mô phỏng giao diện"
                >
                  <option value="normal">Bình thường</option>
                  <option value="slow">Tải chậm</option>
                  <option value="empty">Không có dữ liệu</option>
                  <option value="error">Mô phỏng lỗi máy chủ</option>
                </select>
              </label>

              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={resetMockData}
              >
                <RefreshIcon size={13} />
                <span>Đặt lại dữ liệu</span>
              </button>

              <button
                type="button"
                className="btn btn--secondary btn--sm"
                onClick={() => setDataMode('api')}
              >
                Về dữ liệu Backend
              </button>
            </div>
          </div>
        )}

        <main id="main-content" className="page-content" tabIndex={-1}>
          {children}
        </main>
      </div>
    </div>
  )
}
