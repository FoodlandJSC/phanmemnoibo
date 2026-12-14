# ERD – CSDL FoodlandJSC v10 (46 bảng)

> `[ĐỀ XUẤT]`. Dựng từ `docs/database/accounting_schema_v10.sql` bằng cách đọc khóa ngoại từ PostgreSQL thật, nên khớp SQL. Chưa thay ERD v9 (artifact) cho tới khi người dùng duyệt v10. Chỉ vẽ quan hệ giữa bảng; cột xem file SQL. Danh mục nhỏ (`catalog_entry`) được các bảng khác tham chiếu bằng **mã chữ**, không có đường nối.

Cách đọc: `A ||--o{ B` = một A có nhiều B (B giữ khóa ngoại tới A); nhãn là cột khóa ngoại của B. Mỗi nhóm chỉ vẽ quan hệ giữa các bảng trong nhóm; quan hệ sang bảng lõi và sang nhóm khác ở cuối file.

## Danh mục và hệ thống

```mermaid
erDiagram
    account ||--o{ account : "parent_no"
    account_object ||--o{ app_user : "employee_id"
    role ||--o{ app_user : "role_code"
    app_user ||--o{ audit_log : "user_id"
    catalog_entry ||--o{ catalog_entry : "parent_code,kind"
    account_object ||--o{ customer_price : "account_object_id"
    app_user ||--o{ customer_price : "updated_by"
    item ||--o{ customer_price : "item_id"
    account ||--o{ fund_account : "account_no"
    account ||--o{ item : "inventory_account / revenue_account / discount_account / sales_allowance_account / sales_return_account / cogs_account / expense_account"
    warehouse ||--o{ item : "default_warehouse_id"
    item ||--o{ item_price : "item_id"
    item ||--o{ item_unit_conversion : "item_id"
    account ||--o{ opening_balance : "account_no"
    account_object ||--o{ opening_balance : "account_object_id"
    fund_account ||--o{ opening_balance : "fund_id"
    account ||--o{ warehouse : "inventory_account"
    exchange_rate
    app_setting
```

## Bán hàng

```mermaid
erDiagram
    quotation ||--o{ quotation_line : "quotation_id"
    quotation ||--o{ sales_order : "quotation_id"
    quotation_line ||--o{ sales_order_line : "quotation_line_id"
    sales_order ||--o{ sales_order_line : "sales_order_id"
    invoice ||--o{ sales_return : "sales_invoice_id / return_invoice_id"
    sales_voucher ||--o{ sales_return : "sales_voucher_id"
    sales_order ||--o{ sales_return_line : "sales_order_id"
    sales_return ||--o{ sales_return_line : "sales_return_id"
    sales_voucher_line ||--o{ sales_return_line : "sales_voucher_line_id"
    invoice ||--o{ sales_voucher : "invoice_id"
    sales_order ||--o{ sales_voucher_line : "sales_order_id"
    sales_order_line ||--o{ sales_voucher_line : "sales_order_line_id"
    sales_voucher ||--o{ sales_voucher_line : "sales_voucher_id"
```

## Mua hàng

```mermaid
erDiagram
    purchase_voucher ||--o{ purchase_cost_link : "purchase_voucher_id / cost_voucher_id"
    purchase_order ||--o{ purchase_order_line : "purchase_order_id"
    purchase_voucher ||--o{ purchase_return : "purchase_voucher_id"
    purchase_order ||--o{ purchase_return_line : "purchase_order_id"
    purchase_return ||--o{ purchase_return_line : "purchase_return_id"
    purchase_voucher_line ||--o{ purchase_return_line : "purchase_voucher_line_id"
    purchase_order ||--o{ purchase_voucher_line : "purchase_order_id"
    purchase_order_line ||--o{ purchase_voucher_line : "purchase_order_line_id"
    purchase_voucher ||--o{ purchase_voucher_line : "purchase_voucher_id"
```

## Kho

```mermaid
erDiagram
    stock_issue_line ||--o{ stock_issue_allocation : "stock_issue_line_id"
    stock_receipt_line ||--o{ stock_issue_allocation : "stock_receipt_line_id"
    stock_issue ||--o{ stock_issue_line : "stock_issue_id"
    stock_issue ||--o{ stock_receipt : "transfer_issue_id"
    stock_issue_line ||--o{ stock_receipt_line : "transfer_issue_line_id"
    stock_receipt ||--o{ stock_receipt_line : "stock_receipt_id"
    stocktake ||--o{ stocktake_line : "stocktake_id"
```

## Quỹ và sổ cái

```mermaid
erDiagram
    cash_voucher ||--o{ cash_voucher_line : "cash_voucher_id"
    general_ledger
```

## Công cụ dụng cụ

```mermaid
erDiagram
    tool ||--o{ tool_allocation_item : "tool_id"
    tool_allocation_voucher ||--o{ tool_allocation_item : "voucher_id"
    tool ||--o{ tool_decrease_line : "tool_id"
    tool_decrease ||--o{ tool_decrease_line : "decrease_id"
```

## Quan hệ sang bảng lõi và sang nhóm khác

Mỗi dòng: bảng giữ khóa ngoại → bảng được trỏ tới (cột).

### Bán hàng

- `invoice` → `account_object` (account_object_id)
- `invoice` → `app_user` (created_by / modified_by)
- `quotation` → `account_object` (account_object_id / employee_id)
- `quotation` → `app_user` (created_by / modified_by)
- `quotation_line` → `item` (item_id)
- `sales_order` → `account_object` (account_object_id / employee_id)
- `sales_order` → `app_user` (created_by / modified_by)
- `sales_order_line` → `item` (item_id)
- `sales_order_line` → `warehouse` (warehouse_id)
- `sales_return` → `account_object` (account_object_id / agent_object_id / employee_id)
- `sales_return` → `app_user` (created_by / modified_by)
- `sales_return` → `fund_account` (fund_id)
- `sales_return_line` → `account` (return_account / credit_account / discount_account / vat_account)
- `sales_return_line` → `item` (item_id)
- `sales_voucher` → `account_object` (account_object_id / employee_id)
- `sales_voucher` → `app_user` (created_by / modified_by)
- `sales_voucher` → `fund_account` (fund_id)
- `sales_voucher_line` → `account` (debit_account / revenue_account / discount_account / vat_account)
- `sales_voucher_line` → `item` (item_id)
- `sales_voucher_line` → `warehouse` (warehouse_id)

### Mua hàng

- `purchase_order` → `account_object` (account_object_id / employee_id)
- `purchase_order` → `app_user` (created_by / modified_by)
- `purchase_order_line` → `item` (item_id)
- `purchase_order_line` → `warehouse` (warehouse_id)
- `purchase_return` → `account_object` (account_object_id / employee_id)
- `purchase_return` → `app_user` (created_by / modified_by)
- `purchase_return` → `fund_account` (fund_id)
- `purchase_return` → `invoice` (sales_invoice_id)
- `purchase_return_line` → `account` (debit_account / credit_account / vat_account)
- `purchase_return_line` → `item` (item_id)
- `purchase_voucher` → `account_object` (account_object_id / employee_id)
- `purchase_voucher` → `app_user` (created_by / modified_by)
- `purchase_voucher` → `fund_account` (fund_id)
- `purchase_voucher` → `invoice` (purchase_invoice_id)
- `purchase_voucher_line` → `account` (debit_account / credit_account / vat_account / vat_offset_account / import_tax_account / special_tax_account)
- `purchase_voucher_line` → `item` (item_id)
- `purchase_voucher_line` → `sales_order` (sales_order_id)

### Kho

- `stock_issue` → `account_object` (account_object_id / employee_id / transporter_id)
- `stock_issue` → `app_user` (created_by / modified_by)
- `stock_issue` → `purchase_return` (purchase_return_id)
- `stock_issue` → `sales_voucher` (sales_voucher_id)
- `stock_issue_line` → `account` (debit_account / credit_account)
- `stock_issue_line` → `item` (item_id)
- `stock_issue_line` → `purchase_return_line` (purchase_return_line_id)
- `stock_issue_line` → `sales_order` (sales_order_id)
- `stock_issue_line` → `sales_voucher_line` (sales_voucher_line_id)
- `stock_issue_line` → `warehouse` (warehouse_id)
- `stock_receipt` → `account_object` (account_object_id / employee_id)
- `stock_receipt` → `app_user` (created_by / modified_by)
- `stock_receipt` → `purchase_voucher` (purchase_voucher_id)
- `stock_receipt` → `sales_return` (sales_return_id)
- `stock_receipt_line` → `account` (debit_account / credit_account)
- `stock_receipt_line` → `item` (item_id)
- `stock_receipt_line` → `purchase_order` (purchase_order_id)
- `stock_receipt_line` → `purchase_voucher_line` (purchase_voucher_line_id)
- `stock_receipt_line` → `sales_return_line` (sales_return_line_id)
- `stock_receipt_line` → `warehouse` (warehouse_id)
- `stocktake` → `app_user` (created_by / modified_by)
- `stocktake` → `cash_voucher` (adjust_voucher_id)
- `stocktake` → `fund_account` (fund_id)
- `stocktake` → `warehouse` (warehouse_id)
- `stocktake_line` → `item` (item_id)
- `stocktake_line` → `tool` (tool_id)
- `stocktake_line` → `warehouse` (warehouse_id)

### Quỹ và sổ cái

- `cash_voucher` → `account_object` (account_object_id / employee_id)
- `cash_voucher` → `app_user` (created_by / modified_by)
- `cash_voucher` → `fund_account` (fund_id)
- `cash_voucher_line` → `account` (debit_account / credit_account / discount_account / vat_account)
- `cash_voucher_line` → `account_object` (account_object_id / vendor_id)
- `cash_voucher_line` → `fund_account` (bank_fund_id)
- `cash_voucher_line` → `purchase_order` (purchase_order_id)
- `cash_voucher_line` → `purchase_voucher` (settle_purchase_voucher_id)
- `cash_voucher_line` → `sales_order` (sales_order_id)
- `cash_voucher_line` → `sales_voucher` (settle_sales_voucher_id)
- `general_ledger` → `account` (debit_account / credit_account)
- `general_ledger` → `account_object` (account_object_id / employee_id)
- `general_ledger` → `fund_account` (debit_fund_id / credit_fund_id)
- `general_ledger` → `item` (item_id)
- `general_ledger` → `purchase_order` (purchase_order_id)
- `general_ledger` → `sales_order` (sales_order_id)

### Công cụ dụng cụ

- `tool` → `account` (pending_account)
- `tool` → `app_user` (created_by / modified_by)
- `tool_allocation_item` → `account` (pending_account)
- `tool_allocation_voucher` → `app_user` (created_by / modified_by)
- `tool_decrease` → `app_user` (created_by / modified_by)
- `tool_decrease` → `stocktake` (stocktake_id)
