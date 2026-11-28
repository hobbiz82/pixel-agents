# Project status (mptl fork of pixel-agents)

Newest hand-off first. Keep the 3 newest blocks here; move older ones unchanged to `docs/archive/status-YYYY-MM.md`.

## 🔁 Bàn giao 2026-11-29 01:11

> Phiên giao diện có một bàn giao riêng (00:46) trong PR #11, cho phần cartoon. Khi hai PR cùng vào `main`, giữ cả hai khối và sửa trùng số trong `docs/DECISIONS.md`.

- **Thư mục dự án:** `/Users/seb/my-project/pixel-agents`. Worktree của phiên này là `.claude/worktrees/handoff-project-review-e4dffe`.
- **Branch:** `feat/session-footprint-past-sessions`, cắt từ `main` `b0cd001`. Code gộp nằm ở `e895c0e`; các commit sau đó chỉ là tài liệu.
- **PR:** hobbiz82/pixel-agents#12 gộp S1 (phiên đã tạo gì) và S2 (tab **Đã kết thúc**, dọn phiên ngoài app). PR đang mở, chưa merge, và repo fork không chạy CI nào.
- **`main` đã có:** PR #6 (khung RAM của phiên, huy hiệu phiên bản), #7 (công tắc Chữ dễ đọc), #8 (RAM cả máy, token từng phiên), #9 (văn phòng cartoon).
- **Còn mở ngoài PR #12:** PR #10 (ảnh thẻ phiên theo kiểu cartoon) và PR #11 (bàn giao của phiên giao diện, chỉ tài liệu).
- **Máy Mac mini:** dịch vụ cổng 3300 vẫn chạy `be5f4b6` (đọc lúc 00:35 ngày 29/11), nên chưa có thay đổi nào từ PR #6 trở đi trên trang thật.

**Đã xong**

- Gộp S1 (`0af27af`) rồi S2 (`75be5e3`) vào `main` mới nhất. Chỗ xung đột đều là hai bên cùng thêm dòng; `core/src/messages.ts` được sinh lại, không sửa tay.
- Trên bản gộp (00:33): check-types, tsc của webview, lint (0 lỗi, 1 cảnh báo cũ), format, 442 test webview, 1124 test server và 7 test package contract đều qua.
- Em đã đọc phần server của nút **Bỏ vào Thùng rác**: server kiểm lại từng phiên, tối đa 50, và chỉ chuyển vào Thùng rác của Finder.

**Chưa kiểm**

- Giao diện thật của mọi PR từ #6 đến #12 (Tier C), vì anh muốn test một lần ở cuối. Bộ e2e chưa chạy trên bản gộp.
- Nút **Finder** và nút **Bỏ vào Thùng rác** chưa từng chạy trên dữ liệu thật.

**Việc tiếp theo**

1. Anh nói merge cho PR #12, rồi PR #10 và #11. Khi merge cái sau, sửa trùng số ở `docs/DECISIONS.md` (bên này dùng Q13–Q16, bên kia dùng Q11–Q12).
2. Sau khi merge: thư mục chính `switch main`, `pull --ff-only`, rồi anh đồng ý thì chạy `install.sh`. Lúc cài nên đổi token của trang (`--rotate-token`), vì link có token đã lọt vào một ảnh chụp màn hình.
3. Một vòng test Tier C cho tất cả (chưa cần cỡ điện thoại). Các bước B1–B4 của S1 và S2 nằm trong mô tả PR #12.
4. Tìm nguyên nhân nút **Quota** chỉ hiện Codex: file `~/.pixel-agents/claude-quota.json` chưa từng được ghi, dù status line của mình đã cài từ 17:42 ngày 28/11. Giả thuyết chưa kiểm: app desktop không gọi status line.
5. Gộp `pastTrashResultText` (S2) với `deleteResultText` (S1) thành một hàm. Ba test e2e standalone hỏng sẵn (theo phiên giao diện) cũng cần sửa.

**Câu hỏi còn mở** (đã ghi trong `docs/DECISIONS.md`)

- Q5: huy hiệu phiên bản đã đặt sau nút Settings, anh chưa xác nhận vị trí.
- Việc hoãn theo lời anh: thu gọn `CLAUDE.md`, CI cho fork, đồng bộ upstream v1.6.0.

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
