import { create } from 'zustand';

type AuthState = {
  accessToken?: string;
  user?: { name: string; role: string; restaurantId: string };
  restaurant?: { name: string; slug: string; primaryColor?: string };
  setSession: (payload: { accessToken: string; user: AuthState['user']; restaurant?: AuthState['restaurant'] }) => void;
};

export const useAuthStore = create<AuthState>((set) => ({
  setSession: (payload) => set(payload),
}));
