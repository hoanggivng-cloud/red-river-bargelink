import { useState } from "react";
import { useAuthSession } from "../../context/useAuthSession";
import { ROLE_EXPERIENCES } from "../../context/roleExperience";
import { hasSessionPermission } from "../../context/authSession";
import { SectionCard } from "../ui/SectionCard";
import { apiPost, formatApiError } from "../../api/client";
export function RoleOverview() {
  const auth = useAuthSession();
  const [target, setTarget] = useState(""),
    [confirmed, setConfirmed] = useState(false),
    [busy, setBusy] = useState(false),
    [message, setMessage] = useState("");
  if (auth.session?.kind !== "authenticated") return null;
  const config = ROLE_EXPERIENCES[auth.session.roles[0]];
  async function revoke() {
    if (
      busy ||
      !confirmed ||
      !hasSessionPermission("auth:sessions:revoke", auth) ||
      !/^[0-9a-f-]{36}$/i.test(target)
    )
      return;
    setBusy(true);
    try {
      await apiPost("/auth/users/" + target + "/revoke-sessions", {});
      setMessage("Backend đã thu hồi phiên của tài khoản được chỉ định.");
      setConfirmed(false);
    } catch (e) {
      setMessage(formatApiError(e).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="page-stack" data-role-experience={auth.session.roles[0]}>
      <SectionCard title={config.title} description={config.description}>
        <div className="action-row">
          {config.links.map((l) => (
            <a key={l.hash} className="btn btn--secondary" href={l.hash}>
              {l.label}
            </a>
          ))}
        </div>
      </SectionCard>
      {hasSessionPermission("auth:sessions:revoke", auth) && (
        <SectionCard
          title="Thu hồi phiên đăng nhập"
          description="Chức năng Backend hiện có; không tạo hoặc gán role tài khoản."
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void revoke();
            }}
          >
            <label className="form-field">
              <span>User ID cần thu hồi phiên</span>
              <input
                className="field-input"
                value={target}
                onChange={(e) => setTarget(e.target.value)}
                required
                pattern="[0-9a-fA-F-]{36}"
              />
            </label>
            <label>
              <input
                type="checkbox"
                checked={confirmed}
                onChange={(e) => setConfirmed(e.target.checked)}
              />{" "}
              Tôi xác nhận tài khoản cần thu hồi phiên
            </label>
            <button
              className="btn btn--secondary"
              disabled={!confirmed || busy}
            >
              Thu hồi phiên
            </button>
            {message && <p role="status">{message}</p>}
          </form>
        </SectionCard>
      )}
    </div>
  );
}
