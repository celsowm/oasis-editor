/** Provisional deterministic palette shared by chart preview backends. */
const COLORS = [
  "#4472c4",
  "#ed7d31",
  "#70ad47",
  "#a5a5a5",
  "#ffc000",
  "#5b9bd5",
  "#8064a2",
];

export function chartPreviewColor(series: number, point?: number): string {
  const index = point ?? series;
  return COLORS[((index % COLORS.length) + COLORS.length) % COLORS.length]!;
}
