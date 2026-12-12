# Chuẩn bị GHN Production cho EVA

## Môi trường và phạm vi

| Môi trường | Host API | Credential |
| --- | --- | --- |
| Staging, mặc định | `dev-online-gateway.ghn.vn` | `GHN_TOKEN`, `GHN_SHOP_ID` |
| Production, mặc định tắt | `online-gateway.ghn.vn` | `GHN_PRODUCTION_TOKEN`, `GHN_PRODUCTION_SHOP_ID` |

Cả hai host dùng tiền tố `/shiip/public-api`. GHN phát hành token theo môi trường. Shop Production có hồ sơ, tuyến giao và bảng giá riêng. `GHN_API_URL` là biến Staging cũ. Có thể để trống hoặc giữ URL Staging chuẩn. Host Production được cố định trong mã. [Cổng API GHN](https://api.ghn.vn/) · [Lấy token](https://developer.ghn.vn/vi/docs/token/get-token) · [Dịch vụ theo tuyến](https://developer.ghn.vn/vi/docs/master-data/get-service)

EVA lưu môi trường, shop và cấu hình kho vào JSON báo giá hiện có. Vận đơn lưu môi trường và shop trong schema 008 hiện có. Báo giá Staging cần được lấy mới cho một checkout Production. Vận đơn Staging vẫn xuất hiện trong lịch sử, còn thao tác đối soát, hủy và dùng vận đơn để chuyển trạng thái giao hàng được kiểm tra theo phạm vi tương ứng.

Khóa đơn hàng và chỉ mục duy nhất vẫn giới hạn mỗi đơn EVA ở một vận đơn đang hoạt động. Nếu lần gọi tạo không rõ kết quả, đọc theo `client_order_code` đã lưu trước khi xử lý tiếp. Khi đã biết mã GHN, đối soát theo `order_code`. Hủy vẫn dùng mã yêu cầu đã lưu, với kết quả xác nhận từ API chi tiết. [Tạo đơn](https://developer.ghn.vn/vi/docs/order/create) · [Tra theo mã shop](https://developer.ghn.vn/vi/docs/order/info-by-client-code) · [Tra theo mã GHN](https://developer.ghn.vn/vi/docs/order/info) · [Hủy đơn](https://developer.ghn.vn/vi/docs/order/cancel)

## Biến môi trường

Đặt biến Production trên một bản chạy riêng sau khi được duyệt. Bảo quản credential ở secret store của máy chủ.

| Nhóm | Biến |
| --- | --- |
| Chọn môi trường | `GHN_ENVIRONMENT` mặc định `STAGING`. `GHN_PRODUCTION_ENABLED` mặc định `false`. |
| Quyền ghi GHN | `GHN_SHIPMENT_ENABLED` bật quản lý vận đơn. `GHN_PRODUCTION_WRITE_ENABLED` mặc định `false` và phải được duyệt riêng để tạo hoặc hủy Production. |
| Credential Production | `GHN_PRODUCTION_TOKEN`, `GHN_PRODUCTION_SHOP_ID` lấy từ tài khoản thật. |
| Kho Production, phần chung | `GHN_PRODUCTION_FROM_ADDRESS_VERSION` là `1` hoặc `2`. Điền `GHN_PRODUCTION_FROM_PROVINCE_ID`, `GHN_PRODUCTION_FROM_PROVINCE_NAME`, `GHN_PRODUCTION_FROM_WARD_NAME`, `GHN_PRODUCTION_FROM_NAME`, `GHN_PRODUCTION_FROM_PHONE`, `GHN_PRODUCTION_FROM_ADDRESS`. Trường địa chỉ chỉ chứa số nhà và tên đường. |
| Kho ba cấp, phiên bản 1 | `GHN_PRODUCTION_FROM_DISTRICT_ID`, `GHN_PRODUCTION_FROM_DISTRICT_NAME`, `GHN_PRODUCTION_FROM_WARD_CODE`. Để trống `GHN_PRODUCTION_FROM_WARD_ID_V2`. |
| Kho hai cấp, phiên bản 2 | `GHN_PRODUCTION_FROM_WARD_ID_V2` lấy từ `_id` của danh mục mới. Để trống ba biến dành cho huyện và mã xã cũ. |
| Checkout | `GHN_SHIPPING_CHECKOUT_ENABLED`, `GHN_ADDRESS_ENFORCEMENT`, `GHN_QUOTE_TTL_SECONDS`. Địa chỉ nhận bắt buộc được xác minh theo danh mục Production khi báo giá. |
| Kiện hàng và giao nhận | `GHN_ITEM_WEIGHT_GRAMS`, `GHN_PACKAGING_WEIGHT_GRAMS`, `GHN_PACKAGE_LENGTH_CM`, `GHN_PACKAGE_WIDTH_CM`, `GHN_PACKAGING_HEIGHT_CM`, `GHN_ITEM_HEIGHT_CM`, `GHN_SHIPMENT_REQUIRED_NOTE`. |

## Lấy thông tin shop và kho

1. Đăng nhập cổng khách hàng GHN Production. Mở phần cài đặt tài khoản để lấy API Token và chọn shop thật. Chỉ lưu token trong cấu hình máy chủ. [Hướng dẫn GHN](https://developer.ghn.vn/vi) · [Lấy token](https://developer.ghn.vn/vi/docs/token/get-token)
2. Xác nhận shop đang hoạt động trong Dashboard hoặc gọi đọc `GET /v2/shop/all` bằng token Production. Lấy `shops[]._id` làm Shop ID, đối chiếu tên, điện thoại và địa chỉ lấy hàng. Kho ba cấp được kiểm tra bằng cặp huyện/xã của shop. Kho hai cấp cần địa chỉ đầy đủ trong hồ sơ shop khớp địa chỉ cấu hình vì API danh sách shop chưa mô tả trường Ward ID v2. [API Lấy Shop](https://developer.ghn.vn/vi/docs/shop/get-shop)
3. Dùng danh mục của cùng môi trường để tra ID và tên hành chính. Với kho ba cấp, dùng Province ID, District ID và Ward Code. Với kho hai cấp, dùng ID tỉnh và `_id` xã của API v3. Dùng đúng tên chuẩn GHN trong cả địa chỉ người gửi và người nhận. [Danh mục xã ba cấp](https://developer.ghn.vn/vi/docs/master-data/get-ward) · [Danh mục xã hai cấp](https://developer.ghn.vn/vi/docs/master-data/get-ward-new)

## Kiểm tra sau khi có credential

1. Kiểm tra trên bản chạy riêng, cơ sở dữ liệu tách khỏi đơn đang hoạt động. Sau khi duyệt phần đọc, chọn `GHN_ENVIRONMENT=PRODUCTION` và bật `GHN_PRODUCTION_ENABLED`. Giữ `GHN_PRODUCTION_WRITE_ENABLED=false`.
2. Xác nhận token, shop, kho và tên/ID qua Dashboard và API danh mục. Với địa chỉ mẫu đã được phép dùng, kiểm tra `available-services` và `fee`, hai API báo giá dùng HTTP POST. So sánh dịch vụ hàng nhẹ, cân nặng, kích thước và giá với bảng giá shop. Nếu có mã vận đơn Production đã được phép tra cứu, dùng API chi tiết để đối chiếu mã, shop, trạng thái, COD và bên trả cước ngay tại GHN. [Lấy dịch vụ](https://developer.ghn.vn/vi/docs/master-data/get-service) · [Tính phí](https://developer.ghn.vn/vi/docs/order/calculate-fee) · [Thông tin đơn](https://developer.ghn.vn/vi/docs/order/info)
3. Dùng môi trường mock để chạy xuyên luồng checkout, tạo, đồng bộ, hủy và lỗi timeout. Nếu cần đánh giá Production thật, xin phép riêng trước khi mở quyền ghi. Xác định trước đơn thử riêng, địa chỉ được phép sử dụng, phí có thể phát sinh và cách dừng. Sau một lần tạo chưa rõ kết quả, chỉ tra lại bằng mã tham chiếu đã lưu. [Tra theo mã shop](https://developer.ghn.vn/vi/docs/order/info-by-client-code)

### Điểm cần xác nhận trước khi mở quyền ghi

- Tài liệu `leadtime` chỉ mô tả cặp huyện/xã cũ. Tuyến Production có địa chỉ hai cấp lưu ETA trống ở checkout và dùng ETA GHN trả khi có vận đơn đã xác minh. [Thời gian giao dự kiến](https://developer.ghn.vn/vi/docs/order/leadtime)
- Phí thực tế, phụ phí và điều kiện COD còn phụ thuộc hợp đồng shop. Bản này giữ quy tắc tính tiền hiện có và dùng phí thực trả do GHN trả về để đối soát. Đơn chuyển khoản qua SePay cần bằng chứng LIVE hợp lệ khi tạo vận đơn Production và gửi COD bằng 0. [Phí của đơn hàng](https://developer.ghn.vn/vi/docs/order/fee)
- Xác nhận định dạng địa chỉ shop hai cấp, quyền token và whitelist IP thực tế. Nếu hồ sơ Production vẫn hiển thị tên ba cấp nhưng đội vận hành muốn dùng kho hai cấp, xác nhận cách biểu diễn kho với GHN trước khi mở quyền ghi. [Lấy Shop](https://developer.ghn.vn/vi/docs/shop/get-shop) · [Danh mục xã mới](https://developer.ghn.vn/vi/docs/master-data/get-ward-new)
