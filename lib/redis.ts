import { Redis } from "@upstash/redis";
import { env } from "node:process";

// Server-side tools load the ignored root .env with Node's --env-file flag.
if (!env.UPSTASH_REDIS_REST_URL || !env.UPSTASH_REDIS_REST_TOKEN) {
  throw new Error("Set UPSTASH_REDIS_REST_URL and UPSTASH_REDIS_REST_TOKEN");
}

export const redis = Redis.fromEnv();
