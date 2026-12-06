import type { ReactNode } from "react";

/** One row of an accordion card: title, optional hint on the right, content when opened. */
export function Disclosure({ id, title, hint, children }: { id?: string; title: string; hint?: string; children: ReactNode }) {
  return (
    <details id={id} className="group">
      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-x-3 gap-y-0.5 px-5 py-4 text-base font-semibold hover:bg-paper/70 [&::-webkit-details-marker]:hidden">
        <svg viewBox="0 0 20 20" className="h-4 w-4 shrink-0 text-muted transition-transform group-open:rotate-90" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M7 4l6 6-6 6" />
        </svg>
        <span>{title}</span>
        {hint && <span className="w-full pl-7 text-xs font-normal text-muted sm:ml-auto sm:w-auto sm:pl-0">{hint}</span>}
      </summary>
      <div className="border-t border-line/70 px-5 pb-5 pt-4 text-sm">{children}</div>
    </details>
  );
}

/** Rounded card that stacks Disclosure rows with thin dividers instead of separate boxes. */
export function Accordion({ children }: { children: ReactNode }) {
  return <div className="divide-y divide-line/70 overflow-hidden rounded-3xl border border-line bg-white/70">{children}</div>;
}
