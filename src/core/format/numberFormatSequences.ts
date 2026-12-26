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
