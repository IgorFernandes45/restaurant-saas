export type UserRole = 'ADMIN' | 'WAITER' | 'KITCHEN' | 'BARMAN';
export type OrderSource = 'CUSTOMER_QR' | 'WAITER' | 'ADMIN';
export type OrderItem = {
  id: string;
  productName: string;
  quantity: number;
  sector: 'KITCHEN' | 'BAR';
  status: string;
  notes?: string;
};

export type Order = {
  id: string;
  code: number;
  commandNumber?: number | null;
  source?: OrderSource;
  createdByUserName?: string | null;
  billRequestedAt?: string | null;
  billRequestedBySource?: OrderSource | null;
  billRequestedByName?: string | null;
  subtotal?: number;
  serviceFeeApplied?: boolean;
  serviceFeePercent?: number;
  serviceFeeAmount?: number;
  couvertAmount?: number;
  status: string;
  type: string;
  total: number;
  table?: { number: number } | null;
  items: OrderItem[];
};
