import type { City, Seat, Trip, User } from "../types";

/**
 * Synthetic fixtures. Every record is fake and deterministic: the same query
 * always yields the same trips, so tests and the 360/1280px design review
 * from the brief stay stable.
 */

export const CITIES: City[] = [
  { id: "delhi", name: "Delhi", state: "Delhi" },
  { id: "jaipur", name: "Jaipur", state: "Rajasthan" },
  { id: "agra", name: "Agra", state: "Uttar Pradesh" },
  { id: "lucknow", name: "Lucknow", state: "Uttar Pradesh" },
  { id: "varanasi", name: "Varanasi", state: "Uttar Pradesh" },
  { id: "chandigarh", name: "Chandigarh", state: "Chandigarh" },
  { id: "dehradun", name: "Dehradun", state: "Uttarakhand" },
  { id: "manali", name: "Manali", state: "Himachal Pradesh" },
  { id: "ahmedabad", name: "Ahmedabad", state: "Gujarat" },
  { id: "udaipur", name: "Udaipur", state: "Rajasthan" },
  { id: "mumbai", name: "Mumbai", state: "Maharashtra" },
  { id: "pune", name: "Pune", state: "Maharashtra" },
  { id: "nagpur", name: "Nagpur", state: "Maharashtra" },
  { id: "goa", name: "Goa", state: "Goa" },
  { id: "bengaluru", name: "Bengaluru", state: "Karnataka" },
  { id: "mysuru", name: "Mysuru", state: "Karnataka" },
  { id: "hyderabad", name: "Hyderabad", state: "Telangana" },
  { id: "vijayawada", name: "Vijayawada", state: "Andhra Pradesh" },
  { id: "chennai", name: "Chennai", state: "Tamil Nadu" },
  { id: "coimbatore", name: "Coimbatore", state: "Tamil Nadu" },
  { id: "madurai", name: "Madurai", state: "Tamil Nadu" },
  { id: "kochi", name: "Kochi", state: "Kerala" },
  { id: "thiruvananthapuram", name: "Thiruvananthapuram", state: "Kerala" },
  { id: "indore", name: "Indore", state: "Madhya Pradesh" },
  { id: "bhopal", name: "Bhopal", state: "Madhya Pradesh" },
  { id: "kolkata", name: "Kolkata", state: "West Bengal" },
  { id: "patna", name: "Patna", state: "Bihar" },
  { id: "guwahati", name: "Guwahati", state: "Assam" },
];

/** Rough scheduled drive times, used as the base duration per city pair. */
const ROUTE_MINUTES: Record<string, number> = {
  "delhi>jaipur": 330,
  "jaipur>delhi": 330,
  "delhi>agra": 240,
  "delhi>lucknow": 540,
  "delhi>chandigarh": 270,
  "delhi>dehradun": 330,
  "delhi>manali": 810,
  "delhi>varanasi": 780,
  "mumbai>pune": 210,
  "pune>mumbai": 210,
  "mumbai>goa": 720,
  "bengaluru>hyderabad": 480,
  "bengaluru>chennai": 360,
  "bengaluru>mysuru": 210,
  "bengaluru>kochi": 720,
  "chennai>coimbatore": 420,
  "chennai>madurai": 450,
  "hyderabad>vijayawada": 300,
  "ahmedabad>udaipur": 420,
  "indore>bhopal": 240,
  "kolkata>patna": 600,
  "kolkata>guwahati": 900,
};

const OPERATORS = ["Sharma Travels", "Neeta Tours", "VRL Coaches", "Orange Tours", "Rajdhani Roadways", "Kaveri Express"];
const BUS_TYPES = ["AC Sleeper (2+1)", "AC Seater (2+2)", "Non-AC Seater (3+2)", "AC Seater/Sleeper (2+1)"];
const DEPARTURE_HOURS = [6, 7.5, 9, 14.5, 18, 21, 22.25, 23.25];

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic trips for a route + calendar date. Date-only input, IST days. */
export function generateTrips(fromId: string, toId: string, date: string): Trip[] {
  const seed = hashString(`${fromId}>${toId}:${date}`);
  const rand = mulberry32(seed);
  const count = 4 + Math.floor(rand() * 4); // 4–7 departures
  const baseDuration =
    ROUTE_MINUTES[`${fromId}>${toId}`] ?? 300 + Math.floor(rand() * 480);

  const trips: Trip[] = [];
  for (let i = 0; i < count; i++) {
    const hour = DEPARTURE_HOURS[Math.floor(rand() * DEPARTURE_HOURS.length)]!;
    const duration = baseDuration + Math.floor(rand() * 8) * 15;
    // Date-only departures are treated as IST noon + hour offset, so the same
    // date string always produces the same instants.
    const departsAt = new Date(`${date}T00:00:00+05:30`).getTime() + hour * 3_600_000;
    const arrivesAt = departsAt + duration * 60_000;
    const fare = 45_000 + Math.floor(rand() * 17) * 5_000; // ₹450–₹1,250
    trips.push({
      id: `trp_${hashString(`${fromId}${toId}${date}${i}`).toString(36)}`,
      operatorName: OPERATORS[Math.floor(rand() * OPERATORS.length)]!,
      busType: BUS_TYPES[Math.floor(rand() * BUS_TYPES.length)]!,
      departsAt: new Date(departsAt).toISOString(),
      arrivesAt: new Date(arrivesAt).toISOString(),
      durationMinutes: duration,
      farePaise: fare,
      seatsTotal: 40,
    });
  }
  return trips.sort((a, b) => a.departsAt.localeCompare(b.departsAt));
}

/** 40 numbered seats; a few deterministically blocked. */
export function generateSeatMap(tripId: string): Seat[] {
  const rand = mulberry32(hashString(tripId));
  const blocked = new Set<number>();
  while (blocked.size < 6) blocked.add(1 + Math.floor(rand() * 40));
  return Array.from({ length: 40 }, (_, i) => ({
    no: i + 1,
    status: blocked.has(i + 1) ? ("blocked" as const) : ("available" as const),
  }));
}

export interface MockUserRecord extends User {
  password: string;
}

export const DEMO_CREDENTIALS = { email: "rider@bookmybus.in", password: "RouteDemo1" };

/** In-memory user table. The demo rider always exists; registrations add to it. */
export const USERS: Map<string, MockUserRecord> = new Map(
  [
    {
      id: "usr_demo",
      fullName: "Demo Rider",
      email: DEMO_CREDENTIALS.email,
      username: "9876543210",
      password: DEMO_CREDENTIALS.password,
    },
  ].map((u) => [u.email, u])
);

export function cityById(id: string): City | undefined {
  return CITIES.find((c) => c.id === id);
}

export const POPULAR_ROUTE_PAIRS: [string, string][] = [
  ["delhi", "jaipur"],
  ["mumbai", "pune"],
  ["bengaluru", "hyderabad"],
  ["chennai", "bengaluru"],
  ["delhi", "lucknow"],
  ["ahmedabad", "udaipur"],
];
