import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { MOCK_MODE } from "@/lib/api/config";

export function SiteFooter() {
  return (
    <footer className="border-t bg-card">
      <div className="mx-auto grid w-full max-w-6xl gap-8 px-4 py-10 sm:px-6 md:grid-cols-[1fr_auto]">
        <div className="space-y-3">
          <Logo />
          <p className="max-w-sm text-sm text-muted-foreground">
            Demo timetable. No real tickets or payments.
          </p>
          {MOCK_MODE && (
            <p className="text-xs text-muted-foreground/80">
              Demo build — all data is synthetic until the booking API is connected.
            </p>
          )}
        </div>
        <nav aria-label="Footer">
          <ul className="grid gap-2 text-sm md:justify-items-end">
            <li>
              <Link href="/" className="text-muted-foreground transition-colors hover:text-foreground">
                Home
              </Link>
            </li>
            <li>
              <Link href="/trips" className="text-muted-foreground transition-colors hover:text-foreground">
                My trips
              </Link>
            </li>
            <li>
              <Link href="/policy" className="text-muted-foreground transition-colors hover:text-foreground">
                Terms &amp; privacy
              </Link>
            </li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}
