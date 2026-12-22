import Image from "next/image";
import { Badge } from "@/components/ui/badge";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { MOCK_MODE } from "@/lib/api/config";

import { Card, CardContent } from "@/components/ui/card";
import { RouteLine } from "@/components/brand/route-line";
import {
  dayOffsetLabel,
  formatDuration,
  formatINR,
  formatTime,
} from "@/lib/format";
import type { Trip } from "@/lib/api/types";

interface TripCardProps {
  trip: Trip;
  fromName: string;
  toName: string;
}

/**
 * One departure. Consistent positions for the numbers riders compare:
 * departure, arrival (+day offset), duration, bus type, fare per seat.
 */
export function TripCard({ trip, fromName, toName }: TripCardProps) {
  const overnight = dayOffsetLabel(trip.departsAt, trip.arrivesAt);

  return (
    <Card className="departure py-0">
      <CardContent className="grid gap-4 p-4 sm:grid-cols-[1fr_auto] sm:items-center sm:gap-6 sm:p-5 lg:grid-cols-[150px_1fr_auto]">
        <div className="relative h-24 overflow-hidden rounded-xl sm:col-span-2 lg:col-span-1 lg:h-full lg:min-h-36">
          <Image src={trip.busType.toLowerCase().includes("sleeper") ? "/travel/coaches.webp" : "/travel/mountain-road.webp"} alt="" fill loading="eager" sizes="(max-width: 780px) 100vw, (max-width: 1023px) 780px, 380px" className="object-cover" />
        </div>
        <div className="min-w-0 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-heading text-xl font-bold">{trip.operatorName}</span>
            <Badge variant="secondary" className="font-medium">
              {trip.busType}
            </Badge>
          </div>

          <div className="flex items-center gap-3">
            <div className="shrink-0">
              <div className="tnum font-heading text-2xl font-bold leading-tight">
                {formatTime(trip.departsAt)}
              </div>
              <div className="truncate text-xs text-muted-foreground">
                {fromName}
              </div>
            </div>
            <RouteLine
              from=""
              to=""
              showLabels={false}
              className="min-w-12 flex-1"
            />
            <div className="shrink-0 text-right">
              <div className="tnum font-heading text-2xl font-bold leading-tight">
                {formatTime(trip.arrivesAt)}
                {overnight && (
                  <span className="ms-1.5 rounded-full bg-secondary px-1.5 py-0.5 align-middle text-[11px] font-medium text-secondary-foreground">
                    {overnight}
                  </span>
                )}
              </div>
              <div className="truncate text-xs text-muted-foreground">
                {toName}
              </div>
            </div>
          </div>

          <div className="tnum text-xs text-muted-foreground">
            {formatDuration(trip.durationMinutes)} journey
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 sm:flex-col sm:items-end sm:justify-center">
          <div className="text-right">
            <div className="text-[11px] text-muted-foreground">
              Fare per seat
            </div>
            <div className="tnum font-heading text-xl font-bold">
              {formatINR(trip.farePaise)}
            </div>
          </div>
          <p className="rounded-lg bg-secondary px-3 py-2 text-sm font-semibold text-primary">
            {trip.availableSeats === undefined
              ? trip.seatsTotal + " seats"
              : trip.availableSeats === 0
                ? "Sold out"
                : trip.availableSeats + " seats available"}
          </p>
          {!MOCK_MODE && trip.availableSeats !== 0 && (
            <Button variant="cta" asChild className="h-11 w-full sm:w-auto">
              <Link href={`/book/${trip.id}`}>Choose seats</Link>
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
