# Kịch bản kiểm thử tương tác liên vai trò (Cross-Role E2E)

Tài liệu mô tả 6 kịch bản vận hành thực tế tại cửa hàng mỹ phẩm sau khi bàn giao hệ thống SE100 trên backend thật (`VITE_USE_MOCK=false`), kiểm tra đồng bộ tồn kho, dòng tiền, điểm thành viên và phân quyền giữa 4 vai trò:

- **ADMIN** — Đặng Quốc Khang (`Quản trị viên hệ thống`)
- **STORE_MANAGER** — Trần Lê Ngọc Mai (`Quản lý cửa hàng`)
- **INVENTORY_STAFF** — Lê Vũ Hoàng An (`Nhân viên kho & lô`)
- **CASHIER** — Nguyễn Thu Hà (`Thu ngân điểm bán`)

---

## Kịch bản 1: Nhập hàng 2 lô FEFO → Điều chuyển ra kệ → Bán tại POS → Đối soát tồn & lợi nhuận

**Mục tiêu:** Xác nhận chuỗi cung ứng từ nhập kho đến bán lẻ tự động xuất đúng lô **FEFO** (hạn gần xuất trước), trừ tồn kho/kệ chính xác và phân tách quyền xem lợi nhuận gộp.

| Bước | Vai trò | Hành động | Kết quả kỳ vọng | Trạng thái (20/12/2026) |
|---|---|---|---|---|
| 1.1 | `INVENTORY_STAFF` | Vào `/purchase-orders/new`, tạo phiếu nhập **2 lô khác HSD** cho cùng 1 sản phẩm (`LOT-FEFO-NEAR` HSD `30/06/2027`, `LOT-FEFO-FAR` HSD `30/06/2028`) → `Xác nhận nhập kho`. | Phiếu chuyển `Hoàn tất` (khóa sổ), tổng tồn tăng đúng bằng tổng 2 lô. | **PASS** (`PN20261220-02`, tổng `1.600.000 đ`, cảnh báo `"Cần xoay kệ"`) |
| 1.2 | `INVENTORY_STAFF` | Vào `/transfers/new`, điều chuyển một phần từ cả 2 lô từ **Kho → Kệ**. | Tồn kệ tăng, tồn kho giảm tương ứng; xuất hiện trong `/transfers`. | **PASS** (`DC20261220-002`, chuyển 2 SP mỗi lô ra kệ) |
| 1.3 | `CASHIER` | Tại `/pos` (trong ca đang mở), bán sản phẩm có tồn kệ cho khách thành viên → `Thanh toán`. | Hệ thống tự động ưu tiên trừ lô HSD gần nhất theo FEFO; tính đúng điểm thưởng. | **PASS** (`HD20261220-0001`, `HD20261220-0002`) |
| 1.4 | `STORE_MANAGER` | Kiểm tra `/`, `/stock` và `/reports`. | Dashboard cập nhật doanh thu & đơn hôm nay; `/stock` trừ đúng tồn kệ; `/reports` chỉ hiện doanh thu, **ẩn giá vốn/lợi nhuận gộp**. | **PASS** (Doanh thu thuần `910.000 đ`, ẩn COGS/lợi nhuận gộp) |
| 1.5 | `ADMIN` | Kiểm tra `/reports`. | Hiện đầy đủ doanh thu, **giá vốn (COGS), lợi nhuận gộp và biên lợi nhuận**. | Đã xác nhận ở lượt test Admin |

---

## Kịch bản 2: Lên lịch kiểm kê → Khóa lô & Kiểm đếm lệch → Hoàn tất & Điều chỉnh tồn kho

**Mục tiêu:** Kiểm tra toàn bộ vòng đời kiểm kê có chênh lệch, khóa lô khi đang kiểm đếm và đồng bộ tồn kho sau khi hoàn tất.

| Bước | Vai trò | Hành động | Kết quả kỳ vọng | Trạng thái (20/12/2026) |
|---|---|---|---|---|
| 2.1 | `STORE_MANAGER` | Vào `/inventory-checks` → `Lên lịch kiểm kê` cho lô `LOT-FEFO-FAR` (tồn kho hệ thống `2`), phân công cho `INVENTORY_STAFF`. | Lịch xuất hiện ở tab `Lịch kiểm kê`. | **PASS** (`SCH20261220-02`) |
| 2.2 | `INVENTORY_STAFF` | Mở lịch → `Bắt đầu kiểm kê` → Nhập số đếm thực tế **lệch `-1`** (`1` / hệ thống `2`) + ghi chú → `Lưu nháp` → `Hoàn tất kiểm kê`. | Hệ thống hoàn tất phiếu, tự động điều chỉnh tồn kho từ `2 → 1` (tổng tồn `4 → 3`) và mở khóa lô. | **PASS** (`CHK20261220-02`, tồn kho điều chỉnh tự động) |

---

## Kịch bản 3: Lập 2 phiếu xuất hủy → Manager duyệt 1 phiếu & từ chối 1 phiếu

**Mục tiêu:** Kiểm tra đồng bộ giữa `INVENTORY_STAFF` và `STORE_MANAGER` ở cả 2 nhánh **Duyệt** (trừ tồn) và **Từ chối** (hoàn giữ chỗ cách ly, không trừ tồn).

| Bước | Vai trò | Hành động | Kết quả kỳ vọng | Trạng thái (20/12/2026) |
|---|---|---|---|---|
| 3.1 | `INVENTORY_STAFF` | Lập **2 phiếu xuất hủy** (`/disposals/new`, mỗi phiếu `SL = 1` từ `LOT-FEFO-FAR`) → `Gửi duyệt`. | Cả 2 phiếu `Chờ duyệt`; tổng tồn `LOT-FEFO-FAR` **vẫn giữ `5`** (chưa trừ trước khi duyệt, giữ chỗ `Cách ly = 2`). | **PASS** (`DISP20261220-02`, `DISP20261220-03`) |
| 3.2 | `STORE_MANAGER` | Kiểm tra Dashboard → **Duyệt** `DISP20261220-02`, **Từ chối** `DISP20261220-03` (kèm lý do). | Phiếu 1 → `Đã duyệt` và **trừ tồn `-1`** (`5 → 4`); Phiếu 2 → `Từ chối` và trả lại giữ chỗ (`Cách ly = 0`). | **PASS** (`LOT-FEFO-FAR` còn `4`, `Cách ly = 0`) |
| 3.3 | `INVENTORY_STAFF` | Kiểm tra `/disposals` và `/stock`. | Hiển thị đúng 2 trạng thái `Đã duyệt` / `Từ chối` và tồn kho khớp. | **PASS** |

---

## Kịch bản 4: Bán hàng → Đổi trả (Hoàn tiền hàng lỗi + Đổi hàng tại POS) → Kiểm tra hàng cách ly & điểm thưởng

**Mục tiêu:** Kiểm tra luồng đổi trả của Thu ngân tác động đồng thời đến tồn hàng cách ly (Kho), điểm thành viên (CSKH) và doanh thu thuần (Quản lý).

| Bước | Vai trò | Hành động | Kết quả kỳ vọng | Trạng thái (20/12/2026) |
|---|---|---|---|---|
| 4.1 | `CASHIER` | Tại `/pos`, bán 1 đơn hàng gồm 2 sản phẩm cho `KH0007` → Thanh toán tiền mặt. | Đơn hoàn tất, cộng điểm cho `KH0007`. | **PASS** (`HD20261220-0002`, `610.000 đ`, `+61` điểm) |
| 4.2 | `CASHIER` | Vào `/returns/new`, trả sản phẩm 1 lý do **Hàng lỗi / Đã mở** (`Hoàn tiền mặt`). | Tạo phiếu trả `201`, không có request `returns/quote [422]` thừa; thu hồi điểm tương ứng. | **PASS** (`RET20261220-0002`, hoàn `415.000 đ`, thu hồi `41` điểm) |
| 4.3 | `CASHIER` | Lập phiếu **Đổi hàng (`EXCHANGE`)** cho sản phẩm 2 (nguyên seal) → chuyển sang `/pos` với credit đổi hàng → chọn hàng mới giá `>=` giá trị trả và thanh toán chênh lệch. | Đơn đổi hàng hoàn tất, chỉ thu phần chênh lệch. | **PASS** (`RET20261220-0003` → `HD20261220-0003`, thu chênh lệch `300.000 đ`) |
| 4.4 | `INVENTORY_STAFF` | Kiểm tra `/stock` → Tab `Có hàng cách ly`. | Hàng lỗi/đã mở ở bước 4.2 nằm đúng trong tồn **cách ly**. | **PASS** (`SKU-LRP-ANT50` Cách ly `1`; `SKU-E2E4821-01` Cách ly `2`) |
| 4.5 | `STORE_MANAGER` | Kiểm tra `/customers/KH0007` và `/reports`. | Tổng chi tiêu & điểm thưởng của `KH0007` khớp; doanh thu thuần khớp. | **PASS** (`KH0007`: `43` điểm, `415.000 đ`) |

---

## Kịch bản 5: Chốt ca cuối ngày (lệch két) → Khóa POS → Manager đối soát & xác nhận bàn giao

**Mục tiêu:** Xác nhận công thức dòng tiền trong ca (`tiền đầu ca + bán tiền mặt − hoàn tiền mặt = kỳ vọng`), xử lý lệch két và xác nhận bàn giao ca.

| Bước | Vai trò | Hành động | Kết quả kỳ vọng | Trạng thái (20/12/2026) |
|---|---|---|---|---|
| 5.1 | `CASHIER` | Mở modal **Chốt ca** (`CA20261220-01`) → Nhập tiền thực đếm **lệch `-5.000 đ`** (`2.905.000 đ` / kỳ vọng `2.910.000 đ`) + ghi chú → Xác nhận chốt ca. | Ca chuyển `Đã chốt sổ · Chờ quản lý xác nhận bàn giao`, ghi nhận lệch `-5.000 đ (thiếu quỹ)`. | **PASS** (`POST /shifts/5/close 200`) |
| 5.2 | `CASHIER` | Kiểm tra `/pos` và `/returns`. | Lập tức khóa thao tác bán/trả và hiển thị cảnh báo `Chưa mở ca`. | **PASS** |
| 5.3 | `STORE_MANAGER` | Vào `/shifts/5` đối soát toàn bộ số liệu và bấm `Xác nhận bàn giao ca`. | Trạng thái chuyển `Đã chốt sổ · Đã bàn giao (Trần Lê Ngọc Mai)`. | **PASS** (`POST /shifts/5/confirm-handover 200`) |

---

## Kịch bản 6: Quản trị RBAC thời gian thực & Kiểm tra Nhật ký kiểm toán (Audit Logs)

**Mục tiêu:** Xác nhận thay đổi quyền tại `/rbac` có hiệu lực thực tế và toàn bộ thao tác nhạy cảm từ Kịch bản 1–5 đều được ghi vết trong `/audit-logs`.

| Bước | Vai trò | Hành động | Kết quả kỳ vọng |
|---|---|---|---|
| 6.1 | `ADMIN` | Vào `/rbac` → Bật/tắt 1 quyền không bất biến của `CASHIER` (vd. `CUSTOMER_CREATE`) → `Lưu ma trận`. | Lưu thành công (`PUT 200`), footer hiện đúng thời gian lưu & tên Admin thực. |
| 6.2 | `CASHIER` | Đăng nhập lại → Vào `/customers`. | Nút tạo khách hàng bị ẩn; truy cập trực tiếp `/customers/new` bị chặn. |
| 6.3 | `ADMIN` | Vào `/rbac` khôi phục lại quyền vừa tắt → Lưu ma trận. | Quyền trở về trạng thái chuẩn. |
| 6.4 | `ADMIN` | Vào `/audit-logs` kiểm tra các bản ghi mới nhất. | Ghi nhận đầy đủ lịch sử các thao tác nhạy cảm (nhập kho, kiểm kê, duyệt/từ chối xuất hủy, chốt ca, sửa RBAC). |
