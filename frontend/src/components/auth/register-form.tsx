"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Field, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useRegister } from "@/hooks/use-auth";
import { apiErrorMessage } from "@/lib/api/types";
import { registerSchema, type RegisterInput } from "@/lib/validation";

export function RegisterForm({target="/"}:{target?:string}) {
  const router = useRouter();
  const register = useRegister();

  const form = useForm<RegisterInput>({
    resolver: zodResolver(registerSchema),
    defaultValues: { fullName: "", email: "", username: "", password: "" },
  });

  const onSubmit = form.handleSubmit((values) => {
    register.mutate(values, {
      onSuccess: () => {
        toast.success("Account created — you're signed in");
        router.replace(target);
      },
    });
  });

  const serverError = register.isError ? (register.error.message.includes("already registered") ? "Username or email already registered." : apiErrorMessage(register.error)) : null;

  return (
    <form onSubmit={onSubmit} noValidate className="space-y-4">
      {serverError && (
        <Alert variant="destructive" role="alert">
          <AlertTitle>Couldn’t create your account</AlertTitle>
          <AlertDescription>{serverError}</AlertDescription>
        </Alert>
      )}

      <Field data-invalid={form.formState.errors.fullName ? "" : undefined}>
        <FieldLabel htmlFor="register-name">Full name</FieldLabel>
        <Input
          id="register-name"
          type="text"
          autoComplete="name"
          aria-invalid={Boolean(form.formState.errors.fullName) || undefined}
          {...form.register("fullName")}
        />
        {form.formState.errors.fullName && (
          <FieldError>{form.formState.errors.fullName.message}</FieldError>
        )}
      </Field>

      <Field data-invalid={form.formState.errors.email ? "" : undefined}>
        <FieldLabel htmlFor="register-email">Email</FieldLabel>
        <Input
          id="register-email"
          type="email"
          autoComplete="email"
          aria-invalid={Boolean(form.formState.errors.email) || undefined}
          {...form.register("email")}
        />
        {form.formState.errors.email && (
          <FieldError>{form.formState.errors.email.message}</FieldError>
        )}
      </Field>

      <Field data-invalid={form.formState.errors.username ? "" : undefined}>
        <FieldLabel htmlFor="register-username">Username</FieldLabel>
        <Input
          id="register-username"
          type="text"
          autoComplete="username"
          placeholder="e.g. traveller_21"
          aria-invalid={Boolean(form.formState.errors.username) || undefined}
          {...form.register("username")}
        />
        {form.formState.errors.username && (
          <FieldError>{form.formState.errors.username.message}</FieldError>
        )}
      </Field>

      <Field data-invalid={form.formState.errors.password ? "" : undefined}>
        <FieldLabel htmlFor="register-password">Password</FieldLabel>
        <Input
          id="register-password"
          type="password"
          autoComplete="new-password"
          aria-invalid={Boolean(form.formState.errors.password) || undefined}
          {...form.register("password")}
        />
        {form.formState.errors.password ? (
          <FieldError>{form.formState.errors.password.message}</FieldError>
        ) : (
          <p className="text-xs text-muted-foreground">At least 10 characters, with a letter and a number.</p>
        )}
      </Field>

      <Button type="submit" variant="cta" className="w-full" disabled={register.isPending}>
        {register.isPending && <Loader2 aria-hidden="true" className="animate-spin" />}
        Create account
      </Button>

      <p className="text-center text-sm text-muted-foreground">
        Already riding with us?{" "}
        <Link href={target==="/" ? "/login" : "/login?next="+encodeURIComponent(target)} className="font-semibold text-foreground underline underline-offset-4">
          Sign in
        </Link>
      </p>
    </form>
  );
}
