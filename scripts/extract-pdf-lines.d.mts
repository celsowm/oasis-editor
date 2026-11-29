export interface ExtractedLine {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ExtractedRule {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  width: number;
}

export interface ExtractedPage {
  width: number;
  height: number;
  lines: ExtractedLine[];
  rules: ExtractedRule[];
}

export function extractPdfPages(bytes: Uint8Array | Buffer): ExtractedPage[];
