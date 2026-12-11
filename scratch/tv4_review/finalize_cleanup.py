from pathlib import Path
import re
import subprocess
import hashlib

ROOT = Path('E:/DATTSM/.cache/worktrees/tv4-ba-canonical-review')
p = ROOT/'docs/ba/BA-TV4.md'
s = p.read_text(encoding='utf-8')
start=s.index('<a id="diagram"></a>')
end=s.index('<a id="dictionary"></a>')
replacement='''<a id="diagram"></a>

## 4. Sơ đồ UML Use Case — bản vẽ lại

[Tải file draw.io chỉnh sửa được, gồm 4 trang](diagrams/use-cases.drawio).
Mỗi trang có bản SVG vector và PNG; dùng cùng mô hình tọa độ, không dồn 11 UC lên một trang.

### 4.1. Actor và phạm vi

| Actor | Use Case liên kết |
|---|---|
| Điều phối viên forwarder | UC-01…UC-11 |
| Admin | UC-01; quyền chi tiết chờ xác nhận MVP |
| Cán bộ quản lý | UC-06, UC-09, UC-10, UC-11; quyền chi tiết chờ xác nhận MVP |
| Đại diện ICD/sà lan | Chưa có UC được chốt; ghi ở bảng để không tạo actor đứng rời hoặc liên kết suy đoán |

Actor–UC dùng association nét liền không mũi tên. Không có nguồn chứng minh actor kế thừa nhau nên không vẽ generalization. Quyền chờ duyệt được ghi chú bằng chữ, không dùng nét đứt association. OCR/Optimizer là thành phần nội bộ, không làm actor bên ngoài ranh giới toàn hệ thống.

### 4.2. Tổng quan P0

![Use Case P0](diagrams/use-cases-p0.png)

[SVG P0](diagrams/use-cases-p0.svg)

### 4.3. Tổng quan P1

![Use Case P1](diagrams/use-cases-p1.png)

[SVG P1](diagrams/use-cases-p1.svg)

F10 chưa có UC được chốt; không tạo lại UC-12. F14 Optional, F15 ngoài phạm vi.

### 4.4. Include / extend — phân rã UC-03

![Phân rã EIR](diagrams/use-cases-eir.png)

[SVG EIR](diagrams/use-cases-eir.svg)

| Quan hệ | Chiều mũi tên | Căn cứ hành vi |
|---|---|---|
| include | UC-03 → UC-03.A Trích xuất thông tin EIR | Luồng chính UC-03 bước 1–4; phải trích xuất để số hóa thành công |
| include | UC-03 → UC-03.B Rà soát & quyết định EIR | Luồng chính bước 5–9 và nhánh từ chối; không tự xác nhận kết quả OCR |
| extend | UC-03.C Sửa trường OCR → UC-03.B | Bước 6 “sửa nếu cần”; điều kiện: người dùng cần sửa. Điểm mở rộng của UC-03.B: sau khi xem trường trích xuất, trước xác nhận/từ chối |

UC-03.A/B/C là các hành vi được tách từ luồng UC-03 hiện có để mô hình hóa; không thêm UC cấp cao hoặc FR mới. Luồng bị lỗi hoặc người dùng bỏ dở có thể kết thúc trước hành vi include; include mô tả phần hành vi của luồng thực hiện bình thường, không bảo đảm mọi lần gọi đều thành công.

UC-03.B có thể hoàn thành bằng xác nhận hoặc từ chối, vì vậy không dùng include “Xác nhận” cho mọi trường hợp. Nếu có lỗi chặn thì không được xác nhận; bản pending/rejected không dùng cho thống kê F10.

### 4.5. Include — kiểm tra đầu vào UC-05

![Phân rã lập kế hoạch](diagrams/use-cases-planning.png)

[SVG lập kế hoạch](diagrams/use-cases-planning.svg)

UC-05 include UC-05.A Kiểm tra đầu vào kế hoạch, theo bước 2 của luồng chính. Đây là hành vi bắt buộc trước khi gửi tác vụ, kể cả khi kiểm tra kết thúc bằng báo lỗi.

“Có kế hoạch/lô/EIR từ trước” là tiền điều kiện; không vẽ UC-05 include UC-02, UC-03 hoặc UC-06. Không tự vẽ UC-07 extend UC-06 vì quy trình khóa/chạy lại có thể tạo kế hoạch riêng và tài liệu chưa chốt điểm mở rộng. P1 cũng không tự động đồng nghĩa extend.

Ký pháp đối chiếu [OMG UML 2.5.1, chương 18](https://www.omg.org/spec/UML/2.5.1/PDF): include trỏ đến hành vi được bao gồm; extend trỏ đến UC cơ sở và có điều kiện/điểm mở rộng. Bản vẽ diễn giải đặc tả hiện có để review, không phê duyệt quyền hoặc hợp đồng mới.

'''
s=s[:start]+replacement+s[end:]
s=s.replace('Chưa file gốc nào bị xóa; bản hợp nhất được đề nghị trên nhánh `docs/tv4-ba-canonical-review`, chưa merge vào main.', 'Các file cũ được dọn trên nhánh `docs/tv4-ba-canonical-review` theo yêu cầu tiếp theo của người dùng; main chỉ nhận việc xóa khi PR được review và merge.')
s=s.replace('Đây là một bản BA hợp nhất để xem xét thay thế 15 file TV4 trong `docs/ba/` và `docs/qa/`.', 'Đây là tài liệu BA hợp nhất thay thế 15 file TV4 cũ trong `docs/ba/` và `docs/qa/` trên nhánh cleanup; sơ đồ chỉnh sửa được và ảnh nằm trong thư mục `diagrams/`.')
s=s.replace('**GIỮ ĐỀ NGHỊ:** `docs/ba/BA-TV4.md` sau khi người dùng duyệt nội dung và việc thay thế. **CHƯA XÓA:** toàn bộ 15 file dưới đây.', '**GIỮ:** `docs/ba/BA-TV4.md` cùng asset trong `docs/ba/diagrams/`. **ĐÃ DỌN TRÊN NHÁNH REVIEW:** 15 file dưới đây theo yêu cầu người dùng. Main vẫn cần PR được review và merge. Link trong bảng là snapshot gốc để tra cứu lịch sử.')
s=s.replace('Các file cũ có vai trò bổ sung cho nhau, không phải 15 bản SRS trùng nhau. Chỉ xóa sau khi bản hợp nhất được duyệt, đã kiểm tra liên kết tham chiếu từ tài liệu khác, và thay đổi được đưa lên nhánh/PR theo quy trình repo.', 'Các file cũ có vai trò bổ sung cho nhau, không phải 15 bản SRS trùng nhau; nội dung được hợp nhất trước khi dọn. Người dùng đã yêu cầu dọn các bản sai sau khi được cung cấp bản hợp nhất và danh sách thay thế. Thay đổi được đưa lên nhánh/PR theo quy trình repo.')
s=s.replace('Sơ đồ cũ được thay bằng sơ đồ quan hệ trong tài liệu; bản PNG/drawio gốc vẫn truy cập qua link snapshot bên dưới và lịch sử Git. Nếu cần tiếp tục chỉnh sơ đồ bằng draw.io, phải giữ asset drawio khi duyệt phương án xóa.', 'Sơ đồ cũ được thay bằng bốn trang UML mới và `diagrams/use-cases.drawio` chỉnh sửa được. PNG/drawio gốc vẫn truy cập qua snapshot bên dưới và lịch sử Git.')
s=s.replace('Việc dọn file và sửa backlink vẫn chưa thực hiện, chờ người dùng duyệt tài liệu và danh sách thay thế.', 'Đã chuẩn bị dọn đúng 15 file nguồn trên nhánh cleanup; main chưa được merge. Không chạy UAT trong lượt biên tập này.')
s += '''

<a id="git-cleanup"></a>

## 14. Cách xóa trên Git mà vẫn tra cứu được

Việc xóa file trên một branch chỉ tác động branch đó. Muốn main không còn các bản cũ, merge PR của `docs/tv4-ba-canonical-review` vào `main`. Không xóa riêng từng file bằng nút Delete trên main vì dễ bỏ sót các tài liệu phụ thuộc.

1. Mở PR cleanup, kiểm tra tab Files changed: chỉ dọn 15 file trong danh sách, thêm BA hợp nhất và sơ đồ mới; không xóa code/dữ liệu/contract.
2. Theo AGENTS.md mục 6: cần reviewer khác tác giả và CI xanh, rồi Squash and merge. Đây là bước đưa việc xóa vào main.
3. Khi PR đã merge, cập nhật bản local (chỉ switch khi không có sửa đổi chưa lưu cần giữ):

```powershell
git status --short
git fetch origin
git switch main
git pull --ff-only origin main
git ls-tree -r --name-only HEAD docs/ba docs/qa
```

Kết quả mong đợi: một tài liệu `docs/ba/BA-TV4.md` và các asset trong `docs/ba/diagrams/`; các file BA/QA cũ trong bảng đã biến mất khỏi HEAD.

Nếu cần xóa file tracked trong một lần dọn khác, dùng tên file cụ thể trên branch làm việc:

```powershell
git rm -- docs/ba/ten-file-cu.md
git diff --cached --name-status
git commit -m "docs(ba): remove superseded document"
git push -u origin HEAD
```

`git rm` xóa file khỏi working tree và stage việc xóa; phải commit/push rồi merge PR thì main mới đổi. `git rm --cached` chỉ ngừng track và vẫn giữ bản local, nên không dùng để dọn nhầm lẫn này. Không xóa `.git`, không rewrite history, không force-push main.

Sau khi PR đã merge và branch không còn công việc cần giữ, có thể xóa branch qua nút Delete branch trên GitHub. Xóa branch không tự xóa file khỏi main. Việc xóa file ở commit mới không xóa bản cũ trong lịch sử; dùng link snapshot trong phần 13 để xem lại.
'''
p.write_text('\n'.join(line.rstrip() for line in s.splitlines())+'\n',encoding='utf-8')

base='dcf4ac430a0be88b9b41aeadb955eea82ad4b7ee'
old=subprocess.check_output(['git','ls-tree','-r','--name-only',base,'docs/ba','docs/qa'],cwd=ROOT,text=True).splitlines()
assert len(old)==15
for rel in old:
    path=ROOT/rel
    expected=subprocess.check_output(['git','show',f'{base}:{rel}'],cwd=ROOT)
    assert hashlib.sha256(path.read_bytes().replace(b'\r\n',b'\n')).digest()==hashlib.sha256(expected.replace(b'\r\n',b'\n')).digest(),rel
assert len(set(re.findall(r'^\*\*(FR-F\d+-\d+)',s,re.M)))==75
for target in re.findall(r'\]\((diagrams/[^)#]+)\)',s):
    assert (p.parent/target).is_file(),target
print('Canonical document updated; all 15 cleanup candidates match the source snapshot; 75 FR preserved; diagram links exist.')
