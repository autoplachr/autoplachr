/** Shared evidence rules for pasted ads, HTML classifieds, XML feeds and listing analysis. */

export const normalizeEvidence = (value = "") => value.toLowerCase().normalize("NFD")
  .replace(/\p{M}/gu, "").replace(/đ/g, "d").replace(/[–—]/g, "-");
const compact = (value = "") => normalizeEvidence(value).replace(/[^a-z0-9]/g, "");

export const sourceFieldLabels = [
  "Lokacija vozila", "Poštanski broj", "Grad", "Županija", "Telefon", "Kontakt telefon",
  "Marka automobila", "Model automobila", "Tip automobila", "Marka vozila", "Model vozila", "Marka", "Model",
  "Godina proizvodnje", "Godište", "Godiste", "Registriran do", "Registracija do", "U prometu od", "Prva registracija",
  "Prijeđeni kilometri", "Prijedeni kilometri", "Kilometraža", "Kilometraza", "Vrsta motora", "Motor", "Motorizacija", "Gorivo",
  "Snaga motora", "Snaga (kW)", "Snaga (KS)", "Radni obujam", "Obujam", "Mjenjač", "Mjenjac", "Vrsta pogona", "Pogon",
  "Oblik karoserije", "Karoserija", "Broj vrata", "Broj sjedala", "Stanje", "Cijena", "Metalik boja", "Završnica boje",
  "Boja vozila", "Vanjska boja", "Boja", "Prodavatelj", "Prodavač", "VIN", "Vlasništvo", "Broj vlasnika", "Cilindri",
  "Fuel Type", "Fuel", "Kraftstoff", "Antriebsart", "Drive type", "Hubraum", "Engine displacement", "Leistung",
  "Power", "Kilometerstand", "Mileage", "Erstzulassung", "First registration", "Getriebe", "Transmission", "Modell", "Marke",
  "Mehrwertsteuer ausweisbar", "Sustav PDV-a (R1)", "U sustavu PDV-a", "Na ime kupca", "Potvrđeni km (CVH)", "Pisano jamstvo",
];

const escapeRegex = (value = "") => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const fieldPattern = new RegExp("^(" + sourceFieldLabels.map(escapeRegex).join("|") + ")(?:(?:\\s*[:=\\t]\\s*|\\s+)(.*)|$)", "i");
export const listingSectionHeading = /^(?:osnovne informacije|tehni[cč]ki podaci|dodatne informacije|opis(?: oglasa| vozila)?|description|fahrzeugbeschreibung|(?:dodatna |serijska |tvorni[cč]ka )?oprema(?: vozila)?|ausstattung|equipment)\s*:?$/i;
const descriptionHeading = /^(?:opis(?: oglasa| vozila)?|description|fahrzeugbeschreibung)\s*(?::\s*(.*)|$)/i;
const equipmentHeading = /^(?:(?:dodatna |serijska |tvorni[cč]ka )?oprema(?: vozila)?|ausstattung|equipment)\s*(?::\s*(.*)|$)/i;
const endHeading = /^(?:sli[cč]ni oglasi|kontaktiraj|po[sš]alji poruku|prijavi oglas|ostali oglasi|podijeli oglas|karta|kontakt|kontakt podaci)\s*:?$/i;

export function readAdvertSections(text = "") {
  const lines = text.split(/\r?\n/).map(line => line.trim());
  const descriptionAt = lines.findIndex(line => descriptionHeading.test(line));
  const pageEnd = lines.findIndex(line => endHeading.test(line));
  const scoped = pageEnd < 0 ? lines : lines.slice(0, pageEnd);
  const fields = Object.create(null);
  const equipment = [];
  let inEquipment = false;
  for (let index = 0; index < scoped.length; index++) {
    const line = scoped[index];
    const heading = line.match(equipmentHeading);
    if (heading) {
      inEquipment = true;
      if (heading[1]) equipment.push(heading[1]);
      continue;
    }
    if (listingSectionHeading.test(line) || descriptionHeading.test(line)) {
      inEquipment = false;
      continue;
    }
    const match = line.match(fieldPattern);
    if (match && (descriptionAt < 0 || index < descriptionAt)) {
      inEquipment = false;
      const next = scoped.slice(index + 1).find(Boolean) ?? "";
      const value = match[2] || (!fieldPattern.test(next) && !listingSectionHeading.test(next) ? next : "");
      if (value) fields[match[1]] ??= value.slice(0, 500);
    } else if (line && inEquipment && (descriptionAt < 0 || index < descriptionAt)) {
      equipment.push(line.replace(/^[-•*✓]\s*/, ""));
    }
  }
  return {
    fields,
    equipment,
    lines: scoped.filter(Boolean),
    description: descriptionAt >= 0 && descriptionAt < scoped.length
      ? [scoped[descriptionAt].match(descriptionHeading)?.[1], ...scoped.slice(descriptionAt + 1)].filter(line => line !== undefined).join("\n").trim()
      : "",
  };
}

const conventionalDiesel = /\b(?:\d{2}\s*)?(?:tdi|blue\s*hdi|hdi|dci|cdti|cdi|crdi|jtdm?|multijet|tdci|diesel|dizel)\b|\b[1-8]\d{2}\s*d\b|\b(?:x|s)drive\d{2}d\b/i;
const conventionalPetrol = /\b(?:\d{2}\s*)?(?:tsi|tfsi|tce|pure\s*tech|eco\s*boost|skyactiv(?:[- ]?[gx])?|gti|benzin\w*|petrol|gasoline|otto|essence)\b/i;
const hybrid = /\b(?:hibrid\w*|hybrid\w*)\b/i;
const plugIn = /\b(?:plug[ -]?in|phev)\b/i;

function typedFuel(value = "") {
  const text = normalizeEvidence(value);
  // A standalone fuel declaration may explicitly say electric, hybrid or LPG.
  if (/^(?:diesel|dizel)\b/.test(text)) return "Dizel";
  if (/\b(?:lpg|autoplin|plin|autogas|fl[uü]ssiggas)\b/.test(text)) return "LPG";
  if (plugIn.test(text)) return "Plug-in hibrid";
  if (hybrid.test(text) && !/\b(?:mild|blagi|48\s*v|mhev)\b/.test(text)) return "Hibrid";
  if (/\b(?:elektr\w*|electric\w*|struja|bev|ev)\b/.test(text)) return "Električni";
  if (conventionalDiesel.test(text)) return "Dizel";
  if (conventionalPetrol.test(text)) return "Benzin";
}

/** @param {{ fuel?: string, motor?: string, version?: string, title?: string, description?: string }} input */
export function advertFuel({ fuel = "", motor = "", version = "", title = "", description = "" }) {
  const engine = [motor, version, title].join("\n");
  const explicit = typedFuel(fuel);
  if (explicit) return explicit;
  // A bare hybrid mention in seller prose can refer to 48V assistance or a different vehicle.
  return typedFuel(motor) ?? typedFuel(version) ?? typedFuel(title)
    ?? (conventionalDiesel.test(description) ? "Dizel" : conventionalPetrol.test(description) ? "Benzin" : undefined)
    ?? (conventionalDiesel.test(engine) ? "Dizel" : conventionalPetrol.test(engine) ? "Benzin" : undefined);
}

const engineBadge = /\b(?:(?:[0-8][.,]\d)\s*(?:blue\s*hdi|tdci|tdi|tfsie?|tsi|hdi|dci|cdti|cdi|crdi|jtdm?|multijet|tce|pure\s*tech|eco\s*boost|skyactiv(?:[- ]?[gdx])?|(?:plug[ -]?in\s+)?hibrid|hybrid|v[468]|turbo|mpi|gdi)|\d{2}\s*(?:tdi|tfsi(?:\s+e)?)|\d{3}\s*(?:cdi|[die]|de)|(?:x|s)drive\s*\d{2}[die]|gtd|gti|gte|phev)\b/i;
export function advertVariant(...sources) {
  return sources.map(value => value?.match(engineBadge)?.[0].replace(/\s+/g, " ").trim()).find(Boolean);
}

const awd = /\b(?:4\s*[x×]\s*4|quattro|xdrive(?:\s*\d{2}[die])?|4[ -]?matic|4motion|(?:sh[- ]?)?awd|all4|syncro|4wd|all[- ]?wheel(?:drive)?|svi kotaci|sve kotace|allrad)\b/i;
export function advertDrive(explicit = "", text = "") {
  const field = normalizeEvidence(explicit);
  if (awd.test(field) || awd.test(normalizeEvidence(text))) return "4×4";
  if (/straz|rear|rwd|heckantrieb/.test(field)) return "Stražnji";
  if (/pred|front|fwd|vorderradantrieb/.test(field)) return "Prednji";
}

const expiryPattern = /\b(?:reg(?:istriran[oa]?|istracija)?\.?\s*(?:do)?|t[uü]v\s*bis)\s*[:=]?\s*(\d{1,2})\s*[./-]\s*((?:19|20)\d{2})\b/i;
function monthYear(value = "") {
  if (!value) return {};
  const iso = value.match(/^((?:19|20)\d{2})(?:\s*[-./]\s*(0?[1-9]|1[0-2])(?=\D|$))?/);
  if (iso) return { year: iso[1], month: iso[2]?.padStart(2, "0") };
  const date = value.match(/(?:^|\b)(?:\d{1,2}\s*[./-]\s*)?(0?[1-9]|1[0-2])\s*[./-]\s*((?:19|20)\d{2})\b/);
  return date ? { year: date[2], month: date[1].padStart(2, "0") } : {};
}

const phonePattern = /(?<![\p{L}\d])(?:(?:\+|00)385[\s./()-]*(?:\(0\)[\s./-]*)?|0)(?:\d[\s./()-]*){6,8}\d(?!\d|\s*(?:km|cm³|kw|€))/giu;
const urlPattern = /\b(?:https?:\/\/|www\.)[^\s<>()]+|\b[\p{L}\d-]+(?:\.[\p{L}\d-]+)*\.(?:hr|com|net|org|de|eu)(?:\/[^\s<>()]*)?/giu;
export function cleanSellerNote(value = "") {
  return value.replace(/[\u0000-\u0008\u000b-\u001f]/g, "")
    .replace(/[\w.+%-]+@[\w.-]+\.[a-z]{2,}/gi, "")
    .replace(urlPattern, match => match.match(/[.!?,;:]+$/)?.[0] ?? "")
    .replace(phonePattern, "").split("\n").map(line => line.trim().replace(/\s{2,}/g, " "))
    .filter(line => !/^(?:kontakt(?: telefon)?|telefon|tel\.?|mob\.?|e-?mail|web)\s*:?\s*(?:(?:ili|i)\s*)?[.,;:/-]*$/i.test(line))
    .join("\n").replace(/\n{3,}/g, "\n\n").trim().slice(0, 12000);
}

export function advertPhone(explicit = "", text = "") {
  const candidate = explicit || text.match(phonePattern)?.[0] || "";
  const digits = candidate.replace(/\D/g, "").replace(/^(?:00385|385)0?/, "").replace(/^0/, "");
  return /^[1-9]\d{6,8}$/.test(digits) ? "+385" + digits : undefined;
}

const colorFinish = (value = "") => {
  const text = normalizeEvidence(value);
  if (/\b(?:metalik\w*|metallic\w*)\b/.test(text)) return "Metalik";
  if (/\b(?:perla|perlast\w*|perleffekt|pearlescent)\b/.test(text)) return "Perla";
  if (/\b(?:mat|matte?|matiran\w*)\b/.test(text)) return "Mat";
  if (/^(?:obicna|uni)$/.test(text.trim())) return "Obična";
};

/** @param {string} text @param {{ pdv?: boolean, cvh?: boolean, kupac?: boolean }} [explicit] */
export function advertConditions(text, explicit = {}) {
  const signal = normalizeEvidence(text);
  const clauses = signal.split(/\n|[;!?]|\.(?=\s+\p{L})/u);
  const warranty = /\b(?:jamstv\w*|garancij\w*|warranty|garantie)\b/;
  const warranty12m = clauses.some(clause => warranty.test(clause)
    && /\b(?:(?:1[2-9]|[2-9]\d)\s*(?:mj\w*|monate?|months?)|(?:[1-9]|jedn\w*)\s*(?:godin\w*|jahr\w*|years?))\b/.test(clause)
    && !/\b(?:uz\s+(?:(?:na)?doplat\w*)|(?:na)?doplac\w*|nije\s+ukljucen\w*|nije u cijeni|bez jamstva|opcionaln\w*|mogucnost|gegen aufpreis|extra cost)\b/.test(clause));
  const majorService = clauses.some(clause =>
    !/\b(?:nije|potrebno|potreban|treba|uskoro|za napraviti)\b/.test(clause)
    && /\b(?:bez ulaganja|(?:upravo|nedavno)\s+(?:je\s+)?(?:napravljen\w*|obavljen\w*|odraden\w*)\s+(?:veliki\s+)?servis|(?:veliki\s+)?servis\s+(?:(?:je\s+)?upravo\s+(?:je\s+)?)?(?:napravljen\w*|obavljen\w*|odraden\w*)|(?:napravljen\w*|obavljen\w*|odraden\w*)\s+(?:je\s+)?veliki\s+servis)\b/.test(clause));
  const pdv = !/\b(?:nije u (?:sustavu )?pdv|izvan sustava pdv|pdv (?:nije|ne moze))\b/.test(signal)
    && (explicit.pdv || /\b(?:u\s+(?:sustavu\s+)?pdv|s\s+pdv|pdv\s+(?:je\s+)?ukljucen|r\s*1|mwst\.?\s*ausweisbar|mehrwertsteuer ausweisbar|vat deductible)\b/.test(signal));
  const kupac = !/\b(?:kupac plac[a-z]*\s+(?:prijenos|upravnu pristojbu)|nije na ime kupca)\b/.test(signal)
    && (explicit.kupac || /\b(?:na ime kupca|kupac ne plac[a-z]*\s+(?:prijenos|upravnu pristojbu))\b/.test(signal));
  const cvh = !/\b(?:bez (?:servisne knjige|dokaza o kilometrazi)|kilometraza nije potvrdena)\b/.test(signal)
    && (explicit.cvh || /\b(?:dokaz\w* o kilometraz\w*|ispis kilomet\w*|servisn\w+ (?:se\s+)?knjig\w+|cvh|car\s*vertical|scheckheftgepflegt)\b/.test(signal));
  const dolazak = !/\bdostupn\w* odmah\b/.test(signal) && /\b(?:u dolasku|po narudzbi)\b/.test(signal);
  return {
    flags: /** @type {const} */ (["pdv", "kupac", "cvh", "jamstvo", "dolazak"]).filter((_, index) =>
      [pdv, kupac, cvh, warranty12m, dolazak][index]),
    valueProofs: [majorService ? "service-major" : "", warranty12m ? "warranty-12m" : ""].filter(Boolean),
  };
}
/** @param {{ field: (...labels: string[]) => string | undefined, title?: string, description?: string, equipment?: string[], year?: number }} input */
export function extractAdvertFacts({ field, title = "", description = "", equipment = [], year }) {
  const version = field("Tip automobila", "variant", "Typ", "Version");
  const motor = field("Motorizacija", "Motor", "engine", "Engine Type");
  const fuelSource = field("Vrsta motora", "Gorivo", "fuel", "Fuel Type", "Kraftstoff");
  const driveSource = field("Vrsta pogona", "Pogon", "drive", "Drive type", "Antriebsart");
  const signal = [title, description, ...equipment].join("\n");
  const exactFirst = monthYear(field("U prometu od", "Prva registracija", "firstRegistration", "First registration", "Erstzulassung"));
  const describedFirst = monthYear(description.match(/\b(?:prva registracija|u prometu od|erstzulassung|first registration)\s*[:=]?\s*(\d[\d./ -]{0,12})/i)?.[1]?.trim());
  const expiry = monthYear(field("Registriran do", "Registracija do", "registrationUntil") ?? signal.match(expiryPattern)?.slice(1).join("/"));
  const registeredYear = exactFirst.year ?? describedFirst.year ?? (year ? String(year) : undefined);
  const registeredMonth = expiry.month ?? exactFirst.month ?? describedFirst.month;
  const firstRegistration = registeredYear ? registeredYear + (registeredMonth ? "-" + registeredMonth : "") : undefined;
  const registrationUntil = expiry.year && expiry.month ? expiry.month + "/" + expiry.year : undefined;
  const explicitFinish = field("Završnica boje", "Metalik boja", "colorFinish", "Lackierung");
  const structuredColor = field("Boja vozila", "Vanjska boja", "Boja", "color");
  const conditions = [
    ["pdv", field("Sustav PDV-a (R1)", "U sustavu PDV-a", "Mehrwertsteuer ausweisbar")],
    ["kupac", field("Na ime kupca")],
    ["cvh", field("Potvrđeni km (CVH)")],
    ["jamstvo", field("Pisano jamstvo")],
  ];
  const declared = Object.fromEntries(conditions.filter(([, value]) => /^(?:da|yes|ja|true|1)$/i.test(value ?? "")).map(([key]) => [key, true]));
  const conditionText = [signal, ...conditions.map(([, value]) => value).filter(Boolean)].join("\n");
  const variant = advertVariant(version, motor, title)
    ?? [version, motor].find(value => value && !typedFuel(value) &&
      !/^(?:sedan|coupe|karavan|avant|limuzina|suv|hatchback|monovolumen|rabljeno|oblik karoserije)$/i.test(value));
  return {
    fuel: advertFuel({ fuel: fuelSource, motor, version, title, description }),
    drive: advertDrive(driveSource, signal),
    variant,
    firstRegistration,
    registrationUntil,
    colorFinish: colorFinish(explicitFinish) ?? colorFinish(structuredColor) ?? colorFinish(signal),
    ...advertConditions(conditionText, declared),
  };
}

export const equipmentAliases = new Map([
  ["Aluminijski naplatci", /\b(?:alu(?:minijsk\w*)?[ -]?(?:felg\w*|naplat[ck]\w*|kotac\w*)|leichtmetallfelgen|alloy wheels)\b/],
  ["Prednje maglenke", /\b(?:maglenk\w*|svjetla za maglu|nebelscheinwerfer|front fog lights)\b/],
  ["Spušteni sportski ovjes", /\b(?:(?:sportsk\w*|sportsko|m|s[ -]?line)\s+(?:ovjes|podvozje)|sportfahrwerk|sport(?:s)? suspension)\b/],
  ["Panoramski krov", /\b(?:panoram\w*|panoramic (?:sunroof|roof))\b/],
  ["Šiber / Krovni otvor", /\b(?:siber|krovni otvor|schiebedach|sunroof)\b/],
  ["Digitalni kokpit", /\b(?:(?:virtual|digitalni|digital|virtualni)\s+(?:cockpit|kokpit)|digitale[sr]? (?:cockpit|kombiinstrument))\b/],
  ["Matrix LED", /\b(?:matrix(?:[ -]?led)?|led[ -]?matrix)\b/],
  ["LED svjetla", /\b(?:full[ -]?led|led(?:[ -](?:prednj\w+|adaptivn\w+))?[ -](?:svijetla|svjetla|farov\w+|scheinwerfer|headlights)|led)\b/],
  ["LED dnevna svjetla", /\b(?:led\s+dnevn\w+\s+svjetl\w*|led\s*(?:drl|tagfahrlicht)|led daytime running lights)\b/],
  ["LED stražnja svjetla", /\b(?:led\s+straznj\w+\s+svjetl\w*|led[- ]?(?:heckleuchten|tail lights|taillights))\b/],
  ["Ksenonska svjetla / Bi-Xenon", /\b(?:(?:bi[ -]?)?xenon|ksenon\w*)\b/],
  ["Kamera 360°", /(?:\b360\s*°?\s*(?:(?:stupnjeva|grad)\s*)?kamer\w+|\bkamer\w+\s*360|\b(?:area|around|surround|top)[ -]?view\b)/],
  ["Kamera za vožnju unatrag", /\b(?:(?:rikverc|straznj\w+|zadnj\w+)\s+kamer\w+|kamer\w+\s+(?:za (?:voznju unatrag|rikverc)|unatrag)|r(?:u|ue)ckfahrkamera|rear[ -]?view camera|reversing camera)\b/],
  ["Kožna sjedala", /\b(?:kozn\w+\s+sjedal\w*|sjedal\w+\s+od koze|ledersitze|lederausstattung|leather seats)\b/],
  ["Sportska sjedala", /\b(?:sportsk\w+\s+sjedal\w*|sportsitze|sport seats)\b/],
  ["Grijana sjedala", /\b(?:grijan\w*\s+(?:(?:prednj|straznj)\w+\s+)?sjedal\w*|sjedal\w+\s+s grijanjem|sitzheizung|heated seats)\b/],
  ["Grijanje stražnjih sjedala", /\b(?:grijanj\w+\s+straznj\w+\s+sjedal\w*|sitzheizung hinten|heated rear seats)\b/],
  ["Ventilacija sjedala", /\b(?:(?:ventilacij\w*|ventiliran\w*|hladenj\w*)\s+(?:prednj\w+\s+)?sjedal\w*|sitzbeluftung|ventilated seats)\b/],
  ["Električna sjedala", /\b(?:elektricn\w+\s+(?:(?:podesiv|namjestiv)\w+\s+)?sjedal\w*|el\.?\s*podesiv\w+ sjedal\w*|elektrische sitze|power seats)\b/],
  ["Memorija sjedala", /\b(?:memorij\w+ sjedal\w*|sjedal\w+ s memorij\w+|memory seats|memorysitze)\b/],
  ["Električna vrata prtljažnika", /\b(?:(?:elektricn\w+|el\.?)\s+(?:vrata\s+)?prtljaznik\w*|struja gepeka|elektrische heckklappe|power (?:tailgate|liftgate))\b/],
  ["Ambijentalno osvjetljenje", /\b(?:ambijentaln\w+\s+(?:osvjetljenj\w+|rasvjet\w+)|ambientebeleuchtung|ambient lighting)\b/],
  ["Adaptivni tempomat", /\b(?:acc|adaptivn\w*\s+tempomat|aktivn\w+\s+tempomat|adaptive cruise(?: control)?|abstandstempomat)\b/],
  ["Tempomat", /\b(?:tempomat|cruise control)\b/],
  ["Navigacija", /\b(?:navigacij\w+|navigation\w*|navi|sat nav|gps)\b/],
  ["Zatamnjena stakla", /\b(?:zatamnjen\w*\s+(?:straznj\w*\s+)?stakl\w*|toniran\w+\s+stakl\w*|getonte scheiben|privacy glass|tinted windows)\b/],
  ["Dvozonska klima", /\b(?:dvo[ -]?zonsk\w*|2[ -]?zonsk\w*|2[ -]?zonen[- ]?klima\w*|dual[ -]?zone)\b/],
  ["Trozonska klima", /\b(?:tro[ -]?zonsk\w*|3[ -]?zonsk\w*|3[ -]?zonen[- ]?klima\w*|tri[ -]?zone)\b/],
  ["Četverozonska klima", /\b(?:cetvero[ -]?zonsk\w*|4[ -]?zonsk\w*|4[ -]?zonen[- ]?klima\w*|quad[ -]?zone)\b/],
  ["Automatska klima", /\b(?:automatsk\w+\s+klim\w+|klimatronik|klimaautomatik|automatic climate)\b/],
  ["Klima-uređaj", /\b(?:(?:rucn\w+|manual\w+|manueln\w+)\s+klim\w+|klimatizacij\w+\s*:\s*rucn\w+|klim[ae][ -]?uredaj|klimaanlage|air conditioning)\b/],
  ["Projekcijski zaslon (HUD)", /\b(?:head[ -]?up(?:[ -]?display)?|hud|projekcijsk\w+\s+zaslon)\b/],
  ["Senzor kiše", /\b(?:senzor\w*\s+(?:za\s+)?kis\w+|regensensor|rain sensor)\b/],
  ["Automatsko uključivanje svjetala", /\b(?:senzor\w*\s+(?:za\s+)?svjetl\w+|lichtsensor|automatic headlights)\b/],
  ["Senzor tlaka u gumama", /\b(?:(?:nadzor|kontrol\w+|senzor\w*)\s+(?:za\s+)?(?:tlak\w*|pritis\w*)\s+(?:u\s+)?gum\w+|reifendruckkontrolle|tpms)\b/],
  ["Prednji parkirni senzori", /\b(?:prednj\w+(?:,?\s+i?\s*straznj\w+)?\s+park(?:irn|ing)\w*\s+senzor\w*|einparkhilfe vorn|front parking sensors)\b/],
  ["Stražnji parkirni senzori", /\b(?:straznj\w+\s+park(?:irn|ing)\w*\s+senzor\w*|einparkhilfe hinten|rear parking sensors)\b/],
  ["Pristup bez ključa", /\b(?:keyless|schlusselfreier zugang|ulaz bez kljuca)\b/],
  ["Asistent trake", /\b(?:lane assist|lane keeping|spurhalteassistent|(?:zadrzavanje|pracenje) vozne trake)\b/],
  ["Nadzor mrtvog kuta", /\b(?:mrtv\w+ kut\w*|totwinkelassistent|blind spot)\b/],
  ["Kočenje u nuždi", /\b(?:automatsko kocenje|notbremsassistent|emergency braking)\b/],
  ["Kuka za vuču", /\b(?:kuka(?: za vucu| na izvlacenje)|anhangerkupplung|tow ?bar)\b/],
  ["Pogon 4×4 / AWD", awd],
]);

const highlightNames = new Map([
  ["Panoramski krov", "Panorama"], ["Digitalni kokpit", "Digitalni kokpit"], ["Matrix LED", "Matrix LED"],
  ["Kamera 360°", "Kamera 360°"], ["Pogon 4×4 / AWD", "4×4"], ["Kamera za vožnju unatrag", "Rikverc kamera"],
  ["Adaptivni tempomat", "ACC"], ["Grijana sjedala", "Grijanje sjedala"], ["Ventilacija sjedala", "Ventilacija sjedala"],
  ["Kožna sjedala", "Kožna sjedala"], ["Sportska sjedala", "Sportska sjedala"], ["LED svjetla", "LED"],
  ["Električna vrata prtljažnika", "El. prtljažnik"], ["Navigacija", "Navigacija"], ["Apple CarPlay", "CarPlay"],
  ["Android Auto", "Android Auto"], ["Ambijentalno osvjetljenje", "Ambijentalno svjetlo"],
]);
export function advertHighlights(labels = []) {
  const known = new Set(labels);
  const preferred = [...highlightNames].filter(([label]) => known.has(label)).map(([, short]) => short);
  const basic = /^(?:abs|esp|zracni jastuci|servo upravljac|isofix|putno racunalo)\b/;
  const fallback = labels.filter(label => !highlightNames.has(label) && !basic.test(normalizeEvidence(label)));
  const highlights = [];
  for (const label of new Set([...preferred, ...fallback])) {
    if (highlights.length === 6) break;
    if ([...highlights, label].join(" • ").length <= 100) highlights.push(label);
  }
  return highlights.join(" • ");
}
