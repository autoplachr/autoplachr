import { AdSenseScript } from "../src/components/AdSenseScript";
import type { Metadata, Viewport } from "next";
import { SITE_NAME, SITE_URL } from "../src/lib/seo";
import "@fontsource-variable/inter";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: "AUTOPLAC.HR",
    template: "%s | AUTOPLAC.HR",
  },
  description:
    "Pronađite rabljena vozila u Hrvatskoj, usporedite tržišne cijene, provjerite kilometražu i izračunajte PPMV trošarinu uvoza iz EU.",
  alternates: {
    canonical: "/",
  },
  openGraph: {
    title: "AUTOPLAC.HR — Rabljena vozila i provjera cijena u Hrvatskoj",
    description:
      "Usporedite stvarne tržišne cijene rabljenih vozila u RH, provjerite CVH kilometre i izračunajte PPMV trošarinu na jednom mjestu.",
    url: SITE_URL,
    siteName: SITE_NAME,
    locale: "hr_HR",
    type: "website",
    // Real intrinsic dimensions of public/hero-twilight.webp (2172x724). Declaring
    // 1200x630 here would misrepresent the asset used by every page.
    images: [
      {
        url: "/hero-twilight.webp",
        width: 2172,
        height: 724,
        alt: "AUTOPLAC.HR — Rabljena vozila u Hrvatskoj",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: "AUTOPLAC.HR — Rabljena vozila i provjera cijena u Hrvatskoj",
    description:
      "Rabljena vozila, realne tržišne procjene i PPMV kalkulator za Hrvatsku.",
    images: ["/hero-twilight.webp"],
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-image-preview": "large",
      "max-snippet": -1,
    },
  },
};

export const viewport: Viewport = {
  themeColor: "#F5F6F8",
  width: "device-width",
  initialScale: 1,
};

const supabaseOrigin = (() => {
  try { return process.env.NEXT_PUBLIC_SUPABASE_URL ? new URL(process.env.NEXT_PUBLIC_SUPABASE_URL).origin : ""; }
  catch { return ""; }
})();

const themeScript = `try{if(localStorage.getItem("autoplac.theme")==="dark"){var d=document.documentElement;d.classList.add("dark");d.style.colorScheme="dark"}}catch(e){}`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="hr" style={{ colorScheme: "light" }} suppressHydrationWarning>
      <head>
        {/* Light is the default (DESIGN.md §2). Apply an explicit dark opt-in before first paint. */}
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
        {/* Open the Supabase connection early: inventory, auth and listing photos come from there. */}
        {supabaseOrigin && <>
          <link rel="preconnect" href={supabaseOrigin} crossOrigin="anonymous" />
          <link rel="dns-prefetch" href={supabaseOrigin} />
        </>}
      </head>
      <body>
        {children}
        <AdSenseScript />
      </body>
    </html>
  );
}
