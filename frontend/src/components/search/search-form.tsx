"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { ArrowLeftRight, LoaderCircle, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { CityCombobox } from "./city-combobox";

import { istToday, parseLocalDate } from "@/lib/format";
import { searchSchema } from "@/lib/validation";
import type { City } from "@/lib/api/types";

export interface SearchFormDefaults {
  from: City | null;
  to: City | null;
  date?: string;
}

/** YYYY-MM-DD for a date N days from today (IST). */
function isoDaysFromToday(days: number): string {
  const d = parseLocalDate(istToday());
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

interface SearchFormProps {
  variant?: "hero" | "inline";
  defaults?: SearchFormDefaults;
  autoFocus?: boolean;
}

/**
 * The one search form, used on the homepage (hero) and above results (inline,
 * per the brief: From, To, swap and date stay editable after submission).
 */
export function SearchForm({ variant = "hero", defaults, autoFocus = false }: SearchFormProps) {
  const [pending, startTransition] = useTransition();
  const [swaps, setSwaps] = useState(0);
  const router = useRouter();
  const [from, setFrom] = useState<City | null>(defaults?.from ?? null);
  const [to, setTo] = useState<City | null>(defaults?.to ?? null);
  const [date, setDate] = useState(defaults?.date ?? isoDaysFromToday(1));
  const [errors, setErrors] = useState<{ fromId?: string; toId?: string; date?: string }>({});

  function swap() {
    setSwaps((count) => count + 1);
    setFrom(to);
    setTo(from);
    setErrors((e) => ({ ...e, fromId: undefined, toId: undefined }));
  }

  function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    const parsed = searchSchema.safeParse({
      fromId: from?.id ?? "",
      toId: to?.id ?? "",
      date,
    });
    if (!parsed.success) {
      const next: typeof errors = {};
      for (const issue of parsed.error.issues) {
        const key = issue.path[0] as keyof typeof errors | undefined;
        if (key && !next[key]) next[key] = issue.message;
      }
      setErrors(next);
      return;
    }
    setErrors({});
    const params = new URLSearchParams({
      from: parsed.data.fromId,
      to: parsed.data.toId,
      date: parsed.data.date,
      fromName: from?.name ?? parsed.data.fromId,
      toName: to?.name ?? parsed.data.toId,
    });
    startTransition(() => router.push(`/search?${params.toString()}`));
  }

  return (
    <Card className="search-card">
      <CardContent className="p-5">
        <form onSubmit={handleSubmit} noValidate className={"journey-form "+variant}>
          <div className="cities">
            <Field data-invalid={errors.fromId ? "" : undefined}>
              <FieldLabel htmlFor="search-from">From</FieldLabel>
              <CityCombobox
                id="search-from"
                label="Departure city"
                value={from}
                onChange={(city) => {
                  setFrom(city);
                  setErrors((e) => ({ ...e, fromId: undefined, toId: undefined }));
                }}
                invalid={Boolean(errors.fromId)}
                autoFocus={autoFocus}
              />
              {errors.fromId && <FieldError>{errors.fromId}</FieldError>}
            </Field>

            <div className="swap">
              <Button
                type="button"
                variant="outline"
                size="icon"
                onClick={swap}
                aria-label="Swap departure and destination"
                className="rounded-full"
              >
                <ArrowLeftRight aria-hidden="true" style={{ rotate: `${swaps * 180}deg` }} />
              </Button>
            </div>

            <Field data-invalid={errors.toId ? "" : undefined}>
              <FieldLabel htmlFor="search-to">To</FieldLabel>
              <CityCombobox
                id="search-to"
                label="Destination city"
                value={to}
                onChange={(city) => {
                  setTo(city);
                  setErrors((e) => ({ ...e, toId: undefined }));
                }}
                invalid={Boolean(errors.toId)}
              />
              {errors.toId && <FieldError>{errors.toId}</FieldError>}
            </Field>
          </div>

          <div className="dates">
            <Field data-invalid={errors.date ? "" : undefined}>
              <FieldLabel htmlFor="search-date">Date of journey</FieldLabel>
              <input
                id="search-date"
                type="date"
                value={date}
                min={istToday()}
                aria-invalid={Boolean(errors.date) || undefined}
                onChange={(event) => {
                  setDate(event.target.value);
                  setErrors((e) => ({ ...e, date: undefined }));
                }}
                className="h-11 w-full rounded-md border border-input bg-card px-3 text-sm shadow-sm transition-colors focus-visible:border-ring focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring/60"
              />
              {errors.date && <FieldError>{errors.date}</FieldError>}
            </Field>

            <Button type="submit" aria-label="Search buses" disabled={pending} aria-busy={pending} variant="cta" size="lg" className="h-11 w-full sm:w-auto sm:self-end sm:px-8">
              {pending ? <LoaderCircle className="animate-spin" aria-hidden /> : <Search aria-hidden />}
              <span role="status">{pending ? "Searching…" : "Search buses"}</span>
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
