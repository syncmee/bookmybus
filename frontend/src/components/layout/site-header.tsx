"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "next-themes";
import { Sun, Moon, Menu, LogOut, Ticket } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { useLogout, useMe } from "@/hooks/use-auth";
import { initialsOf } from "@/lib/format";
import { cn } from "@/lib/utils";

export function SiteHeader() {
  const { isPending, data: user } = useMe();
  const { setTheme, resolvedTheme } = useTheme();
  const logout = useLogout();

  return (
    <header className="sticky top-0 z-40 border-b bg-background/90 backdrop-blur supports-[backdrop-filter]:bg-background/75">
      <div className="mx-auto flex h-16 w-full sm:h-18 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-6">
          <Link href="/" aria-label="BookMyBus home" className="rounded-md focus-visible:outline-2 focus-visible:outline-offset-4">
            <Logo />
          </Link>
          <nav aria-label="Primary" className="hidden md:block">
            <ul className="flex items-center gap-1">
              {user && (
                <li>
                  <Link
                    href="/trips"
                    className="rounded-md px-3 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground focus-visible:outline-2 focus-visible:outline-offset-2"
                  >
                    My trips
                  </Link>
                </li>
              )}
            </ul>
          </nav>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="ghost" size="icon" className="size-11 rounded-full"
            onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}
          >
            <Moon className="size-5 dark:hidden" aria-hidden />
            <Sun className="hidden size-5 dark:block" aria-hidden />
            <span className="sr-only dark:hidden">Switch to dark mode</span>
            <span className="sr-only hidden dark:block">Switch to light mode</span>
          </Button>
          {isPending ? (
            <Skeleton className="hidden h-9 w-24 sm:block rounded-full" aria-hidden="true" />
          ) : user ? (
            <DesktopUserMenu
              name={user.fullName}
              email={user.email}
              onSignOut={() => logout.mutate()}
              signingOut={logout.isPending}
            />
          ) : (
            <div className="hidden items-center gap-2 sm:flex">
              <Button variant="ghost" asChild>
                <Link href="/login">Sign in</Link>
              </Button>
              <Button variant="default" className="h-11 rounded-full bg-foreground px-5 text-background hover:bg-foreground/85" asChild>
                <Link href="/register">Create account</Link>
              </Button>
            </div>
          )}
          <MobileMenu signedIn={Boolean(user)} onSignOut={() => logout.mutate()} />
        </div>
      </div>
    </header>
  );
}

function DesktopUserMenu({
  name,
  email,
  onSignOut,
  signingOut,
}: {
  name: string;
  email: string;
  onSignOut: () => void;
  signingOut: boolean;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
          className="grid size-9 place-items-center rounded-full bg-secondary text-sm font-bold text-secondary-foreground transition-transform focus-visible:outline-2 focus-visible:outline-offset-2 active:scale-95"
          aria-label={`Account menu for ${name}`}
        >
          {initialsOf(name)}
        </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        <div className="font-normal">
          <span className="block truncate text-sm font-semibold">{name}</span>
          <span className="block truncate text-xs text-muted-foreground">{email}</span>
        </div>
        <DropdownMenuSeparator />
        <DropdownMenuItem render={<Link href="/trips" />}>
            <Ticket aria-hidden="true" />
            My trips
        </DropdownMenuItem>
        <DropdownMenuItem variant="destructive" disabled={signingOut} onClick={onSignOut}>
          <LogOut aria-hidden="true" />
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function MobileMenu({
  signedIn,
  onSignOut,
}: {
  signedIn: boolean;
  onSignOut: () => void;
}) {
  const pathname = usePathname();
  return (
    <Sheet key={pathname+String(signedIn)}>
      <SheetTrigger render={<Button
          variant="outline"
          size="icon"
          className="rounded-full md:hidden"
          aria-label="Open menu"
        />}>
          <Menu aria-hidden="true" />
      </SheetTrigger>
      <SheetContent side="right" className="w-72 px-4 pt-12">
        <SheetTitle className="sr-only">Menu</SheetTitle>
        <nav aria-label="Mobile" className="mt-2" >
          <ul className="flex flex-col gap-1">
            <li>
              <SheetLink href="/" label="Home" active={pathname === "/"} />
            </li>
            {signedIn && (
              <li>
                <SheetLink href="/trips" label="My trips" active={pathname === "/trips"} />
              </li>
            )}
            {!signedIn && (
              <>
                <li className="mt-2" >
                  <Button variant="cta" className="w-full" asChild>
                    <Link href="/login">Sign in</Link>
                  </Button>
                </li>
                <li>
                  <Button variant="outline" className="w-full" asChild>
                    <Link href="/register">Create account</Link>
                  </Button>
                </li>
              </>
            )}
            {signedIn && (
              <li className="mt-2" >
                <Button
                  variant="outline"
                  className="w-full"
                  onClick={onSignOut}
                >
                  <LogOut aria-hidden="true" />
                  Sign out
                </Button>
              </li>
            )}
          </ul>
        </nav>
      </SheetContent>
    </Sheet>
  );
}

function SheetLink({
  href,
  label,
  active,
}: {
  href: string;
  label: string;
  active?: boolean;
}) {
  return (
    <Link
      href={href}
      className={cn(
        "block rounded-md px-3 py-2 text-sm font-medium transition-colors hover:bg-accent focus-visible:outline-2 focus-visible:outline-offset-2",
        active ? "text-foreground" : "text-muted-foreground"
      )}
    >
      {label}
    </Link>
  );
}
