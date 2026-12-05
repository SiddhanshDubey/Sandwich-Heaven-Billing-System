export type Role = 'admin' | 'cashier';
export type PaymentMethod = 'Cash' | 'UPI' | 'Card' | 'Other';
export type AdjustmentType = 'cancellation' | 'refund';

export interface User {
  id: string;
  username: string;
  name: string;
  role: Role;
  passwordHash: string;
  passwordSalt: string;
  active: boolean;
  createdAt: string;
}

export interface Category {
  id?: number;
  name: string;
  color: string;
  sortOrder: number;
  createdAt: string;
}

export interface MenuItem {
  id?: number;
  name: string;
  category: string;
  price: number;
  taxRate: number;
  available: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface BillItem {
  menuItemId: number;
  name: string;
  category: string;
  quantity: number;
  unitPrice: number;
  taxRate: number;
  subtotal: number;
  discountShare: number;
  tax: number;
  total: number;
}

export interface Bill {
  id?: number;
  billNumber: string;
  items: BillItem[];
  subtotal: number;
  tax: number;
  discount: number;
  grandTotal: number;
  paymentMethod: PaymentMethod;
  cashier: string;
  cashierId: string;
  createdAt: string;
}

export interface BillAdjustment {
  id?: number;
  billId: number;
  billNumber: string;
  type: AdjustmentType;
  amount: number;
  reason: string;
  createdAt: string;
  createdBy: string;
}

export interface Settings {
  id: 'primary';
  cafeName: string;
  address: string;
  phone: string;
  taxNumber: string;
  receiptFooter: string;
  currency: string;
  defaultTaxRate: number;
}

export interface AppMeta {
  id: string;
  value: number | string | boolean;
}

export interface CartItem {
  menuItemId: number;
  name: string;
  category: string;
  unitPrice: number;
  taxRate: number;
  quantity: number;
}

export interface BillTotals {
  lines: BillItem[];
  subtotal: number;
  tax: number;
  discount: number;
  grandTotal: number;
}

export interface BackupData {
  app: 'common-ground-cafe-pos';
  version: 1;
  exportedAt: string;
  tables: {
    users: User[];
    categories: Category[];
    menuItems: MenuItem[];
    bills: Bill[];
    adjustments: BillAdjustment[];
    settings: Settings[];
    meta: AppMeta[];
  };
}
