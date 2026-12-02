"use client";

import { Printer } from "lucide-react";
import { useEffect, useMemo } from "react";
import { createPortal } from "react-dom";
import { create } from "qrcode";
import { number, power, registered, taxStatus, euro, type Vehicle } from "../../app/catalog";
import { vehicleMakeOptions } from "../../app/make-equipment";
import { Dialog } from "../../app/ui";
import { vehicleSeoPath } from "../lib/seo";
import { PRODUCTION_SITE_URL } from "../lib/site-origin";

// Strict 1-page A4 budget: photo + six facts + two equipment columns + QR footer.
const MAX_EQUIPMENT = 16;

/** Offline vector QR: horizontal runs of dark modules merged into one path, 4-module quiet zone. */
function qrVector(text: string) {
  const { modules } = create(text, { errorCorrectionLevel: "Q" });
  const n = modules.size, quiet = 4;
  let path = "";
  for (let y = 0; y < n; y++) {
    let x = 0;
    while (x < n) {
      if (!modules.data[y * n + x]) { x++; continue; }
      const start = x;
      while (x < n && modules.data[y * n + x]) x++;
      path += `M${start + quiet} ${y + quiet}h${x - start}v1h-${x - start}z`;
    }
  }
  return { path, size: n + quiet * 2 };
}

/** Never print a demo or placeholder 555 number as a dealer contact. */
function usablePhone(vehicle: Vehicle, phone?: string) {
  const value = (phone || vehicle.phone || "").trim();
  if (!value || vehicle.demo && !phone || /555/.test(value)) return "";
  return value;
}

function equipmentLabel(count: number) {
  if (count === 1) return "1 stavka";
  if (count >= 2 && count <= 4) return count + " stavke";
  return count + " stavki";
}

/** Single A4 showroom sheet: identity + price, photo, six facts, compact equipment, contact + QR. */
export function A4Sheet({ vehicle, phone }: { vehicle: Vehicle; phone?: string }) {
  const path = vehicleSeoPath(vehicle);
  const href = PRODUCTION_SITE_URL + path;
  const qr = useMemo(() => qrVector(href), [href]);
  const year = vehicle.date.slice(0, 4);
  const powerText = vehicle.kw ? power(vehicle.kw) : "";
  const engine = [vehicle.cc ? (vehicle.cc / 1000).toFixed(1) : "", vehicle.fuel].filter(Boolean).join(" ");
  const subline = [year, engine, powerText, vehicle.gear].filter(Boolean).join(" · ");
  const contact = usablePhone(vehicle, phone);
  const seller = (vehicle.seller || (vehicle.dealer ? "Autokuća" : "Privatni prodavač")).toUpperCase();
  const tax = vehicle.flags.includes("pdv") ? "Uključen PDV (R1)" : vehicle.flags.includes("kupac") ? "Na ime kupca" : taxStatus(vehicle);
  const ref = "REF " + vehicle.id.slice(0, 22).toUpperCase();
  const facts: [string, string][] = [
    ["Godište", registered(vehicle.date)],
    ["Kilometraža", number(vehicle.km) + " km"],
    ["Snaga motora", vehicle.kw ? vehicle.kw + " kW / " + Math.round(vehicle.kw * 1.35962) + " KS" : "—"],
    ["Mjenjač", vehicle.gear],
    ["Gorivo", vehicle.fuel],
    ["Pogon", vehicle.drive || "—"],
  ];
  const seen = new Set<string>();
  const allEquipment = [...vehicleMakeOptions(vehicle).map(item => item.label), ...Object.values(vehicle.equipment).flat()]
    .map(item => item.trim()).filter(item => {
      const key = item.toLowerCase();
      if (!item || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  const equipment = allEquipment.slice(0, MAX_EQUIPMENT);
  const extraEquipment = Math.max(0, allEquipment.length - MAX_EQUIPMENT);
  const mainPhoto = vehicle.photos?.[0]?.src ?? "";

  return <article className="a4-sheet tabular" aria-label={"A4 cjenik: " + vehicle.title}>
    <header className="a4-masthead">
      <div className="a4-brand">
        <svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true" shapeRendering="geometricPrecision">
          <rect x="1.5" y="1.5" width="21" height="21" fill="none" stroke="#000" strokeWidth="2" />
          <path d="M6.5 18 12 6l5.5 12M8.8 13.5h6.4" fill="none" stroke="#000" strokeWidth="2" strokeLinecap="square" />
        </svg>
        <div><strong>AUTOPLAC.HR</strong><span>Cjenik vozila</span></div>
      </div>
      <span className="a4-ref">{ref}</span>
    </header>
    <section className="a4-headline">
      <div className="a4-headline-title">
        <h1>{vehicle.title}</h1>
        <p>{subline}</p>
      </div>
      <div className="a4-headline-price">
        <strong>{euro(vehicle.price)}</strong>
        <span>{tax}{vehicle.registrationUntil ? " · Reg. do " + vehicle.registrationUntil : ""}</span>
      </div>
    </section>
    {mainPhoto && <figure className="a4-photo"><img src={mainPhoto} alt={vehicle.title}/></figure>}
    <dl className="a4-facts">{facts.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
    <section className="a4-equipment">
      <h2>Oprema vozila</h2>
      {equipment.length > 0
        ? <>
            <ul>{equipment.map(item => <li key={item}>{item}</li>)}</ul>
            {extraEquipment > 0 && <p className="a4-equipment-more">+ još {equipmentLabel(extraEquipment)} opreme — potpuni popis na oglasu</p>}
          </>
        : <p>Popis opreme dostupan na oglasu.</p>}
    </section>
    <footer className="a4-foot">
      <div className="a4-contact">
        <strong>{seller}</strong>
        {contact ? <b>{contact}</b> : <span>Kontakt prodavača na oglasu</span>}
        <code>{href.replace(/^https:\/\//, "")}</code>
      </div>
      <svg width="96" height="96" viewBox={`0 0 ${qr.size} ${qr.size}`} shapeRendering="crispEdges" role="img" aria-label={"QR kod: " + href}>
        <rect width={qr.size} height={qr.size} fill="#FFFFFF" /><path d={qr.path} fill="#000000" />
      </svg>
    </footer>
  </article>;
}

/** Preview modal with a single print button. `autoPrint` opens the browser print dialog straight away. */
export function A4WindowSheet({ vehicle, phone, onClose, autoPrint = false }: { vehicle: Vehicle; phone?: string; onClose: () => void; autoPrint?: boolean }) {
  useEffect(() => {
    if (!autoPrint) return;
    const timer = window.setTimeout(() => window.print(), 400);
    return () => window.clearTimeout(timer);
  }, [autoPrint]);
  return createPortal(<Dialog title="A4 cjenik za staklo" variant="a4-dialog" onClose={onClose}>
    <div className="a4-controls">
      <button className="btn primary ap-press" type="button" onClick={() => window.print()}><Printer size={16} aria-hidden="true" /> Spremi PDF / Ispiši A4</button>
    </div>
    <div className="a4-stage"><A4Sheet vehicle={vehicle} phone={phone} /></div>
  </Dialog>, document.body);
}
