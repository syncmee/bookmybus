"use client";

import Link from "next/link";
import { RefreshCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { apiErrorMessage } from "@/lib/api/types";

export default function GlobalError({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto flex w-full max-w-lg flex-1 items-center px-4 py-16 sm:px-6">
      <Card className="w-full">
        <CardContent className="flex flex-col items-center gap-4 p-8 text-center">
          <h1 className="font-heading text-xl font-bold">Something went wrong</h1>
          <p className="max-w-sm text-sm text-muted-foreground">{apiErrorMessage(error)}</p>
          <div className="flex gap-2">
            <Button variant="cta" onClick={reset}>
              <RefreshCcw aria-hidden="true" />
              Try again
            </Button>
            <Button variant="ghost" asChild>
              <Link href="/">Go home</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
