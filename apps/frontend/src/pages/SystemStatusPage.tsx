import type { HealthState } from '../api/client'
import HealthStatus from '../HealthStatus'
import { PageHeader } from '../components/ui/PageHeader'
import { SectionCard } from '../components/ui/SectionCard'

type SystemStatusPageProps = {
  healthState: HealthState
  onRefresh: () => void
}

export function SystemStatusPage({ healthState, onRefresh }: SystemStatusPageProps) {
  return (
    <div className="page-stack">
      <PageHeader
        title="Trạng thái hệ thống"
        subtitle="Thông tin kết nối kỹ thuật phục vụ kiểm tra ứng dụng và các dịch vụ phụ thuộc."
      />
      <HealthStatus state={healthState} onRefresh={onRefresh} />
      <SectionCard title="Phạm vi tích hợp và dữ liệu" description="Các giới hạn hiện tại để phân biệt dữ liệu nghiên cứu với vận hành.">
        <div className="system-status-boundaries">
          <p><strong>Lô hàng và danh mục:</strong> được đọc/ghi qua NestJS; dữ liệu synthetic trong môi trường kiểm thử vẫn giữ nhãn nguồn.</p>
          <p><strong>Danh mục TV2:</strong> địa điểm nghiên cứu PENDING và tuyến ứng viên được giữ tách biệt, chưa xác nhận là dữ liệu vận hành.</p>
          <p><strong>Optimizer:</strong> F4/F5 nghiên cứu dùng đầu vào BASE CONTROL synthetic; không tạo kế hoạch vận hành đã lưu.</p>
          <p><strong>EIR:</strong> dữ liệu vẫn là synthetic. Chỉ khi Backend bật luồng phiên xác thực, PLANNER có quyền tải lên và PLANNER khác tài khoản mới xác nhận/từ chối được (không tự review), kèm audit PostgreSQL; nếu không, trình duyệt chỉ đọc.</p>
          <p><strong>Kế hoạch, so sánh và What-if:</strong> chỉ hiển thị dữ liệu khi API tương ứng trả về; không tự tạo kết quả thay thế.</p>
        </div>
        <details className="integration-diagnostics">
          <summary>Chi tiết kiểm tra dịch vụ</summary>
          <div className="integration-diagnostics__content">
            <p>Trạng thái dưới đây đến từ health endpoint hiện có. Màn hình không đo uptime, độ trễ, lịch sử giám sát hoặc thông tin triển khai.</p>
            <p>Không hiển thị token, biến môi trường, credential hoặc cấu hình bí mật.</p>
          </div>
        </details>
      </SectionCard>
    </div>
  )
}
