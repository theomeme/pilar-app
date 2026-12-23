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
    <span className="inline-flex items-center gap-2 font-titulo text-3xl leading-none font-medium tracking-tight">
      <Arcos className="h-7 w-auto" />
      Pilar
    </span>
  );
}
