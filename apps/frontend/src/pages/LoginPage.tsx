import { useState, type FormEvent } from 'react'
import {
  AlertCircleIcon,
  AnchorIcon,
  BrandMarkIcon,
  EyeIcon,
  EyeOffIcon,
  InfoIcon,
  LockIcon,
  LogInIcon,
  TruckIcon,
  UserIcon,
} from '../components/icons/AppIcons'
import {
  authenticateDemoAccount,
  DEMO_ACCOUNT,
  validateLoginInputs,
} from '../context/authSession'

/**
 * Container tones for the CSS-only barge scene (two tiers × six bays).
 * The scene replaces a raster hero whose redistribution rights were not verified.
 */
const SCENE_CONTAINER_TONES = [
  'teal', 'navy', 'amber', 'cyan', 'navy', 'teal',
  'navy', 'cyan', 'teal', 'amber', 'slate', 'cyan',
] as const

type LoginPageProps = {
  onEnterDemo: (rememberMe: boolean) => void
}

export function LoginPage({ onEnterDemo }: LoginPageProps) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [rememberMe, setRememberMe] = useState(true)
  const [fieldErrors, setFieldErrors] = useState<{
    usernameError: string | null
    passwordError: string | null
  }>({ usernameError: null, passwordError: null })
  const [authError, setAuthError] = useState<string | null>(null)

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const validation = validateLoginInputs(username, password)
    setFieldErrors(validation)
    if (validation.usernameError || validation.passwordError) {
      setAuthError(null)
      return
    }

    const result = authenticateDemoAccount(username, password)
    if (!result.ok) {
      setAuthError(result.error)
      return
    }

    setAuthError(null)
    onEnterDemo(rememberMe)
  }

  return (
    <div className="login-page">
      <section className="login-hero" aria-label="Giới thiệu Điều phối Vận tải">
        <div className="login-hero__top">
          <div className="login-brand">
            <span className="login-brand__mark" aria-hidden="true">
              <BrandMarkIcon size={24} />
            </span>
            <div className="login-brand__text">
              <strong>Điều phối Vận tải</strong>
              <span>Container đa phương thức</span>
            </div>
          </div>

          <h1 className="login-hero__slogan">
            Kết nối vận tải.
            <br />
            Tối ưu hành trình.
          </h1>
          <p className="login-hero__desc">
            Nền tảng điều phối container xuất khẩu 20/40 ft tuyến Bắc Ninh – Hải Phòng,
            kết hợp xe tải thẳng và sà lan đa phương thức qua ICD Quế Võ.
          </p>
        </div>

        <div className="login-hero__stage">
          <div
            className="login-hero__scene"
            role="img"
            aria-label="Minh họa sà lan chở container trên tuyến đường thủy nội địa Bắc Ninh – Hải Phòng"
          >
            <div className="login-scene__horizon" aria-hidden="true" />
            <div className="login-scene__water" aria-hidden="true" />
            <div className="login-scene__barge" aria-hidden="true">
              <span className="login-scene__wake" />
              <div className="login-scene__stack">
                {SCENE_CONTAINER_TONES.map((tone, index) => (
                  <span
                    key={index}
                    className={`login-scene__container login-scene__container--${tone}`}
                  />
                ))}
              </div>
              <span className="login-scene__cabin" />
              <span className="login-scene__hull" />
            </div>
          </div>
          <div className="login-hero__ripple" aria-hidden="true" />
        </div>

        <div className="login-hero__highlights">
          <span className="login-hero__pill">
            <TruckIcon size={15} />
            <span>Xe tải thẳng KCN</span>
          </span>
          <span className="login-hero__pill">
            <AnchorIcon size={15} />
            <span>Sà lan qua ICD Quế Võ</span>
          </span>
          <span className="login-hero__pill">
            <span>Hải Phòng &amp; Lạch Huyện</span>
          </span>
        </div>
      </section>

      <main className="login-form-pane">
        <div className="login-card">
          <header className="login-card__header">
            <span className="feature-tag">Cổng truy cập Demo</span>
            <h2 className="login-card__title">Đăng nhập hệ thống</h2>
            <p className="login-card__subtitle">
              Đăng nhập bằng tài khoản Demo để mở trang Tổng quan với dữ liệu mô phỏng.
            </p>
          </header>

          <form className="login-form" onSubmit={handleSubmit} noValidate>
            <div className="form-field">
              <label htmlFor="login-username" className="login-field-label">
                Tên đăng nhập
              </label>
              <div className="input-with-icon">
                <span className="input-with-icon__prefix" aria-hidden="true">
                  <UserIcon size={17} />
                </span>
                <input
                  id="login-username"
                  type="text"
                  className={
                    fieldErrors.usernameError
                      ? 'field-input input-with-icon__field input-with-icon__field--error'
                      : 'field-input input-with-icon__field'
                  }
                  placeholder="Nhập tên đăng nhập"
                  autoComplete="username"
                  value={username}
                  aria-invalid={Boolean(fieldErrors.usernameError)}
                  aria-describedby={fieldErrors.usernameError ? 'login-username-error' : undefined}
                  onChange={(e) => {
                    setUsername(e.target.value)
                    setAuthError(null)
                    if (fieldErrors.usernameError) {
                      setFieldErrors((prev) => ({ ...prev, usernameError: null }))
                    }
                  }}
                />
              </div>
              {fieldErrors.usernameError && (
                <p id="login-username-error" className="login-field-error" role="alert">
                  {fieldErrors.usernameError}
                </p>
              )}
            </div>

            <div className="form-field">
              <label htmlFor="login-password" className="login-field-label">
                Mật khẩu
              </label>
              <div className="input-with-icon">
                <span className="input-with-icon__prefix" aria-hidden="true">
                  <LockIcon size={17} />
                </span>
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  className={
                    fieldErrors.passwordError
                      ? 'field-input input-with-icon__field input-with-icon__field--with-toggle input-with-icon__field--error'
                      : 'field-input input-with-icon__field input-with-icon__field--with-toggle'
                  }
                  placeholder="Nhập mật khẩu"
                  autoComplete="current-password"
                  value={password}
                  aria-invalid={Boolean(fieldErrors.passwordError)}
                  aria-describedby={fieldErrors.passwordError ? 'login-password-error' : undefined}
                  onChange={(e) => {
                    setPassword(e.target.value)
                    setAuthError(null)
                    if (fieldErrors.passwordError) {
                      setFieldErrors((prev) => ({ ...prev, passwordError: null }))
                    }
                  }}
                />
                <button
                  type="button"
                  className="password-toggle"
                  aria-label={showPassword ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                  aria-pressed={showPassword}
                  onClick={() => setShowPassword((prev) => !prev)}
                >
                  {showPassword ? <EyeOffIcon size={16} /> : <EyeIcon size={16} />}
                </button>
              </div>
              {fieldErrors.passwordError && (
                <p id="login-password-error" className="login-field-error" role="alert">
                  {fieldErrors.passwordError}
                </p>
              )}
            </div>

            <div className="login-remember-row">
              <label className="login-remember-check">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                />
                <span>Ghi nhớ đăng nhập</span>
              </label>
              <span className="login-remember-hint">
                Duy trì phiên Demo khi tải lại trang (không lưu mật khẩu)
              </span>
            </div>

            {authError && (
              <div className="login-notice login-notice--error" role="alert">
                <AlertCircleIcon size={18} />
                <div>
                  <strong>Đăng nhập không thành công</strong>
                  <p>{authError}</p>
                </div>
              </div>
            )}

            <div className="login-actions">
              <button type="submit" className="btn btn--primary login-btn">
                <LogInIcon size={16} />
                <span>Đăng nhập</span>
              </button>

              <button
                type="button"
                className="btn btn--secondary login-btn"
                onClick={() => onEnterDemo(rememberMe)}
              >
                <span>Trải nghiệm bản Demo</span>
              </button>
            </div>
          </form>

          <section className="login-demo-credentials" aria-label="Thông tin tài khoản Demo">
            <div className="login-demo-credentials__head">
              <InfoIcon size={16} />
              <strong>Tài khoản Demo kiểm thử</strong>
            </div>
            <dl className="login-demo-credentials__list">
              <div>
                <dt>Tên đăng nhập</dt>
                <dd><code>{DEMO_ACCOUNT.username}</code></dd>
              </div>
              <div>
                <dt>Mật khẩu</dt>
                <dd><code>{DEMO_ACCOUNT.password}</code></dd>
              </div>
              <div>
                <dt>Tên hiển thị</dt>
                <dd>{DEMO_ACCOUNT.displayName}</dd>
              </div>
            </dl>
            <p className="login-demo-credentials__note">
              Xác thực mô phỏng phục vụ Demo, không cấp quyền truy cập API thật hoặc giả lập JWT; xác thực chính thức sẽ tích hợp cùng TV5.
            </p>
          </section>
        </div>
      </main>
    </div>
  )
}
