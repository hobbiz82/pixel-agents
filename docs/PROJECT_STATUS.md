# Project status (mptl fork of pixel-agents)

Newest hand-off first. Keep the 3 newest blocks here; move older ones unchanged to `docs/archive/status-YYYY-MM.md`.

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
