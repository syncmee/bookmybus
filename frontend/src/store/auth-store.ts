import { create } from "zustand";
import type { User } from "@/lib/api/types";

/**
 * Client-side auth mirror. Holds the signed-in user for instant UI reactions;
 * the source of truth is always GET /auth/me (FastAPI, httpOnly cookie).
 * Deliberately NOT persisted anywhere — a refresh re-asks the server.
 */
interface AuthState {
  user: User | null;
  setUser: (user: User | null) => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  user: null,
  setUser: (user) => set({ user }),
}));
