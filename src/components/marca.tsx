export function Arcos({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 36 38"
      fill="none"
      stroke="currentColor"
      strokeWidth="3.5"
      aria-hidden="true"
      className={className}
    >
      <path d="M2 37V18a16 16 0 0 1 32 0v19M8.4 37V18a9.6 9.6 0 0 1 19.2 0v19M14.8 37V18a3.2 3.2 0 0 1 6.4 0v19" />
    </svg>
  );
}

export function Marca() {
  return (
    <span className="inline-flex items-center gap-2.5 text-[28px] leading-none font-bold tracking-tight md:text-[34px]">
      <Arcos className="h-[29px] w-auto md:h-9" />
      Pilar
    </span>
  );
}
