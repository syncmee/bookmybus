import type { Metadata } from "next";
import { Suspense } from "react";
import { LoginForm } from "@/components/auth/login-form";
import { Skeleton } from "@/components/ui/skeleton";

export const metadata: Metadata = { title: "Sign in" };

export default function LoginPage() {
  return (
    <div className="mx-auto w-full max-w-md px-4 py-10 sm:px-6 sm:py-14">
      <div className="mb-6 text-center">
        <h1 className="font-heading text-2xl font-bold tracking-tight">Sign in</h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          Welcome back — your trips and tickets are waiting.
        </p>
      </div>
      {/* LoginForm reads ?next= itself; Suspense covers the CSR bailout. */}
      <Suspense fallback={<Skeleton className="h-96 w-full rounded-xl" aria-hidden="true" />}>
        <LoginForm />
      </Suspense>
    </div>
  );
}
