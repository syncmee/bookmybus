"use client";

import Link from "next/link";
import { Ticket as TicketIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { RouteLine } from "@/components/brand/route-line";
import {useQuery} from "@tanstack/react-query";
import {bookingsApi} from "@/lib/api";
import {formatINR,formatDateLabel,formatTime} from "@/lib/format";
import { useMe } from "@/hooks/use-auth";

export default function TripsPage() {
  const { isPending, data: user } = useMe();

  const bookings=useQuery({
    queryKey:["bookings",user?.id],
    queryFn:bookingsApi.list,
    enabled:Boolean(user),
    staleTime:0
  });
  return (
    <div className="mx-auto w-full max-w-3xl px-4 py-10 sm:px-6 sm:py-14">
      <h1 className="font-heading text-2xl font-bold tracking-tight">My trips</h1>

      {isPending || (user && bookings.isPending) ? (
        <div aria-hidden="true" className="mt-6 space-y-3">
          <Skeleton className="h-28 w-full rounded-xl" />
          <Skeleton className="h-28 w-full rounded-xl" />
        </div>
      ) : !user ? (
        <Card className="mt-6">
          <CardContent className="flex flex-col items-center gap-3 p-8 text-center">
            <h2 className="font-heading text-lg font-bold">Sign in to see your trips</h2>
            <p className="max-w-sm text-sm text-muted-foreground">
              Trips are tied to your rider account, so they follow you across devices.
            </p>
            <Button variant="cta" asChild>
              <Link href="/login?next=%2Ftrips">Sign in</Link>
            </Button>
          </CardContent>
        </Card>
      ) : bookings.isError ? (
        <div role="alert" className="mt-6">Could not load trips. <Button variant="outline" onClick={()=>bookings.refetch()}>Try again</Button></div>
      ) : bookings.data?.length ? (
        <ul className="mt-6 space-y-5">{bookings.data.map(b=>(
          <li key={b.id} className="rounded-xl border bg-card p-5">
            <div className="flex flex-wrap justify-between gap-3">
              <h2 className="font-heading text-lg font-bold">{b.trip.origin} → {b.trip.destination}</h2>
              <span className="capitalize">{b.status}</span>
            </div>
            <p>{formatDateLabel(b.trip.departs_at)} · {formatTime(b.trip.departs_at)} IST · {b.trip.operator}</p>
            <p className="mt-1 text-muted-foreground">Seats {b.seats.join(", ")} · {formatINR(b.total_paise)}</p>
            <div className="mt-4 flex flex-wrap items-center justify-between gap-3 border-t pt-4">
              <span className="text-sm">PNR {b.pnr}</span>
              {b.status==="confirmed"&&<a className="text-primary underline" href={"/api/v1/bookings/"+b.id+"/ticket"}>Download ticket</a>}
            </div>
          </li>
        ))}</ul>
      ) : (
        <Card className="mt-6">
          <CardContent className="flex flex-col items-center gap-4 p-10 text-center">
            <span className="grid size-12 place-items-center rounded-full bg-secondary text-secondary-foreground">
              <TicketIcon aria-hidden="true" className="size-5" />
            </span>
            <h2 className="font-heading text-lg font-bold">No trips yet</h2>
            <RouteLine from="Home" to="Your first journey" marker className="max-w-64" />
            <p className="max-w-sm text-sm text-muted-foreground">
              Your confirmed journeys and tickets will appear here.
            </p>
            <Button variant="cta" asChild>
              <Link href="/">Find a bus</Link>
            </Button>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
