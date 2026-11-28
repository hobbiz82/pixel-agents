# Project status (mptl fork of pixel-agents)

Newest hand-off first. Keep the 3 newest blocks here; move older ones unchanged to `docs/archive/status-YYYY-MM.md`.

## 🔁 Bàn giao 2026-11-29 00:46

- **Thư mục dự án:** `/Users/seb/my-project/pixel-agents`. Worktree của phiên này là `.claude/worktrees/ram-theo-tien-trinh-087f81`.
- **Branch:** `main` đang ở `b0cd001`, đã có PR #6, #7, #8 và #9. Khối bàn giao này nằm trên nhánh `claude/ban-giao-2026-11-29` (chỉ tài liệu).
- **PR đang mở:** hobbiz82/pixel-agents#10, nhánh `claude/cartoon-mugshot-a1e2d1`, sha `9b0acd7`, vào `main`. PR này làm cho ảnh mặt trên thẻ phiên đi theo công tắc **Văn phòng cartoon**; chưa merge.
- **Đã merge ngày 28/11 (+07):** #6 khung RAM của phiên lúc 22:17, #8 RAM cả máy và token từng phiên lúc 22:21, #7 chữ dễ đọc và #9 văn phòng cartoon lúc 23:49.
- **Máy Mac mini:** dịch vụ cổng 3300 vẫn chạy bản cũ `be5f4b6`, và thư mục chính đang detached ở `be5f4b6`. Vì vậy trên máy chưa có huy hiệu phiên bản, chữ dễ đọc, RAM cả máy hay văn phòng cartoon.

**Đã xong**

- Chữ dễ đọc khắp trang (Q8, PR #7): công tắc **Chữ dễ đọc** trong Settings đổi phông pixel sang phông hệ thống, cỡ chữ lớn hơn.
- Văn phòng cartoon nhìn từ trên xuống (Q10, Q11, PR #9): công tắc **Văn phòng cartoon**, mặc định tắt; khi sửa bố cục thì văn phòng quay về pixel.
- Ảnh mặt thẻ phiên kiểu cartoon (Q12, PR #10): em đã đọc diff và chạy lại trên `9b0acd7` gồm check-types, `tsc -b`, lint (0 lỗi, 1 cảnh báo cũ ở `App.tsx:381`), format và test:webview (417 test qua).
- Ba test e2e standalone hỏng sẵn từ trước, đã chạy lại trên `feat/ram-theo-tien-trinh` @ `6f7c6c5` và vẫn hỏng: `directory-modal.spec.ts:44`, `directory-modal.spec.ts:99`, `ui.spec.ts:140`.

**Việc tiếp theo**

1. Anh nói merge PR #10 (và PR bàn giao này, chỉ tài liệu, không cần deploy).
2. Đưa thư mục chính về `main` mới nhất (`git -C "/Users/seb/my-project/pixel-agents" switch main`, rồi `pull --ff-only`), sau đó chạy `bash /Users/seb/local-ai-system/mac-node/pixel-agents/install.sh` để dịch vụ cổng 3300 chạy bản mới; hỏi anh trước khi cài. Sha đã cài nằm trong `$(npm root -g)/pixel-agents/.mptl-sha`.
3. Một vòng Tier C chung cho mọi thứ đã merge: chữ dễ đọc, huy hiệu phiên bản, khung RAM, văn phòng cartoon và ảnh thẻ. Chưa cần test trên điện thoại.
4. Sửa ba test e2e hỏng sẵn (đã có thẻ đề xuất "Sửa 3 test e2e standalone đang hỏng sẵn").

**Câu hỏi còn mở** (đã ghi trong `docs/DECISIONS.md`)

- Q5: huy hiệu `v1.5.0 · <sha>` đã làm ở chỗ mặc định (thanh công cụ dưới, sau Settings); anh chưa xác nhận chỗ đặt.
- Q4 không còn mở: Q8 (chữ dễ đọc khắp trang) đã thay nó.

**Lệnh để tiếp tục:** mở phiên mới trong thư mục `/Users/seb/my-project/pixel-agents`, gõ "tiếp việc".

## 🔁 Bàn giao 2026-11-28 20:43

- **Thư mục dự án:** `/Users/seb/my-project/pixel-agents`. Worktree của phiên này là `.claude/worktrees/ram-theo-tien-trinh-087f81`.
- **Branch:** `feat/ram-theo-tien-trinh`, đầu branch là `eb4e51d` (chỉ tài liệu). Code của khung RAM nằm ở `be5f4b6`.
- **PR:** hobbiz82/pixel-agents#6, khung RAM của phiên, vẫn đang mở và chưa merge. PR #5 (quota, duyệt quyền, thông báo) đã merge ngày 28/11 lúc 17:18.
- **Máy Mac mini:** dịch vụ `com.mptl.pixel-agents` (cổng 3300) đang chạy `be5f4b6`. Thư mục chính `~/my-project/pixel-agents` đang ở trạng thái detached tại `be5f4b6`.

**Đã xong**

- Khung RAM của phiên: RAM chia theo loại tiến trình, danh sách tiến trình con, nút Dừng có hỏi lại. Đã qua check-types, lint, test:server (997), test:webview (346) và build. Chưa bấm thử giao diện thật (Tier C).
- Báo cáo đánh giá 23 repo công cụ cho Claude, Codex và Desktop: `docs/research/2026-11-28-claude-tooling-review.md`. Anh chọn bộ tối giản (Q6): không cài app chạy nền; lịch sử token xem bằng `npx ccusage@20.1.2 claude daily --offline` và `codex daily --offline`, anh đã chạy được.

**Việc tiếp theo**

1. Anh chọn phương án giao diện (Q4). Sau đó em làm file demo HTML theo ui-ux-pro-max, ở ba cỡ 375, 768 và 1440 px, rồi làm vào PR #6.
2. Làm huy hiệu `v1.5.0 · <sha>` (Q5): stamp sha lúc build trong `esbuild.js`, `/api/health` trả về `{version, sha, buildTime}`, đặt huy hiệu ở thanh công cụ dưới.
3. Làm bảng test T# cho PR #6, cài lại, chờ anh nói merge. Sau merge: thư mục chính `switch main`, `pull --ff-only`, rồi chạy `install.sh`.

**Câu hỏi còn mở** (đã ghi trong `docs/DECISIONS.md`)

- Q4: chỉ làm lại khung RAM (P1, mặc định), chữ dễ đọc cho mọi bảng (P2), hay ngăn RAM có biểu đồ và lịch sử (P3)?
- Q5: huy hiệu phiên bản đặt ở đâu? Mặc định là thanh công cụ dưới, sau nút Settings.

**Lệnh để tiếp tục:** mở phiên mới trong thư mục `/Users/seb/my-project/pixel-agents`, gõ "tiếp việc".
