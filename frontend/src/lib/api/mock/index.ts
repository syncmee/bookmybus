import { ApiError } from "../types";
import { CITIES, DEMO_CREDENTIALS, cityById, generateSeatMap, generateTrips, USERS } from "./db";
import { currentUser, signInUser, signOut } from "./state";
import { currentScenario } from "./scenarios";
import { istToday } from "@/lib/format";
import type { User } from "../types";

interface MockCall {
  method: "GET" | "POST" | "DELETE";
  body?: unknown;
  query?: Record<string, string | undefined>;
}

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function fail(code: ApiError["code"], status: number, message: string): never {
  throw new ApiError(code, message, status);
}

/**
 * The mock backend. Implements the same contracts the FastAPI service will
 * expose (docs/api-requirements.md), with realistic latency and the failure
 * scenarios from mock/scenarios.ts. UI code never imports this module.
 */
export async function mockRequest<T>(path: string, call: MockCall): Promise<T> {
  const scenario = currentScenario();
  await delay(180 + Math.random() * 420); // realistic network feel
  if (scenario === "slow") await delay(2500);
  if (scenario === "network_off") fail("network", undefined as unknown as number, "offline");
  if (scenario === "backend_down") fail("unavailable", 503, "Service unavailable");
  if (scenario === "server_error") fail("server", 500, "Internal error");
  if (scenario === "session_expired") {
    signOut();
    if (path !== "/auth/login" && path !== "/auth/register") {
      fail("unauthorized", 401, "Session expired");
    }
  }

  const { method = "GET", body, query } = call;

  // ---- auth ----
  if (path === "/auth/register" && method === "POST") {
    const input = body as { fullName: string; email: string; username: string; password: string };
    if (USERS.has(input.email.toLowerCase())) {
      fail("bad_request", 400, "An account with this email already exists. Sign in instead.");
    }
    const record = {
      id: `usr_${Math.random().toString(36).slice(2, 8)}`,
      fullName: input.fullName,
      email: input.email.toLowerCase(),
      username: input.username,
      password: input.password,
    };
    USERS.set(record.email, record);
    signInUser(record);
    return publicUser(record) as T;
  }

  if (path === "/auth/login" && method === "POST") {
    const input = body as { email: string; password: string };
    const record = USERS.get(input.email.toLowerCase());
    if (!record || record.password !== input.password) {
      fail("unauthorized", 401, "Email or password is incorrect.");
    }
    signInUser(record);
    return publicUser(record) as T;
  }

  if (path === "/auth/logout" && method === "POST") {
    signOut();
    return undefined as T;
  }

  if (path === "/auth/me" && method === "GET") {
    const record = currentUser();
    if (!record) fail("unauthorized", 401, "Not signed in");
    return publicUser(record) as T;
  }

  // ---- catalogue ----
  if (path === "/cities" && method === "GET") {
    const q = (query?.q ?? "").trim().toLowerCase();
    const matches = q
      ? CITIES.filter((c) => c.name.toLowerCase().includes(q) || c.state.toLowerCase().includes(q))
      : CITIES;
    return matches.slice(0, 8) as T;
  }

  if (path === "/trips" && method === "GET") {
    const from = query?.fromId ?? "";
    const to = query?.toId ?? "";
    const date = query?.date ?? "";
    if (!cityById(from)) fail("bad_request", 400, "Unknown departure city");
    if (!cityById(to)) fail("bad_request", 400, "Unknown destination city");
    if (from === to) fail("bad_request", 400, "Departure and destination must differ");
    if (date < istToday()) fail("bad_request", 400, "Travel date cannot be in the past");
    return generateTrips(from, to, date) as T;
  }

  const seatsMatch = path.match(/^\/trips\/([^/]+)\/seats$/);
  if (seatsMatch && method === "GET") {
    const record = currentUser();
    if (!record) fail("unauthorized", 401, "Sign in to view seat availability");
    return { tripId: seatsMatch[1]!, seats: generateSeatMap(seatsMatch[1]!), simulated: true } as T;
  }

  fail("not_found", 404, `No mock handler for ${method} ${path}`);
}

function publicUser(record: { id: string; fullName: string; email: string; username: string }): User {
  return { id: record.id, fullName: record.fullName, email: record.email, username: record.username };
}

export { DEMO_CREDENTIALS };
