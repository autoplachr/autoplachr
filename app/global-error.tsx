"use client";

/* Global boundary: the stylesheet itself may have failed, so all styles are
   inline and use the same Light-First Editorial tokens as app/globals.css. */
export default function GlobalError({ error, reset }: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const ink = "#111318";
  const cobalt = "#1D4ED8";
  return (
    <html lang="hr">
      <body style={{ margin: 0, background: "#F5F6F8", color: ink, fontFamily: '"Inter Variable", sans-serif' }}>
        <main style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, boxSizing: "border-box" }}>
          <section role="alert" aria-labelledby="global-error-heading" style={{
            width: "min(100%, 560px)", boxSizing: "border-box", padding: 32, borderRadius: 16,
            background: "#FFFFFF", border: "1px solid #E6E8EC", textAlign: "center",
            boxShadow: "0 1px 3px rgba(16,24,40,0.04)",
          }}>
            <p style={{ margin: 0, fontSize: 11, fontWeight: 600, letterSpacing: "0.08em", textTransform: "uppercase", color: "#626B7A" }}>AUTOPLAC.HR</p>
            <h1 id="global-error-heading" style={{ margin: "6px 0 0", fontSize: 24, fontWeight: 700, letterSpacing: "-0.025em" }}>
              Aplikacija se nije mogla pokrenuti
            </h1>
            <p style={{ margin: "8px 0 0", fontSize: 13.5, lineHeight: 1.5, color: "#5F6672" }}>
              Pokušajte ponovno učitati stranicu. Ako se greška nastavi, obratite se na info@autoplac.hr.
            </p>
            {error.digest && <p style={{ margin: "8px 0 0", fontSize: 11.5, color: "#667085" }}>Referenca: {error.digest}</p>}
            <button type="button" onClick={reset} style={{
              marginTop: 24, minHeight: 44, padding: "0 20px", borderRadius: 9999,
              border: `1px solid ${cobalt}`, background: cobalt, color: "#FFFFFF",
              fontSize: 14, fontWeight: 650, cursor: "pointer",
            }}>Pokušaj ponovno</button>
          </section>
        </main>
      </body>
    </html>
  );
}
