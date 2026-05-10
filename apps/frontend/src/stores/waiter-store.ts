import { create } from 'zustand';

type CartItem = {
  productId: string;
  name: string;
  price: number;
  quantity: number;
  notes?: string;
};

type WaiterState = {
  tableId?: string;
  items: CartItem[];
  selectTable: (tableId: string) => void;
  addItem: (item: CartItem) => void;
  clear: () => void;
};

export const useWaiterStore = create<WaiterState>((set) => ({
  items: [],
  selectTable: (tableId) => set({ tableId }),
  addItem: (item) =>
    set((state) => {
      const existing = state.items.find((current) => current.productId === item.productId);
      if (existing) {
        return {
          items: state.items.map((current) =>
            current.productId === item.productId
              ? { ...current, quantity: current.quantity + 1 }
              : current,
          ),
        };
      }
      return { items: [...state.items, item] };
    }),
  clear: () => set({ tableId: undefined, items: [] }),
}));
