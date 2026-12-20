import { USERS, type MockUserRecord } from "./db";
import type { User } from "../types";

/**
 * Mutable mock-backend state: browser session table. Session state lives in
 * module memory only — a page refresh signs the rider out in mock mode, which
 * is intentional: the real backend restores sessions from an httpOnly cookie
 * via GET /auth/me, and nothing session-related touches web storage.
 */
export const mockState = {
  session: null as { userId: string; token: string } | null,
};

export function signInUser(record: MockUserRecord): User {
  mockState.session = { userId: record.id, token: `mock.${record.id}.${Date.now()}` };
  const { password: _password, ...user } = record;
  void _password;
  return user;
}

export function signOut(): void {
  mockState.session = null;
}

export function currentUser(): MockUserRecord | null {
  if (!mockState.session) return null;
  for (const record of USERS.values()) {
    if (record.id === mockState.session.userId) return record;
  }
  return null;
}

/** Test helper — resets users and session between Vitest runs. */
export function resetMockState(): void {
  mockState.session = null;
  USERS.clear();
  USERS.set("rider@bookmybus.in", {
    id: "usr_demo",
    fullName: "Demo Rider",
    email: "rider@bookmybus.in",
    username: "9876543210",
    password: "RouteDemo1",
  });
}
