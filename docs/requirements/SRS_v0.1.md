# SRS v0.1 --- Red River BargeLink

**Tên dự án:** Red River BargeLink -- Hệ thống hỗ trợ tối ưu phân bổ
container xuất khẩu giữa xe tải và sà lan trên tuyến Bắc Ninh -- Hải
Phòng\
**Phiên bản:** 0.1 (bản nháp ban đầu)\
**Trạng thái:** Draft -- cần nhóm rà soát và xác nhận\
**Vai trò biên soạn:** TV4 -- Business Analyst / Project Coordinator /
QA-UAT Lead

> **Quy ước về độ tin cậy:** Tài liệu này được xây dựng từ phạm vi dự án
> và danh sách chức năng nhóm đã cung cấp. Những nội dung được suy ra để
> diễn giải yêu cầu được đánh dấu là "đề xuất/bản nháp". Quy trình hiện
> tại, nhu cầu người dùng và các tiêu chí nghiệm thu chưa được xác minh
> bằng phỏng vấn thì không được xem là sự thật đã xác nhận.

## 1. Mục đích tài liệu

Tài liệu SRS (Software Requirements Specification) phiên bản 0.1 mô tả
phạm vi, người dùng dự kiến, yêu cầu chức năng, dữ liệu đầu vào/đầu ra
và các ràng buộc ban đầu của Red River BargeLink. Tài liệu là cơ sở để
nhóm thống nhất yêu cầu, thiết kế, phát triển và kiểm thử hệ thống.

## 2. Mục tiêu hệ thống

Red River BargeLink hướng đến hỗ trợ người điều phối đánh giá và lập
phương án phân bổ các lô container xuất khẩu giữa vận tải đường bộ và
vận tải đường thủy nội địa trên tuyến Bắc Ninh -- Hải Phòng. Hệ thống dự
kiến xem xét các yếu tố như chi phí, thời gian, lịch/sức chứa sà lan,
rủi ro lỡ chuyến và phát thải CO₂e, sau đó hiển thị phương án để người
dùng xem xét và quyết định.

Hệ thống là công cụ hỗ trợ ra quyết định; quyết định vận hành cuối cùng
thuộc về người dùng có trách nhiệm.

## 3. Phạm vi

### 3.1 Trong phạm vi

-   Lập kế hoạch theo tuần cho các lô container xuất khẩu khô trên tuyến
    Bắc Ninh -- Hải Phòng.
-   Hỗ trợ container 20 feet và 40 feet theo phạm vi dự án đã nêu.
-   Quản lý danh mục nghiệp vụ cần cho lập kế hoạch, bao gồm các điểm
    KCN/ICD/cảng, tuyến, nhà xe, chuyến sà lan, biểu phí và tham số.
-   Nhập danh sách lô hàng qua biểu mẫu hoặc file Excel mẫu.
-   Hỗ trợ số hóa phiếu EIR bằng tải ảnh/PDF, OCR và bước người dùng xác
    nhận/chỉnh sửa kết quả.
-   So sánh phương án xe tải đi thẳng với phương án sà lan cho một lô.
-   Lập kế hoạch tuần theo các mục tiêu được nêu trong danh sách chức
    năng: rẻ nhất, cân bằng hoặc xanh nhất, có xét mức rủi ro β.
-   Hiển thị kết quả phân bổ và thông tin hỗ trợ quyết định.
-   So sánh phương án đề xuất với phương án toàn bộ đi xe tải và phương
    án theo luật kinh nghiệm.
-   Các chức năng P1 được xem xét sau khi các chức năng P0 đã ổn định.

### 3.2 Ngoài phạm vi hoặc có điều kiện

-   **F15 -- Kết nối trực tiếp ePort:** nằm ngoài phạm vi hiện tại.
-   **F14 -- Phân quyền:** chức năng tùy chọn, tùy nguồn lực và quyết
    định của nhóm.
-   Không triển khai theo dõi GPS/IoT trực tiếp hoặc theo dõi thời gian
    thực trong phạm vi ban đầu.
-   Không huấn luyện một mô hình OCR mới trong phạm vi ban đầu; OCR được
    xem là một thành phần/chức năng cần tích hợp hoặc sử dụng theo giải
    pháp nhóm lựa chọn.
-   Hệ thống không thay thế quyết định cuối cùng của người điều phối.

## 4. Các bên liên quan và người dùng dự kiến

Các bên dưới đây là danh sách sơ bộ dựa trên nghiệp vụ, chưa phải danh
sách đã được xác nhận qua phỏng vấn.

  -----------------------------------------------------------------------
  Mã                Bên liên quan dự  Vai trò/nhu cầu   Trạng thái
                    kiến              sơ bộ             
  ----------------- ----------------- ----------------- -----------------
  SH01              Transport         Người dùng trực   Cần xác minh
                    Dispatcher        tiếp dự kiến; xem 
                                      và đánh giá       
                                      phương án phân bổ 
                                      container         

  SH02              Shipment Data     Cung cấp danh     Cần xác minh
                    Provider          sách lô hàng đúng 
                                      và đủ định dạng   

  SH03              Truck Transport   Có thể cung cấp   Cần xác minh
                    Operator          thông tin chi     
                                      phí, tuyến và     
                                      thời gian xe chạy 

  SH04              Barge Transport   Có thể cung cấp   Cần xác minh
                    Operator          lịch chạy, sức    
                                      chứa và chi phí   
                                      sà lan            

  SH05              Port/ICD Operator Có thể cung cấp   Cần xác minh
                                      thông tin về hoạt 
                                      động và thời gian 
                                      tại điểm trung    
                                      chuyển            
  -----------------------------------------------------------------------

## 5. Quy trình nghiệp vụ sơ bộ

### 5.1 AS-IS (quy trình hiện tại -- giả định cần xác minh)

1.  Người điều phối tiếp nhận danh sách container.
2.  Kiểm tra thông tin lô hàng.
3.  Xem xét các phương án vận chuyển, chi phí và lịch trình.
4.  Lập phương án phân bổ.
5.  Kiểm tra lại phương án trước khi quyết định.

**Lưu ý:** Đây là mô hình giả định ban đầu, chưa được xác minh với doanh
nghiệp hoặc người điều phối thực tế.

### 5.2 TO-BE (quy trình đề xuất)

1.  Người dùng nhập danh sách lô hàng hoặc tải file Excel.
2.  Hệ thống kiểm tra dữ liệu đầu vào và thông báo dữ liệu thiếu/sai.
3.  Hệ thống sử dụng dữ liệu danh mục, biểu phí và lịch vận tải đã được
    cung cấp.
4.  Hệ thống tính/ước lượng các chỉ số liên quan như chi phí, thời gian,
    rủi ro và CO₂e theo dữ liệu và phương pháp được nhóm thống nhất.
5.  Người dùng chọn mục tiêu lập kế hoạch phù hợp.
6.  Hệ thống tạo phương án và kiểm tra các ràng buộc đã xác định.
7.  Hệ thống hiển thị bảng phân bổ, tuyến, lịch/Gantt sà lan và các chỉ
    số hỗ trợ quyết định.
8.  Người điều phối xem kết quả và quyết định phương án sử dụng.

Đây là quy trình đề xuất dựa trên mục tiêu và chức năng dự án; chi tiết
luồng sẽ được hoàn thiện trong BPMN/Use Cases.

## 6. Yêu cầu chức năng

Mức ưu tiên được lấy theo danh sách chức năng nhóm cung cấp: P0 là bắt
buộc; P1 là nên có sau khi P0 ổn định; F14 tùy chọn; F15 ngoài phạm vi.
Các mô tả dưới đây là bản nháp diễn giải, cần nhóm xác nhận trước khi
dùng làm tiêu chí nghiệm thu chính thức.

  -----------------------------------------------------------------------
  ID                Chức năng         Ưu tiên           Mô tả yêu cầu sơ
                                                        bộ
  ----------------- ----------------- ----------------- -----------------
  F1                Quản lý danh mục  P0 -- Bắt buộc    Hệ thống hỗ trợ
                                                        quản lý danh mục
                                                        KCN, ICD, cảng,
                                                        tuyến, nhà xe,
                                                        chuyến sà lan,
                                                        biểu phí và tham
                                                        số; có thông tin
                                                        nguồn/ngày hiệu
                                                        lực nếu phù hợp
                                                        với dữ liệu đầu
                                                        vào.

  F2                Nhập lô hàng tuần P0                Người dùng có thể
                    bằng form hoặc                      nhập lô hàng theo
                    Excel mẫu                           tuần bằng form
                                                        hoặc file Excel
                                                        mẫu. Hệ thống cần
                                                        thông báo khi dữ
                                                        liệu không hợp lệ
                                                        hoặc thiếu trường
                                                        bắt buộc theo mẫu
                                                        đã thống nhất.

  F3                Số hóa phiếu EIR  P0                Người dùng tải
                                                        ảnh/PDF; hệ thống
                                                        chạy OCR và hiển
                                                        thị kết quả song
                                                        song với tài liệu
                                                        để người dùng xác
                                                        nhận hoặc chỉnh
                                                        sửa trước khi
                                                        lưu.

  F4                Tính hòa vốn      P0                Hệ thống so sánh
                    nhanh một lô (xe                    phương án xe
                    thẳng vs sà lan)                    thẳng với sà lan
                                                        cho một lô dựa
                                                        trên các dữ liệu,
                                                        biểu phí và giả
                                                        định đã cấu hình.

  F5                Lập kế hoạch tuần P0                Hệ thống tạo
                                                        phương án theo
                                                        mục tiêu rẻ nhất,
                                                        cân bằng hoặc
                                                        xanh nhất, đồng
                                                        thời xem xét mức
                                                        rủi ro β và các
                                                        ràng buộc vận
                                                        hành đã xác định.

  F6                Kết quả kế hoạch  P0                Hệ thống hiển thị
                                                        bản đồ tuyến,
                                                        bảng phân bổ,
                                                        Gantt sà lan và
                                                        xác suất lỡ tàu
                                                        từng lô theo phạm
                                                        vi dữ liệu/mô
                                                        hình đã triển
                                                        khai.

  F7                So sánh phương án P0                Hệ thống so sánh
                    tham chiếu                          phương án đề xuất
                                                        với phương án
                                                        toàn bộ đi xe tải
                                                        và phương án theo
                                                        luật kinh nghiệm.

  F8                Khóa lô và chạy   P1 -- Nên có      Cho phép khóa lô
                    lại                                 theo quy tắc được
                                                        nhóm xác định và
                                                        chạy lại kế hoạch
                                                        mà xử lý lô đã
                                                        khóa đúng quy
                                                        tắc.

  F9                Chia chi phí      P1                Hệ thống phân bổ
                    chuyến sà lan                       chi phí chuyến sà
                    theo TEU                            lan theo TEU dựa
                                                        trên phương pháp
                                                        và dữ liệu được
                                                        thống nhất.

  F10               Thống kê thời     P1                Hệ thống tổng hợp
                    gian vận chuyển                     thống kê thời
                    từ EIR                              gian vận chuyển
                                                        từ dữ liệu EIR có
                                                        sẵn và đủ chất
                                                        lượng.

  F11               Dashboard CO₂e    P1                Hiển thị
                                                        kgCO₂e/TEU và
                                                        quan hệ chi phí
                                                        -- CO₂e dựa trên
                                                        hệ số phát thải
                                                        và phương pháp
                                                        tính được ghi rõ.

  F12               What-if           P1                Cho phép thay đổi
                                                        giả định như giá
                                                        dầu, cước, phí và
                                                        tần suất sà lan
                                                        để xem tác động
                                                        đến kết quả.

  F13               Xuất kế hoạch/báo P1                Cho phép xuất kế
                    cáo Excel, PDF                      hoạch hoặc báo
                                                        cáo đã chọn ra
                                                        Excel/PDF.

  F14               Phân quyền        Tùy chọn          Có thể bổ sung
                                                        phân quyền theo
                                                        vai trò nếu nhóm
                                                        quyết định thực
                                                        hiện; chi tiết
                                                        quyền chưa được
                                                        xác định.

  F15               Kết nối ePort     Ngoài phạm vi     Không triển khai
                                                        tích hợp trực
                                                        tiếp ePort trong
                                                        phạm vi hiện tại.
  -----------------------------------------------------------------------

## 7. Dữ liệu đầu vào và đầu ra

### 7.1 Dữ liệu đầu vào dự kiến

-   Danh sách lô hàng theo tuần và các trường dữ liệu trong mẫu nhập
    được nhóm thống nhất.
-   Thông tin loại container (20 feet/40 feet) và các thuộc tính cần
    thiết cho việc lập kế hoạch.
-   Danh mục điểm đi/đến, KCN, ICD, cảng, tuyến và nhà vận tải.
-   Biểu phí, chi phí vận tải đường bộ và đường thủy, cùng các tham số
    cần cho tính toán.
-   Lịch chạy và sức chứa sà lan.
-   Phiếu EIR dưới dạng ảnh/PDF nếu sử dụng chức năng F3.
-   Hệ số phát thải và giả định tính CO₂e nếu sử dụng chức năng F5/F11.
-   Các tham số mục tiêu và mức rủi ro β do người dùng chọn/cấu hình.

**Các trường dữ liệu bắt buộc, đơn vị đo, nguồn, quy tắc kiểm tra và giá
trị mặc định cần được xác định trong đặc tả dữ liệu hoặc tài liệu kỹ
thuật riêng.**

### 7.2 Đầu ra dự kiến

-   Kết quả kiểm tra dữ liệu đầu vào và thông báo lỗi/thiếu dữ liệu.
-   Kết quả OCR để người dùng xác nhận/chỉnh sửa (F3).
-   So sánh hòa vốn cho một lô (F4).
-   Kế hoạch phân bổ container theo phương án được tạo (F5).
-   Bảng phân bổ, bản đồ tuyến, Gantt sà lan và thông tin rủi ro lỡ tàu
    (F6).
-   So sánh với các phương án tham chiếu (F7).
-   Các báo cáo/chỉ số mở rộng tương ứng với F8--F13 khi được triển
    khai.

## 8. Yêu cầu phi chức năng và ràng buộc ban đầu

Các mục dưới đây là đề xuất ban đầu, cần nhóm thống nhất và chuyển thành
tiêu chí kiểm thử đo lường được khi phù hợp.

-   **Tính chính xác và khả năng kiểm tra:** Kết quả tính toán cần có
    thể truy ngược về dữ liệu đầu vào, biểu phí và giả định đã sử dụng.
-   **Xử lý dữ liệu không hợp lệ:** Hệ thống cần chỉ rõ lỗi hoặc trường
    dữ liệu thiếu thay vì âm thầm sử dụng dữ liệu không hợp lệ.
-   **Khả năng giải thích:** Người dùng cần xem được phương án và các
    chỉ số hỗ trợ quyết định, không chỉ nhận một kết quả phân bổ mà
    không có thông tin đi kèm.
-   **Khả năng sử dụng:** Các biểu mẫu và thông báo cần đủ rõ để người
    dùng mục tiêu hiểu cách nhập dữ liệu và đọc kết quả.
-   **Bảo vệ dữ liệu:** Dữ liệu EIR và dữ liệu vận hành cần được xử lý
    theo quy tắc truy cập và chia sẻ mà nhóm thống nhất; dữ liệu
    mẫu/synthetic phải được gắn nhãn rõ ràng.
-   **Kiến trúc công nghệ theo quyết định nhóm:** Backend
    NestJS/TypeScript; Python dùng cho tối ưu hóa/OCR; frontend
    React/TypeScript. Frontend gọi backend NestJS theo kiến trúc nhóm đã
    nêu.
-   **Giới hạn thời gian thực:** Phạm vi ban đầu không bao gồm theo dõi
    GPS/IoT trực tiếp hoặc cập nhật thời gian thực.

Chưa có chỉ tiêu hiệu năng, thời gian phản hồi, quy mô tải hoặc tiêu
chuẩn bảo mật định lượng được xác nhận trong thông tin hiện có.

## 9. Giả định, hạn chế và rủi ro dữ liệu

1.  Các bên liên quan trong Stakeholder Register là đối tượng dự kiến và
    cần xác minh.
2.  Quy trình AS-IS hiện tại là giả định cho đến khi có phỏng vấn/tài
    liệu xác nhận.
3.  Nguồn nghiên cứu thứ cấp hiện có có thể cung cấp thông tin tham khảo
    nhưng không nhất thiết phản ánh giá, lịch sà lan hoặc thời gian vận
    chuyển hiện hành.
4.  Dữ liệu công khai có thể không đầy đủ. Nếu dùng dữ liệu tổng
    hợp/synthetic, phải ghi nhãn và không trình bày như dữ liệu thực tế.
5.  Các kết quả về rủi ro lỡ chuyến và CO₂e phụ thuộc vào chất lượng dữ
    liệu, giả định và phương pháp tính. Các phương pháp này cần được ghi
    lại và xác nhận.
6.  Chưa có kết quả phỏng vấn người dùng thực tế được xác nhận trong
    thông tin dùng để lập bản nháp này.
7.  Chi tiết công thức tính hòa vốn, quy tắc tối ưu, ràng buộc sức
    chứa/lịch chạy và cách tính β cần được đặc tả riêng.

## 10. Liên kết với backlog và kiểm thử

-   Backlog F1--F7 là nhóm chức năng P0.
-   Backlog F8--F13 là nhóm P1, dự kiến thực hiện sau khi P0 ổn định.
-   F14 là tùy chọn; F15 nằm ngoài phạm vi.
-   Mỗi chức năng cần được bổ sung tiêu chí nghiệm thu cụ thể và test
    case tương ứng trước khi nghiệm thu.
-   Tiêu chí nghiệm thu trong backlog hiện tại là bản nháp, không thay
    thế cho việc nhóm xác nhận yêu cầu.
-   Các chức năng có phụ thuộc vào dữ liệu ngoài (ví dụ lịch sà lan,
    biểu phí, hệ số phát thải hoặc EIR) cần nêu rõ nguồn dữ liệu và cách
    xử lý khi thiếu dữ liệu.

## 11. Các câu hỏi còn mở cần nhóm xác nhận

-   Ai là người dùng chính thức và ai sẽ tham gia phỏng vấn?
-   Mẫu lô hàng đầu vào gồm những trường bắt buộc nào?
-   Nguồn và thời điểm cập nhật biểu phí, lịch sà lan, sức chứa và thời
    gian vận chuyển là gì?
-   Công thức hòa vốn cho F4 và cách phân bổ chi phí được xác định ra
    sao?
-   Các ràng buộc bắt buộc của bài toán lập kế hoạch F5 là gì?
-   Phương pháp tính xác suất lỡ tàu và mức rủi ro β là gì?
-   Nguồn hệ số phát thải và cách tính CO₂e/TEU được chọn như thế nào?
-   Phương án "luật kinh nghiệm" trong F7 được định nghĩa cụ thể ra sao?
-   Các tiêu chí nghiệm thu và giới hạn hiệu năng nào cần được thống
    nhất?
-   Nhóm có triển khai F14 hay chỉ giữ trong danh sách tùy chọn?

## 12. Lịch sử phiên bản

  -----------------------------------------------------------------------
  Phiên bản               Nội dung                Trạng thái
  ----------------------- ----------------------- -----------------------
  0.1                     Bản nháp đầu tiên về    Chờ nhóm rà soát/xác
                          mục tiêu, phạm vi, bên  nhận
                          liên quan dự kiến, quy  
                          trình sơ bộ và yêu cầu  
                          F1--F15                 

  -----------------------------------------------------------------------

------------------------------------------------------------------------

**Trạng thái tài liệu:** Draft -- không dùng làm đặc tả cuối cùng cho
đến khi nhóm rà soát và xác nhận các yêu cầu, quy tắc nghiệp vụ và tiêu
chí nghiệm thu.
