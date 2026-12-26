export interface LocaleNumberFormatters {
  ordinal?(value: number): string | null;
  cardinal?(value: number): string | null;
  ordinalText?(value: number): string | null;
  chicago?(value: number): string | null;
}

const formattersByLocale = new Map<string, LocaleNumberFormatters>();

function normalizeLocale(locale: string | undefined): string {
  return (locale ?? "").trim().replace(/_/g, "-").toLowerCase();
}

export function lookupFormatters(
  locale: string | undefined,
): LocaleNumberFormatters {
  const normalized = normalizeLocale(locale);
  const exact = formattersByLocale.get(normalized);
  if (exact) return exact;
  const language = normalized.split("-")[0];
  if (language && formattersByLocale.has(language)) {
    return formattersByLocale.get(language)!;
  }
  return {};
}

/** Register (or extend) the textual formatters for a locale. */
export function registerNumberFormatLocale(
  locale: string,
  formatters: LocaleNumberFormatters,
): void {
  const key = normalizeLocale(locale);
  if (!key) return;
  formattersByLocale.set(key, {
    ...formattersByLocale.get(key),
    ...formatters,
  });
}

const EN_ONES = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
  "thirteen",
  "fourteen",
  "fifteen",
  "sixteen",
  "seventeen",
  "eighteen",
  "nineteen",
];
const EN_TENS = [
  "",
  "",
  "twenty",
  "thirty",
  "forty",
  "fifty",
  "sixty",
  "seventy",
  "eighty",
  "ninety",
];
const EN_ORDINAL_WORDS = [
  "zeroth",
  "first",
  "second",
  "third",
  "fourth",
  "fifth",
  "sixth",
  "seventh",
  "eighth",
  "ninth",
  "tenth",
  "eleventh",
  "twelfth",
  "thirteenth",
  "fourteenth",
  "fifteenth",
  "sixteenth",
  "seventeenth",
  "eighteenth",
  "nineteenth",
  "twentieth",
];
const PT_ONES = [
  "zero",
  "um",
  "dois",
  "três",
  "quatro",
  "cinco",
  "seis",
  "sete",
  "oito",
  "nove",
  "dez",
  "onze",
  "doze",
  "treze",
  "quatorze",
  "quinze",
  "dezesseis",
  "dezessete",
  "dezoito",
  "dezenove",
  "vinte",
];
const PT_TENS = [
  "",
  "",
  "vinte",
  "trinta",
  "quarenta",
  "cinquenta",
  "sessenta",
  "setenta",
  "oitenta",
  "noventa",
];
const PT_ORDINAL_WORDS = [
  "zero",
  "primeiro",
  "segundo",
  "terceiro",
  "quarto",
  "quinto",
  "sexto",
  "sétimo",
  "oitavo",
  "nono",
  "décimo",
  "décimo primeiro",
  "décimo segundo",
  "décimo terceiro",
  "décimo quarto",
  "décimo quinto",
  "décimo sexto",
  "décimo sétimo",
  "décimo oitavo",
  "décimo nono",
  "vigésimo",
];

export function enOrdinal(value: number): string {
  const abs = Math.abs(value);
  const lastTwo = abs % 100;
  if (lastTwo >= 11 && lastTwo <= 13) return `${value}th`;
  switch (abs % 10) {
    case 1:
      return `${value}st`;
    case 2:
      return `${value}nd`;
    case 3:
      return `${value}rd`;
    default:
      return `${value}th`;
  }
}

function enBelowHundred(value: number): string {
  if (value < 20) return EN_ONES[value]!;
  const tens = Math.floor(value / 10);
  const ones = value % 10;
  return ones === 0 ? EN_TENS[tens]! : `${EN_TENS[tens]} ${EN_ONES[ones]}`;
}

function enCardinal(value: number): string | null {
  if (value < 0 || value > 999) return null;
  if (value < 100) return enBelowHundred(value);
  const hundreds = Math.floor(value / 100);
  const rest = value % 100;
  const head = `${EN_ONES[hundreds]} hundred`;
  return rest === 0 ? head : `${head} ${enBelowHundred(rest)}`;
}

const PT_HUNDREDS = [
  "",
  "cento",
  "duzentos",
  "trezentos",
  "quatrocentos",
  "quinhentos",
  "seiscentos",
  "setecentos",
  "oitocentos",
  "novecentos",
];

function ptBelowHundred(value: number): string {
  if (value < 20) return PT_ONES[value]!;
  const tens = Math.floor(value / 10);
  const ones = value % 10;
  return ones === 0 ? PT_TENS[tens]! : `${PT_TENS[tens]} e ${PT_ONES[ones]}`;
}

function ptCardinal(value: number): string | null {
  if (value < 0 || value > 999) return null;
  if (value < 100) return ptBelowHundred(value);
  if (value === 100) return "cem";
  const hundreds = Math.floor(value / 100);
  const rest = value % 100;
  const head = PT_HUNDREDS[hundreds]!;
  return rest === 0 ? head : `${head} e ${ptBelowHundred(rest)}`;
}

const ES_ONES = [
  "cero",
  "uno",
  "dos",
  "tres",
  "cuatro",
  "cinco",
  "seis",
  "siete",
  "ocho",
  "nueve",
  "diez",
  "once",
  "doce",
  "trece",
  "catorce",
  "quince",
  "dieciséis",
  "diecisiete",
  "dieciocho",
  "diecinueve",
  "veinte",
];
const ES_TWENTIES = [
  "veintiuno",
  "veintidós",
  "veintitrés",
  "veinticuatro",
  "veinticinco",
  "veintiséis",
  "veintisiete",
  "veintiocho",
  "veintinueve",
];
const ES_TENS = [
  "",
  "",
  "",
  "treinta",
  "cuarenta",
  "cincuenta",
  "sesenta",
  "setenta",
  "ochenta",
  "noventa",
];
const ES_ORDINAL_WORDS = [
  "cero",
  "primero",
  "segundo",
  "tercero",
  "cuarto",
  "quinto",
  "sexto",
  "séptimo",
  "octavo",
  "noveno",
  "décimo",
  "undécimo",
  "duodécimo",
  "decimotercero",
  "decimocuarto",
  "decimoquinto",
  "decimosexto",
  "decimoséptimo",
  "decimoctavo",
  "decimonoveno",
  "vigésimo",
];

function esCardinal(value: number): string | null {
  if (value < 0 || value > 999) return null;
  if (value < 21) return ES_ONES[value]!;
  if (value < 30) return ES_TWENTIES[value - 21]!;
  if (value < 100) {
    const tens = Math.floor(value / 10);
    const ones = value % 10;
    return ones === 0 ? ES_TENS[tens]! : `${ES_TENS[tens]} y ${ES_ONES[ones]}`;
  }
  if (value === 100) return "cien";
  const hundreds = Math.floor(value / 100);
  const rest = value % 100;
  const head = hundreds === 1 ? "ciento" : `${ES_ONES[hundreds]}cientos`;
  return rest === 0 ? head : `${head} ${esCardinal(rest)}`;
}

const FR_ONES = [
  "zéro",
  "un",
  "deux",
  "trois",
  "quatre",
  "cinq",
  "six",
  "sept",
  "huit",
  "neuf",
  "dix",
  "onze",
  "douze",
  "treize",
  "quatorze",
  "quinze",
  "seize",
  "dix-sept",
  "dix-huit",
  "dix-neuf",
];
const FR_TENS = [
  "",
  "",
  "vingt",
  "trente",
  "quarante",
  "cinquante",
  "soixante",
];
const FR_ORDINAL_WORDS = [
  "zéro",
  "premier",
  "deuxième",
  "troisième",
  "quatrième",
  "cinquième",
  "sixième",
  "septième",
  "huitième",
  "neuvième",
  "dixième",
  "onzième",
  "douzième",
  "treizième",
  "quatorzième",
  "quinzième",
  "seizième",
  "dix-septième",
  "dix-huitième",
  "dix-neuvième",
  "vingtième",
];

function frBelowHundred(value: number): string {
  if (value < 20) return FR_ONES[value]!;
  if (value < 70) {
    const tens = Math.floor(value / 10);
    const ones = value % 10;
    if (ones === 0) return FR_TENS[tens]!;
    if (ones === 1) return `${FR_TENS[tens]} et un`;
    return `${FR_TENS[tens]}-${FR_ONES[ones]}`;
  }
  if (value < 80) {
    const rest = value - 60;
    return rest === 11
      ? "soixante et onze"
      : `soixante-${frBelowHundred(rest)}`;
  }
  const rest = value - 80;
  if (rest === 0) return "quatre-vingts";
  return `quatre-vingt-${frBelowHundred(rest)}`;
}

function frCardinal(value: number): string | null {
  if (value < 0 || value > 999) return null;
  if (value < 100) return frBelowHundred(value);
  if (value === 100) return "cent";
  const hundreds = Math.floor(value / 100);
  const rest = value % 100;
  const head = hundreds === 1 ? "cent" : `${FR_ONES[hundreds]} cent`;
  if (rest === 0) return hundreds === 1 ? "cent" : `${head}s`;
  return `${head} ${frBelowHundred(rest)}`;
}

function enOrdinalText(value: number): string | null {
  if (value < 1 || value > 20) return null;
  return EN_ORDINAL_WORDS[value]!;
}

function ptOrdinalText(value: number): string | null {
  if (value < 1 || value > 20) return null;
  return PT_ORDINAL_WORDS[value]!;
}

function registerLanguage(
  language: string,
  locale: string,
  ordinal: (value: number) => string,
  cardinal: (value: number) => string | null,
  ordinalText: (value: number) => string | null,
): void {
  const formatters: LocaleNumberFormatters = {
    ordinal,
    cardinal,
    ordinalText,
    chicago: (value) =>
      value >= 1 && value <= 10 ? cardinal(value) : String(value),
  };
  registerNumberFormatLocale(language, formatters);
  registerNumberFormatLocale(locale, formatters);
}

registerLanguage("en", "en-US", enOrdinal, enCardinal, enOrdinalText);
registerLanguage(
  "pt",
  "pt-BR",
  (value) => `${value}º`,
  ptCardinal,
  ptOrdinalText,
);
registerLanguage(
  "es",
  "es-ES",
  (value) => `${value}º`,
  esCardinal,
  (value) => (value >= 1 && value <= 20 ? ES_ORDINAL_WORDS[value]! : null),
);
registerLanguage(
  "fr",
  "fr-FR",
  (value) => (value === 1 ? "1er" : `${value}e`),
  frCardinal,
  (value) => (value >= 1 && value <= 20 ? FR_ORDINAL_WORDS[value]! : null),
);
