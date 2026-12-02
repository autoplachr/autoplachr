"use client";

import { Check, Heart, MapPin, Menu, Moon, Sun, UserRound, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useRef, useState, type MouseEvent } from "react";
import { Wordmark } from "./Wordmark";
import { dealerSubdomainSlug, SITE_URL } from "../lib/seo";

const links = [
  { href: "/", label: "Rabljena vozila" },
  { href: "/autokuce", label: "Autokuće" },
  { href: "/ppmv-kalkulator", label: "PPMV kalkulator" },
  { href: "/procjena-cijene", label: "Procjena cijene" },
] as const;

const THEME_KEY = "autoplac.theme";

type Props = {
  activeRoute: string;
  routeKey: string;
  savedCount: number;
  savedOnly: boolean;
  account?: { name: string; avatar?: string; unread?: number };
  location: string;
  locations: { counties: readonly string[]; cities: readonly string[] };
  onLocation: (value: string) => void;
  onSaved: (enabled: boolean) => void;
  onNavigate: (href: string) => void;
  onPublish: () => void;
};

/** Light is the default; dark is an explicit opt-in stored in localStorage (DESIGN.md §2). */
function useTheme() {
  const [dark, setDark] = useState(false);
  useEffect(() => setDark(document.documentElement.classList.contains("dark")), []);
  function toggle() {
    const next = !dark;
    const root = document.documentElement;
    root.classList.toggle("dark", next);
    root.style.colorScheme = next ? "dark" : "light";
    try { localStorage.setItem(THEME_KEY, next ? "dark" : "light"); } catch { /* Private mode: session-only. */ }
    setDark(next);
  }
  return [dark, toggle] as const;
}

function LocationPicker({ value, locations, onChange, className = "", align = "right" }: {
  value: string; locations: Props["locations"]; onChange: (value: string) => void; className?: string; align?: "left" | "right";
}) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => { if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false); };
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => { document.removeEventListener("pointerdown", onPointer); document.removeEventListener("keydown", onKey); };
  }, [open]);
  const pick = (next: string) => { setOpen(false); onChange(next); };
  const option = (item: string, label = item) => <li key={item || "all"}>
    <button type="button" onClick={() => pick(item)} aria-current={value === item ? "true" : undefined}
      className="relative ap-tap flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left text-[13px] text-(--ap-ink) hover:bg-(--ap-fill)">
      <span className="truncate">{label}</span>{value === item && <Check size={14} aria-hidden="true" />}
    </button>
  </li>;
  return <div ref={root} className={"relative " + className}>
    <button type="button" aria-haspopup="true" aria-expanded={open} onClick={() => setOpen(current => !current)}
      aria-label={"Lokacija: " + (value || "Hrvatska")}
      className="ap-press ap-tap relative inline-flex h-11 max-w-[180px] items-center gap-1.5 rounded-full px-2.5 text-[11px] font-semibold uppercase tracking-wider text-(--ap-text-2) hover:bg-(--ap-fill) hover:text-(--ap-ink)">
      <MapPin size={13} strokeWidth={2} aria-hidden="true" className="flex-none" />
      <span className="truncate">{value || "Hrvatska"}</span>
    </button>
    {open && <div className={(align === "left" ? "left-0" : "right-0") + " absolute top-11 z-50 w-64 rounded-2xl border border-(--ap-line) bg-(--ap-card) p-2 shadow-[0_12px_24px_-4px_rgba(16,24,40,0.12)]"}>
      <div className="max-h-[60vh] overflow-y-auto overscroll-contain">
        <ul>{option("", "Cijela Hrvatska")}</ul>
        <p className="px-2.5 pb-1 pt-2.5 text-[10px] font-bold uppercase tracking-[0.08em] text-(--ap-mute)">Gradovi</p>
        <ul>{locations.cities.map(city => option(city))}</ul>
        <p className="px-2.5 pb-1 pt-2.5 text-[10px] font-bold uppercase tracking-[0.08em] text-(--ap-mute)">Županije</p>
        <ul>{locations.counties.map(county => option(county))}</ul>
      </div>
    </div>}
  </div>;
}

export function Navbar({ activeRoute, routeKey, savedCount, savedOnly, account, location, locations, onLocation, onSaved, onNavigate, onPublish }: Props) {
  const [open, setOpen] = useState(false);
  const [dark, toggleTheme] = useTheme();
  // On a vanity showroom host (<slug>.autoplac.hr) every portal link must leave
  // for the main domain; the SPA stays on the salon's own page.
  const [showroomOrigin, setShowroomOrigin] = useState<string | null>(null);
  useEffect(() => {
    if (dealerSubdomainSlug(window.location.hostname)) setShowroomOrigin(SITE_URL);
  }, []);
  const mainHref = (href: string) => (showroomOrigin ? new URL(href, showroomOrigin).href : href);
  const header = useRef<HTMLElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const accountHref = account ? "/racun" : "/prijava";
  const initials = account?.name.trim().split(/\s+/).slice(0, 2).map(name => name[0]?.toUpperCase()).join("") || "AP";

  useEffect(() => setOpen(false), [routeKey]);
  useEffect(() => {
    if (!open) return;
    const desktop = window.matchMedia("(min-width: 1024px)");
    const close = () => setOpen(false);
    const onPointerDown = (event: PointerEvent) => { if (event.target instanceof Node && !header.current?.contains(event.target)) close(); };
    const onKeyDown = (event: KeyboardEvent) => { if (event.key === "Escape") { close(); toggle.current?.focus(); } };
    const onResize = (event: MediaQueryListEvent) => { if (event.matches) close(); };
    // The full-height menu owns scrolling while open.
    const root = document.documentElement;
    const previousOverflow = root.style.overflow;
    root.style.overflow = "hidden";
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    window.addEventListener("popstate", close);
    desktop.addEventListener("change", onResize);
    return () => {
      root.style.overflow = previousOverflow;
      document.removeEventListener("pointerdown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("popstate", close);
      desktop.removeEventListener("change", onResize);
    };
  }, [open]);

  function follow(event: MouseEvent<HTMLAnchorElement>, href: string) {
    if (showroomOrigin) return; // Full navigation to the main domain.
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    setOpen(false);
    onNavigate(href);
  }
  function publish() {
    setOpen(false);
    if (showroomOrigin) { window.location.assign(mainHref("/predaj-oglas")); return; }
    onPublish();
  }
  function showSaved(enabled: boolean) { setOpen(false); onSaved(enabled); }

  const iconButton = "ap-press ap-tap relative flex h-11 w-11 flex-none items-center justify-center rounded-full text-(--ap-ink) hover:bg-(--ap-fill)";
  const publishClass = "ap-press ap-tap relative inline-flex h-11 flex-none items-center rounded-full bg-(--ap-ink) px-4 text-[13px] font-semibold text-(--ap-on-ink) hover:bg-(--ap-ink-hover)";
  const savedButton = (compact: boolean) => <button type="button" aria-pressed={savedOnly} onClick={() => showSaved(!savedOnly)}
    aria-label={"Spremljeni oglasi: " + savedCount}
    className={"ap-press ap-tap relative inline-flex h-11 items-center gap-1.5 rounded-full text-[13px] font-medium text-(--ap-ink-2) hover:bg-(--ap-fill) hover:text-(--ap-ink) "
      + (compact ? "px-2" : "px-3")}>
    <span aria-hidden="true" className="flex items-center justify-center">
      <Heart size={15} strokeWidth={2} fill={savedOnly || savedCount > 0 ? "currentColor" : "none"} aria-hidden="true" />
    </span>
    {!compact && <span>Spremljeno</span>}
    {savedCount > 0 && <span className="ap-saved-badge inline-flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-(--ap-accent) px-1 text-[10.5px] font-bold text-(--ap-on-accent) tabular-nums">{savedCount}</span>}
  </button>;
  const themeButton = <button type="button" onClick={toggleTheme} className={iconButton}
    aria-label={dark ? "Uključi svijetlu temu" : "Uključi tamnu temu"} aria-pressed={dark}>
    {dark ? <Sun size={15} aria-hidden="true" /> : <Moon size={15} aria-hidden="true" />}
  </button>;

  return <header ref={header} className="ap-blur sticky top-0 z-40 h-16 border-b border-(--ap-line-strong) bg-(--ap-card)/85">
    <div className="mx-auto flex h-full w-full max-w-[1440px] items-center gap-3 px-4 sm:px-5 lg:px-6">
      <Link href={mainHref("/")} prefetch aria-label="AUTOPLAC.HR, početna" onClick={event => { if (!showroomOrigin && window.location.pathname === "/") { event.preventDefault(); onNavigate("/"); } }} className="flex flex-none items-center gap-2.5">
        <Wordmark height={26} />
      </Link>
      <nav aria-label="Glavna navigacija" className="ml-8 hidden h-full items-center gap-7 lg:flex">
        {links.map(({ href, label }) => {
          const active = activeRoute === href;
          return <a key={href} href={mainHref(href)} aria-current={active ? "page" : undefined} onClick={event => follow(event, href)}
            className={"relative flex h-full items-center whitespace-nowrap text-[13.5px] hover:text-(--ap-ink) " + (active ? "font-semibold text-(--ap-ink)" : "font-medium text-(--ap-text-2)")}>
            {label}
            <span aria-hidden="true" className={"absolute inset-x-0 -bottom-px h-0.5 origin-center rounded-full bg-(--ap-accent) transition-transform duration-300 ease-(--ease-ios) "
              + (active ? "scale-x-100" : "scale-x-0")} />
          </a>;
        })}
      </nav>

      <div className="ml-auto hidden items-center gap-1.5 lg:flex">
        <LocationPicker value={location} locations={locations} onChange={onLocation} />
        {savedButton(false)}
        {themeButton}
        <button type="button" onClick={publish} aria-label="Predaj oglas, 0 eura" className={publishClass + " ml-1"}>Predaj oglas</button>
        <a href={mainHref(accountHref)} onClick={event => follow(event, accountHref)} aria-current={activeRoute === accountHref ? "page" : undefined}
          aria-label={account ? "Moj račun" + (account.unread ? ", nepročitano: " + account.unread : "") : "Prijava"}
          className="ap-press ap-tap relative ml-1 flex h-11 w-11 flex-none items-center justify-center rounded-full bg-(--ap-ink)/10 text-xs font-semibold text-(--ap-ink)">
          <span className="flex h-8 w-8 items-center justify-center overflow-hidden rounded-full">
            {account?.avatar ? <img src={account.avatar} alt="" width={32} height={32} className="h-full w-full object-cover" />
              : account ? initials : <UserRound size={15} aria-hidden="true" />}
          </span>
          {Boolean(account?.unread) && <span className="absolute right-0 top-0 h-2 w-2 rounded-full bg-(--ap-focus) ring-2 ring-(--ap-card)" aria-hidden="true" />}
        </a>
      </div>

      <div className="ml-auto flex items-center gap-1 lg:hidden">
        <button type="button" onClick={publish} aria-label="Predaj oglas, 0 eura" className={publishClass + " h-11 px-3 text-[12.5px]"}>Predaj oglas</button>
        {savedButton(true)}
        <button ref={toggle} type="button" className={iconButton + " h-11 w-11"} aria-label={open ? "Zatvori izbornik" : "Otvori izbornik"}
          aria-expanded={open} aria-controls="site-mobile-nav" onClick={() => setOpen(value => !value)}>
          {open ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
        </button>
      </div>
    </div>

    <nav id="site-mobile-nav" aria-label="Mobilna navigacija" hidden={!open}
      className="ap-menu ap-safe-bottom fixed inset-x-0 top-16 flex flex-col overflow-y-auto overscroll-contain bg-(--ap-card) px-5 pt-3 lg:hidden">
      <ul className="grid">
        {links.map(({ href, label }) => <li key={href}>
          <a href={mainHref(href)} aria-current={activeRoute === href ? "page" : undefined} onClick={event => follow(event, href)}
            className={"ap-press flex min-h-[52px] items-center justify-between border-b border-(--ap-divider) text-[17px] tracking-[-0.01em] " + (activeRoute === href ? "font-semibold text-(--ap-ink)" : "font-medium text-(--ap-ink-2)")}>
            {label}
            {activeRoute === href && <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-(--ap-accent)" />}
          </a>
        </li>)}
        <li>
          <button type="button" aria-pressed={savedOnly} onClick={() => showSaved(true)}
            className="ap-press flex min-h-[52px] w-full items-center justify-between border-b border-(--ap-divider) text-left text-[17px] font-medium tracking-[-0.01em] text-(--ap-ink-2)">
            Spremljeni oglasi {savedCount > 0 && <span className="ap-saved-badge inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-(--ap-accent) px-1.5 text-[11px] font-bold text-(--ap-on-accent) tabular-nums">{savedCount}</span>}
          </button>
        </li>
      </ul>
      <div className="mt-4 flex items-center justify-between gap-2">
        <LocationPicker align="left" value={location} locations={locations} onChange={value => { setOpen(false); onLocation(value); }} />
        {themeButton}
      </div>
      <a href={mainHref(accountHref)} onClick={event => follow(event, accountHref)}
        className="ap-press mt-auto flex h-12 flex-none items-center justify-center rounded-full bg-(--ap-fill) text-[15px] font-semibold text-(--ap-ink)">
        {account ? "Moj račun" : "Prijava / Registracija"}
      </a>
      <button type="button" onClick={publish}
        className="ap-press mt-2 flex h-12 flex-none items-center justify-center rounded-full bg-(--ap-ink) text-[15px] font-semibold text-(--ap-on-ink)">
        Predaj oglas · <span className="ml-1 tabular-nums">0 €</span>
      </button>
    </nav>
  </header>;
}
