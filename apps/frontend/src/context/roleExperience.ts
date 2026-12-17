import {
  NAV_PAGES,
  getHashForPage,
  getHashQueryParam,
  type PageId,
} from "../config/navigation";
import type { UiSession, AuthRole } from "./authSession";
export const ROLE_EXPERIENCES: Record<
  AuthRole,
  {
    title: string;
    description: string;
    order: PageId[];
    links: { label: string; hash: string }[];
  }
> = {
  ADMIN: {
    title: "Trung tâm quản trị",
    description:
      "Danh mục, trạng thái hệ thống và hồ sơ EIR. Quyền quản trị không cấp quyền điều phối.",
    order: [
      "overview",
      "catalog",
      "eir",
      "results",
      "shipments",
      "planning",
      "comparison",
      "what-if",
    ],
    links: [
      { label: "Quản lý danh mục", hash: "#/catalog" },
      { label: "Trạng thái hệ thống", hash: "#/system-status" },
      { label: "Đọc hồ sơ EIR", hash: "#/eir" },
    ],
  },
  PLANNER: {
    title: "Bàn điều phối",
    description:
      "Lô hàng, xử lý EIR và kế hoạch nghiên cứu. Chỉ duyệt chứng từ do tài khoản khác tải lên.",
    order: [
      "overview",
      "shipments",
      "eir",
      "planning",
      "results",
      "comparison",
      "what-if",
      "catalog",
    ],
    links: [
      { label: "Lô hàng và nhập Excel", hash: "#/shipments" },
      { label: "Xử lý EIR", hash: "#/eir?tab=digitize" },
      { label: "Lập kế hoạch nghiên cứu", hash: "#/planning?tab=f5" },
    ],
  },
  VIEWER: {
    title: "Theo dõi logistics",
    description:
      "Theo dõi dữ liệu và kết quả đã có. Không chạy tối ưu hoặc thay đổi dữ liệu.",
    order: [
      "overview",
      "results",
      "comparison",
      "planning",
      "shipments",
      "what-if",
      "catalog",
    ],
    links: [
      { label: "Kết quả đã lưu", hash: "#/results?source=api" },
      { label: "Biểu đồ nghiên cứu", hash: "#/planning?tab=hybrid" },
      { label: "So sánh và báo cáo", hash: "#/comparison" },
    ],
  },
};
export function canVisitPage(
  page: PageId,
  hash: string,
  session: UiSession | null | undefined,
) {
  if (session?.kind !== "authenticated") return true; // Explicit simulation preview only; no Backend privileges.
  const permission =
    page === "eir"
      ? "eir:read"
      : page === "catalog"
        ? "catalog:read"
        : page === "shipments"
          ? "shipment:read"
          : page === "results"
            ? "plan:read"
            : ["comparison", "what-if", "planning"].includes(page)
              ? "research:read"
              : null;
  if (permission && !session.permissions.some((p) => p === permission))
    return false;
  const tab = getHashQueryParam(hash, "tab");
  if (
    page === "planning" &&
    tab !== "f5" &&
    tab !== "hybrid" &&
    !session.permissions.includes("research:calculate")
  )
    return false;
  return true;
}
export function rolePageHash(
  page: PageId,
  session: UiSession | null | undefined,
) {
  return page === "planning" &&
    session?.kind === "authenticated" &&
    !session.permissions.includes("research:calculate")
    ? "#/planning?tab=hybrid"
    : getHashForPage(page);
}
export function rolePages(session: UiSession | null | undefined) {
  if (session?.kind !== "authenticated") return [...NAV_PAGES];
  return ROLE_EXPERIENCES[session.roles[0]].order
    .map((id) => NAV_PAGES.find((p) => p.id === id)!)
    .filter((p) => canVisitPage(p.id, rolePageHash(p.id, session), session))
    .map((p) =>
      p.id === "planning" && !session.permissions.includes("research:calculate")
        ? { ...p, name: "Kịch bản nghiên cứu" }
        : p,
    );
}
