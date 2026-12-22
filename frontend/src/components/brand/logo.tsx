import Image from "next/image";

export function Logo() {
  return (
    <Image
      src="/bookmybus.png"
      width={377}
      height={84}
      alt="BookMyBus"
      className="h-auto w-36 dark:invert sm:w-44"
      loading="eager"
      unoptimized
    />
  );
}

export function BusGlyph({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" aria-hidden="true" className={className}>
      <rect x="2.75" y="4" width="18.5" height="12.5" rx="2.5" fill="currentColor" />
      <rect x="5" y="6.25" width="6" height="4.25" rx="1" fill="white" opacity="0.4" />
      <rect x="13" y="6.25" width="6" height="4.25" rx="1" fill="white" opacity="0.4" />
      <rect x="19.75" y="10" width="2.25" height="3" rx="1" fill="currentColor" />
      <circle cx="7" cy="18.75" r="2" fill="currentColor" />
      <circle cx="17" cy="18.75" r="2" fill="currentColor" />
    </svg>
  );
}
