import type { Metadata } from "next";

export const metadata: Metadata = { title: "Terms & privacy" };

/**
 * Honest placeholder terms: it states what the demo does and does not do.
 * The production policy ships with the booking API and payment provider.
 */
export default function PolicyPage() {
  return (
    <div className="mx-auto w-full max-w-2xl px-4 py-10 sm:px-6 sm:py-14">
      <h1 className="font-heading text-2xl font-bold tracking-tight">Terms &amp; privacy</h1>
      <div className="mt-6 space-y-6 text-sm leading-relaxed text-muted-foreground [&_h2]:font-heading [&_h2]:text-base [&_h2]:font-bold [&_h2]:text-foreground">
        <section>
          <h2>Demo status</h2>
          <p>
            This is a demonstration build. Every trip, fare and seat on the site
            is synthetic data. No payments are collected. Use test details only.
          </p>
        </section>
        <section>
          <h2>Account data</h2>
          <p>The local booking service stores your name, username, email and a password hash. A session cookie keeps you signed in for up to 24 hours. Signing out revokes the session.</p>
        </section>
        <section>
          <h2>Schedules and fares</h2>
          <p>Times follow Indian Standard Time. Fares are shown per seat. Availability reflects the last search and can change before you reserve a seat.</p>
        </section>
      </div>
    </div>
  );
}
