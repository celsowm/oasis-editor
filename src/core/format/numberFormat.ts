/**
 * The single number-formatting service for list labels, page fields, note
 * markers and sequence fields.
 *
 * Formatters are pure and deterministic. Locale-dependent forms come from a
 * registry so a new language can be added without touching the engine. A token
 * without a registered formatter falls back to decimal while callers keep the
 * original OOXML token for export — preserving a format is not the same as
 * rendering it.
 */
import {
  isKnownNumberFormat,
  type NumberFormatToken,
} from "@/ooxml/word/numberFormat.js";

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

function lookupFormatters(locale: string | undefined): LocaleNumberFormatters {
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

function enOrdinal(value: number): string {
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

registerNumberFormatLocale("en-US", {
  ordinal: enOrdinal,
  cardinal: enCardinal,
  ordinalText: enOrdinalText,
  chicago: (value) =>
    value >= 1 && value <= 10 ? enCardinal(value) : String(value),
});
registerNumberFormatLocale("pt-BR", {
  ordinal: (value) => `${value}º`,
  cardinal: ptCardinal,
  ordinalText: ptOrdinalText,
  chicago: (value) =>
    value >= 1 && value <= 10 ? ptCardinal(value) : String(value),
});
registerNumberFormatLocale("pt", {
  ordinal: (value) => `${value}º`,
  cardinal: ptCardinal,
  ordinalText: ptOrdinalText,
  chicago: (value) =>
    value >= 1 && value <= 10 ? ptCardinal(value) : String(value),
});
registerNumberFormatLocale("en", {
  ordinal: enOrdinal,
  cardinal: enCardinal,
  ordinalText: enOrdinalText,
  chicago: (value) =>
    value >= 1 && value <= 10 ? enCardinal(value) : String(value),
});
registerNumberFormatLocale("es-ES", {
  ordinal: (value) => `${value}º`,
  cardinal: esCardinal,
  ordinalText: (value) =>
    value >= 1 && value <= 20 ? ES_ORDINAL_WORDS[value]! : null,
  chicago: (value) =>
    value >= 1 && value <= 10 ? esCardinal(value) : String(value),
});
registerNumberFormatLocale("es", {
  ordinal: (value) => `${value}º`,
  cardinal: esCardinal,
  ordinalText: (value) =>
    value >= 1 && value <= 20 ? ES_ORDINAL_WORDS[value]! : null,
  chicago: (value) =>
    value >= 1 && value <= 10 ? esCardinal(value) : String(value),
});
registerNumberFormatLocale("fr-FR", {
  ordinal: (value) => (value === 1 ? "1er" : `${value}e`),
  cardinal: frCardinal,
  ordinalText: (value) =>
    value >= 1 && value <= 20 ? FR_ORDINAL_WORDS[value]! : null,
  chicago: (value) =>
    value >= 1 && value <= 10 ? frCardinal(value) : String(value),
});
registerNumberFormatLocale("fr", {
  ordinal: (value) => (value === 1 ? "1er" : `${value}e`),
  cardinal: frCardinal,
  ordinalText: (value) =>
    value >= 1 && value <= 20 ? FR_ORDINAL_WORDS[value]! : null,
  chicago: (value) =>
    value >= 1 && value <= 10 ? frCardinal(value) : String(value),
});

const ROMAN_SYMBOLS: ReadonlyArray<[number, string]> = [
  [1000, "M"],
  [900, "CM"],
  [500, "D"],
  [400, "CD"],
  [100, "C"],
  [90, "XC"],
  [50, "L"],
  [40, "XL"],
  [10, "X"],
  [9, "IX"],
  [5, "V"],
  [4, "IV"],
  [1, "I"],
];

function toRoman(value: number): string {
  if (value <= 0 || value >= 4000) return String(value);
  let remaining = value;
  let result = "";
  for (const [amount, glyph] of ROMAN_SYMBOLS) {
    while (remaining >= amount) {
      result += glyph;
      remaining -= amount;
    }
  }
  return result;
}

function toAlpha(value: number): string {
  if (value <= 0) return String(value);
  let remaining = value;
  let result = "";
  while (remaining > 0) {
    result = String.fromCharCode(65 + ((remaining - 1) % 26)) + result;
    remaining = Math.floor((remaining - 1) / 26);
  }
  return result;
}

const FULL_WIDTH_DIGITS = "０１２３４５６７８９";
const AIUEO = Array.from(
  "イロハニホヘトチリヌルヲワカヨタレソツネナラムウヰノオクヤマケフコエテアサキユメミシヱヒモセスン",
);
const IROHA = Array.from(
  "いろはにほへとちりぬるをわかよたれそつねならむうゐのおくやまけふこえてあさきゆめみしゑひもせすん",
);
const CHOSUNG = Array.from("ㄱㄴㄷㄹㅁㅂㅅㅇㅈㅊㅋㅌㅍㅎ");
const GANADA = Array.from("가나다라마바사아자차카타파하");
const HEBREW = Array.from("אבגדהוזחטיכלמנסעפצקרשת");
const RUSSIAN_LOWER = Array.from("абвгдежзийклмнопрстуфхцчшщъыьэюя");
const ZODIAC = Array.from("子丑寅卯辰巳午未申酉戌亥");
const IDEOGRAPH_DIGITS = Array.from("〇一二三四五六七八九");
const IDEOGRAPH_TRADITIONAL = Array.from("壱弐参肆伍陸漆捌玖");
const IDEOGRAPH_LEGAL = Array.from("壹貳參肆伍陸柒捌玖");

function fromSequence(sequence: readonly string[], value: number): string {
  if (value <= 0 || sequence.length === 0) return String(value);
  const index = (value - 1) % sequence.length;
  const cycle = Math.floor((value - 1) / sequence.length);
  return `${cycle > 0 ? cycle + 1 : ""}${sequence[index]!}`;
}

function chineseNumeral(value: number): string {
  if (value <= 0) return String(value);
  if (value < 10) return IDEOGRAPH_DIGITS[value]!;
  if (value === 10) return "十";
  if (value < 20) return `十${IDEOGRAPH_DIGITS[value - 10]!}`;
  if (value < 100) {
    const tens = Math.floor(value / 10);
    const ones = value % 10;
    return `${IDEOGRAPH_DIGITS[tens]}十${ones ? IDEOGRAPH_DIGITS[ones] : ""}`;
  }
  return formatCjkCounting(value, CJK_SIMPLIFIED);
}

interface CjkNumeralConfig {
  digits: readonly string[];
  zero: string;
  ten: string;
  hundred: string;
  thousand: string;
  tenThousand: string;
  hundredMillion: string;
  /** Japanese/Korean omit the leading one before place units (百, 천, 만). */
  dropLeadingOne?: "all" | "hundreds";
}

const CJK_SIMPLIFIED: CjkNumeralConfig = {
  digits: ["零", "一", "二", "三", "四", "五", "六", "七", "八", "九"],
  zero: "零",
  ten: "十",
  hundred: "百",
  thousand: "千",
  tenThousand: "万",
  hundredMillion: "亿",
};
const CJK_TRADITIONAL: CjkNumeralConfig = {
  ...CJK_SIMPLIFIED,
  tenThousand: "萬",
  hundredMillion: "億",
};
const CJK_JAPANESE: CjkNumeralConfig = {
  ...CJK_SIMPLIFIED,
  zero: "",
  tenThousand: "万",
  hundredMillion: "億",
  dropLeadingOne: "hundreds",
};
const CJK_LEGAL: CjkNumeralConfig = {
  digits: ["零", "壹", "貳", "參", "肆", "伍", "陸", "柒", "捌", "玖"],
  zero: "零",
  ten: "拾",
  hundred: "佰",
  thousand: "仟",
  tenThousand: "萬",
  hundredMillion: "億",
};
const KOREAN_SINO: CjkNumeralConfig = {
  digits: ["영", "일", "이", "삼", "사", "오", "육", "칠", "팔", "구"],
  zero: "",
  ten: "십",
  hundred: "백",
  thousand: "천",
  tenThousand: "만",
  hundredMillion: "억",
  dropLeadingOne: "all",
};

function formatCjkGroup(group: number, config: CjkNumeralConfig): string {
  const units = ["", config.ten, config.hundred, config.thousand];
  let out = "";
  let pendingZero = false;
  for (let position = 3; position >= 0; position -= 1) {
    const digit = Math.floor(group / 10 ** position) % 10;
    if (digit === 0) {
      if (out) pendingZero = true;
      continue;
    }
    if (pendingZero && config.zero) {
      out += config.zero;
      pendingZero = false;
    }
    out += config.digits[digit]! + units[position]!;
  }
  return out;
}

/**
 * Standard CJK counting grammar: digits plus 十/百/千 inside a group of four,
 * with 万/亿 between groups. `config.zero` is empty for Japanese/Korean, where
 * a skipped place is not spoken (101 → 百一 / 백일).
 */
function formatCjkCounting(value: number, config: CjkNumeralConfig): string {
  if (!Number.isSafeInteger(value) || value <= 0 || value >= 100_000_000) {
    return String(value);
  }
  const groups: number[] = [];
  let remaining = value;
  while (remaining > 0) {
    groups.push(remaining % 10000);
    remaining = Math.floor(remaining / 10000);
  }
  const bigUnits = ["", config.tenThousand, config.hundredMillion];
  let out = "";
  let needZero = false;
  for (let index = groups.length - 1; index >= 0; index -= 1) {
    const group = groups[index]!;
    if (group === 0) {
      if (out) needZero = true;
      continue;
    }
    if (out && (needZero || group < 1000)) out += config.zero;
    let groupOut = formatCjkGroup(group, config);
    // 10 and 10..19 drop the leading 一/일 ("十", "十一", "십일").
    if (
      group >= 10 &&
      group < 20 &&
      groupOut.startsWith(`${config.digits[1]}${config.ten}`)
    ) {
      groupOut = groupOut.slice(config.digits[1]!.length);
    }
    const one = config.digits[1]!;
    if (
      config.dropLeadingOne &&
      groupOut.startsWith(one) &&
      (config.dropLeadingOne === "all" ||
        groupOut.startsWith(`${one}${config.hundred}`) ||
        groupOut.startsWith(`${one}${config.thousand}`)) &&
      (groupOut.length > one.length || Boolean(bigUnits[index]))
    ) {
      groupOut = groupOut.slice(one.length);
    }
    out += groupOut + bigUnits[index]!;
    needZero = false;
  }
  return out;
}

function formatPositionalDigits(
  value: number,
  digits: readonly string[],
  zeroGlyph: string,
): string {
  if (!Number.isSafeInteger(value) || value < 0) return String(value);
  return String(value).replace(/\d/g, (digit) =>
    digit === "0" ? zeroGlyph : digits[Number(digit)]!,
  );
}

const THAI_DIGITS = Array.from("๐๑๒๓๔๕๖๗๘๙");
const THAI_LETTERS = Array.from("กขคฆงจฉชซฌญฎฏฐฑฒณดตถทธนบปผฝพฟภมยรลวศษสหฬอฮ");
const THAI_NUMBER_WORDS = [
  "ศูนย์",
  "หนึ่ง",
  "สอง",
  "สาม",
  "สี่",
  "ห้า",
  "หก",
  "เจ็ด",
  "แปด",
  "เก้า",
];

function thaiCounting(value: number): string {
  if (!Number.isSafeInteger(value) || value < 0 || value >= 1_000_000_000) {
    return String(value);
  }
  if (value === 0) return THAI_NUMBER_WORDS[0]!;
  if (value >= 1_000_000) {
    const millions = Math.floor(value / 1_000_000);
    const rest = value % 1_000_000;
    return `${thaiCounting(millions)}ล้าน${rest > 0 ? thaiCounting(rest) : ""}`;
  }
  const places = ["", "สิบ", "ร้อย", "พัน", "หมื่น", "แสน"];
  const text = String(value);
  let out = "";
  for (let index = 0; index < text.length; index += 1) {
    const digit = Number(text[index]);
    if (digit === 0) continue;
    const position = text.length - 1 - index;
    if (position === 0) {
      // A trailing 1 after a higher place is "เอ็ด" (11, 21, 101).
      out +=
        digit === 1 && text.length > 1 ? "เอ็ด" : THAI_NUMBER_WORDS[digit]!;
    } else if (position === 1) {
      if (digit === 1) out += "สิบ";
      else if (digit === 2) out += "ยี่สิบ";
      else out += `${THAI_NUMBER_WORDS[digit]}สิบ`;
    } else {
      out += `${THAI_NUMBER_WORDS[digit]}${places[position]}`;
    }
  }
  return out;
}

const VIETNAMESE_DIGITS = [
  "không",
  "một",
  "hai",
  "ba",
  "bốn",
  "năm",
  "sáu",
  "bảy",
  "tám",
  "chín",
];

function vietnameseBelowHundred(value: number): string {
  if (value < 10) return VIETNAMESE_DIGITS[value]!;
  const tens = Math.floor(value / 10);
  const ones = value % 10;
  const head = tens === 1 ? "mười" : `${VIETNAMESE_DIGITS[tens]} mươi`;
  if (ones === 0) return head;
  if (ones === 1) return `${head} mốt`;
  if (ones === 4) return `${head} tư`;
  if (ones === 5) return `${head} lăm`;
  return `${head} ${VIETNAMESE_DIGITS[ones]}`;
}

function vietnameseBelowThousand(value: number): string {
  if (value < 100) return vietnameseBelowHundred(value);
  const hundreds = Math.floor(value / 100);
  const rest = value % 100;
  const head = `${VIETNAMESE_DIGITS[hundreds]} trăm`;
  if (rest === 0) return head;
  if (rest < 10) return `${head} lẻ ${VIETNAMESE_DIGITS[rest]}`;
  return `${head} ${vietnameseBelowHundred(rest)}`;
}

function vietnameseCounting(value: number): string {
  if (!Number.isSafeInteger(value) || value < 0 || value >= 1_000_000_000) {
    return String(value);
  }
  if (value === 0) return VIETNAMESE_DIGITS[0]!;
  if (value < 1000) return vietnameseBelowThousand(value);
  const units = ["", "nghìn", "triệu", "tỷ"];
  const groups: number[] = [];
  let remaining = value;
  while (remaining > 0) {
    groups.push(remaining % 1000);
    remaining = Math.floor(remaining / 1000);
  }
  const parts: string[] = [];
  for (let index = groups.length - 1; index >= 0; index -= 1) {
    const group = groups[index]!;
    if (group === 0) continue;
    const words =
      parts.length > 0 && group < 100
        ? `không trăm ${group < 10 ? `lẻ ${VIETNAMESE_DIGITS[group]}` : vietnameseBelowHundred(group)}`
        : vietnameseBelowThousand(group);
    parts.push(`${words}${units[index] ? ` ${units[index]}` : ""}`);
  }
  return parts.join(" ");
}

function koreanLegal(value: number): string {
  const ones = [
    "",
    "하나",
    "둘",
    "셋",
    "넷",
    "다섯",
    "여섯",
    "일곱",
    "여덟",
    "아홉",
  ];
  const tens = [
    "",
    "열",
    "스물",
    "서른",
    "마흔",
    "쉰",
    "예순",
    "일흔",
    "여든",
    "아흔",
  ];
  if (value <= 0 || value >= 100) return formatCjkCounting(value, KOREAN_SINO);
  const ten = Math.floor(value / 10);
  const one = value % 10;
  return `${tens[ten]}${ones[one]}`;
}

function fromSequenceRepeat(
  sequence: readonly string[],
  value: number,
): string {
  if (value <= 0 || sequence.length === 0) return String(value);
  let remaining = value;
  let result = "";
  while (remaining > 0) {
    result = sequence[(remaining - 1) % sequence.length]! + result;
    remaining = Math.floor((remaining - 1) / sequence.length);
  }
  return result;
}

function enclosed(value: number, start: number, last: number): string {
  return value >= 1 && value <= last
    ? String.fromCodePoint(start + value - 1)
    : String(value);
}

/** Render one value under one ST_NumberFormat token. Never returns null. */
export function formatNumberValue(
  value: number,
  token: string | undefined,
  locale?: string,
): string {
  const numeric = Number.isFinite(value) ? Math.floor(value) : Number(value);
  if (!isKnownNumberFormat(token)) return String(numeric);
  const formatters = lookupFormatters(locale);

  switch (token) {
    case "none":
      return "";
    case "decimal":
    case "decimalHalfWidth":
      return String(numeric);
    case "decimalZero":
      return String(numeric).padStart(2, "0");
    case "decimalFullWidth":
    case "decimalFullWidth2":
      return String(numeric).replace(
        /\d/g,
        (digit) => FULL_WIDTH_DIGITS[Number(digit)]!,
      );
    case "decimalEnclosedCircle":
      return enclosed(numeric, 0x2460, 20);
    case "decimalEnclosedCircleChinese":
      return enclosed(numeric, 0x3280, 10);
    case "decimalEnclosedFullstop":
      return enclosed(numeric, 0x2488, 20);
    case "decimalEnclosedParen":
      return enclosed(numeric, 0x2474, 20);
    case "hex":
      return numeric > 0 ? numeric.toString(16).toUpperCase() : String(numeric);
    case "lowerRoman":
      return toRoman(numeric).toLowerCase();
    case "upperRoman":
      return toRoman(numeric);
    case "lowerLetter":
      return toAlpha(numeric).toLowerCase();
    case "upperLetter":
      return toAlpha(numeric);
    case "ordinal":
      return formatters.ordinal?.(numeric) ?? enOrdinal(numeric);
    case "ordinalText":
      return formatters.ordinalText?.(numeric) ?? String(numeric);
    case "cardinalText":
      return formatters.cardinal?.(numeric) ?? String(numeric);
    case "chicago":
      return formatters.chicago?.(numeric) ?? String(numeric);
    case "ideographDigital":
      return chineseNumeral(numeric);
    case "ideographEnclosedCircle":
      return enclosed(numeric, 0x3280, 10);
    case "ideographTraditional":
      return numeric > 0 && numeric < 10
        ? IDEOGRAPH_TRADITIONAL[numeric]!
        : chineseNumeral(numeric);
    case "ideographLegal":
      return numeric > 0 && numeric < 10
        ? IDEOGRAPH_LEGAL[numeric]!
        : chineseNumeral(numeric);
    case "ideographZodiac":
    case "ideographZodiac2":
    case "ideographZodiac3":
      return fromSequence(ZODIAC, numeric);
    case "aiueo":
    case "aiueoFullWidth":
      return fromSequence(AIUEO, numeric);
    case "iroha":
    case "irohaFullWidth":
      return fromSequence(IROHA, numeric);
    case "chosung":
      return fromSequence(CHOSUNG, numeric);
    case "ganada":
      return fromSequence(GANADA, numeric);
    case "hebrew1":
    case "hebrew2":
      return fromSequence(HEBREW, numeric);
    case "russianLower":
      return fromSequence(RUSSIAN_LOWER, numeric);
    case "russianUpper":
      return fromSequence(RUSSIAN_LOWER, numeric).toUpperCase();
    case "koreanDigital":
      return formatPositionalDigits(numeric, KOREAN_SINO.digits, "영");
    case "koreanDigital2":
      return formatPositionalDigits(numeric, CJK_TRADITIONAL.digits, "零");
    case "koreanCounting":
      return formatCjkCounting(numeric, KOREAN_SINO);
    case "koreanLegal":
      return koreanLegal(numeric);
    case "chineseCounting":
    case "chineseCountingThousand":
      return formatCjkCounting(numeric, CJK_SIMPLIFIED);
    case "taiwaneseCounting":
    case "taiwaneseCountingThousand":
      return formatCjkCounting(numeric, CJK_TRADITIONAL);
    case "taiwaneseDigital":
      return formatPositionalDigits(numeric, CJK_TRADITIONAL.digits, "〇");
    case "japaneseCounting":
    case "japaneseDigitalTenThousand":
      return formatCjkCounting(numeric, CJK_JAPANESE);
    case "chineseLegalSimplified":
      return formatCjkCounting(numeric, CJK_LEGAL);
    case "thaiNumbers":
      return formatPositionalDigits(numeric, THAI_DIGITS, THAI_DIGITS[0]!);
    case "thaiLetters":
      return fromSequenceRepeat(THAI_LETTERS, numeric);
    case "thaiCounting":
      return thaiCounting(numeric);
    case "vietnameseCounting":
      return vietnameseCounting(numeric);
    case "bullet":
      return "";
    default:
      // Unknown spellings stay preserved on export via ooxmlNumbering; the
      // formatter falls back to decimal rather than inventing a label.
      return String(numeric);
  }
}

/** `\*` field switch for a format token (absent means decimal). */
export function numberFormatToFieldSwitch(
  token: NumberFormatToken | undefined,
): string | undefined {
  switch (token) {
    case "lowerRoman":
      return "roman";
    case "upperRoman":
      return "ROMAN";
    case "lowerLetter":
      return "alphabetic";
    case "upperLetter":
      return "ALPHABETIC";
    case "ordinal":
      return "Ordinal";
    default:
      return undefined;
  }
}

/** Parse a `\*` switch, preserving the case-sensitive roman/alphabetic forms. */
export function fieldSwitchToNumberFormat(
  switchValue: string | undefined,
): NumberFormatToken | undefined {
  if (!switchValue) return undefined;
  if (switchValue.toUpperCase() === "ARABIC") return "decimal";
  switch (switchValue) {
    case "roman":
      return "lowerRoman";
    case "ROMAN":
      return "upperRoman";
    case "alphabetic":
      return "lowerLetter";
    case "ALPHABETIC":
      return "upperLetter";
    case "Ordinal":
      return "ordinal";
    default:
      return undefined;
  }
}
