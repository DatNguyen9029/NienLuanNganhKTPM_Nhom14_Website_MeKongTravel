# Quản lý và nhập ảnh địa điểm

## API Admin

- `POST /api/admin/destinations/:id/images` thêm ảnh vào cuối thư viện.
- `PUT /api/admin/destinations/:id/images/:imageId` thay nội dung ảnh; giữ ID và thứ tự. Nếu ảnh đang làm ảnh chính, URL ảnh bìa cũng được cập nhật.
- `POST /api/admin/destinations/:id/images/:imageId/primary` đặt ảnh làm ảnh chính. Ảnh bìa cũ được giữ lại trong thư viện nếu chưa có bản ghi tương ứng.
- `PUT /api/admin/destinations/:id/images/order` nhận `{ "imageIds": ["..."] }`; danh sách phải chứa đúng toàn bộ ID ảnh API của địa điểm.
- `DELETE /api/admin/destinations/:id/images/:imageId` xóa ảnh thuộc địa điểm. Xóa ảnh chính sẽ chọn ảnh gallery còn lại đầu tiên theo thứ tự; nếu rỗng, ảnh chính thành `null`.

`imageId=cover` tại DELETE được dành cho ảnh bìa API chưa có dòng gallery tương ứng; ảnh tiếp theo theo thứ tự được chọn làm bìa. Ảnh bìa không có nút sắp xếp riêng vì luôn đứng đầu; ảnh bìa thay thế dùng endpoint upload bìa hiện có.

Các route được bảo vệ bởi `requireAuth` và `requireAdmin`. Ảnh gói trong Frontend không có ID API nên vẫn chỉ đọc cho tới khi được nhập. Ảnh vật lý chỉ bị xóa sau commit và khi không còn URL DB nào tham chiếu đến nó.

## Nhập catalog bundled (chưa chạy)

Script `backend/scripts/import-destination-catalog.js` đọc catalog Frontend, ghép đúng theo tên địa điểm **và** tỉnh/thành, kiểm tra 37 mục/116 ảnh, SHA-256, file thiếu, tên không khớp, checksum trùng, record đã nhập và xung đột file đích. ID ảnh được sinh ổn định từ mã địa điểm và URL nguồn; tên file đích chứa ID ổn định cùng tên nguồn. Nếu DB còn dòng gallery trỏ thẳng tới ảnh bundled, script đổi URL ngay trên dòng đó để giữ ID/thứ tự.

Quy tắc giữ dữ liệu API: giữ ảnh bìa API hiện tại; nếu không có ảnh bìa nhưng đã có gallery API, giữ ảnh đầu gallery làm ảnh chính hiệu lực và nối catalog theo thứ tự gốc sau gallery hiện có. Chỉ lấy ảnh catalog đầu tiên làm ảnh chính khi địa điểm chưa có ảnh API hiệu lực; cover đang trỏ tới ảnh catalog sẽ được đổi sang URL đã nhập. Nếu checksum catalog trùng với file API cục bộ có thể đọc, ảnh catalog đó được ghi nhận là đã quản lý và không tạo dòng trùng. URL ngoài hoặc file API cục bộ không đọc được được báo cáo và chặn `--apply` để người phụ trách rà soát trước.

Khi DB rỗng về gallery/cover và toàn bộ map hợp lệ, dự kiến 37 điểm, 116 dòng ảnh và 37 ảnh chính từ ảnh đầu mỗi mục. Với dữ liệu API hiện có, số dòng mới có thể thấp hơn 116 do ảnh trùng được bỏ qua hoặc dòng bundled cũ được chuyển URL tại chỗ; báo cáo dry-run mới xác định được con số thực tế.

Chạy từ thư mục `backend`:

```powershell
node scripts/import-destination-catalog.js
```

Đây là chế độ dry-run mặc định. Dry-run chỉ đọc DB/catalog/file và in báo cáo; nó không ghi file hoặc DB. **Chỉ dùng `--apply` trên DB local riêng sau khi sao lưu và rà soát báo cáo.** Apply từ chối file thiếu, ánh xạ mơ hồ, checksum trùng, file API không đọc được, URL API ngoài chưa được rà soát, xung đột tên hoặc URL quá 500 ký tự. HTTP localhost chỉ được dùng với `NODE_ENV=development`, schema và MySQL server/socket xác nhận thuộc máy hiện tại, cùng cờ `--apply`; môi trường khác cần HTTPS không phải localhost. Trước khi ghi, script khóa và so sánh snapshot điểm đến/gallery với preflight để hủy an toàn nếu dữ liệu vừa đổi.

## Lưu trữ và triển khai

`DESTINATION_IMAGE_DIR` trỏ tới thư mục persistent cấu hình riêng. Khi chạy độc lập (Option A), mỗi thành viên dùng đường dẫn local ngoài repository của mình và DB riêng. Trong môi trường có nhiều Backend phục vụ chung một DB, mọi instance cần cùng volume/thư mục ảnh. `PUBLIC_BASE_URL` local HTTP chỉ dùng được theo guard development nêu trên; môi trường chia sẻ/production phải dùng origin HTTPS truy cập được từ trình duyệt.

Các URL localhost đã lưu và các file trong thư mục worktree cũ không tự đổi/chia sẻ khi đổi cấu hình. Cần kế hoạch riêng để đổi URL và chuyển file; chưa thực hiện bất kỳ cập nhật DB hay sao chép file nào. Tệp bundled gốc vẫn giữ nguyên trong Frontend. Sau khi catalog được nhập có phê duyệt, resolver dùng URL API trước và fallback bundled khi API chưa có ảnh.

Triển khai nhiều Backend cùng phục vụ một DB (khác với Option A):

1. Nhóm chọn một thư mục/volume persistent đã được phê duyệt; chưa chọn sẵn NAS, cloud hay dịch vụ trả phí.
2. Mount cùng volume vào mọi Backend và đặt cùng `DESTINATION_IMAGE_DIR`; giữ route public `/uploads/destination-images`.
3. Đặt `PUBLIC_BASE_URL` thành origin HTTPS ổn định qua reverse proxy, bảo đảm trình duyệt truy cập được đường dẫn uploads.
4. Lập inventory URL/file cũ. Sao chép file upload cũ vào volume mới và đối chiếu checksum trước khi đổi URL DB. Trong giai đoạn chuyển tiếp, tiếp tục phục vụ nguồn cũ cho đến khi URL mới được xác minh.
5. Sau khi cập nhật URL theo phê duyệt, kiểm tra toàn bộ ảnh từ mọi Backend instance và public site; chỉ sau đó mới ngừng phục vụ các thư mục worktree cũ.

Các bước 4–5 cần phê duyệt riêng và chưa được chạy. URL `localhost:3001` không thể truy cập ổn định từ máy thành viên khác; đổi `PUBLIC_BASE_URL` chỉ ảnh hưởng URL tạo mới, không tự sửa URL DB cũ hay chuyển file.

## Thiết lập độc lập trên từng máy (Option A)

Mỗi thành viên dùng **MySQL và thư mục ảnh riêng trên máy mình**. Git chỉ đồng bộ mã nguồn/catalog; Git pull không đồng bộ bản ghi MySQL hay ảnh Admin đã upload. Không dùng DB production, DB dùng chung, thư mục trong worktree của người khác, hoặc `PUBLIC_BASE_URL` trỏ sang máy thành viên khác.

### 1. Cấu hình máy cá nhân

Trong `backend`, sao chép `.env.example` thành `.env` nếu chưa có; lệnh này không ghi đè `.env` có sẵn. Giữ file `.env` riêng tư và không commit:

```powershell
Set-Location D:\DuAnNhom14\Nhom14-admin-gallery\backend
if (-not (Test-Path .env)) { Copy-Item .env.example .env }
```

Điền kết nối tới MySQL đang chạy trên chính máy (`DB_HOST=localhost` hoặc địa chỉ loopback, cổng/user phù hợp) và một schema riêng, ví dụ `DB_NAME=dulich_<ten_cua_ban>_local`. Tạo một thư mục ảnh bền vững riêng bên ngoài repository, ví dụ `C:/Users/<ten_windows>/AppData/Local/MekongTravel/destination-images`, rồi đặt đường dẫn tuyệt đối đó vào `DESTINATION_IMAGE_DIR` trong `.env`. Đặt `PUBLIC_BASE_URL=http://localhost:3001` nếu Backend của bạn chạy cổng 3001; đổi cổng cho khớp Backend thực tế. Không ghi mật khẩu vào lệnh PowerShell, tài liệu hoặc Git.

Có thể tạo và lấy đường dẫn riêng của máy bằng PowerShell; sao chép đường dẫn được in ra vào `.env`:

```powershell
$destinationImageDir = Join-Path $env:LOCALAPPDATA 'MekongTravel\destination-images'
New-Item -ItemType Directory -Force -Path $destinationImageDir | Out-Null
$destinationImageDir
```

Khởi tạo schema và dữ liệu mẫu **chỉ sau khi xác nhận `.env` trỏ tới schema local riêng**. Các lệnh này ghi vào DB:

```powershell
Set-Location D:\DuAnNhom14\Nhom14-admin-gallery\backend
$env:NODE_ENV = 'development'
npm run db:init
npm run db:seed
```

`db:init` tạo/cập nhật schema; `db:seed` nạp 37 địa điểm mẫu cùng dữ liệu danh mục cần thiết. Không chạy `db:seed` trên DB đã có dữ liệu người dùng/quản trị cần giữ nguyên.

### 2. Xác minh và dry-run

Mở PowerShell mới trong `backend`. Lệnh dưới đây chỉ in tên schema hiện kết nối, không in cấu hình nhạy cảm:

```powershell
Set-Location D:\DuAnNhom14\Nhom14-admin-gallery\backend
$env:NODE_ENV = 'development'
node -e "require('dotenv').config(); const db=require('./config/db'); (async()=>{const c=await db.getConnection(); try {const [[x]]=await c.execute('SELECT DATABASE() AS databaseName'); console.log(x.databaseName)} finally {c.release(); await db.end()}})().catch(()=>{console.error('DB identity check failed'); process.exitCode=1})"
```

Chỉ tiếp tục nếu tên schema đúng là schema local riêng. Chạy dry-run mặc định (không có `--apply`) và rà soát toàn bộ báo cáo: `database` phải đúng, `localDatabase` phải `true`, có 37 địa điểm/116 ảnh, không thiếu file, không có ánh xạ mơ hồ, checksum trùng hoặc xung đột file/ID. Dry-run không tạo thư mục và không ghi DB/tệp.

```powershell
node .\scripts\import-destination-catalog.js
```

### 3. Sao lưu, apply và xác minh

Trước khi apply, tạo backup DB và sao lưu riêng thư mục `DESTINATION_IMAGE_DIR`. Đặt các biến DB không bí mật trong cửa sổ PowerShell theo cùng giá trị trong `.env` (không đặt `DB_PASSWORD`). `mysqldump --password` sẽ hỏi mật khẩu tương tác; không truyền mật khẩu trong tham số lệnh:

```powershell
$env:DB_HOST = 'localhost'
$env:DB_PORT = '3307'
$env:DB_USER = 'root'
$env:DB_NAME = 'dulich_<ten_cua_ban>_local'
$destinationImageDir = 'C:/Users/<ten_windows>/AppData/Local/MekongTravel/destination-images'
$backupDir = Join-Path $env:LOCALAPPDATA ('MekongTravel\backups\destination-gallery-' + (Get-Date -Format 'yyyyMMdd-HHmmss'))
New-Item -ItemType Directory -Force -Path $backupDir | Out-Null
$backupFile = Join-Path $backupDir 'destination-gallery-before-import.sql'
mysqldump --single-transaction --host="$env:DB_HOST" --port="$env:DB_PORT" --user="$env:DB_USER" --password --databases "$env:DB_NAME" --result-file="$backupFile"
$storageBackup = Join-Path $backupDir 'destination-images-before-import'
if (Test-Path -LiteralPath $destinationImageDir) { Copy-Item -LiteralPath $destinationImageDir -Destination $storageBackup -Recurse }
```

Chỉ sau khi đã xác nhận lại schema local, backup, thư mục ảnh cá nhân và báo cáo dry-run sạch mới chạy apply. HTTP localhost chỉ được chấp nhận khi đồng thời `NODE_ENV=development`, schema/host/socket MySQL xác nhận thuộc máy hiện tại và lệnh có `--apply`. Mọi môi trường khác cần HTTPS không phải localhost.

```powershell
$env:NODE_ENV = 'development'
node .\scripts\import-destination-catalog.js --apply
```

Sau đó xác minh số địa điểm, dòng gallery và URL ảnh bìa trong DB; lệnh chỉ in số liệu, không in cấu hình kết nối:

```powershell
node -e "require('dotenv').config(); const db=require('./config/db'); (async()=>{const c=await db.getConnection(); try {const [[x]]=await c.execute('SELECT DATABASE() AS databaseName,(SELECT COUNT(*) FROM DIA_DIEM) AS destinations,(SELECT COUNT(*) FROM DIA_DIEM_HINH_ANH) AS galleryImages,(SELECT COUNT(*) FROM DIA_DIEM WHERE DD_HINH_ANH_URL IS NOT NULL AND DD_HINH_ANH_URL<>\'\') AS primaryImages'); console.log(JSON.stringify(x))} finally {c.release(); await db.end()}})().catch(()=>{console.error('Post-import verification failed'); process.exitCode=1})"
```

Mở Admin để kiểm tra nhãn ảnh API-managed cùng thao tác thay/xóa/chọn ảnh chính/sắp xếp; kiểm tra URL ảnh qua Backend local và public gallery. Với DB local mới, dự kiến có 37 địa điểm, 116 dòng ảnh và 37 ảnh bìa. Nếu rollback sau khi apply thành công, khôi phục DB backup **và** snapshot thư mục ảnh tương ứng như một cặp; không xóa thủ công tệp không thuộc lần nhập.

Script xác nhận schema kết nối khớp `DB_NAME`; với HTTP localhost còn xác nhận MySQL kết nối qua loopback và `@@hostname` trùng hostname máy hiện tại. Điều này chủ ý từ chối alias/tunnel/Docker hostname không chứng minh được là MySQL local; dùng HTTPS hoặc cấu hình MySQL local trực tiếp nếu xác minh thất bại. Không dùng lệnh apply trên production hay DB dùng chung.
