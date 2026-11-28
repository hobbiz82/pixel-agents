# Văn phòng kiểu cartoon nhìn từ trên xuống — thiết kế ngắn

> Câu hỏi chọn phong cách (Q10), anh chọn ngày 28/11: "Cartoon top-down (2)". Bản này chờ anh duyệt trước khi code.

## Kết luận

Em vẽ lại văn phòng theo kiểu cartoon phẳng, nhìn từ trên xuống, giống ảnh minh hoạ số 2 (`docs/design/phong-cach-game/phong-cach-2.png`). Mọi hình đều vẽ bằng code ngay trong trang, nên không phải tải hình của ai, không vướng bản quyền và không phải sửa server. Kiểu pixel vẫn là mặc định. Anh bật kiểu mới bằng một công tắc trong **Settings**, giống công tắc **Chữ dễ đọc**, và có thể tắt để quay về pixel bất cứ lúc nào.

## Vì sao vẽ bằng code, không dùng bộ hình Kenney

- Bộ Kenney Top-down Shooter là hình cho game bắn súng: nhân vật cầm súng và không có bàn ghế văn phòng (chưa tải về để xem kỹ).
- Hiện nay app gửi hình xuống trang bằng một mã màu cho mỗi điểm ảnh, khoảng 1,2 MB cho 57 hình (đo 28/11). Nếu dùng hình nét cao thì phải đổi cách gửi này ở server, mà phần server được giao là để yên.
- Vẽ bằng code thì nét căng ở mọi mức phóng to, vì hình được vẽ lại theo đúng kích thước màn hình.

## Cái gì giữ nguyên

- Lưới ô, cách nhân vật tìm đường, chỗ ngồi, cách bấm chọn nhân vật và kéo đồ đạc đều giữ nguyên, vì kiểu mới vẫn nhìn từ trên xuống trên cùng lưới ô.
- Nhãn tên, bong bóng chờ duyệt, khung RAM, bảng Phiên và mọi bảng khác không đổi.
- Bố cục văn phòng đã lưu (`layout.json`) không đổi. Kiểu cartoon chỉ đổi cách vẽ, không đổi dữ liệu.

## Cái gì đổi

- **Nền và tường**: nền màu phẳng có vân ván gỗ nhẹ, tường là dải màu có viền chân tường. Màu lấy từ màu anh đã chỉnh trong trình sửa bố cục.
- **Đồ đạc**: mỗi loại trong 25 loại hiện có (bàn, ghế, PC, cây, kệ sách, sofa, bảng trắng, tranh, đồng hồ…) có một hình cartoon bo tròn, có viền. Món nào chưa vẽ thì hiện một khối bo góc cùng cỡ, để không bao giờ lẫn pixel vào cảnh.
- **Nhân vật**: đầu to thân nhỏ, mỗi phiên một màu áo như bây giờ. Có ba trạng thái: đi (nhún nhảy), ngồi gõ phím (vung tay) và đứng yên. Có bốn hướng: mặt trước, sau gáy, và hai bên nghiêng.
- **Hiệu ứng xuất hiện và biến mất**: thay mưa ký tự xanh bằng một vòng phóng to hoặc thu nhỏ trong 0,3 giây.

## Làm theo thứ tự

1. Thêm công tắc **Văn phòng cartoon** (mặc định tắt) và tách phần vẽ trong `renderer.ts` để có thể chọn kiểu vẽ.
2. Vẽ nền, tường và nhân vật cùng ba trạng thái của nó.
3. Vẽ 25 loại đồ đạc.
4. Đo thời gian vẽ mỗi khung hình ở hai kiểu, so với kiểu pixel, rồi gửi anh số đo cùng ảnh chụp ở 1440 px và 768 px.

## Em quyết thay anh (anh sửa nếu không đúng)

- Trong lúc anh sửa bố cục (nút Layout), văn phòng tạm hiện kiểu pixel, vì bóng mờ của món đang đặt vẫn là hình pixel. Em đề xuất làm vậy để giữ phần sửa bố cục đơn giản.
- Thú cưng (pet) được vẽ cartoon cùng đợt với nhân vật.

## Chưa kiểm

- Thời gian vẽ mỗi khung hình của kiểu cartoon khi có nhiều nhân vật. Em sẽ đo ở bước 4.

## Phần kỹ thuật

- Điểm thay: `renderScene` (`webview-ui/src/office/engine/renderer.ts:331`) dựng danh sách đồ đạc, nhân vật và thú cưng rồi sắp theo chiều Y. Kiểu cartoon thay các hàm `draw` trong danh sách đó, còn phần sắp lớp giữ nguyên. `renderTileGrid` (`:279`) thay phần vẽ nền và tường.
- Công tắc dùng lại cách làm của `webview-ui/src/uiFont.ts` (lưu trong localStorage, có try/catch).
- File mới dự kiến: `webview-ui/src/office/cartoon/` (nền và tường, nhân vật, đồ đạc theo loại), cùng test Node cho phần chọn hình theo loại đồ và trạng thái nhân vật.
- Không đụng `server/`, `core/` hay protocol.
