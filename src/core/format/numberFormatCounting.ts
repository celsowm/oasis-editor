const IDEOGRAPH_DIGITS = Array.from("〇一二三四五六七八九");
const IDEOGRAPH_TRADITIONAL = Array.from("壱弐参肆伍陸漆捌玖");
const IDEOGRAPH_LEGAL = Array.from("壹貳參肆伍陸柒捌玖");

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

export function thaiCounting(value: number): string {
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

interface MyriadCountingConfig {
  digits: readonly string[];
  zero: string;
  units: readonly [string, string, string];
  myriads: readonly [string, string, string];
  omitOne: "never" | "leadingTen" | "units";
}

/**
 * Myriad-based counting (four-digit groups) shared by Japanese legal and
 * traditional legal numerals. Supports values below one trillion.
 */
function formatMyriadCounting(
  value: number,
  config: MyriadCountingConfig,
): string {
  if (!Number.isSafeInteger(value) || value < 0 || value >= 1_000_000_000_000) {
    return String(value);
  }
  if (value === 0) return config.zero;
  const groups = [
    Math.floor(value / 1_000_000_000) % 1000,
    Math.floor(value / 100_000_000) % 10,
    Math.floor(value / 10_000) % 10_000,
    value % 10_000,
  ];
  // Use 10^12? Values are below 10^12 so top group is < 1000 at 10^9? Keep
  // canonical four groups of 4 digits: 10^12 is excluded, so [10^8, 10^4, 1].
  const fourGroups = [
    Math.floor(value / 100_000_000) % 10_000,
    Math.floor(value / 10_000) % 10_000,
    value % 10_000,
  ];
  void groups;
  const myriadLabels = [config.myriads[2], config.myriads[1], ""];
  let out = "";
  let zeroPending = false;
  for (let gi = 0; gi < fourGroups.length; gi += 1) {
    const group = fourGroups[gi]!;
    if (group === 0) {
      if (out) zeroPending = true;
      continue;
    }
    const digits = [
      Math.floor(group / 1000),
      Math.floor(group / 100) % 10,
      Math.floor(group / 10) % 10,
      group % 10,
    ];
    for (let pos = 0; pos < 4; pos += 1) {
      const digit = digits[pos]!;
      if (digit === 0) {
        if (out) zeroPending = true;
        continue;
      }
      if (zeroPending && config.zero) {
        out += config.zero;
      }
      zeroPending = false;
      const unit =
        pos === 0
          ? config.units[2]
          : pos === 1
            ? config.units[1]
            : pos === 2
              ? config.units[0]
              : undefined;
      const omit =
        digit === 1 &&
        unit !== undefined &&
        (config.omitOne === "units" ||
          (config.omitOne === "leadingTen" && pos === 2 && out === ""));
      if (!omit) out += config.digits[digit]!;
      if (unit) out += unit;
    }
    zeroPending = false;
    out += myriadLabels[gi] ?? "";
  }
  return out;
}

const JAPANESE_LEGAL: MyriadCountingConfig = {
  digits: ["〇", "壱", "弐", "参", "四", "伍", "六", "七", "八", "九"],
  zero: "〇",
  units: ["拾", "百", "阡"],
  myriads: ["", "萬", "億"],
  omitOne: "never",
};
const TRADITIONAL_LEGAL: MyriadCountingConfig = {
  digits: ["零", "壹", "貳", "參", "肆", "伍", "陸", "柒", "捌", "玖"],
  zero: "零",
  units: ["拾", "佰", "仟"],
  myriads: ["", "萬", "億"],
  omitOne: "never",
};

const DEVANAGARI_DIGITS = Array.from("०१२३४५६७८९");
const HINDI_WORDS = [
  "शून्य",
  "एक",
  "दो",
  "तीन",
  "चार",
  "पाँच",
  "छह",
  "सात",
  "आठ",
  "नौ",
  "दस",
  "ग्यारह",
  "बारह",
  "तेरह",
  "चौदह",
  "पंद्रह",
  "सोलह",
  "सत्रह",
  "अठारह",
  "उन्नीस",
  "बीस",
  "इक्कीस",
  "बाईस",
  "तेईस",
  "चौबीस",
  "पच्चीस",
  "छब्बीस",
  "सत्ताईस",
  "अट्ठाईस",
  "उनतीस",
  "तीस",
  "इकतीस",
  "बत्तीस",
  "तैंतीस",
  "चौंतीस",
  "पैंतीस",
  "छत्तीस",
  "सैंतीस",
  "अड़तीस",
  "उनतालीस",
  "चालीस",
  "इकतालीस",
  "बयालीस",
  "तैंतालीस",
  "चवालीस",
  "पैंतालीस",
  "छियालीस",
  "सैंतालीस",
  "अड़तालीस",
  "उनचास",
  "पचास",
  "इक्यावन",
  "बावन",
  "तिरेपन",
  "चौवन",
  "पचपन",
  "छप्पन",
  "सत्तावन",
  "अट्ठावन",
  "उनसठ",
  "साठ",
  "इकसठ",
  "बासठ",
  "तिरेसठ",
  "चौंसठ",
  "पैंसठ",
  "छियासठ",
  "सड़सठ",
  "अड़सठ",
  "उनहत्तर",
  "सत्तर",
  "इकहत्तर",
  "बहत्तर",
  "तिहत्तर",
  "चौहत्तर",
  "पचहत्तर",
  "छिहत्तर",
  "सतहत्तर",
  "अठहत्तर",
  "उन्नासी",
  "अस्सी",
  "इक्यासी",
  "बयासी",
  "तिरासी",
  "चौरासी",
  "पचासी",
  "छियासी",
  "सत्तासी",
  "अट्ठासी",
  "नवासी",
  "नब्बे",
  "इक्यानवे",
  "बानवे",
  "तिरानवे",
  "चौरानवे",
  "पंचानवे",
  "छियानवे",
  "सत्तानवे",
  "अट्ठानवे",
  "निन्यानवे",
];

function hindiCounting(value: number): string {
  if (!Number.isSafeInteger(value) || value < 0 || value >= 1_000_000_000_000) {
    return String(value);
  }
  if (value < 100) return HINDI_WORDS[value]!;
  const parts: string[] = [];
  const scales: Array<[number, string]> = [
    [10_000_000, "करोड़"],
    [100_000, "लाख"],
    [1_000, "हज़ार"],
    [100, "सौ"],
  ];
  let remaining = value;
  for (const [amount, label] of scales) {
    const count = Math.floor(remaining / amount);
    if (count > 0) {
      parts.push(`${hindiCounting(count)} ${label}`);
      remaining %= amount;
    }
  }
  if (remaining > 0) parts.push(hindiCounting(remaining));
  return parts.join(" ");
}

export const countingFormats = {
  ideographDigital: chineseNumeral,
  ideographTraditional: (n: number): string =>
    n > 0 && n < 10 ? IDEOGRAPH_TRADITIONAL[n]! : chineseNumeral(n),
  ideographLegal: (n: number): string =>
    n > 0 && n < 10 ? IDEOGRAPH_LEGAL[n]! : chineseNumeral(n),
  koreanDigital: (n: number): string =>
    formatPositionalDigits(n, KOREAN_SINO.digits, "영"),
  koreanDigital2: (n: number): string =>
    formatPositionalDigits(n, CJK_TRADITIONAL.digits, "零"),
  koreanCounting: (n: number): string => formatCjkCounting(n, KOREAN_SINO),
  koreanLegal,
  chineseCounting: (n: number): string => formatCjkCounting(n, CJK_SIMPLIFIED),
  chineseCountingThousand: (n: number): string =>
    formatCjkCounting(n, CJK_SIMPLIFIED),
  taiwaneseCounting: (n: number): string =>
    formatCjkCounting(n, CJK_TRADITIONAL),
  taiwaneseCountingThousand: (n: number): string =>
    formatCjkCounting(n, CJK_TRADITIONAL),
  taiwaneseDigital: (n: number): string =>
    formatPositionalDigits(n, CJK_TRADITIONAL.digits, "〇"),
  japaneseCounting: (n: number): string => formatCjkCounting(n, CJK_JAPANESE),
  japaneseDigitalTenThousand: (n: number): string =>
    formatCjkCounting(n, CJK_JAPANESE),
  japaneseLegal: (n: number): string => formatMyriadCounting(n, JAPANESE_LEGAL),
  ideographLegalTraditional: (n: number): string =>
    formatMyriadCounting(n, TRADITIONAL_LEGAL),
  chineseLegalSimplified: (n: number): string =>
    formatCjkCounting(n, CJK_LEGAL),
  thaiNumbers: (n: number): string =>
    formatPositionalDigits(n, THAI_DIGITS, THAI_DIGITS[0]!),
  thaiLetters: (n: number): string => fromSequenceRepeat(THAI_LETTERS, n),
  thaiCounting,
  vietnameseCounting,
  hindiNumbers: (n: number): string =>
    formatPositionalDigits(n, DEVANAGARI_DIGITS, DEVANAGARI_DIGITS[0]!),
  hindiCounting,
};
