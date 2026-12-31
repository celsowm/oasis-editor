import { describe, expect, it } from "vitest";
import {
  fieldSwitchToNumberFormat,
  formatNumberValue,
  numberFormatToFieldSwitch,
  registerNumberFormatLocale,
} from "@/core/format/numberFormat.js";
import {
  NUMBER_FORMAT_TOKENS,
  classifyNumberFormat,
  isDeterministicNumberFormat,
  isKnownNumberFormat,
} from "@/ooxml/word/numberFormat.js";

const DETERMINISTIC: ReadonlyArray<[string, number, string]> = [
  ["decimal", 1, "1"],
  ["decimal", 27, "27"],
  ["decimalZero", 1, "01"],
  ["decimalZero", 27, "27"],
  ["decimalFullWidth", 12, "１２"],
  ["decimalFullWidth2", 12, "１２"],
  ["decimalHalfWidth", 12, "12"],
  ["decimalEnclosedCircle", 1, "①"],
  ["decimalEnclosedCircle", 20, "⑳"],
  ["decimalEnclosedCircleChinese", 1, "㊀"],
  ["decimalEnclosedFullstop", 1, "⒈"],
  ["decimalEnclosedParen", 1, "⑴"],
  ["lowerLetter", 1, "a"],
  ["lowerLetter", 27, "aa"],
  ["upperLetter", 28, "AB"],
  ["lowerRoman", 4, "iv"],
  ["lowerRoman", 1999, "mcmxcix"],
  ["upperRoman", 4, "IV"],
  ["hex", 10, "A"],
  ["hex", 255, "FF"],
  ["ideographDigital", 1, "一"],
  ["ideographDigital", 10, "十"],
  ["ideographDigital", 21, "二十一"],
  ["ideographZodiac", 1, "子"],
  ["ideographZodiac", 13, "2子"],
  ["aiueo", 1, "イ"],
  ["iroha", 1, "い"],
  ["chosung", 2, "ㄴ"],
  ["ganada", 2, "나"],
  ["hebrew1", 1, "א"],
  ["russianLower", 1, "а"],
  ["russianUpper", 1, "А"],
  ["koreanDigital", 1, "일"],
  ["koreanDigital", 10, "일영"],
  ["none", 5, ""],
  ["bullet", 5, ""],
  ["chineseCounting", 5, "五"],
  ["unlistedToken", 5, "5"],
];

describe("formatNumberValue — deterministic formats", () => {
  it("handles non-finite inputs without recursive or unbounded counting", () => {
    expect(formatNumberValue(NaN, "cardinalText", "fr-FR")).toBe("NaN");
    expect(formatNumberValue(Infinity, "upperLetter")).toBe("Infinity");
    expect(formatNumberValue(Infinity, "none")).toBe("");
  });

  it.each(DETERMINISTIC)("%s of %i is %s", (format, value, expected) => {
    expect(formatNumberValue(value, format, "pt-BR")).toBe(expected);
  });

  it("keeps decimals outside the bounded roman range", () => {
    expect(formatNumberValue(4000, "upperRoman", "en-US")).toBe("4000");
  });

  it("pads the same way for either locale", () => {
    expect(formatNumberValue(7, "decimalZero", "en-US")).toBe("07");
    expect(formatNumberValue(7, "decimalZero", "pt-BR")).toBe("07");
  });
});

describe("formatNumberValue — locale registry", () => {
  const CASES: ReadonlyArray<[string, number, string, string]> = [
    ["ordinal", 1, "en-US", "1st"],
    ["ordinal", 2, "en-US", "2nd"],
    ["ordinal", 3, "en-US", "3rd"],
    ["ordinal", 11, "en-US", "11th"],
    ["ordinal", 21, "en-US", "21st"],
    ["ordinal", 1, "pt-BR", "1º"],
    ["ordinalText", 1, "en-US", "first"],
    ["ordinalText", 20, "en-US", "twentieth"],
    ["ordinalText", 21, "en-US", "21"],
    ["ordinalText", 1, "pt-BR", "primeiro"],
    ["ordinalText", 20, "pt-BR", "vigésimo"],
    ["cardinalText", 1, "en-US", "one"],
    ["cardinalText", 21, "en-US", "twenty one"],
    ["cardinalText", 100, "en-US", "one hundred"],
    ["cardinalText", 999, "en-US", "nine hundred ninety nine"],
    ["cardinalText", 1000, "en-US", "1000"],
    ["cardinalText", 1, "pt-BR", "um"],
    ["cardinalText", 21, "pt-BR", "vinte e um"],
    ["cardinalText", 100, "pt-BR", "cem"],
    ["cardinalText", 101, "pt-BR", "cento e um"],
    ["cardinalText", 200, "pt-BR", "duzentos"],
    ["cardinalText", 999, "pt-BR", "novecentos e noventa e nove"],
    ["cardinalText", 21, "es-ES", "veintiuno"],
    ["cardinalText", 31, "es-ES", "treinta y uno"],
    ["cardinalText", 100, "es-ES", "cien"],
    ["cardinalText", 101, "es-ES", "ciento uno"],
    ["ordinal", 1, "es-ES", "1º"],
    ["ordinalText", 1, "es-ES", "primero"],
    ["cardinalText", 21, "fr-FR", "vingt et un"],
    ["cardinalText", 71, "fr-FR", "soixante et onze"],
    ["cardinalText", 80, "fr-FR", "quatre-vingts"],
    ["cardinalText", 81, "fr-FR", "quatre-vingt-un"],
    ["cardinalText", 91, "fr-FR", "quatre-vingt-onze"],
    ["ordinal", 1, "fr-FR", "1er"],
    ["ordinal", 2, "fr-FR", "2e"],
    ["ordinalText", 1, "fr-FR", "premier"],
    ["chicago", 1, "en-US", "one"],
    ["chicago", 11, "en-US", "11"],
    ["chicago", 1, "pt-BR", "um"],
  ];
  it.each(CASES)("%s of %i in %s is %s", (format, value, locale, expected) => {
    expect(formatNumberValue(value, format, locale)).toBe(expected);
  });

  it("accepts new locales through the registry without changing the engine", () => {
    registerNumberFormatLocale("zz-TEST", { ordinal: value => `${value}ºz` });
    expect(formatNumberValue(2, "ordinal", "zz-TEST")).toBe("2ºz");
    expect(formatNumberValue(2, "ordinal", "en-US")).toBe("2nd");
  });

  it("falls back deterministically when a locale has no formatter", () => {
    expect(formatNumberValue(2, "ordinalText", "nl-NL")).toBe("2");
  });
});

describe("ST_NumberFormat catalogue", () => {
  it("knows every token it publishes", () => {
    expect(new Set(NUMBER_FORMAT_TOKENS).size).toBe(NUMBER_FORMAT_TOKENS.length);
    for (const token of NUMBER_FORMAT_TOKENS) {
      expect(classifyNumberFormat(token)).not.toBe("unknown");
    }
  });

  it("classifies counting systems as deterministic", () => {
    expect(classifyNumberFormat("decimalZero")).toBe("decimal");
    expect(classifyNumberFormat("ideographDigital")).toBe("ideographic");
    expect(classifyNumberFormat("chineseCounting")).toBe("countingSystem");
    expect(isDeterministicNumberFormat("chineseCounting")).toBe(true);
    expect(isDeterministicNumberFormat("thaiCounting")).toBe(true);
    expect(isDeterministicNumberFormat("decimalEnclosedCircle")).toBe(true);
    expect(classifyNumberFormat("bogus")).toBe("unknown");
  });
});

describe("formatNumberValue — counting systems", () => {
  const CASES: ReadonlyArray<[string, number, string]> = [
    ["chineseCounting", 1, "一"],
    ["chineseCounting", 10, "十"],
    ["chineseCounting", 11, "十一"],
    ["chineseCounting", 21, "二十一"],
    ["chineseCounting", 100, "一百"],
    ["chineseCounting", 101, "一百零一"],
    ["chineseCounting", 1000, "一千"],
    ["chineseCounting", 10000, "一万"],
    ["chineseCounting", 100000, "十万"],
    ["chineseCountingThousand", 101, "一百零一"],
    ["taiwaneseCounting", 10000, "一萬"],
    ["taiwaneseCountingThousand", 100, "一百"],
    ["taiwaneseDigital", 1, "一"],
    ["taiwaneseDigital", 10, "一〇"],
    ["taiwaneseDigital", 100, "一〇〇"],
    ["japaneseCounting", 1, "一"],
    ["japaneseCounting", 100, "百"],
    ["japaneseCounting", 10000, "一万"],
    ["japaneseDigitalTenThousand", 100, "百"],
    ["chineseLegalSimplified", 1, "壹"],
    ["chineseLegalSimplified", 10, "拾"],
    ["chineseLegalSimplified", 100, "壹佰"],
    ["koreanCounting", 1, "일"],
    ["koreanCounting", 10, "십"],
    ["koreanCounting", 21, "이십일"],
    ["koreanCounting", 100, "백"],
    ["koreanCounting", 10000, "만"],
    ["koreanLegal", 1, "하나"],
    ["koreanLegal", 2, "둘"],
    ["koreanLegal", 3, "셋"],
    ["koreanLegal", 10, "열"],
    ["koreanLegal", 21, "스물하나"],
    ["koreanLegal", 100, "백"],
    ["koreanDigital2", 1, "一"],
    ["koreanDigital2", 10, "一零"],
    ["koreanDigital2", 100, "一零零"],
    ["thaiNumbers", 1, "๑"],
    ["thaiNumbers", 123, "๑๒๓"],
    ["thaiLetters", 1, "ก"],
    ["thaiLetters", 2, "ข"],
    ["thaiLetters", 3, "ค"],
    ["thaiLetters", 43, "กก"],
    ["thaiCounting", 1, "หนึ่ง"],
    ["thaiCounting", 2, "สอง"],
    ["thaiCounting", 3, "สาม"],
    ["thaiCounting", 11, "สิบเอ็ด"],
    ["thaiCounting", 21, "ยี่สิบเอ็ด"],
    ["thaiCounting", 101, "หนึ่งร้อยเอ็ด"],
    ["thaiCounting", 1000000, "หนึ่งล้าน"],
    ["vietnameseCounting", 1, "một"],
    ["vietnameseCounting", 2, "hai"],
    ["vietnameseCounting", 3, "ba"],
    ["vietnameseCounting", 15, "mười lăm"],
    ["vietnameseCounting", 21, "hai mươi mốt"],
    ["vietnameseCounting", 24, "hai mươi tư"],
    ["vietnameseCounting", 101, "một trăm lẻ một"],
    ["vietnameseCounting", 1000, "một nghìn"],
  ];
  it.each(CASES)("%s of %i is %s", (format, value, expected) => {
    expect(formatNumberValue(value, format, "en-US")).toBe(expected);
  });

  it("renders the same counting label regardless of document locale", () => {
    expect(formatNumberValue(21, "chineseCounting", "pt-BR")).toBe(
      formatNumberValue(21, "chineseCounting", "ja-JP"),
    );
    expect(formatNumberValue(21, "vietnameseCounting", "en-US")).toBe(
      "hai mươi mốt",
    );
  });

  it("falls back to decimal outside the implemented grammar range", () => {
    expect(formatNumberValue(100_000_000, "chineseCounting")).toBe("100000000");
    expect(formatNumberValue(1_000_000_000, "vietnameseCounting")).toBe(
      "1000000000",
    );
  });
});

describe("field switch mapping", () => {
  it("round-trips case-sensitive forms and treats ARABIC as decimal", () => {
    for (const token of [
      "lowerRoman",
      "upperRoman",
      "lowerLetter",
      "upperLetter",
      "ordinal",
    ] as const) {
      expect(fieldSwitchToNumberFormat(numberFormatToFieldSwitch(token))).toBe(token);
    }
    expect(fieldSwitchToNumberFormat("ARABIC")).toBe("decimal");
    expect(numberFormatToFieldSwitch("decimal")).toBeUndefined();
    expect(fieldSwitchToNumberFormat("unknown")).toBeUndefined();
  });
});

describe("ST_NumberFormat complete schema vocabulary", () => {
  const NEW_CASES: ReadonlyArray<[string, number, string]> = [
    ["japaneseLegal", 10, "壱拾"],
    ["japaneseLegal", 1000, "壱阡"],
    ["ideographLegalTraditional", 1, "壹"],
    ["ideographLegalTraditional", 20, "貳拾"],
    ["ideographZodiacTraditional", 1, "甲子"],
    ["ideographZodiacTraditional", 11, "甲戌"],
    ["ideographZodiacTraditional", 60, "癸亥"],
    ["numberInDash", 3, "- 3 -"],
    ["arabicAlpha", 1, "أ"],
    ["arabicAlpha", 29, "أأ"],
    ["arabicAbjad", 1, "أ"],
    ["arabicAbjad", 2, "ب"],
    ["hindiVowels", 1, "अ"],
    ["hindiVowels", 3, "इ"],
    ["hindiConsonants", 1, "क"],
    ["hindiConsonants", 2, "ख"],
    ["hindiNumbers", 123, "१२३"],
    ["hindiCounting", 1, "एक"],
    ["hindiCounting", 21, "इक्कीस"],
    ["hindiCounting", 100, "एक सौ"],
    ["hindiCounting", 1000, "एक हज़ार"],
    ["hindiCounting", 100000, "एक लाख"],
    ["bahtText", 2, "สองบาทถ้วน"],
    ["dollarText", 2, "Two Dollars"],
    ["custom", 7, "7"],
  ];

  it("recognises every pinned schema token without unknown fallback", () => {
    for (const token of [
      "japaneseLegal",
      "ideographZodiacTraditional",
      "ideographLegalTraditional",
      "numberInDash",
      "arabicAlpha",
      "arabicAbjad",
      "hindiVowels",
      "hindiConsonants",
      "hindiNumbers",
      "hindiCounting",
      "bahtText",
      "dollarText",
      "custom",
    ]) {
      expect(isKnownNumberFormat(token)).toBe(true);
      expect(classifyNumberFormat(token)).not.toBe("unknown");
    }
  });

  it.each(NEW_CASES)("%s of %i renders %s", (format, value, expected) => {
    expect(formatNumberValue(value, format, "en-US")).toBe(expected);
  });

  it("keeps the full schema vocabulary unique and complete", () => {
    expect(new Set(NUMBER_FORMAT_TOKENS).size).toBe(66);
  });
});
