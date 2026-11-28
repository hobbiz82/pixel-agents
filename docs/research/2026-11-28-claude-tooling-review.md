# Đánh giá công cụ cho Claude Code, Claude Desktop và Codex — 28/11/2026

## Kết luận trước

Phần lớn những gì anh cần về **quota, context, resume, fork và rollback** đã có sẵn trong chính Claude Code 2.1.332 mà máy anh đang chạy, nên không cần cài GUI khác để có chúng. Không có repo nào trong danh sách làm được thứ pixel-agents đang làm: một màn hình xem **mọi phiên Claude và Codex đang sống**, RAM của từng phiên chia theo loại tiến trình, và nút dừng tiến trình con. Chỉ một repo tiến gần đến điều đó, là claude-session-dashboard, nhưng repo này chỉ chạy trên Windows.

Vì vậy em đề xuất **không cài thêm app nào chạy thường trực**. Anh dùng các lệnh sẵn có của Claude Code, giữ pixel-agents làm màn hình giám sát, và nếu cần lịch sử token theo ngày thì chạy `ccusage` ở chế độ offline khi cần. Những gì còn thiếu là tìm kiếm toàn văn, lịch sử token và cache, và nhiều máy. Các phần này nên làm thêm vào pixel-agents, dựa trên ý tưởng và cách làm của vài repo dưới đây, chứ không cài nguyên các repo đó.

Bốn repo nên tránh hẳn là **opcode, CCDEX, claudex và ClaudeCodeUsage**. Lý do nằm ở mục 4, và em đã tự mở file để xác nhận từng lý do.

## 1. Những gì Claude Code và Codex đã có sẵn

Em kiểm bằng cách tìm chuỗi lệnh trong file chạy `claude.exe` của bản 2.1.332 trên máy anh, rồi đối chiếu với tài liệu chính thức. Subagent đã đọc tài liệu tại code.claude.com/docs ngày 28/11.

| Nhu cầu của anh                              | Có sẵn trong Claude Code                                                                              | Ghi chú                                                           |
| -------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------- |
| Quota 5 giờ và quota tuần                    | `/usage`. Thanh trạng thái nhận `rate_limits.five_hour` và `seven_day`                                | pixel-agents đã đọc nguồn này qua script thanh trạng thái của nó  |
| Context window                               | `/context` hiện lưới màu. Thanh trạng thái nhận `context_window.used_percentage`                      |                                                                   |
| Resume và fork                               | `/resume`, `/branch` và `/fork`, `claude --resume <id> --fork-session`                                | `--fork-session` xuất hiện 30 lần trong file chạy                 |
| Checkpoint, rollback và sửa tin nhắn         | `/rewind` (hoặc bấm Esc hai lần): khôi phục code, hội thoại hoặc cả hai, rồi sửa prompt và gửi lại    | Không theo dõi file chỉ bị Bash sửa. Giữ khoảng 30 ngày           |
| Giám sát tập trung nhiều máy                 | OpenTelemetry (`CLAUDE_CODE_ENABLE_TELEMETRY=1`) xuất số phiên, token, chi phí và thời gian hoạt động | Codex cũng có OTel qua bảng `[otel]` trong `~/.codex/config.toml` |
| Tìm toàn văn lịch sử của mọi dự án           | **Chưa có.** `/resume` chỉ có bộ chọn phiên                                                           | Đây là khoảng trống thật                                          |
| Lịch sử token và cache theo ngày, theo model | **Chưa có** trong giao diện                                                                           | Đây là khoảng trống thật                                          |

Điều này cũng có nghĩa là các công cụ "context ring" và "quota" bên thứ ba (claude-hud, ccstatusline, cctop) chỉ vẽ lại cùng một dữ liệu mà Claude Code đã đưa ra. Chúng không đo được gì mới.

## 2. Bảng so sánh với Agy Powertools

Agy Powertools (2.223 sao, cập nhật 28/11) là một plugin cho **Antigravity**, IDE của Google. Plugin này chạy lại Antigravity với cổng gỡ lỗi từ xa rồi tiêm JavaScript vào giao diện. Vì vậy nó không dùng được cho Claude, và chỉ có giá trị làm mốc về tính năng và trải nghiệm. Bản Việt hóa nhattuan612 chỉ thêm bản dịch, không chèn mã lạ, nhưng đã cũ hơn bản gốc (v2.16.11 so với v2.17.1). Bản gốc hiện đã tự có tiếng Việt, nên bản fork này không còn cần thiết.

Ký hiệu trong bảng: **Có** nghĩa là có trong code và đã nối vào giao diện, **Một phần** nghĩa là có nhưng hạn chế, **—** nghĩa là không có.

| Repo                            | Context, token, tok/s                     | Quota 5h/tuần               | Tìm, resume, fork, rewind                       | Nhiều phiên trực tiếp                       | MCP, Hooks, CLAUDE.md, nhiều tài khoản | Desktop / CLI / Codex                   | Bảo mật                                                            | Duy trì                                    |
| ------------------------------- | ----------------------------------------- | --------------------------- | ----------------------------------------------- | ------------------------------------------- | -------------------------------------- | --------------------------------------- | ------------------------------------------------------------------ | ------------------------------------------ |
| **Agy Powertools** (mốc)        | Có: vòng context, tok/s, bất thường cache | Có, theo từng tài khoản     | Có: fork từ lượt bất kỳ, sửa tin nhắn, tìm kiếm | Có                                          | Có nhiều tài khoản                     | Chỉ Antigravity                         | Trung bình: tiêm mã qua cổng gỡ lỗi                                | Rất tốt                                    |
| **pixel-agents (fork của anh)** | Có đồng hồ context. Chưa có tok/s         | Có, cho cả Claude và Codex  | —                                               | **Có, kèm RAM từng tiến trình và nút dừng** | Chỉ hooks                              | CLI và Codex. Desktop qua file phiên    | Tốt: token và quy tắc an toàn                                      | Anh tự duy trì                             |
| opcode                          | Chi phí tính sai: model mới hiện $0       | —                           | Có checkpoint riêng, resume                     | Một phần                                    | Có trình sửa CLAUDE.md, hooks, MCP     | Chỉ CLI                                 | **Kém**: tự bật gửi dữ liệu sử dụng                                | Yếu: 334 issue, bản phát hành cuối 08/2025 |
| claude-code-viewer              | Có token và chi phí                       | —                           | Có tìm và resume. Không có fork                 | Có, kèm duyệt quyền ngay trên trang         | Xem danh sách MCP                      | Chỉ CLI                                 | Tốt                                                                | Đứng từ 18/08 và lỗi với bản ghi mới       |
| claude-session-dashboard        | Có token, tok/s, chi phí                  | Có, qua thanh trạng thái    | Có tìm, resume, fork                            | Có                                          | Có hooks                               | CLI, Desktop và Codex                   | Khá tốt                                                            | Một người làm, rất nhanh. **Chỉ Windows**  |
| claude-code-sessions            | Có token và chi phí                       | —                           | Có tìm FTS5 và tìm theo nghĩa                   | Một phần (lsof)                             | —                                      | Chỉ CLI                                 | Trung bình: web không có mật khẩu                                  | Đứng từ 06/2026                            |
| cc-search                       | —                                         | —                           | Có tìm qua ripgrep                              | —                                           | —                                      | Chỉ CLI                                 | Tốt                                                                | Nhỏ                                        |
| claude-session-mcp              | —                                         | —                           | Có tìm, cây fork                                | —                                           | —                                      | Chỉ CLI                                 | **Lộ lịch sử của dự án khác**                                      | Bỏ từ 04/2026                              |
| CodexBar                        | Có token và chi phí                       | Có (OAuth và cookie)        | —                                               | Một phần                                    | —                                      | CLI, Desktop, Codex và 115 nhà cung cấp | Trung bình: đọc Keychain (anh phải tự bật), đọc cookie trình duyệt | Rất tốt                                    |
| claude-hud                      | Có cho phiên hiện tại                     | Có, từ thanh trạng thái     | —                                               | —                                           | —                                      | Chỉ CLI                                 | Tốt                                                                | Rất tốt                                    |
| ccusage                         | Có lịch sử theo ngày và phiên             | Ước lượng theo khối 5 giờ   | —                                               | —                                           | —                                      | CLI, Codex và khoảng 20 công cụ khác    | Tốt, tắt được telemetry                                            | Rất tốt                                    |
| ClaudeCodeUsage                 | Có                                        | Có (OAuth)                  | —                                               | —                                           | —                                      | Trong VS Code                           | **Kém**: tự làm mới token của Claude Code                          | Khá                                        |
| cctop                           | Có cache TTL và lịch sử nén context       | Có, từ thanh trạng thái     | —                                               | Chưa rõ                                     | —                                      | Chỉ CLI                                 | Tốt                                                                | Mới, 16 sao                                |
| CCDEX                           | Có context trong Desktop                  | Có (cookie)                 | —                                               | —                                           | —                                      | Desktop                                 | **Kém**: sửa và ký lại Claude.app                                  | Bỏ                                         |
| claude-usage-dashboard          | Có token và chi phí                       | Có (OAuth), nhiều tài khoản | —                                               | —                                           | Có nhiều tài khoản                     | Đồng bộ Desktop chỉ trên Windows        | Trung bình: tự làm mới token                                       | Một người, không có license                |
| claudex                         | —                                         | —                           | Có resume và sửa lịch sử                        | —                                           | Có nhiều hồ sơ                         | Chỉ CLI                                 | **Rất kém**: vượt chính sách tổ chức, gửi token lên máy chủ        | Tài khoản 9 tháng tuổi                     |

## 3. Xếp hạng

Em chấm theo bốn tiêu chí: mức hữu ích cho anh, độ ổn định, độ an toàn, và mức hợp với hệ thống hiện tại (Mac, gói subscription, Claude và Codex, giữ giao diện gốc). Đây là điểm em tự chấm dựa trên code đã đọc, không phải số đo.

| Hạng | Repo                                    | Hữu ích | Ổn định | An toàn | Hợp hệ thống | Dùng thế nào                                                                 |
| ---- | --------------------------------------- | ------- | ------- | ------- | ------------ | ---------------------------------------------------------------------------- |
| 1    | ccusage                                 | 4       | 5       | 4       | 5            | Cài nếu anh muốn lịch sử token, chạy `--offline` kèm `DO_NOT_TRACK=1`        |
| 2    | claude-hud                              | 3       | 5       | 5       | 3            | Không cần: nó tranh chỗ thanh trạng thái với pixel-agents                    |
| 3    | CodexBar                                | 3       | 4       | 3       | 4            | Không cần: quota anh đã có. Chỉ cài nếu muốn thêm biểu tượng trên thanh menu |
| 4    | claude-code-viewer                      | 3       | 2       | 4       | 3            | Tham khảo cách duyệt quyền và hẹn giờ gửi tin nhắn                           |
| 5    | claude-session-dashboard                | 5       | 3       | 4       | 1            | Tham khảo source: tìm bằng MiniSearch, bộ mở fork, cách đọc usage            |
| 6    | cctop                                   | 3       | 2       | 4       | 3            | Tham khảo cách đo cache TTL và lịch sử nén context                           |
| 7    | claude-code-sessions                    | 3       | 2       | 3       | 3            | Tham khảo cách dựng bảng tìm FTS5                                            |
| 8    | cc-search                               | 2       | 3       | 5       | 4            | Dùng tạm nếu cần tìm ngay                                                    |
| 9    | claude-session-mcp                      | 2       | 1       | 2       | 2            | Tham khảo cách dựng cây fork, không cài                                      |
| —    | opcode, CCDEX, claudex, ClaudeCodeUsage |         |         |         |              | **Tránh** (mục 4)                                                            |
| —    | claude-usage-dashboard                  |         |         |         |              | Chỉ tham khảo                                                                |
| —    | Agy Powertools và bản Việt hóa          |         |         |         |              | Chỉ làm mốc về trải nghiệm                                                   |

Các repo mới hơn mà em tìm thêm:

- **tokscale** (5.914 sao) xem usage của Claude, Codex và khoảng 20 CLI khác. Repo này có tính năng gửi lên bảng xếp hạng, và em chưa kiểm tính năng đó có phải tự bật hay không.
- **ccstatusline** (13.703 sao) cũng ghi vào thanh trạng thái, nên cũng tranh chỗ với pixel-agents.
- **agent-deck** (1.324 sao) điều phối nhiều phiên trên tmux. Repo này gửi dữ liệu sử dụng về PostHog, và em chưa kiểm mặc định bật hay tắt.
- **cass** (1.236 sao) là công cụ tìm kiếm mạnh nhất trên cả Claude và Codex, nhưng license có thêm điều khoản riêng cần đọc kỹ.
- **happy** (24.880 sao) cho dùng phiên trên điện thoại. Nội dung phiên đi qua máy chủ của họ, trừ khi anh tự dựng máy chủ.
- **vibe-kanban** (28.846 sao) là bảng kanban điều phối agent. Repo này gửi dữ liệu sử dụng về PostHog và chỉ có 30 commit trong 3 tháng gần nhất.

## 4. Repo nên tránh và lý do

Em đã tự mở file để xác nhận từng lý do dưới đây.

- **opcode.** File `src/lib/analytics/consent.ts:27` đặt `enabled: true, hasConsented: true` ngay từ đầu, và `index.ts:35` gửi dữ liệu về `us.i.posthog.com`. Trong khi đó README dòng 384 ghi "No Telemetry". Chế độ web mặc định nghe trên mọi địa chỉ mạng (`web_main.rs:18`, `0.0.0.0`), không có đăng nhập, và chạy Claude với `--dangerously-skip-permissions`. Ai cùng mạng Wi-Fi cũng có thể ra lệnh cho Claude trên máy anh.
- **CCDEX.** File `patch.py:220` chạy `codesign --force --deep --sign -` lên Claude.app sau khi sửa `app.asar` và tắt cầu chì kiểm tra tính toàn vẹn của Electron. Kết quả là Claude.app mất chữ ký của Anthropic, và phần mềm độc hại sau này có thể sửa app mà không bị phát hiện. Mỗi lần Claude cập nhật, anh phải vá lại.
- **claudex.** File `core/policy.py:1-12` tồn tại chỉ để chặn hoặc giữ nguyên cấu hình quản lý mà tổ chức đẩy xuống Claude Code, và có thể khóa file bằng `chflags uchg` (`:317`). Chế độ fleet chia việc qua nhiều subscription để né giới hạn của từng tài khoản. Tính năng chia sẻ thì gửi `.credentials.json` lên một máy chủ do người dùng cấu hình. Nguy cơ tài khoản bị đánh dấu là cao.
- **ClaudeCodeUsage.** File `src/claudeApiClient.ts:239` tự gọi `platform.claude.com/v1/oauth/token` để làm mới token của Claude Code, rồi ghi lại vào Keychain (`:205`). Nếu nó làm mới cùng lúc với Claude Code thì Claude Code có thể bị đăng xuất. Ngoài ra, toàn bộ token xuất hiện trên dòng lệnh, nên ai xem danh sách tiến trình cũng thấy.

Hai repo chỉ nên tham khảo source:

- **claude-usage-dashboard** cũng tự làm mới token OAuth và không có license.
- **claude-session-mcp** cho phép một phiên đọc lịch sử của mọi dự án khác vào context hiện tại, kể cả đoạn suy nghĩ của model và nội dung có thể chứa lệnh chèn.

## 5. Bộ công cụ tối giản nên dùng ngay

1. **Không cài gì mới.** Anh dùng `/usage`, `/context`, `/rewind`, `/resume` và `/branch` có sẵn trong Claude Code, và `/status` trong Codex.
2. **pixel-agents** tiếp tục làm màn hình giám sát nhiều phiên, RAM và quota. Không công cụ nào khác thay được phần này trên Mac.
3. **ccusage** là tùy chọn, chỉ để xem lịch sử token theo ngày. Anh chạy bằng tay khi cần, có `DO_NOT_TRACK=1` và `--offline`. Công cụ này không chạy nền, không đọc Keychain và không sửa `settings.json`.

Không nên cài thêm công cụ nào ghi vào thanh trạng thái (claude-hud, ccstatusline, cctop, hoặc phần bridge của claude-session-dashboard). Claude Code chỉ cho một lệnh thanh trạng thái, và lệnh đó đang là của pixel-agents.

## 6. Có nên tự build "AI Command Center" không

Em đề xuất **mở rộng pixel-agents** thay vì làm app mới. pixel-agents đã có sẵn ba phần mà một trung tâm điều khiển cần: một máy chủ gom mọi nguồn (hooks, file phiên, Codex), quy tắc quyền bằng token, và giao diện web chạy được trên điện thoại. Nó chạy với khoảng 111 MB RAM và 0,1% CPU (em đo trên máy anh ngày 28/11).

Lộ trình MVP, theo thứ tự từ nhỏ đến lớn:

| Bước | Việc                                                                                                                                                                 | Tái dùng                                                                  | Ý tưởng lấy từ                                                           |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------ |
| M1   | Khung RAM và chữ dễ đọc: phương án P1 đang chờ anh chọn (Q4)                                                                                                         | `SessionResourcesPanel.tsx`                                               | Agy: thanh chia màu theo loại                                            |
| M2   | Thêm tok/s, tỉ lệ cache hit và lần nén context vào thẻ phiên                                                                                                         | `server/src/contextUsage.ts` đã đọc `usage` của từng lượt                 | Agy, cctop: cảnh báo cache bị rơi                                        |
| M3   | Tìm toàn văn lịch sử Claude và Codex, kèm nút Resume và Fork (`claude --resume <id> --fork-session`)                                                                 | Bộ đọc file phiên có sẵn, đọc tăng dần theo offset trong `fileWatcher.ts` | claude-code-sessions: bảng FTS5. claude-session-dashboard: cache chỉ mục |
| M4   | Lịch sử token theo ngày và model: biểu đồ nhiệt 53 tuần                                                                                                              | Cùng chỉ mục của M3                                                       | ccusage, Agy                                                             |
| M5   | Nhiều máy: mỗi máy chạy pixel-agents như bây giờ và đẩy trạng thái tóm tắt về một hub trên NAS, hoặc bật OTel của Claude và Codex về một bộ gom chạy Docker trên NAS | Giao thức WebSocket và AsyncAPI có sẵn                                    | Tài liệu OTel chính thức                                                 |

Về công nghệ, em đề xuất giữ Node, Fastify và React như hiện tại. Phần chỉ mục tìm kiếm nên dùng `node:sqlite` có sẵn trong Node, để không thêm thư viện mới. Em chưa kiểm phiên bản Node trên máy anh có hỗ trợ module này hay không.

## Đã kiểm và chưa kiểm

**Đã kiểm hôm nay:**

- Năm subagent đã clone và đọc source của 17 repo cùng 6 repo mới tìm thêm, và lấy số sao, commit, license từ GitHub ngày 28/11. Không repo nào được chạy hay cài.
- Em đã tự mở file để xác nhận mười điểm: opcode (gửi dữ liệu sử dụng mặc định, nghe `0.0.0.0`), CCDEX (ký lại app), claudex (chặn chính sách tổ chức, khóa file), ccusage (telemetry tắt được), claude-hud (không ghi đè thanh trạng thái), ClaudeCodeUsage (làm mới và ghi token).
- Trên máy anh, Claude Code là 2.1.332 và Codex là 0.169.0. Chưa công cụ nào trong danh sách được cài. Thanh trạng thái đang là của pixel-agents.
- File chạy của Claude có chứa `/rewind`, `rate_limits`, `five_hour`, `seven_day`, `fork-session` và `CLAUDE_CODE_ENABLE_TELEMETRY`.
- Lịch sử Claude chiếm 3,7 GB (1.122 file), lịch sử Codex chiếm 192 MB.

**Chưa kiểm:**

- Em chưa đo RAM và CPU thật của bất kỳ công cụ nào, vì không chạy chúng.
- Em chưa kiểm OTel của Claude Code có hoạt động với gói subscription hay không.
- Em chưa kiểm hành vi trên Windows.
- Mặc định bật hay tắt telemetry của tokscale và agent-deck vẫn chưa rõ.
- Các nhận xét về những file em không tự mở hiện mới là kết quả đọc của subagent.
- Em chưa nhận được nội dung các nhận định trước đó của ChatGPT, nên chưa phản biện từng điểm được.
