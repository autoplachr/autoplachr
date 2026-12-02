"use client";

import { useState, type ReactNode } from "react";
import { ArrowRight, CarFront, MessageSquare, Settings } from "lucide-react";
import { Dialog } from "./ui";

type Step = { title: string; text: string; cta: string; icon: ReactNode; action: () => void };

/** Three short, skippable steps shown only on the first visit to a new account. */
export function OnboardingModal({ dealer, onClose, onPublish, onMessages, onSettings }: {
  dealer: boolean;
  onClose: () => void;
  onPublish: () => void;
  onMessages: () => void;
  onSettings: () => void;
}) {
  const [step, setStep] = useState(0);
  const steps: Step[] = [
    {
      title: "Objavite prvi oglas",
      text: "Dodajte fotografije, tehničke podatke i cijenu. Objava je besplatna za privatne prodavače.",
      cta: "Novi oglas",
      icon: <CarFront size={19} aria-hidden="true" />,
      action: onPublish,
    },
    {
      title: "Pratite upite i poruke",
      text: "Kupci vas mogu kontaktirati izravno. Svi upiti i odgovori ostaju na jednom mjestu.",
      cta: "Otvori poruke",
      icon: <MessageSquare size={19} aria-hidden="true" />,
      action: onMessages,
    },
    dealer
      ? {
          title: "Uredite profil salona",
          text: "Dodajte logotip, naslovnu sliku i opis. Vaša javna stranica autokuće bit će spremna za kupce.",
          cta: "Otvori postavke",
          icon: <Settings size={19} aria-hidden="true" />,
          action: onSettings,
        }
      : {
          title: "Spremite vozila koja vas zanimaju",
          text: "Srce na oglasu sprema vozilo i obavještava vas o padu cijene.",
          cta: "Otvori račun",
          icon: <Settings size={19} aria-hidden="true" />,
          action: onSettings,
        },
  ];
  const current = steps[step];
  return <Dialog title="Dobrodošli na AUTOPLAC.HR" variant="onboarding-dialog" eyebrow="PRVI KORACI" onClose={onClose}>
    <div className="onboarding-body">
      <div className="onboarding-progress" aria-label={`Korak ${step + 1} od ${steps.length}`}>
        {steps.map((_, index) => <span key={index} className={index <= step ? "active" : ""} />)}
      </div>
      <div className="onboarding-step" key={step}>
        <div className="onboarding-icon">{current.icon}</div>
        <h2>{current.title}</h2>
        <p>{current.text}</p>
      </div>
      <div className="onboarding-actions">
        <button type="button" className="btn quiet" onClick={onClose}>Preskoči</button>
        <button
          type="button"
          className="btn primary ap-press"
          onClick={() => {
            current.action();
            if (step < steps.length - 1) setStep(step + 1);
            else onClose();
          }}
        >
          {current.cta} <ArrowRight size={15} aria-hidden="true" />
        </button>
      </div>
    </div>
  </Dialog>;
}
