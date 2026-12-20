"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { RefreshCcw, SearchX } from "lucide-react";
import {
  SearchForm,
  type SearchFormDefaults,
} from "@/components/search/search-form";
import { TripCard } from "@/components/trips/trip-card";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { tripsApi } from "@/lib/api";
import { ApiError, apiErrorMessage } from "@/lib/api/types";
import { formatDateLabel } from "@/lib/format";

export default function SearchPage() {
  return (
    <Suspense fallback={<ResultsFallback />}>
      <SearchResults />
    </Suspense>
  );
}

function titleCase(id: string): string {
  return id.charAt(0).toUpperCase() + id.slice(1);
}

function SearchResults() {
  const searchParams = useSearchParams();

  const [retryToken, setRetryToken] = useState(0);
  const [sort, setSort] = useState("time");
  const [kind, setKind] = useState("");

  const from = searchParams.get("from") ?? "";
  const to = searchParams.get("to") ?? "";
  const date = searchParams.get("date") ?? "";
  const fromName = searchParams.get("fromName") || titleCase(from);
  const toName = searchParams.get("toName") || titleCase(to);
  const hasQuery = Boolean(
    from &&
    to &&
    /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    Number.isFinite(Date.parse(date)),
  );

  const trips = useQuery({
    queryKey: ["trips", from, to, date, retryToken],
    queryFn: () => tripsApi.search({ fromId: from, toId: to, date }),
    enabled: hasQuery,
    staleTime: 0,
  });

  if (!hasQuery) {
    return (
      <CenteredCard
        title="Pick a route first"
        body="Choose your cities and a travel date to see departures."
        action={
          <Button variant="cta" asChild>
            <Link href="/">Back to search</Link>
          </Button>
        }
      />
    );
  }

  const options = Array.from(new Set(trips.data?.map((t) => t.busType)));
  const visible = (trips.data ?? [])
    .filter((t) => !kind || !options.includes(kind) || t.busType === kind)
    .sort((a, b) =>
      sort === "price"
        ? a.farePaise - b.farePaise
        : sort === "availability"
          ? (b.availableSeats ?? 0) - (a.availableSeats ?? 0)
          : a.departsAt.localeCompare(b.departsAt),
    );
  const defaults: SearchFormDefaults = {
    from: { id: from, name: fromName, state: "" },
    to: { id: to, name: toName, state: "" },
    date,
  };

  return (
    <div className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
      <SearchForm
        key={searchParams.toString()}
        variant="inline"
        defaults={defaults}
      />

      <div className="mt-6 space-y-3">
        {trips.isPending && (
          <>
            <Skeleton className="h-4 w-48" aria-hidden="true" />
            {[0, 1, 2, 3].map((i) => (
              <TripCardSkeleton key={i} />
            ))}
          </>
        )}

        {trips.isError && (
          <TripError
            error={trips.error}
            onRetry={() => setRetryToken((t) => t + 1)}
          />
        )}

        {trips.data && (
          <>
            {trips.data.length > 0 && (
              <div className="flex flex-wrap items-center gap-3">
                <select
                  aria-label="Bus type"
                  className="min-h-11 rounded-lg border bg-white px-3"
                  value={options.includes(kind) ? kind : ""}
                  onChange={(e) => setKind(e.target.value)}
                >
                  <option value="">All buses</option>
                  {options.map((k) => (
                    <option key={k}>{k}</option>
                  ))}
                </select>
                <select
                  aria-label="Sort departures"
                  className="min-h-11 rounded-lg border bg-white px-3"
                  value={sort}
                  onChange={(e) => setSort(e.target.value)}
                >
                  <option value="time">Earliest departure</option>
                  <option value="price">Lowest fare</option>
                  <option value="availability">Most seats</option>
                </select>
              </div>
            )}
            <p aria-live="polite" className="text-sm text-muted-foreground">
              {trips.data.length === 0
                ? "No departures found"
                : `${visible.length} ${visible.length === 1 ? "departure" : "departures"} found`}{" "}
              · {fromName} to {toName} · {formatDateLabel(date)}
            </p>
            {trips.data.length === 0 ? (
              <Card>
                <CardContent className="flex flex-col items-center gap-3 p-10 text-center">
                  <span className="grid size-12 place-items-center rounded-full bg-secondary text-secondary-foreground">
                    <SearchX aria-hidden="true" className="size-5" />
                  </span>
                  <h2 className="font-heading text-lg font-bold">
                    No buses on this route that day
                  </h2>
                  <p className="max-w-sm text-sm text-muted-foreground">
                    Choose a date within the next 14 days or try a different
                    route.
                  </p>
                </CardContent>
              </Card>
            ) : (
              visible.map((trip) => (
                <TripCard
                  key={trip.id}
                  trip={trip}
                  fromName={fromName}
                  toName={toName}
                />
              ))
            )}
          </>
        )}
      </div>
    </div>
  );
}

function TripError({
  error,
  onRetry,
}: {
  error: unknown;
  onRetry: () => void;
}) {
  const isAuthError = error instanceof ApiError && error.status === 401;
  return (
    <Card>
      <CardContent className="flex flex-col items-start gap-3 p-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-semibold">
            {isAuthError
              ? "Your session has ended"
              : "Couldn't load departures"}
          </h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {apiErrorMessage(error)}
          </p>
        </div>
        {isAuthError ? (
          <Button variant="cta" asChild>
            <Link href="/login">Sign in again</Link>
          </Button>
        ) : (
          <Button variant="outline" onClick={onRetry}>
            <RefreshCcw aria-hidden="true" />
            Try again
          </Button>
        )}
      </CardContent>
    </Card>
  );
}

function TripCardSkeleton() {
  return (
    <Card aria-hidden="true">
      <CardContent className="grid gap-4 p-5 sm:grid-cols-[1fr_auto] sm:items-center sm:gap-6">
        <div className="space-y-3">
          <Skeleton className="h-5 w-48" />
          <div className="flex items-center gap-3">
            <Skeleton className="h-8 w-14" />
            <Skeleton className="h-px flex-1" />
            <Skeleton className="h-8 w-14" />
          </div>
          <Skeleton className="h-3 w-24" />
        </div>
        <div className="flex items-center justify-between gap-4 sm:flex-col sm:items-end">
          <Skeleton className="h-8 w-24" />
          <Skeleton className="h-10 w-32 rounded-md" />
        </div>
      </CardContent>
    </Card>
  );
}

function CenteredCard({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="mx-auto w-full max-w-lg px-4 py-16 sm:px-6">
      <Card>
        <CardContent className="flex flex-col items-center gap-3 p-8 text-center">
          <h1 className="font-heading text-xl font-bold">{title}</h1>
          <p className="max-w-sm text-sm text-muted-foreground">{body}</p>
          {action}
        </CardContent>
      </Card>
    </div>
  );
}

function ResultsFallback() {
  return (
    <div
      aria-hidden="true"
      className="mx-auto w-full max-w-4xl space-y-3 px-4 py-8 sm:px-6"
    >
      <Skeleton className="h-24 w-full rounded-xl" />
      {[0, 1, 2, 3].map((i) => (
        <Skeleton key={i} className="h-32 w-full rounded-xl" />
      ))}
    </div>
  );
}
