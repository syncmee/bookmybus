import type { Metadata } from "next";
import { RegisterForm } from "@/components/auth/register-form";

export const metadata: Metadata = { title: "Create account" };

export default async function RegisterPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const target =
    typeof next === "string" && /^\/(?:book\/\d+|trips)(?:\?.*)?$/.test(next)
      ? next
      : "/";
  return (
    <div className="mx-auto w-full max-w-md px-4 py-10 sm:px-6 sm:py-14">
      <div className="mb-6 text-center">
        <h1 className="font-heading text-2xl font-bold tracking-tight">
          Create your account
        </h1>
        <p className="mt-1.5 text-sm text-muted-foreground">
          One account for searches, seats and tickets.
        </p>
      </div>
      <RegisterForm target={target} />
    </div>
  );
}
