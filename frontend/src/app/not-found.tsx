import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { RouteLine } from "@/components/brand/route-line";

export default function NotFound() {
  return (
    <div className="mx-auto flex w-full max-w-lg flex-1 items-center px-4 py-16 sm:px-6">
      <Card className="w-full">
        <CardContent className="flex flex-col items-center gap-4 p-8 text-center">
          <RouteLine from="Where you were" to="This page" className="max-w-64" />
          <h1 className="font-heading text-xl font-bold">This page doesn’t exist</h1>
          <p className="max-w-sm text-sm text-muted-foreground">
            The link may be old, or the page moved during the migration to the
            new BookMyBus.
          </p>
          <Button variant="cta" asChild>
            <Link href="/">Back to search</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
