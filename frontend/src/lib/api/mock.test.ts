import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("./config", () => ({ MOCK_MODE: true, API_PREFIX: "/api/v1" }));
import { authApi, citiesApi, tripsApi } from "./index";
import { ApiError } from "./types";
import { resetMockState } from "./mock/state";
import { useMockScenarioStore } from "./mock/scenarios";
import { DEMO_CREDENTIALS } from "./mock";

// The mock router runs against module state; tests drive it directly like the
// UI does — through the same endpoint modules — to prove the swap point works.
beforeEach(() => {
  resetMockState();
  useMockScenarioStore.getState().setScenario("none");
});

describe("auth", () => {
  it("signs in the demo rider", async () => {
    const user = await authApi.login(DEMO_CREDENTIALS);
    expect(user.fullName).toBe("Demo Rider");
    const me = await authApi.me();
    expect(me.email).toBe(DEMO_CREDENTIALS.email);
  });

  it("rejects a wrong password with 401", async () => {
    await expect(
      authApi.login({ email: DEMO_CREDENTIALS.email, password: "wrong" })
    ).rejects.toMatchObject({ code: "unauthorized", status: 401 });
  });

  it("registers a new rider and signs them in", async () => {
    const user = await authApi.register({
      fullName: "Asha Nair",
      email: "asha@example.com",
      username: "test_rider",
      password: "Journey12",
    });
    expect(user.email).toBe("asha@example.com");
    const me = await authApi.me();
    expect(me.fullName).toBe("Asha Nair");
  });

  it("refuses duplicate registrations", async () => {
    await expect(
      authApi.register({
        fullName: "Demo Two",
        email: DEMO_CREDENTIALS.email,
        username: "9876543210",
        password: "Journey12",
      })
    ).rejects.toBeInstanceOf(ApiError);
  });

  it("clears the session on logout", async () => {
    await authApi.login(DEMO_CREDENTIALS);
    await authApi.logout();
    await expect(authApi.me()).rejects.toMatchObject({ status: 401 });
  });
});

describe("cities", () => {
  it("filters by prefix, case-insensitively", async () => {
    const results = await citiesApi.search("jai");
    expect(results.map((c) => c.id)).toContain("jaipur");
  });

  it("returns suggestions for state names too", async () => {
    const results = await citiesApi.search("kerala");
    expect(results.some((c) => c.id === "kochi")).toBe(true);
  });
});

describe("trips", () => {
  it("returns departures to guests", async () => {
    await expect(tripsApi.search({ fromId: "delhi", toId: "jaipur", date: "2099-01-01" }))
      .resolves.toBeInstanceOf(Array);
  });

  it("returns deterministic departures for a signed-in rider", async () => {
    await authApi.login(DEMO_CREDENTIALS);
    const first = await tripsApi.search({ fromId: "delhi", toId: "jaipur", date: "2099-01-01" });
    const second = await tripsApi.search({ fromId: "delhi", toId: "jaipur", date: "2099-01-01" });
    expect(first.length).toBeGreaterThan(0);
    expect(first.map((t) => t.id)).toEqual(second.map((t) => t.id));
  });

  it("rejects past travel dates", async () => {
    await authApi.login(DEMO_CREDENTIALS);
    await expect(
      tripsApi.search({ fromId: "delhi", toId: "jaipur", date: "2001-01-01" })
    ).rejects.toMatchObject({ code: "bad_request" });
  });

  it("returns a seat map for a trip", async () => {
    await authApi.login(DEMO_CREDENTIALS);
    const trips = await tripsApi.search({ fromId: "delhi", toId: "jaipur", date: "2099-01-01" });
    const seats = await tripsApi.seats(trips[0]!.id);
    expect(seats.seats).toHaveLength(40);
    expect(seats.simulated).toBe(true);
  });
});

describe("failure scenarios", () => {
  it("simulates a backend outage as 503", async () => {
    useMockScenarioStore.getState().setScenario("backend_down");
    await expect(citiesApi.search("")).rejects.toMatchObject({ code: "unavailable" });
  });

  it("simulates a network failure", async () => {
    useMockScenarioStore.getState().setScenario("network_off");
    await expect(citiesApi.search("")).rejects.toMatchObject({ code: "network" });
  });

  it("simulates session expiry on authenticated calls", async () => {
    await authApi.login(DEMO_CREDENTIALS);
    useMockScenarioStore.getState().setScenario("session_expired");
    await expect(authApi.me()).rejects.toMatchObject({ code: "unauthorized" });
  });
});

afterEach(() => {
  useMockScenarioStore.getState().setScenario("none");
});
