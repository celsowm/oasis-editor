import { readFileSync, writeFileSync } from "node:fs";
import { it } from "vitest";
import { importDocxToEditorDocument } from "@/import/docx/importDocxToEditorDocument.js";
import { projectDocumentLayout } from "@/layoutProjection/index.js";

function blockData(b: any): string {
  if (b.blockType === "table") {
    const table = b.sourceBlock;
    const seg = b.tableSegment;
    const start = seg?.startRowIndex ?? 0;
    const end = seg?.endRowIndex ?? table.rows.length;
    const rowText = (r: any) => r.cells.map((c: any)=>c.blocks.map((x: any)=>x.type === "table" ? "[nested]" : x.runs?.map((run: any)=>run.text ?? "").join("") ?? "").join(" ")).join(" | ").replace(/\s+/g," ").trim();
    const first = rowText(table.rows[start]);
    const last = rowText(table.rows[end-1]);
    return `TABLE rows ${start}..${end} (${end-start}/${table.rows.length}) h=${b.estimatedHeight.toFixed(1)} first=${JSON.stringify(first.slice(0,100))} last=${JSON.stringify(last.slice(0,100))}`;
  }
  const text = (b.layout?.text ?? b.sourceBlock?.runs?.map((r: any)=>r.text ?? "").join("") ?? "").replace(/\s+/g," ").trim();
  return `${b.blockType} h=${b.estimatedHeight.toFixed(1)} text=${JSON.stringify(text.slice(0,160))}`;
}

it.skipIf(!process.env.OASIS_DIAGNOSTIC_DOCX)("inspects large doc", async () => {
  const path = process.env.OASIS_DIAGNOSTIC_DOCX!;
  const buf = readFileSync(path);
  const doc = await importDocxToEditorDocument(buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength) as ArrayBuffer);
  const layout = projectDocumentLayout(doc);
  const lines = ["pages " + layout.pages.length];
  for (const [i,p] of layout.pages.entries()) {
    lines.push(`=== PAGE ${i+1} blocks=${p.blocks.length} bodyTop=${p.bodyTop} bodyBottom=${p.bodyBottom} maxHeight=${p.maxHeight} pageHeight=${p.height}`);
    for (const b of p.blocks) lines.push("  " + blockData(b));
  }
  if (process.env.OASIS_DIAGNOSTIC_OUTPUT) writeFileSync(process.env.OASIS_DIAGNOSTIC_OUTPUT, lines.join("\n"));
}, 120000);
