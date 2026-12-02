export type CloudProvider = 'supabase' | 'aws';

export type PaymentMethod = 'cash' | 'upi' | 'card' | 'credit';

export type UserRole = 'owner' | 'manager' | 'cashier';

export interface AppUser {
  id: string;
  shopId: string;
  name: string;
  email: string; // Gmail / email address
  pin: string; // 4-6 digit PIN
  role: UserRole;
  authProvider: 'pin' | 'google';
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export type UnitType = 'pcs' | 'kg' | 'g' | 'L' | 'ml' | 'pack' | 'box' | 'dozen';

export interface ShopProfile {
  id: string;
  name: string;
  ownerName: string;
  phone: string;
  address: string;
  gstin?: string;
  currencySymbol: string;
  taxInclusive: boolean;
  receiptFooter: string;
  paperWidthMm: 58 | 80;
  updatedAt: string;
}

export interface MasterProduct {
  barcode: string;
  sku: string;
  name: string;
  brand: string;
  category: string;
  unit: UnitType;
  packSize: string;
  mrp: number;
  defaultSellingPrice: number;
  defaultCostPrice: number;
  taxRate: number; // GST percentage e.g. 0, 5, 12, 18, 28
  hsnCode?: string;
  isActive: boolean;
  updatedAt: string;
}

export interface ShopProduct {
  id: string;
  shopId: string;
  barcode: string;
  masterBarcode?: string;
  sku: string;
  name: string;
  brand: string;
  category: string;
  unit: UnitType;
  packSize: string;
  mrp: number;
  sellingPrice: number;
  costPrice: number;
  taxRate: number;
  hsnCode?: string;
  stockQty: number;
  lowStockThreshold: number;
  updatedAt: string;
  syncedAt?: string;
}

export interface Customer {
  id: string;
  shopId: string;
  phone: string;
  name: string;
  email?: string;
  address?: string;
  gstin?: string;
  loyaltyPoints: number;
  totalSpent: number;
  visitCount: number;
  creditBalance: number;
  lastVisitAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface Vendor {
  id: string;
  shopId: string;
  name: string;
  phone: string;
  gstin?: string;
  address?: string;
  createdAt: string;
  updatedAt: string;
}

export interface VendorInvoiceItem {
  id: string;
  barcode: string;
  productName: string;
  brand: string;
  category: string;
  unit: UnitType;
  packSize: string;
  qty: number;
  costPrice: number;
  mrp: number;
  sellingPrice: number;
  taxRate: number;
  hsnCode?: string;
  lineTotal: number;
}

export interface VendorInvoice {
  id: string;
  shopId: string;
  vendorId: string;
  vendorName: string;
  invoiceNumber: string;
  invoiceDate: string;
  items: VendorInvoiceItem[];
  subtotal: number;
  taxTotal: number;
  totalAmount: number;
  notes?: string;
  createdAt: string;
}

export interface BillItem {
  productId: string;
  barcode: string;
  name: string;
  unit: UnitType;
  qty: number;
  mrp: number;
  unitPrice: number;
  costPrice: number;
  discountAmount: number;
  taxRate: number;
  taxAmount: number;
  lineTotal: number;
}

export interface Bill {
  id: string;
  shopId: string;
  billNumber: string;
  customerId?: string;
  customerPhone?: string;
  customerName?: string;
  items: BillItem[];
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  roundOff: number;
  grandTotal: number;
  totalCost: number;
  paymentMethod: PaymentMethod;
  amountTendered?: number;
  changeDue?: number;
  printed: boolean;
  createdAt: string;
  syncedAt?: string;
}

export interface HeldBill {
  id: string;
  label: string;
  customerPhone?: string;
  customerName?: string;
  items: BillItem[];
  createdAt: string;
}

export interface StockMovement {
  id: string;
  shopId: string;
  productId: string;
  barcode: string;
  productName: string;
  changeQty: number;
  reason: 'sale' | 'vendor_invoice' | 'manual_adjustment' | 'initial';
  referenceId?: string;
  createdAt: string;
}

export type SyncEntityType =
  | 'shop_profile'
  | 'product'
  | 'customer'
  | 'vendor'
  | 'vendor_invoice'
  | 'bill'
  | 'stock_movement'
  | 'master_product'
  | 'app_user';

export interface SyncQueueItem {
  id: string;
  entityType: SyncEntityType;
  entityId: string;
  action: 'upsert' | 'delete';
  payload: unknown;
  attempts: number;
  lastError?: string;
  createdAt: string;
}

export interface AnalyticsSnapshot {
  totalRevenue: number;
  totalProfit: number;
  totalBills: number;
  avgBasketSize: number;
  totalTaxCollected: number;
  totalVendorSpend: number;
  todayRevenue: number;
  todayBills: number;
  paymentBreakdown: Record<PaymentMethod, number>;
  topProducts: Array<{
    barcode: string;
    name: string;
    qtySold: number;
    revenue: number;
  }>;
  lowStockProducts: ShopProduct[];
  dailyRevenue: Array<{
    date: string;
    revenue: number;
    bills: number;
  }>;
}
