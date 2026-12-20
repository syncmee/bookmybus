import { notFound } from "next/navigation";
import { Checkout } from "@/components/checkout/checkout";
import "./checkout.css";

export const metadata = {
  title: "Book your journey",
  robots: { index: false },
};

export default async function BookingPage({
  params,
  searchParams,
}: {
  params: Promise<{ tripId: string }>;
  searchParams: Promise<{ seats?: string; hold?: string }>;
}) {
  const { tripId } = await params;
  const { seats, hold } = await searchParams;
  if (!/^[1-9]\d{0,8}$/.test(tripId)) notFound();
  const initialSeats =
    typeof seats === "string"
      ? Array.from(
          new Set(
            seats
              .split(",")
              .map(Number)
              .filter((n) => Number.isInteger(n) && n > 0 && n <= 40),
          ),
        )
      : [];
  const resume =
    typeof hold === "string" && /^[a-f0-9-]{36}$/.test(hold) ? hold : "";
  return (
    <Checkout
      key={tripId}
      id={Number(tripId)}
      initialSeats={initialSeats}
      resume={resume}
    />
  );
}
