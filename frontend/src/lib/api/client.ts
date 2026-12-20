import { API_PREFIX, MOCK_MODE, REQUEST_TIMEOUT_MS } from "./config";
import { ApiError, type ApiErrorCode } from "./types";

interface RequestOptions {
  idempotencyKey?: string;
  method?: "GET" | "POST" | "DELETE";
  body?: unknown;
  query?: Record<string, string | undefined>;
  signal?: AbortSignal;
}

function codeForStatus(status: number): ApiErrorCode {
  if (status === 400 || status === 422) return "bad_request";
  if (status === 401) return "unauthorized";
  if (status === 403) return "forbidden";
  if (status === 404) return "not_found";
  if (status === 409) return "conflict";
  if (status === 410) return "gone";
  if (status === 503) return "unavailable";
  if (status >= 500) return "server";
  return "unknown";
}

function buildUrl(path: string, query?: RequestOptions["query"]): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== "") search.set(key, value);
  }
  const qs = search.toString();
  return `${API_PREFIX}${path}${qs ? `?${qs}` : ""}`;
}

/**
 * Single entry point for every browser API call.
 * - Same-origin only, cookies included (sessions are httpOnly cookies owned by
 *   FastAPI — tokens never touch web storage).
 * - Errors are normalized to ApiError with a stable code.
 * - With mock mode on, requests are answered by src/lib/api/mock instead of
 *   the network (dynamically imported so it never ships to production).
 */
export async function apiFetch<T>(path: string, options: RequestOptions = {}): Promise<T> {
  const { method = "GET", body, query, signal } = options;

  if (MOCK_MODE) {
    const mock = await import("./mock");
    return mock.mockRequest<T>(path, { method, body, query });
  }

  const url = buildUrl(path, query);
  const timeoutController = new AbortController();
  const timer = setTimeout(() => timeoutController.abort(), REQUEST_TIMEOUT_MS);
  const effectiveSignal = signal ?? timeoutController.signal;

  let response: Response;
  try {
    response = await fetch(url, {
      method,
      headers: {
        "X-Requested-With": "BookMyBus",
        ...(body !== undefined && {"Content-Type":"application/json"}),
        ...(options.idempotencyKey && {"Idempotency-Key":options.idempotencyKey}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      credentials: "include",
      cache: "no-store", // authenticated responses must not be cached
      signal: effectiveSignal,
    });
  } catch (error) {
    if (signal?.aborted) throw error; // caller-initiated cancellation
    throw new ApiError("network", "Network request failed");
  } finally {
    clearTimeout(timer);
  }

  if (response.status === 204) return undefined as T;

  const payload: unknown = await response.json().catch(() => undefined);
  if (!response.ok) {
    const problem = (payload ?? {}) as { code?: ApiErrorCode; detail?:string; message?: string };
    throw new ApiError(
      problem.code ?? codeForStatus(response.status),
      problem.message ?? (typeof problem.detail === "string" ? problem.detail : "Please check your details and try again."),
      response.status
    );
  }
  return payload as T;
}
