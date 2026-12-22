"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Timer, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useMe } from "@/hooks/use-auth";
import { tripsApi } from "@/lib/api";
import { formatINR } from "@/lib/format";
import {
  checkoutApi,
  type Details,
  type Reservation,
  type Rider,
} from "@/lib/api/checkout";
import { ApiError, apiErrorMessage, type User } from "@/lib/api/types";
import { SeatMap } from "./seat-map";
import { Summary, Receipt } from "./summary";

type Props = { id: number; initialSeats: number[]; resume: string };

export function Checkout(props: Props) {
  const me = useMe();
  const details = useQuery({
    queryKey: ["details", props.id],
    queryFn: () => checkoutApi.details(props.id),
  });
  const restored = useQuery({
    queryKey: ["restore", me.data?.id, props.resume],
    queryFn: () => checkoutApi.restore(props.resume),
    enabled: Boolean(me.data && props.resume),
    retry: false,
    gcTime: 0,
  });
  if (
    me.isPending ||
    details.isPending ||
    (props.resume && me.data && restored.isPending)
  )
    return (
      <p role="status" className="p-12 text-center">
        Loading journey…
      </p>
    );
  if (!details.data || (restored.data && restored.data.trip.id !== props.id))
    return (
      <p role="alert" className="p-12 text-center">
        Journey unavailable.{" "}
        <Link className="underline" href="/">
          Search again
        </Link>
      </p>
    );
  if (props.resume && !me.data)
    return (
      <p className="p-12 text-center">
        <Link
          className="underline"
          href={
            "/login?next=" +
            encodeURIComponent("/book/" + props.id + "?hold=" + props.resume)
          }
        >
          Sign in to resume your booking
        </Link>
      </p>
    );
  if (
    restored.isError &&
    !(restored.error instanceof ApiError && restored.error.status === 410)
  )
    return (
      <p role="alert" className="p-12 text-center">
        Could not restore this hold.{" "}
        <Link href="/trips" className="underline">
          Check My trips
        </Link>
      </p>
    );
  return (
    <Flow
      key={me.data?.id ?? "guest"}
      trip={details.data}
      initialSeats={props.initialSeats}
      saved={restored.data}
      expired={restored.isError}
      user={me.data}
    />
  );
}

function Flow({
  trip,
  initialSeats,
  saved,
  expired,
  user,
}: {
  trip: Details;
  initialSeats: number[];
  saved?: Reservation;
  expired: boolean;
  user?: User;
}) {
  const cache = useQueryClient();
  const [hold, setHold] = useState(saved);
  const [selected, setSelected] = useState(initialSeats);
  const [rider, setRider] = useState<Rider>({
    passenger: user?.fullName ?? "",
    boarding_point: "",
    dropping_point: "",
  });
  const [review, setReview] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState(
    expired ? "Your hold expired. Please choose seats again." : "",
  );
  const [loginRequired, setLoginRequired] = useState(false);
  const requestKey = useRef("");
  const [now, setNow] = useState(() => Math.floor(Date.now() / 1000));
  const inventory = useQuery({
    queryKey: ["seats", trip.id],
    queryFn: () => tripsApi.seats(String(trip.id)),
    enabled: !hold,
    refetchInterval: hold ? false : 15000,
    staleTime: 0,
  });
  const left = hold ? Math.max(0, hold.expires_at - now) : 0;
  const ended = hold?.status === "held" && !left;
  const path = "/book/" + trip.id;
  const seats = inventory.data?.seats ?? [];
  const valid = selected.filter((n) =>
    seats.some((s) => s.no === n && s.status === "available"),
  );
  const taken = selected.filter((n) => !valid.includes(n));
  const guestReturn = path + "?seats=" + valid.join(",");
  const search =
    "/search?" +
    new URLSearchParams({
      from: trip.origin,
      to: trip.destination,
      date: trip.date,
    });

  useEffect(() => {
    if (hold?.status !== "held") return;
    const tick = () => setNow(Math.floor(Date.now() / 1000));
    const immediate = setTimeout(tick, 0);
    const timer = setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearTimeout(immediate);
      clearInterval(timer);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [hold]);

  function changeHold(value?: Reservation) {
    window.history.replaceState(
      null,
      "",
      value ? path + "?hold=" + value.id : path,
    );
    setHold(value);
    setReview(false);
    requestKey.current = "";
    void cache.invalidateQueries({ queryKey: ["trips"] });
    if (!value) {
      setSelected([]);
      void inventory.refetch();
    }
    window.scrollTo(0, 0);
  }

  async function submit(action: "hold" | "release" | "confirm") {
    if (busy) return;
    setBusy(true);
    setMessage("");
    try {
      if (action === "hold") {
        if (!valid.length || taken.length) return;
        requestKey.current ||= crypto.randomUUID();
        const result = await checkoutApi.hold(
          trip.id,
          valid,
          requestKey.current,
        );
        changeHold(result);
        if (result.total_paise !== trip.fare_paise * valid.length)
          setMessage(
            "The fare changed. Check the new total before confirming.",
          );
      } else if (action === "release" && hold) {
        await checkoutApi.release(hold.id);
        changeHold();
      } else if (action === "confirm" && hold && !ended) {
        const result = await checkoutApi.confirm(hold.id, {
          ...rider,
          passenger: rider.passenger.trim(),
        });
        changeHold(result);
        void cache.invalidateQueries({ queryKey: ["bookings"] });
      }
    } catch (error) {
      if (error instanceof ApiError && error.status === 401) {
        setLoginRequired(true);
        setMessage("Sign in again to continue.");
      } else if (error instanceof ApiError && error.status === 409) {
        if (action === "hold") {
          requestKey.current = "";
          setMessage(
            "Availability changed. Please check the updated seat map.",
          );
          await inventory.refetch();
        } else {
          try {
            changeHold(await checkoutApi.restore(hold!.id));
          } catch (e) {
            if (e instanceof ApiError && e.status === 410) {
              changeHold();
              setMessage("Your hold expired. Please choose seats again.");
            } else setMessage("Check My trips before trying again.");
          }
        }
      } else if (error instanceof ApiError && error.status === 403) {
        setMessage("Demo checkout is unavailable. No payment was taken.");
      } else {
        setMessage(
          action === "confirm"
            ? "Confirmation could not be verified. Check My trips before retrying."
            : apiErrorMessage(error),
        );
      }
    } finally {
      setBusy(false);
    }
  }

  if (hold && hold.status !== "held") return <Receipt booking={hold} />;
  const step = review ? 2 : hold ? 1 : 0;
  const next = encodeURIComponent(
    hold ? path + "?hold=" + hold.id : guestReturn,
  );
  const stops = [
    ["boarding_point", "Boarding point", trip.boarding_points],
    ["dropping_point", "Drop-off point", trip.dropping_points],
  ] as const;
  const signIn = (
    <Button variant="cta" asChild>
      <Link href={"/login?next=" + next}>
        Sign in to continue <ArrowRight />
      </Link>
    </Button>
  );
  return (
    <div className="checkout mx-auto max-w-5xl px-4 py-6 sm:px-6 sm:py-9">
      <Link
        className="inline-flex items-center gap-2 text-sm font-semibold text-primary"
        href={search}
      >
        <ArrowLeft size={16} /> All departures
      </Link>
      <div className="mb-6 mt-3 flex flex-wrap items-center justify-between gap-4">
        <h1>
          {trip.origin} → {trip.destination}
        </h1>
        <ol className="booking-steps">
          {["Seats", "Details", "Review"].map((label, i) => (
            <li key={label} aria-current={step === i ? "step" : undefined}>
              <span>{i < step ? <Check size={15} /> : i + 1}</span>
              {label}
            </li>
          ))}
        </ol>
      </div>
      {message && (
        <p className="booking-alert" role="alert">
          {message}{" "}
          {hold && (
            <Link className="underline" href="/trips">
              My trips
            </Link>
          )}
        </p>
      )}
      <div className="booking-grid">
        <div className="min-w-0">
          {!hold ? (
            inventory.isPending ? (
              <div className="booking-panel" role="status">
                <p>Loading seats…</p>
                <div className="mx-auto mt-4 h-72 max-w-xs animate-pulse rounded-3xl bg-muted" aria-hidden />
              </div>
            ) : inventory.isError ? (
              <button
                className="booking-panel"
                onClick={() => inventory.refetch()}
              >
                Seats unavailable. Try again
              </button>
            ) : (
              <SeatMap
                seats={seats}
                selected={valid}
                busy={busy}
                fetching={inventory.isFetching}
                sleeper={trip.bus_type.includes("Sleeper")}
                refresh={() => inventory.refetch()}
                toggle={(n) => {
                  requestKey.current = "";
                  setMessage("");
                  setSelected(
                    valid.includes(n)
                      ? valid.filter((v) => v !== n)
                      : [...valid, n].sort((a, b) => a - b),
                  );
                }}
              />
            )
          ) : ended ? (
            <div role="alert" className="booking-panel">
              <h2>Your hold expired</h2>
              <p className="my-4">
                Choose seats again. Your passenger details will stay on this
                page.
              </p>
              <Button disabled={busy} onClick={() => changeHold()}>
                Choose seats again
              </Button>
            </div>
          ) : review ? (
            <section className="booking-panel">
              <h2>Review your booking</h2>
              <dl className="my-6 space-y-5">
                {[
                  ["Lead passenger", rider.passenger],
                  ["Boarding point", rider.boarding_point],
                  ["Drop-off point", rider.dropping_point],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-sm text-muted-foreground">{label}</dt>
                    <dd className="font-bold">{value}</dd>
                  </div>
                ))}
              </dl>
              <Button
                variant="outline"
                disabled={busy}
                onClick={() => setReview(false)}
              >
                Edit details
              </Button>
              <p className="mt-6 rounded-xl bg-secondary p-4 text-sm">
                Demo booking only. No payment will be collected and the ticket
                cannot be used for travel.
              </p>
            </section>
          ) : (
            <form
              className="booking-panel rider"
              id="rider"
              onSubmit={(e) => {
                e.preventDefault();
                if (!rider.passenger.trim()) return;
                setReview(true);
                setMessage("");
                window.scrollTo(0, 0);
              }}
            >
              <h2>Passenger details</h2>
              <label>
                Lead passenger
                <input
                  required
                  pattern=".*\S.*"
                  title="Enter a name"
                  maxLength={100}
                  autoComplete="name"
                  value={rider.passenger}
                  onChange={(e) =>
                    setRider({ ...rider, passenger: e.target.value })
                  }
                />
              </label>
              <p className="text-sm text-muted-foreground">
                One name covers all seats in this booking.
              </p>
              {stops.map(([field, label, choices]) => (
                <label key={field}>
                  {label}
                  <select
                    required
                    value={rider[field]}
                    onChange={(e) =>
                      setRider({ ...rider, [field]: e.target.value })
                    }
                  >
                    <option value="">Select a stop</option>
                    {choices.map((stop) => (
                      <option key={stop}>{stop}</option>
                    ))}
                  </select>
                </label>
              ))}
            </form>
          )}
        </div>
        <aside>
          {hold && !ended && (
            <div className="hold-time">
              <Timer size={18} /> Seats held for
              <strong role="timer">
                {Math.floor(left / 60)}:{String(left % 60).padStart(2, "0")}
              </strong>
            </div>
          )}
          <Summary
            trip={trip}
            seats={hold?.seats ?? valid}
            quote={hold?.total_paise}
          />
          {!hold && taken.length > 0 && !inventory.isPending && (
            <p role="alert" className="booking-alert">
              Unavailable seats: {taken.join(", ")}. Choose again or{" "}
              <button
                className="underline"
                onClick={() => {
                  requestKey.current = "";
                  setSelected(valid);
                }}
              >
                remove unavailable seats
              </button>
              .
            </p>
          )}
          {!ended && (
            <div
              className={"booking-actions" + (!hold ? " select-actions" : "")}
            >
              {!hold && (
                <div className="quick-fare">
                  <span>
                    {valid.length} {valid.length === 1 ? "seat" : "seats"}
                  </span>
                  <strong>{formatINR(trip.fare_paise * valid.length)}</strong>
                </div>
              )}
              {loginRequired ? (
                signIn
              ) : !hold ? (
                !user && valid.length > 0 && !taken.length ? (
                  signIn
                ) : (
                  <Button
                    variant="cta"
                    disabled={
                      !valid.length ||
                      !!taken.length ||
                      busy ||
                      inventory.isError
                    }
                    onClick={() => submit("hold")}
                  >
                    {busy ? "Holding seats…" : "Hold seats"} <ArrowRight />
                  </Button>
                )
              ) : review ? (
                <Button
                  variant="cta"
                  disabled={busy}
                  onClick={() => submit("confirm")}
                >
                  {busy ? "Confirming…" : "Confirm demo booking"}
                </Button>
              ) : (
                <Button
                  variant="cta"
                  type="submit"
                  form="rider"
                  disabled={busy}
                >
                  Review booking <ArrowRight />
                </Button>
              )}
              {hold && !loginRequired ? (
                <Button
                  variant="outline"
                  disabled={busy}
                  onClick={() => submit("release")}
                >
                  Release and change seats
                </Button>
              ) : (
                !hold && (
                  <p className="text-center text-sm text-muted-foreground">
                    Your 5-minute hold starts when you request it.
                  </p>
                )
              )}
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
