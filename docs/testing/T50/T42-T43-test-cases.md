# T50 – Test case chuẩn bị T42–T43: địa điểm và loại địa điểm

## Trạng thái và giới hạn

- Frontend T42–T43 chưa có trong baseline `17e248d`; `/admin/destinations` vẫn là placeholder.
- Tên/số UC, route UI chi tiết, label, modal và acceptance criteria phải đối chiếu với Duy.
- Backend đã xác minh:
  - Public/optional Admin: `GET /api/destinations`, `GET /api/destinations/:id`.
  - Public: `GET /api/destination-types`, `GET /api/destination-types/:id`.
  - Admin: `POST/PATCH/DELETE /api/admin/destinations`.
  - Admin: `POST/PATCH/DELETE /api/admin/destination-types`.
- Xóa địa điểm là ẩn (`NGUNG_SU_DUNG`), không xóa vật lý.
- Tất cả case dưới đây: **Blocked – Chưa tích hợp Frontend**.

## T50-42-01 – Phân quyền trang quản lý địa điểm

- **Task/UC:** T42 / UC cần đối chiếu với Duy.
- **Priority:** P0.
- **Mục tiêu:** Xác nhận chỉ ADMIN dùng được UI mutation địa điểm.
- **Điều kiện tiên quyết:** Frontend T42 đã tích hợp; có Guest, USER test và ADMIN test.
- **Dữ liệu kiểm thử:** Ba role/context.
- **Các bước dự kiến:**
  1. Guest mở route quản lý địa điểm đã được Duy xác nhận.
  2. USER mở cùng route.
  3. ADMIN mở route.
  4. Với USER, thử gọi `POST /api/admin/destinations` trong Backend integration bằng body tối thiểu.
  5. Với ADMIN, xác nhận trang tải các lookup cần thiết.
- **Kết quả mong đợi:** Guest/USER không thấy chức năng Admin; API trả 401/403; ADMIN truy cập được.
- **Loại kiểm thử:** Manual Browser E2E; Backend integration.
- **Bằng chứng:** URL/ảnh từng role; response 401/403.
- **Trạng thái:** Blocked – Chưa tích hợp Frontend.
- **Ghi chú/Defect:** Cần Duy xác nhận route và UC.

## T50-42-02 – Danh sách địa điểm

- **Task/UC:** T42 / UC cần đối chiếu với Duy.
- **Priority:** P0.
- **Mục tiêu:** Xác nhận UI hiển thị danh sách thật và trạng thái của địa điểm.
- **Điều kiện tiên quyết:** Frontend tích hợp; database test có tỉnh, loại và địa điểm fixture.
- **Dữ liệu kiểm thử:** Ít nhất một `HOAT_DONG` và một `NGUNG_SU_DUNG` thuộc RUN_ID.
- **Các bước dự kiến:**
  1. ADMIN mở trang danh sách.
  2. Chờ loading kết thúc.
  3. Đối chiếu các cột/field UI với contract Duy cung cấp và response `GET /api/destinations` bằng Admin token.
  4. Kiểm tra empty/loading/error/retry.
  5. Kiểm tra không có dữ liệu nội bộ ngoài contract.
- **Kết quả mong đợi:** Dữ liệu thật, trạng thái rõ, không hardcode; UI có state đầy đủ.
- **Loại kiểm thử:** Manual Browser E2E; Browser E2E tự động dự kiến.
- **Bằng chứng:** Ảnh danh sách; response đã redaction.
- **Trạng thái:** Blocked – Chưa tích hợp Frontend.
- **Ghi chú/Defect:** Cần Duy xác nhận cột và endpoint dùng cho list Admin.

## T50-42-03 – Tìm kiếm, lọc và phân trang địa điểm

- **Task/UC:** T42 / UC cần đối chiếu với Duy.
- **Priority:** P1.
- **Mục tiêu:** Xác nhận query Backend `keyword`, `provinceId`, `typeId`, `status`, `page`, `pageSize` được UI dùng đúng.
- **Điều kiện tiên quyết:** Frontend tích hợp; fixture đủ biến thể và tối thiểu hai trang nếu test pagination.
- **Dữ liệu kiểm thử:** Keyword RUN_ID; tỉnh/loại test; hai trạng thái; pageSize ≤100.
- **Các bước dự kiến:**
  1. Tìm theo keyword.
  2. Lọc theo tỉnh và loại.
  3. Lọc theo từng trạng thái bằng ADMIN.
  4. Kết hợp nhiều bộ lọc và kiểm tra về trang 1.
  5. Chuyển trang/page size và kiểm tra query/totalItems/totalPages.
- **Kết quả mong đợi:** Kết quả server-side đúng; page/pageSize hợp lệ; Guest/USER không được yêu cầu `NGUNG_SU_DUNG`.
- **Loại kiểm thử:** Manual Browser E2E; Backend integration.
- **Bằng chứng:** Query/response; ảnh từng filter.
- **Trạng thái:** Blocked – Chưa tích hợp Frontend.
- **Ghi chú/Defect:** Contract Backend đã xác minh; hành vi debounce/UI cần Duy xác nhận.

## T50-42-04 – Tạo địa điểm hợp lệ

- **Task/UC:** T42 / UC cần đối chiếu với Duy.
- **Priority:** P0.
- **Mục tiêu:** Xác nhận ADMIN tạo địa điểm với tham chiếu hợp lệ.
- **Điều kiện tiên quyết:** Frontend tích hợp; có tỉnh `HOAT_DONG`, loại test và database test an toàn.
- **Dữ liệu kiểm thử:** Tên RUN_ID; địa chỉ 5–254; mô tả 10–5000; loại/tỉnh hợp lệ; field tùy chọn hợp lệ.
- **Các bước dự kiến:**
  1. Mở form tạo theo UI Duy cung cấp.
  2. Chọn tỉnh/loại fixture và nhập field bắt buộc.
  3. Nhập giờ, chi phí, thời gian, URL ảnh nếu UI hỗ trợ đúng contract.
  4. Kiểm tra modal/confirm nếu acceptance criteria yêu cầu.
  5. `[WRITE-DB]` Submit một lần.
  6. Ghi DD_MA vào manifest và đối chiếu list/DB.
- **Kết quả mong đợi:** HTTP 201; địa điểm mặc định `HOAT_DONG`; dữ liệu/lookup đúng; không submit trùng.
- **Loại kiểm thử:** Manual Browser E2E; Backend integration.
- **Bằng chứng:** Form trước submit; response; list; SELECT theo DD_MA.
- **Trạng thái:** Blocked – Chưa tích hợp Frontend.
- **Ghi chú/Defect:** Không chạy khi bảng `TINH_THANH` chưa có fixture.

## T50-42-05 – Validation và tham chiếu địa điểm

- **Task/UC:** T42 / UC cần đối chiếu với Duy.
- **Priority:** P1.
- **Mục tiêu:** Xác nhận validation UI/Backend và ánh xạ lỗi field.
- **Điều kiện tiên quyết:** Frontend tích hợp; lookup fixture sẵn sàng.
- **Dữ liệu kiểm thử:** Tên/địa chỉ/mô tả quá ngắn; giờ sai HH:mm; URL sai; chi phí âm; loại/tỉnh không tồn tại.
- **Các bước dự kiến:**
  1. Submit form thiếu field bắt buộc.
  2. Kiểm tra từng biên và định dạng theo validator Backend.
  3. Bypass Frontend với `loaiMa` không tồn tại.
  4. Bypass với tỉnh không tồn tại/ngừng sử dụng.
  5. Kiểm tra DB không có địa điểm RUN_ID lỗi.
- **Kết quả mong đợi:** UI/Backend từ chối; 400 `VALIDATION_ERROR`; lỗi đúng field; không dữ liệu một phần.
- **Loại kiểm thử:** Manual Browser E2E; Backend integration.
- **Bằng chứng:** Ảnh lỗi; response details; SELECT bằng 0.
- **Trạng thái:** Blocked – Chưa tích hợp Frontend.
- **Ghi chú/Defect:** Cần đối chiếu field UI với Duy.

## T50-42-06 – Trùng tên địa điểm trong cùng tỉnh

- **Task/UC:** T42 / UC cần đối chiếu với Duy.
- **Priority:** P1.
- **Mục tiêu:** Xác nhận unique rule không phân biệt hoa thường trong cùng tỉnh.
- **Điều kiện tiên quyết:** Có địa điểm test A; Frontend tích hợp.
- **Dữ liệu kiểm thử:** Tên A và biến thể uppercase/lowercase; cùng tỉnh; có thể khác loại.
- **Các bước dự kiến:**
  1. Mở form tạo địa điểm thứ hai.
  2. Nhập tên A với kiểu chữ khác nhưng cùng tỉnh.
  3. `[WRITE-DB]` Submit.
  4. Kiểm tra thông báo 409 và không tạo bản ghi thứ hai.
  5. Nếu acceptance criteria cho phép, kiểm tra cùng tên ở tỉnh khác như một biến thể riêng.
- **Kết quả mong đợi:** Cùng tỉnh trả 409 `DESTINATION_EXISTS`; DB chỉ có bản ghi gốc.
- **Loại kiểm thử:** Manual Browser E2E; Backend integration.
- **Bằng chứng:** Ảnh lỗi; response; COUNT theo tên/tỉnh.
- **Trạng thái:** Blocked – Chưa tích hợp Frontend.
- **Ghi chú/Defect:** Hành vi cùng tên khác tỉnh cần xác nhận với Duy/Đạt.

## T50-42-07 – Cập nhật địa điểm

- **Task/UC:** T42 / UC cần đối chiếu với Duy.
- **Priority:** P0.
- **Mục tiêu:** Xác nhận PATCH một phần và hiển thị dữ liệu mới.
- **Điều kiện tiên quyết:** Có địa điểm test; Frontend tích hợp.
- **Dữ liệu kiểm thử:** Mô tả mới; URL ảnh hợp lệ; các field tùy chọn cần xóa bằng contract đã xác nhận.
- **Các bước dự kiến:**
  1. Mở form chỉnh sửa địa điểm RUN_ID.
  2. Đối chiếu dữ liệu hiện tại.
  3. Chỉ sửa mô tả/URL ảnh.
  4. `[WRITE-DB]` Submit một lần.
  5. Kiểm tra PATCH chỉ gửi field thay đổi theo implementation của Duy.
  6. Reload list/detail và SELECT DB.
- **Kết quả mong đợi:** Chỉ field mong muốn đổi; lookup/field khác giữ nguyên; lỗi 404 được xử lý nếu bản ghi đã mất.
- **Loại kiểm thử:** Manual Browser E2E; Backend integration.
- **Bằng chứng:** Request body; UI trước/sau; SELECT.
- **Trạng thái:** Blocked – Chưa tích hợp Frontend.
- **Ghi chú/Defect:** Cần Duy xác nhận form edit và semantics field rỗng.

## T50-42-08 – Ẩn địa điểm, không xóa vật lý

- **Task/UC:** T42 / UC cần đối chiếu với Duy.
- **Priority:** P0.
- **Mục tiêu:** Xác nhận DELETE Admin chỉ chuyển `NGUNG_SU_DUNG`.
- **Điều kiện tiên quyết:** Địa điểm test đang `HOAT_DONG`; Frontend tích hợp.
- **Dữ liệu kiểm thử:** DD_MA thuộc RUN_ID.
- **Các bước dự kiến:**
  1. Chọn đúng địa điểm test và mở thao tác ẩn/xóa theo UI Duy.
  2. Kiểm tra hộp xác nhận nêu rõ tác động.
  3. `[WRITE-DB]` Xác nhận một lần.
  4. Kiểm tra response và status UI.
  5. SELECT theo DD_MA, xác nhận bản ghi còn và `NGUNG_SU_DUNG`.
- **Kết quả mong đợi:** Không xóa vật lý; trạng thái đổi; UI cập nhật/lọc phù hợp; không thao tác nhầm bản ghi.
- **Loại kiểm thử:** Manual Browser E2E; Backend integration.
- **Bằng chứng:** Modal; response; SELECT trước/sau.
- **Trạng thái:** Blocked – Chưa tích hợp Frontend.
- **Ghi chú/Defect:** Label “Xóa” hay “Ẩn” cần Duy xác nhận; expected Backend là soft delete.

## T50-42-09 – Quyền xem địa điểm ẩn

- **Task/UC:** T42 / UC cần đối chiếu với Duy.
- **Priority:** P1.
- **Mục tiêu:** Xác nhận public chỉ thấy địa điểm hoạt động, Admin thấy được địa điểm ẩn.
- **Điều kiện tiên quyết:** Case 42-08 đã tạo địa điểm ẩn; có Guest/USER/ADMIN.
- **Dữ liệu kiểm thử:** DD_MA `NGUNG_SU_DUNG`.
- **Các bước dự kiến:**
  1. Guest gọi/mở list và detail địa điểm ẩn.
  2. USER lặp lại.
  3. ADMIN lọc `NGUNG_SU_DUNG` và mở detail.
  4. Đối chiếu response và UI public/admin.
- **Kết quả mong đợi:** Guest/USER không thấy và detail trả 404; Admin list/detail được; không lộ địa điểm ẩn ra public.
- **Loại kiểm thử:** Manual Browser E2E; Backend integration.
- **Bằng chứng:** Response/ảnh theo role.
- **Trạng thái:** Blocked – Chưa tích hợp Frontend.
- **Ghi chú/Defect:** Public `/destinations` hiện cũng là placeholder trong baseline; cần phối hợp phạm vi với Duy.

## T50-43-01 – Danh sách và chi tiết loại địa điểm

- **Task/UC:** T43 / UC cần đối chiếu với Duy.
- **Priority:** P1.
- **Mục tiêu:** Xác nhận UI tải loại từ API thật và hiển thị field đã thống nhất.
- **Điều kiện tiên quyết:** Frontend T43 tích hợp; có loại test.
- **Dữ liệu kiểm thử:** LDD_MA, tên, mô tả, `SO_DIA_DIEM` nếu UI sử dụng.
- **Các bước dự kiến:**
  1. Mở khu vực quản lý loại theo route/tab Duy xác nhận.
  2. Chờ loading và tìm loại RUN_ID.
  3. Đối chiếu response `GET /api/destination-types`.
  4. Mở chi tiết nếu UI có theo acceptance criteria.
  5. Kiểm tra empty/error/retry.
- **Kết quả mong đợi:** Dữ liệu thật, không hardcode; count/field đúng contract; UI state đầy đủ.
- **Loại kiểm thử:** Manual Browser E2E; Browser E2E tự động dự kiến.
- **Bằng chứng:** Ảnh; response an toàn.
- **Trạng thái:** Blocked – Chưa tích hợp Frontend.
- **Ghi chú/Defect:** Route/UX chưa có căn cứ, cần Duy xác nhận.

## T50-43-02 – Tạo và cập nhật loại địa điểm

- **Task/UC:** T43 / UC cần đối chiếu với Duy.
- **Priority:** P0.
- **Mục tiêu:** Xác nhận ADMIN tạo và sửa loại hợp lệ.
- **Điều kiện tiên quyết:** Frontend tích hợp; database test an toàn.
- **Dữ liệu kiểm thử:** Tên 2–100 ký tự có RUN_ID; mô tả ≤254 hoặc rỗng.
- **Các bước dự kiến:**
  1. Mở form tạo loại.
  2. Nhập tên/mô tả hợp lệ.
  3. `[WRITE-DB]` Submit và ghi LDD_MA vào manifest.
  4. Tìm loại trong list.
  5. Mở edit, đổi mô tả hoặc tên sang giá trị RUN_ID mới.
  6. `[WRITE-DB]` Submit PATCH và đối chiếu UI/DB.
- **Kết quả mong đợi:** POST 201, PATCH 200; field đúng; không submit trùng; chuỗi rỗng mô tả theo semantics Backend.
- **Loại kiểm thử:** Manual Browser E2E; Backend integration.
- **Bằng chứng:** Form; request/response; SELECT theo LDD_MA.
- **Trạng thái:** Blocked – Chưa tích hợp Frontend.
- **Ghi chú/Defect:** Cần Duy xác nhận UI validation và vị trí quản lý loại.

## T50-43-03 – Từ chối loại trùng tên

- **Task/UC:** T43 / UC cần đối chiếu với Duy.
- **Priority:** P1.
- **Mục tiêu:** Xác nhận unique rule và thông báo 409.
- **Điều kiện tiên quyết:** Đã có loại test A.
- **Dữ liệu kiểm thử:** Tên A và biến thể tương đương theo collation DB.
- **Các bước dự kiến:**
  1. Mở form tạo loại mới.
  2. Nhập tên trùng loại A.
  3. `[WRITE-DB]` Submit.
  4. Kiểm tra response/message và list.
  5. COUNT loại theo tên sau thao tác.
- **Kết quả mong đợi:** 409 `DESTINATION_TYPE_EXISTS`; không tạo bản ghi trùng; form giữ dữ liệu để sửa.
- **Loại kiểm thử:** Manual Browser E2E; Backend integration.
- **Bằng chứng:** Ảnh lỗi; response; COUNT.
- **Trạng thái:** Blocked – Chưa tích hợp Frontend.
- **Ghi chú/Defect:** N/A.

## T50-43-04 – Xóa loại trống và chặn loại đang được dùng

- **Task/UC:** T43 / UC cần đối chiếu với Duy.
- **Priority:** P0.
- **Mục tiêu:** Xác nhận transaction/FK bảo vệ loại đang được địa điểm tham chiếu.
- **Điều kiện tiên quyết:** Có một loại test trống và một loại test đang gắn với địa điểm RUN_ID.
- **Dữ liệu kiểm thử:** Hai LDD_MA trong manifest.
- **Các bước dự kiến:**
  1. Chọn loại đang dùng và mở thao tác xóa.
  2. `[WRITE-DB]` Xác nhận; kiểm tra 409 `DESTINATION_TYPE_IN_USE` và số địa điểm trong message nếu có.
  3. Xác nhận loại và địa điểm vẫn tồn tại.
  4. Chọn loại trống, kiểm tra modal đúng ID/tên.
  5. `[WRITE-DB]` Xác nhận xóa.
  6. Kiểm tra list/detail và SELECT DB.
- **Kết quả mong đợi:** Loại đang dùng không bị xóa; loại trống xóa thành công; không dữ liệu một phần.
- **Loại kiểm thử:** Manual Browser E2E; Backend integration.
- **Bằng chứng:** Hai modal/response; SELECT trước/sau.
- **Trạng thái:** Blocked – Chưa tích hợp Frontend.
- **Ghi chú/Defect:** Cleanup cần xóa địa điểm test trước loại đang dùng.
