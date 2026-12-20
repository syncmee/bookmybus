import { Skeleton } from "@/components/ui/skeleton";

export default function SiteLoading() {
  return (
    <div aria-hidden="true" className="mx-auto w-full max-w-3xl px-4 pb-10 pt-10 sm:px-6 sm:pt-14">
      <Skeleton className="h-9 w-72" />
      <Skeleton className="mt-3 h-4 w-96 max-w-full" />
      <div className="mt-6 rounded-xl border bg-card p-5 shadow-lg shadow-primary/5">
        <Skeleton className="h-8 w-full" />
        <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto_1fr]">
          <Skeleton className="h-16" />
          <Skeleton className="h-11 w-11 rounded-full sm:mx-auto" />
          <Skeleton className="h-16" />
        </div>
        <div className="mt-4 grid gap-3 sm:grid-cols-[1fr_auto]">
          <Skeleton className="h-16" />
          <Skeleton className="h-11 sm:w-40" />
        </div>
      </div>
    </div>
  );
}
