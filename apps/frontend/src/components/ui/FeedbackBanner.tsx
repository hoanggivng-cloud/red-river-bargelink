import { AlertCircleIcon, CheckCircleIcon, CloseIcon } from '../icons/AppIcons'

export type FeedbackMessage = {
  kind: 'success' | 'error'
  text: string
  details?: string[]
}

type FeedbackBannerProps = {
  feedback: FeedbackMessage | null
  onDismiss: () => void
}

export function FeedbackBanner({ feedback, onDismiss }: FeedbackBannerProps) {
  if (!feedback) return null

  return (
    <div
      role={feedback.kind === 'error' ? 'alert' : 'status'}
      className={`feedback-banner feedback-banner--${feedback.kind}`}
    >
      <span className="feedback-banner__icon" aria-hidden="true">
        {feedback.kind === 'success' ? (
          <CheckCircleIcon size={18} />
        ) : (
          <AlertCircleIcon size={18} />
        )}
      </span>
      <div className="feedback-banner__content">
        <p className="feedback-banner__text">{feedback.text}</p>
        {feedback.details && feedback.details.length > 0 && (
          <ul className="feedback-banner__details">
            {feedback.details.map((detail) => (
              <li key={detail}>{detail}</li>
            ))}
          </ul>
        )}
      </div>
      <button
        type="button"
        className="icon-btn"
        aria-label="Đóng thông báo"
        onClick={onDismiss}
      >
        <CloseIcon size={16} />
      </button>
    </div>
  )
}
