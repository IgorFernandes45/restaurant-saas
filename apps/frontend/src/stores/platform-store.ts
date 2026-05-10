import { create } from 'zustand';

type PlatformState = {
  accessToken?: string;
  user?: { name: string; role: string; email: string };
  setPlatformSession: (payload: { accessToken: string; user: PlatformState['user'] }) => void;
};

export const usePlatformStore = create<PlatformState>((set) => ({
  setPlatformSession: (payload) => set(payload),
}));
