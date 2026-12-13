# Vận hành MFA Admin · EVA Fashion

MFA Admin chỉ hoạt động khi backend mới có đủ 5 bảng migration 012 và khóa của môi trường. Bản mới mặc định `ADMIN_MFA_MODE=blocked`. Chế độ này giữ xác thực Customer và từ chối phiên Admin, gồm JWT cũ. Giữ nguyên tiến trình đang phục vụ cho đến khi có lịch chuyển phiên được duyệt.

## Sao lưu và migration MySQL local

Thực hiện trong lịch bảo trì được duyệt. Các ví dụ dưới đây dùng schema local `fashion_shop`, cổng 3306 và login path đã xác minh. Dùng principal sao lưu hoặc migration tương ứng. `mysql_config_editor` yêu cầu nhập mật khẩu trực tiếp.

```powershell
mysql_config_editor set --login-path=eva-local --host=127.0.0.1 --port=3306 --user=EVA_MIGRATION_USER --password
mysql --login-path=eva-local --protocol=TCP --database=fashion_shop --execute="SELECT DATABASE(), @@port, @@hostname, @@server_uuid; SHOW CREATE TABLE tai_khoan;"
```

Đối chiếu tên DB, máy, UUID và cổng với môi trường dự kiến. Kiểm tra `tai_khoan.ma_tk` là `BIGINT UNSIGNED`, bảng InnoDB, MySQL thực thi CHECK và tên 5 bảng MFA chưa xung đột. Chọn thư mục ngoài repo được hạn chế quyền đọc. Ví dụ dưới đây dùng một tên backup mới mỗi lần chạy.

```powershell
$evaBackupDir = 'D:/eva-secure-backups'
$evaDumpPath = Join-Path $evaBackupDir ("fashion_shop-before-012-" + (Get-Date -Format yyyyMMdd-HHmmss) + ".sql")
mysqldump --login-path=eva-local --protocol=TCP --single-transaction --quick --triggers --no-tablespaces --result-file="$evaDumpPath" --databases fashion_shop
if ($LASTEXITCODE -ne 0) { throw 'Backup MySQL failed' }
Get-Item -LiteralPath $evaDumpPath | Select-Object Name, Length
Get-FileHash -LiteralPath $evaDumpPath -Algorithm SHA256
```

Diễn tập restore của bản backup vào MySQL cô lập. Dùng host và cổng khác, tài khoản riêng, thư mục dữ liệu riêng và xác minh UUID. Trước khi áp SQL thật, chạy migration 012 trên bản sao MySQL phù hợp để kiểm tra DDL và quyền DML của app.

```powershell
$evaMigration = 'D:/fashion_ai_test/server/migrations/012_create_admin_mfa.sql'
Get-Content -Raw -LiteralPath $evaMigration |
  mysql --login-path=eva-local --protocol=TCP --database=fashion_shop
if ($LASTEXITCODE -ne 0) { throw 'Migration 012 failed. Inspect partial DDL before retrying.' }
mysql --login-path=eva-local --protocol=TCP --database=fashion_shop --execute="SELECT TABLE_NAME, ENGINE FROM information_schema.TABLES WHERE TABLE_SCHEMA=DATABASE() AND TABLE_NAME LIKE 'admin_mfa_%';"
```

Kết quả dự kiến có `admin_mfa_state`, `admin_mfa_challenges`, `admin_mfa_recovery_codes`, `admin_mfa_otp_uses` và `admin_mfa_audit`, tất cả InnoDB. Các lệnh CREATE TABLE là DDL và có thể đã commit từng bảng nếu chạy dở. Xác minh danh sách thực tế trước khi sửa hoặc chạy tiếp. Giữ bảng `tai_khoan` và dữ liệu hiện có nguyên vẹn.

## Khóa và cấu hình

Tạo ba khóa ngẫu nhiên độc lập 32 byte. PowerShell dưới đây nạp chúng vào tiến trình hiện tại mà không in giá trị. Lưu lâu dài bằng kho bí mật hoặc file cấu hình chỉ tài khoản service đọc được. Khóa phải ổn định qua restart, đồng nhất giữa các replica của cùng môi trường và khác giữa các môi trường. Giữ bản sao an toàn có thể truy cập độc lập với thiết bị Admin.

```powershell
function New-EvaMfaKey {
  $evaKeyBytes = New-Object byte[] 32
  $evaKeyRng = [System.Security.Cryptography.RandomNumberGenerator]::Create()
  try { $evaKeyRng.GetBytes($evaKeyBytes) } finally { $evaKeyRng.Dispose() }
  [Convert]::ToBase64String($evaKeyBytes).TrimEnd('=').Replace('+','-').Replace('/','_')
}
$env:ADMIN_MFA_ENCRYPTION_KEYS = @{ local_k1 = (New-EvaMfaKey) } | ConvertTo-Json -Compress
$env:ADMIN_MFA_ACTIVE_KEY_ID = 'local_k1'
$env:ADMIN_MFA_JWT_SECRET = New-EvaMfaKey
$env:ADMIN_MFA_MAC_KEY = New-EvaMfaKey
$env:ADMIN_MFA_ENV_ID = 'eva-local'
```

Khi chuyển phiên đã được duyệt, đặt các biến tương ứng của `server/.env.example`, bao gồm `ADMIN_MFA_MODE=enforced`, trong backend mới có ingress riêng. Dùng DB_HOST, DB_PORT, DB_USER, DB_PASSWORD và DB_NAME đã xác minh. Không đưa khóa vào `VITE_*`. Nếu có reverse proxy, chỉnh `AUTH_TRUSTED_PROXIES` theo IP/CIDR do hạ tầng kiểm soát, xác nhận proxy thay header forwarded và khóa đường vào trực tiếp. Các ngưỡng mặc định là 30 lượt/phút/IP cho xác minh hoặc recovery, 12 lượt/phút/IP cho thiết lập và quản lý, 5 lỗi mỗi challenge và 10 lỗi mỗi tài khoản trong 10 phút trên toàn cụm.

## Cấp mã thiết lập và reset

Một người vận hành đã xác minh thực hiện qua terminal tương tác dưới tài khoản hệ điều hành được phê duyệt, sử dụng credential DB của operator được bảo vệ và ticket ghi nhận danh tính ngoài ứng dụng. Đặt `ADMIN_MFA_OPERATOR_OS_USER` từ cấu hình của máy vận hành, đối chiếu đúng tài khoản OS. Giá trị biến này là chốt xác nhận trong CLI, còn OS ACL, quyền DB và kiểm soát kho bí mật là lớp bảo vệ truy cập thực tế. Bản ghi audit lưu tham chiếu operator và ticket.

Từ thư mục `D:/fashion_ai_test/server`, trong shell chứa cấu hình bí mật đúng môi trường, chạy lệnh sau với ID tài khoản thật đã xác minh và ticket thật của đợt vận hành.

```powershell
node scripts/admin-mfa-operator.mjs bootstrap --account 42 --environment eva-local --database fashion_shop --ticket MFA-LOCAL-001
```

CLI ghi mã thiết lập dùng một lần ra terminal trực tiếp. Mã hết hạn sau 15 phút. Chuyển mã qua cuộc gặp đã xác minh hoặc kho bí mật dùng một lần. Tại Login, Admin nhập mật khẩu rồi mã thiết lập, quét QR hoặc nhập khóa thủ công, xác nhận OTP và lưu 8 mã dự phòng riêng. Dùng mã OTP của chu kỳ kế tiếp để đăng nhập sau xác nhận. Thử Admin đầy đủ cùng Customer trước khi chuyển traffic.

Khi còn thiết bị cũ, dùng **Bảo mật → Đổi thiết bị xác thực**. Khi mất thiết bị, nhập mật khẩu và dùng **Dùng mã khôi phục** để xác minh thiết bị mới. Nếu mất cả bộ mã, xác minh lại danh tính ngoài ứng dụng, kiểm phạm vi ticket và chạy:

```powershell
node scripts/admin-mfa-operator.mjs reset --account 42 --environment eva-local --database fashion_shop --ticket MFA-LOCAL-RECOVERY-001
```

Reset thu hồi phiên, challenge, thiết bị và mã dự phòng cũ, sau đó cấp mã thiết lập mới. Tài khoản vẫn cần mật khẩu. Khi nghi ngờ mật khẩu bị lộ hoặc mất mật khẩu, dùng quy trình quản trị mật khẩu đã xác minh riêng của EVA trước khi cấp quyền lại. Chỉ vận hành với một Admin khi đã diễn tập khôi phục độc lập trên hệ thống cô lập và xác nhận người phụ trách có thể truy cập kho dự phòng mà không cần thiết bị MFA bị mất.

## Rollback và luân chuyển khóa

- Khi có sự cố, đưa backend mới về `blocked` hoặc đóng ingress Admin. Giữ Customer trên bản có guard và giữ nguyên bảng MFA. Chỉ mở Admin khi có phiên bản suy luận quyền từ MFA. Không đưa image chỉ có mật khẩu Admin trở lại ingress.
- Khi đổi khóa GCM, phân phối keyring có cả khóa cũ và khóa mới, sau đó chuyển key ID hiện hành. Các đăng ký mới dùng khóa mới. Đổi thiết bị hoặc đăng ký lại các factor còn mã hóa bằng khóa cũ và để challenge cũ hết hạn trước khi bỏ khóa cũ. Nếu mất khóa GCM cũ, dùng luồng reset độc lập.
- Khi đổi khóa MAC, giữ Admin ingress đóng ít nhất 120 giây để hết cửa sổ replay. Challenge và JWT ràng buộc với khóa cũ hết hiệu lực. Nếu phục hồi snapshot, cấp lại bộ mã/thiết bị bị ảnh hưởng, thu hồi challenge và xoay khóa ký Admin trước mở truy cập. Giữ mã thiết lập, OTP, recovery code và khóa ngoài log và bản chụp.
