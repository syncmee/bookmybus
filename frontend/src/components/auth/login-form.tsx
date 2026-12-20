"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useLogin } from "@/hooks/use-auth";
import { MOCK_MODE } from "@/lib/api/config";
import { DEMO_CREDENTIALS } from "@/lib/api/mock";
import { apiErrorMessage } from "@/lib/api/types";
import { loginSchema, type LoginInput } from "@/lib/validation";

/** "/foo" is safe, "//evil" and "https://evil" are not. */
function safeRedirect(next?: string | null): string {
  return next && next.startsWith("/") && !next.startsWith("//") && !next.includes("\\") ? next : "/";
}

export function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const next = searchParams.get("next") ?? undefined;
  const login = useLogin();

  const form = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: "", password: "" },
  });

  const onSubmit = form.handleSubmit((values) => {
    login.mutate(values, {
      onSuccess: (user) => {
        toast.success(`Signed in as ${user.fullName}`);
        router.push(safeRedirect(next));
      },
    });
  });

  const serverError = login.isError ? (login.error.message === "Invalid login" ? "Incorrect email or password." : apiErrorMessage(login.error)) : null;

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {serverError && (
        <Alert variant="destructive" role="alert">
          <AlertTitle>Sign in failed</AlertTitle>
          <AlertDescription>{serverError}</AlertDescription>
        </Alert>
      )}

      <Field data-invalid={form.formState.errors.email ? "" : undefined}>
        <FieldLabel htmlFor="login-email">Email</FieldLabel>
        <Input
          id="login-email"
          type="email"
          autoComplete="email"
          placeholder="you@example.com"
          aria-invalid={Boolean(form.formState.errors.email) || undefined}
          {...form.register("email")}
        />
        {form.formState.errors.email && (
          <FieldError>{form.formState.errors.email.message}</FieldError>
        )}
      </Field>

      <Field data-invalid={form.formState.errors.password ? "" : undefined}>
        <FieldLabel htmlFor="login-password">Password</FieldLabel>
        <Input
          id="login-password"
          type="password"
          autoComplete="current-password"
          aria-invalid={Boolean(form.formState.errors.password) || undefined}
          {...form.register("password")}
        />
        {form.formState.errors.password && (
          <FieldError>{form.formState.errors.password.message}</FieldError>
        )}
      </Field>

      <Button type="submit" variant="cta" className="w-full" disabled={login.isPending}>
        {login.isPending && <Loader2 aria-hidden="true" className="animate-spin" />}
        Sign in
      </Button>

      {MOCK_MODE && (
        <div className="rounded-lg border border-dashed bg-muted/40 p-3 text-xs text-muted-foreground">
          <p className="font-medium text-foreground">Demo account (mock mode)</p>
          <p className="mt-1">
            {DEMO_CREDENTIALS.email} / {DEMO_CREDENTIALS.password}
          </p>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="mt-1.5 h-7 px-2 text-xs"
            onClick={() => {
              form.setValue("email", DEMO_CREDENTIALS.email);
              form.setValue("password", DEMO_CREDENTIALS.password);
            }}
          >
            Fill demo credentials
          </Button>
        </div>
      )}

      <p className="text-center text-sm text-muted-foreground">
        New to BookMyBus?{" "}
        <Link href={next ? "/register?next="+encodeURIComponent(safeRedirect(next)) : "/register"} className="font-semibold text-foreground underline underline-offset-4">
          Create an account
        </Link>
      </p>
    </form>
  );
}
