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
const STEMS = Array.from("甲乙丙丁戊己庚辛壬癸");
const ARABIC_ALPHA = Array.from("أبتثجحخدذرزسشصضطظعغفقكلمنهوي");
const ARABIC_ABJAD = Array.from("أبجدهوزحطيكلمنسعفصقرشتثخذضظغ");
const HINDI_VOWELS = Array.from("अआइईउऊऋएऐओऔअंअः");
const HINDI_CONSONANTS = Array.from("कखगघङचछजझञटठडढणतथदधनपफबभमयरलवशषसह");

function nthOnly(sequence: readonly string[]): (n: number) => string {
  return (n) => {
    if (!Number.isSafeInteger(n) || n <= 0 || n > sequence.length) {
      return String(n);
    }
    return sequence[n - 1]!;
  };
}

function repeatedLetter(sequence: readonly string[]): (n: number) => string {
  return (n) => {
    if (!Number.isSafeInteger(n) || n <= 0) return String(n);
    const bounded = Math.min(n, sequence.length * 30);
    const repeat = Math.ceil(bounded / sequence.length);
    return sequence[(bounded - 1) % sequence.length]!.repeat(repeat);
  };
}

function sexagenary(n: number): string {
  if (!Number.isSafeInteger(n) || n < 1 || n > 60) return String(n);
  const index = n - 1;
  return `${STEMS[index % 10]!}${ZODIAC[index % 12]!}`;
}
function fromSequence(sequence: readonly string[], value: number): string {
  if (value <= 0 || sequence.length === 0) return String(value);
  const index = (value - 1) % sequence.length;
  const cycle = Math.floor((value - 1) / sequence.length);
  return `${cycle > 0 ? cycle + 1 : ""}${sequence[index]!}`;
}

function sequence(glyphs: readonly string[]): (n: number) => string {
  return (n) => fromSequence(glyphs, n);
}

export const sequenceFormats = {
  ideographZodiac: sequence(ZODIAC),
  ideographZodiac2: sequence(ZODIAC),
  ideographZodiac3: sequence(ZODIAC),
  ideographZodiacTraditional: sexagenary,
  numberInDash: (n: number): string => `- ${n} -`,
  arabicAlpha: repeatedLetter(ARABIC_ALPHA),
  arabicAbjad: repeatedLetter(ARABIC_ABJAD),
  hindiVowels: nthOnly(HINDI_VOWELS),
  hindiConsonants: nthOnly(HINDI_CONSONANTS),
  aiueo: sequence(AIUEO),
  aiueoFullWidth: sequence(AIUEO),
  iroha: sequence(IROHA),
  irohaFullWidth: sequence(IROHA),
  chosung: sequence(CHOSUNG),
  ganada: sequence(GANADA),
  hebrew1: sequence(HEBREW),
  hebrew2: sequence(HEBREW),
  russianLower: sequence(RUSSIAN_LOWER),
  russianUpper: (n: number): string =>
    fromSequence(RUSSIAN_LOWER, n).toUpperCase(),
};
