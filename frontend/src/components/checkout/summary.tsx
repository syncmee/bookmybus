import Image from "next/image";
import { ArrowRight, Download, TicketCheck } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { RouteLine } from "@/components/brand/route-line";
import {
  formatDateLabel,
  formatDuration,
  formatINR,
  formatTime,
} from "@/lib/format";
import type { Journey, Reservation } from "@/lib/api/checkout";

export function Summary({
  trip,
  seats,
  quote,
}: {
  trip: Journey;
  seats: number[];
  quote?: number;
}) {
  return (
    <section aria-label="Journey summary" className="booking-panel">
      <div className="relative mb-4 h-24 overflow-hidden rounded-xl">
        <Image src="/travel/coaches.webp" alt="" fill loading="eager" sizes="(max-width: 760px) 100vw, 485px" className="object-cover" />
      </div>
      <div className="flex flex-wrap justify-between gap-2">
        <strong>{trip.operator}</strong>
        <span className="text-sm text-primary">{trip.bus_type}</span>
      </div>
      <div className="my-5 flex items-center justify-between gap-3">
        <div>
          <strong className="text-xl">{formatTime(trip.departs_at)}</strong>
          <p>{trip.origin}</p>
          <small>{formatDateLabel(trip.departs_at)}</small>
        </div>
        <div className="flex-1 text-center text-sm text-muted-foreground">
          <RouteLine from="" to="" marker showLabels={false} className="mb-3" />
          {formatDuration(trip.duration_minutes)}
        </div>
        <div className="text-right">
          <strong className="text-xl">{formatTime(trip.arrives_at)}</strong>
          <p>{trip.destination}</p>
          <small>{formatDateLabel(trip.arrives_at)}</small>
        </div>
      </div>
      <dl className="space-y-3 border-t pt-4">
        <div className="flex justify-between gap-4">
          <dt>Seats</dt>
          <dd className="text-right font-bold" aria-live="polite">
            {seats.join(", ") || "None selected"}
          </dd>
        </div>
        <div className="flex justify-between">
          <dt>Fare per seat</dt>
          <dd>
            {formatINR(
              quote !== undefined && seats.length
                ? quote / seats.length
                : trip.fare_paise,
            )}
          </dd>
        </div>
        <div className="flex items-center justify-between border-t pt-4 font-bold">
          <dt>{quote === undefined ? "Estimated total" : "Total fare"}</dt>
          <dd className="font-heading text-2xl">
            {formatINR(quote ?? trip.fare_paise * seats.length)}
          </dd>
        </div>
      </dl>
    </section>
  );
}

export function Receipt({ booking }: { booking: Reservation }) {
  const confirmed = booking.status === "confirmed";
  return (
    <div className="checkout mx-auto max-w-xl px-4 py-10">
      <div className="mb-6 text-center" data-confirmed={confirmed} role="status">
        <TicketCheck className="mx-auto mb-3 size-10 text-primary" />
        <h1>{confirmed ? "Demo booking confirmed" : "Booking cancelled"}</h1>
        <p className="mt-2">
          No payment was collected. This ticket is for testing only.
        </p>
      </div>
      <section className="booking-panel">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2>{booking.passenger}</h2>
          <span className="text-sm">
            PNR <strong>{booking.pnr}</strong>
          </span>
        </div>
        <p className="mt-3">
          {booking.boarding_point || booking.trip.origin}{" "}
          <ArrowRight className="inline size-4" />{" "}
          {booking.dropping_point || booking.trip.destination}
        </p>
      </section>
      <Summary
        trip={booking.trip}
        seats={booking.seats}
        quote={booking.total_paise}
      />
      <div className="mt-5 flex flex-wrap gap-3">
        {confirmed && (
          <Button variant="cta" asChild>
            <a href={"/api/v1/bookings/" + booking.id + "/ticket"}>
              <Download />
              Download ticket
            </a>
          </Button>
        )}
        <Button variant="outline" asChild>
          <Link href="/trips">My trips</Link>
        </Button>
      </div>
    </div>
  );
}
