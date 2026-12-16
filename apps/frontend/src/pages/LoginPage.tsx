import { useState, type FormEvent } from 'react'
import {
  AlertCircleIcon,
  AnchorIcon,
  BrandMarkIcon,
  EyeIcon,
  EyeOffIcon,
  LockIcon,
  LogInIcon,
  TruckIcon,
  UserIcon,
} from '../components/icons/AppIcons'
import { validateLoginInputs } from '../context/authSession'
import loginBarge from '../assets/login-container-barge.webp'

type LoginPageProps = {
  onEnterDemo: (rememberMe: boolean) => void
  onLogin?: (username:string,password:string)=>Promise<void>
  busy?: boolean
  sessionMessage?: string|null
  onRetry?: ()=>void
}

export function LoginPage({ onEnterDemo, onLogin, busy=false, sessionMessage=null, onRetry }: LoginPageProps) {
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [fieldErrors, setFieldErrors] = useState<{
    usernameError: string | null
    passwordError: string | null
  }>({ usernameError: null, passwordError: null })
  const [authError, setAuthError] = useState<string | null>(null)

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    const validation = validateLoginInputs(username, password)
    setFieldErrors(validation)
    if (validation.usernameError || validation.passwordError) {
      setAuthError(null)
      return
    }

    if(busy || !onLogin)return
    setAuthError(null)
    try { await onLogin(username,password) }
    catch { setAuthError('Đăng nhập chưa thành công. Kiểm tra thông báo từ Backend bên dưới.') }
    finally { setPassword('') }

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
          <img
            className="login-hero__image"
            src={loginBarge}
            alt="Sà lan thân xanh navy chở container nhiều màu trên sông"
            width={2172}
            height={724}
            fetchPriority="high"
          />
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
            <span className="feature-tag">Cổng truy cập nghiên cứu</span>
            <h2 className="login-card__title">Đăng nhập hệ thống</h2>
            <p className="login-card__subtitle">
              Đăng nhập bằng tài khoản Backend. Quyền thao tác vẫn phụ thuộc capability và chính sách nghiệp vụ.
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

            <p className="login-remember-hint">Phiên được Backend quản lý bằng cookie HttpOnly; không lưu mật khẩu hoặc token vào bộ nhớ trình duyệt lâu dài.</p>
            {sessionMessage && <div className="login-notice login-notice--error" role="status"><p>{sessionMessage}</p></div>}
            {onRetry && <button type="button" className="btn btn--secondary" disabled={busy} onClick={onRetry}>Kiểm tra lại phiên</button>}

            {authError && !sessionMessage && (
              <div className="login-notice login-notice--error" role="alert">
                <AlertCircleIcon size={18} />
                <div>
                  <strong>Đăng nhập không thành công</strong>
                  <p>{authError}</p>
                </div>
              </div>
            )}

            <div className="login-actions">
              <button type="submit" className="btn btn--primary login-btn" disabled={busy || !onLogin}>
                <LogInIcon size={16} />
                <span>{busy ? 'Đang xác nhận phiên…' : 'Đăng nhập'}</span>
              </button>

              <button
                type="button"
                className="btn btn--secondary login-btn"
                disabled={busy}
                onClick={() => onEnterDemo(false)}
              >
                <span>Trải nghiệm bản Demo</span>
              </button>
            </div>
            <p className="login-remember-hint">Bản Demo chỉ dùng dữ liệu mô phỏng; danh tính chưa xác minh và không cấp quyền Backend.</p>
          </form>
        </div>
      </main>
    </div>
  )
}
