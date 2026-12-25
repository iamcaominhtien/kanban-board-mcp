# Canvas: kế hoạch làm lại (bản brainstorm)

Cập nhật: 2026-12-22. **Đang brainstorm. Chưa vẽ design, chưa sửa code.**

## 1. Bạn đã nói và đã chốt

**Mục tiêu**

- Giao diện và cách dùng Canvas hiện tại chưa ưng: không tối ưu, không thân thiện, không đẹp. Làm lại, thêm tính năng, dùng được như Figma.
- Chính việc dùng tay (không AI) đã rất không hài lòng. Thêm AI lên nền đó không làm nó khá hơn.
- Design mới bổ sung vào bộ design hiện có: <https://claude.ai/artifact/B3jiFjnoEL9erRN7QYRHj2>

**Cách làm**

- Design làm một lần trọn bộ, không lắt nhắt.
- Không phải chọn giữa kéo tự do và sắp theo bố cục: làm cả hai.
- Khi làm thật, trước khi chốt hướng phải có một bước khảo sát trên internet và cho advisor phản biện. Không quyết theo cảm tính. Áp dụng cho cả việc làm lại Canvas lẫn quy trình trong bộ skill.

**Phạm vi editor** (bạn nhận bằng câu "ngoài cái trên ra")

- Lõi: chèn mọi loại phần tử, bấm chọn, kéo, đổi cỡ, sửa chữ ngay trên canvas, chọn nhiều, căn lề, tự căn hàng, undo mọi thứ.
- Khung làm việc: Pages, Frames, cây layer, panel thuộc tính, menu chuột phải, phím tắt, giao diện đồng bộ.
- Dùng lại: thư viện component, màu và kiểu chữ dùng chung.
- Hoàn thiện: comment, review, một chế độ trình bày gọn, lịch sử phiên bản, export, nối frame thành prototype.
- AI: đặt trên nền đã tốt.

**Bộ skill design** (yêu cầu thêm)

- Viết **bộ skill mới** trong kanban agent kit, có quy trình làm việc chuẩn. Không dựa vào hướng dẫn design cũ của board.
- Lý do: mọi bản AI design bằng canvas đều rất xấu, không có gu, không có style (AI slop), bạn đã bỏ không dùng.
- Phải tận dụng được design system, responsive, animation, chuyển động phức tạp, 3D. Canvas còn thiếu thì bổ sung.
- Phải dạy cách một designer làm việc: dựng design system, mẫu thiết kế, chia page. Cần nghiên cứu khi làm.
- Ý tưởng của bạn: gom hàng trăm đến hàng nghìn mẫu front-end trên mạng, sắp xếp khoa học, để AI có gu hơn.

**Cách nghiệm thu và cách chia**

- Hai story, làm lần lượt: **làm lại Canvas trước, bộ skill design sau**.
- Canvas đạt khi: bạn duyệt design; và từ frame trắng, không code, không AI, bạn tự dựng được một màn đăng nhập (chữ, ô nhập, nút, ảnh), kéo, đổi cỡ, undo được mọi bước.
- Story Canvas có ticket design riêng. Ticket đó phải giao **video demo design mới** để bạn review.
- Bộ skill đạt khi: 5 đề cố định, bạn chấm mà không biết bản nào mới, bản mới thắng ít nhất 4.
- Story bộ skill cũng phải giao **video demo** với ít nhất 5 bộ design canvas khác nhau, độ phức tạp khác nhau.
- Mẫu đẹp, xấu: Claude tự tìm khi nghiên cứu rồi bạn duyệt. Coi như AI làm qua lệnh `kb` của kit.
- Ticket: GitHub issues của repo này (công khai), chỉ tạo sau khi bạn duyệt bản chia việc.

## 2. Đề xuất của Claude, bạn chưa duyệt

**Kệ mẫu, chia ba tầng**

1. 12–20 phong cách chọn tay, rất khác nhau, hoàn chỉnh bằng HTML thật.
2. Pattern (menu, bảng, màn trống, biểu đồ...) có ảnh, tag, nguồn, giấy phép.
3. Công thức hiệu ứng: chuyển động, 3D.

AI tra trong kệ và chỉ mở 1–3 mẫu mỗi việc.

**Quy trình cho bộ skill** (đã đối chiếu với cách làm phổ biến, xem mục 4)

| Bước | Làm gì | Ra được gì |
|---|---|---|
| 1. Tìm hiểu | Sản phẩm, người dùng, việc họ cần làm | Đề bài |
| 2. Nghiên cứu và phản biện (bạn yêu cầu) | Khảo sát trên internet: sản phẩm cùng loại, mẫu, cách làm; advisor phản biện | Hướng đi được chốt, có lý do và nguồn |
| 3. Cấu trúc | Luồng người dùng, danh sách màn hình, chia page | Sơ đồ luồng |
| 4. Wireframe | Bố cục màu xám, chưa màu chưa font | Khung các màn |
| 5. Hướng thị giác | Moodboard và style tile (bảng mẫu màu, chữ, vài component), dựa trên kết quả nghiên cứu, làm song song với wireframe | Một phong cách được chọn |
| 6. Màn hình thật | Vẽ màn chính trước, design system lớn dần cùng các màn | Frame và design system |
| 7. Chuyển động, prototype | Animation, 3D, nối màn | Bản bấm thử được |
| 8. Kiểm thử | Một agent khác chấm qua ảnh, bạn dùng thử | Danh sách sửa |
| 9. Bàn giao | Spec, ticket | Dev làm theo được |

Quy trình lặp, không đi thẳng một chiều: kiểm thử xong có thể quay lại bước 2 đến bước 5.

**Chốt với người dùng:** sau nghiên cứu (chốt hướng), sau wireframe, sau chọn phong cách, sau màn chính đầu tiên.

**Đo kết quả:** 5 đề cố định, đặt bản cũ và mới cạnh nhau, bạn chấm.

## 3. Hiện trạng đã kiểm

| Điều | Cách kiểm |
|---|---|
| Xoá frame rồi Ctrl+Z không lấy lại được | Tái hiện trên app |
| Panel Design System đang mở, bấm Esc thì đóng cả editor | Tái hiện trên app |
| Chế độ Visual chỉ đổi chữ, màu, font, bố cục của phần tử đã có; không thêm, xoá, kéo | Đọc code |
| Lịch sử undo bị xoá sau nhiều thao tác thường | Đọc code |
| Frame chạy được script và thư viện CDN, nên làm được animation và 3D | Đọc code |
| Agent kit không nhắc tới hướng dẫn design của board | Tìm trong repo kit |
| Spec yêu cầu giao diện gọi là "frame", không gọi "board" | `docs/specs/canvas.md` |

Giấy phép cần nhớ khi gom mẫu (advisor đọc, cần đọc lại trước khi dùng): React Bits cấm đóng gói phát lại; GSAP cấm dùng trong công cụ dựng animation trực quan cạnh tranh Webflow.

## 4. Nguồn về quy trình

Phần lớn là blog của công ty làm công cụ hoặc agency, chỉ nên coi là ý kiến có kinh nghiệm. Cần nghiên cứu sâu hơn khi viết skill.

- <https://www.usertesting.com/resources/guides/product-design/process>
- <https://www.eleken.co/blog-posts/product-design-process>
- <https://phenomenonstudio.com/article-faq/what-is-the-product-design-process-from-idea-to-launch/>
- <https://www.oreilly.com/library/view/design-and-prototyping/9781449311391/ch04.html> (style tile)

## 5. Còn mở

- Dừng hỏi bạn trong bộ skill ở những chốt như mục 2, hay ít hơn?
- Bản chia việc, đã qua advisor, chờ bạn duyệt: [canvas-redesign-breakdown.md](canvas-redesign-breakdown.md).
