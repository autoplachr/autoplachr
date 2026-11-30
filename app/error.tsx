"use client";

import { AlertCircle } from "lucide-react";
import { useEffect } from "react";

/** Route-level error boundary. Light-First Editorial, honest Croatian copy. */
export default function Error({ error, reset }: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <main className="shell flex min-h-[70vh] items-center justify-center px-4 py-12">
      <section className="detail-panel w-full max-w-[560px] px-6 py-8 text-center" role="alert" aria-labelledby="error-heading">
        <span className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-full bg-(--ap-accent-soft) text-(--ap-accent)" aria-hidden="true">
          <AlertCircle size={20} strokeWidth={2} />
        </span>
        <span className="eyebrow">AUTOPLAC.HR</span>
        <h1 id="error-heading" className="mt-1 text-[24px] font-bold tracking-[-0.025em] text-(--ap-ink)">
          Stranica se nije mogla učitati
        </h1>
        <p className="mx-auto mt-2 max-w-[44ch] text-[13.5px] leading-relaxed text-(--ap-text-2)">
          Došlo je do privremene pogreške. Pokušajte ponovno; ako se problem nastavi,
          vratite se na pregled vozila.
        </p>
        {error.digest && <p className="mt-2 text-[11.5px] text-(--ap-faint) tabular-nums">Referenca: {error.digest}</p>}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <button type="button" className="btn primary ap-press min-h-11 px-5" onClick={reset}>Pokušaj ponovno</button>
          <a className="text-link min-h-11" href="/">Natrag na oglase</a>
        </div>
      </section>
    </main>
  );
}
