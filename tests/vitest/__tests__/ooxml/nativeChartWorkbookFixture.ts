import JSZip from "jszip";
import type {
  EditorDocxSourcePackage,
  EditorOpaqueRunData,
} from "@/core/model.js";
import { inspectDocxOpaqueObjects } from "@/ooxml/word/opaqueObjects.js";
import { encodeBase64Bytes } from "@/ooxml/word/nativeChartWorkbook.js";

export const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
export const WP =
  "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing";
export const A = "http://schemas.openxmlformats.org/drawingml/2006/main";
export const C = "http://schemas.openxmlformats.org/drawingml/2006/chart";
export const R =
  "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
export const CHART_CONTENT_TYPE =
  "application/vnd.openxmlformats-officedocument.drawingml.chart+xml";
export const XLSX_CONTENT_TYPE =
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

export const MAIN_PATH = "word/document.xml";
export const CHART_PATH = "word/charts/chart1.xml";
export const WORKBOOK_PATH = "word/embeddings/data.xlsx";

export interface WorkbookFixtureOptions {
  sheetName?: string;
  categories?: string[];
  values?: number[];
  seriesName?: string;
  formulaCell?: string;
  extraSheetXml?: string;
  sheetPath?: string;
}

function xmlEscape(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export async function buildWorkbookBase64(
  options: WorkbookFixtureOptions = {},
): Promise<string> {
  const sheetName = options.sheetName ?? "Sheet1";
  const categories = options.categories ?? ["Q1", "Q2", "Q3", "Q4"];
  const values = options.values ?? [10, 20, 30, 40];
  const seriesName = options.seriesName ?? "Sales";
  const sheetPath = options.sheetPath ?? "worksheets/sheet1.xml";
  const zip = new JSZip();
  zip.file(
    "[Content_Types].xml",
    `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/></Types>`,
  );
  zip.file(
    "_rels/.rels",
    `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rIdOffice" Type="${R}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
  );
  zip.file(
    "xl/workbook.xml",
    `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${R}"><sheets><sheet name="${xmlEscape(sheetName)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
  );
  zip.file(
    "xl/_rels/workbook.xml.rels",
    `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${R}/worksheet" Target="${sheetPath}"/></Relationships>`,
  );
  const rows = [
    `<row r="1"><c r="A1" t="inlineStr"><is><t>Category</t></is></c><c r="B1" t="inlineStr"><is><t>${xmlEscape(seriesName)}</t></is></c></row>`,
  ];
  for (
    let index = 0;
    index < Math.max(categories.length, values.length);
    index += 1
  ) {
    const row = index + 2;
    const category = categories[index] ?? "";
    const value = values[index];
    const valueCell =
      options.formulaCell === `B${row}`
        ? `<c r="B${row}"><f>${xmlEscape(String(value ?? 0))}+1</f><v>${value ?? 0}</v></c>`
        : value === undefined
          ? ""
          : `<c r="B${row}"><v>${value}</v></c>`;
    rows.push(
      `<row r="${row}"><c r="A${row}" t="inlineStr"><is><t>${xmlEscape(category)}</t></is></c>${valueCell}</row>`,
    );
  }
  const sheetXml = `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"/></sheetViews><sheetData>${rows.join("")}</sheetData>${options.extraSheetXml ?? '<pageMargins left="0.7" right="0.7" top="0.75" bottom="0.75" header="0.3" footer="0.3"/>'}</worksheet>`;
  zip.file(
    sheetPath.startsWith("/") ? sheetPath.slice(1) : `xl/${sheetPath}`,
    sheetXml,
  );
  zip.file(
    "xl/styles.xml",
    `<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><customStyles/></styleSheet>`,
  );
  zip.file("docProps/custom.xml", "unrelated-xlsx-part");
  const bytes = await zip.generateAsync({
    type: "uint8array",
    compression: "DEFLATE",
    compressionOptions: { level: 6 },
  });
  return encodeBase64Bytes(bytes);
}

export interface ChartFixtureOptions {
  source?: "ref" | "literal";
  scatter?: boolean;
  valuesFormula?: string;
  categoriesFormula?: string;
  nameFormula?: string;
  categoriesKind?: "str" | "num";
  values?: number[];
  categories?: string[];
  seriesName?: string;
  reverseSeriesOrder?: boolean;
  secondSeries?: boolean;
  externalData?: boolean;
  unsupportedFormula?: boolean;
  noCategories?: boolean;
  noName?: boolean;
  sheetName?: string;
}

export function buildChartXml(options: ChartFixtureOptions = {}): string {
  const sheet = options.sheetName ?? "Sheet1";
  const values = options.values ?? [10, 20, 30, 40];
  const categories = options.categories ?? ["Q1", "Q2", "Q3", "Q4"];
  const valuesFormula =
    options.valuesFormula ?? `${sheet}!$B$2:$B$${values.length + 1}`;
  const categoriesFormula =
    options.categoriesFormula ?? `${sheet}!$A$2:$A$${categories.length + 1}`;
  const nameFormula = options.nameFormula ?? `${sheet}!$B$1`;
  const literal = options.source === "literal";
  const scatter = Boolean(options.scatter);
  const seriesName = options.seriesName ?? "Sales";
  const valueFormula = options.unsupportedFormula
    ? `SUM(${valuesFormula})`
    : valuesFormula;
  const buildSeries = (
    index: number,
    order: number,
    seriesValues: number[],
    name: string,
  ): string => {
    const valuesXml = literal
      ? `<c:numLit><c:ptCount val="${seriesValues.length}"/>${seriesValues.map((value, point) => `<c:pt idx="${point}"><c:v>${value}</c:v></c:pt>`).join("")}</c:numLit>`
      : `<c:numRef><c:f>${valueFormula}</c:f><c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${seriesValues.length}"/>${seriesValues.map((value, point) => `<c:pt idx="${point}"><c:v>${value}</c:v></c:pt>`).join("")}</c:numCache></c:numRef>`;
    const catXml = scatter
      ? `<c:xVal>${literal ? `<c:numLit><c:ptCount val="${seriesValues.length}"/>${seriesValues.map((_, point) => `<c:pt idx="${point}"><c:v>${point + 1}</c:v></c:pt>`).join("")}</c:numLit>` : `<c:numRef><c:f>${sheet}!$C$2:$C$${seriesValues.length + 1}</c:f><c:numCache><c:ptCount val="${seriesValues.length}"/>${seriesValues.map((_, point) => `<c:pt idx="${point}"><c:v>${point + 1}</c:v></c:pt>`).join("")}</c:numCache></c:numRef>`}</c:xVal>`
      : options.noCategories
        ? ""
        : options.categoriesKind === "num"
          ? `<c:cat><c:numRef><c:f>${categoriesFormula}</c:f><c:numCache><c:ptCount val="${categories.length}"/>${categories.map((_, point) => `<c:pt idx="${point}"><c:v>${point + 1}</c:v></c:pt>`).join("")}</c:numCache></c:numRef></c:cat>`
          : `<c:cat>${literal ? `<c:strLit><c:ptCount val="${categories.length}"/>${categories.map((value, point) => `<c:pt idx="${point}"><c:v>${value}</c:v></c:pt>`).join("")}</c:strLit>` : `<c:strRef><c:f>${options.unsupportedFormula ? `SUM(${categoriesFormula})` : categoriesFormula}</c:f><c:strCache><c:ptCount val="${categories.length}"/>${categories.map((value, point) => `<c:pt idx="${point}"><c:v>${value}</c:v></c:pt>`).join("")}</c:strCache></c:strRef>`}</c:cat>`;
    const txXml = options.noName
      ? ""
      : `<c:tx>${literal ? `<c:v>${name}</c:v>` : `<c:strRef><c:f>${nameFormula}</c:f><c:strCache><c:ptCount val="1"/><c:pt idx="0"><c:v>${name}</c:v></c:pt></c:strCache></c:strRef>`}</c:tx>`;
    const yField = scatter ? "yVal" : "val";
    const series = `<c:ser><c:idx val="${index}"/><c:order val="${order}"/>${txXml}${catXml}<c:${yField}>${valuesXml}</c:${yField}></c:ser>`;
    return series;
  };
  const secondValues = [5, 6, 7, 8];
  const seriesParts = [
    buildSeries(0, 0, values, seriesName),
    ...(options.secondSeries
      ? [buildSeries(1, 1, secondValues, "Second")]
      : []),
  ];
  if (options.reverseSeriesOrder) seriesParts.reverse();
  const chartType = scatter ? "scatterChart" : "barChart";
  const groupExtras =
    chartType === "barChart"
      ? '<c:barDir val="col"/><c:grouping val="clustered"/>'
      : '<c:scatterStyle val="lineMarker"/>';
  const axes =
    chartType === "barChart"
      ? '<c:axId val="50000001"/><c:axId val="50000002"/>'
      : '<c:axId val="50000001"/><c:axId val="50000002"/>';
  const external =
    options.externalData === false ? "" : '<c:externalData r:id="rId2"/>';
  return `<c:chartSpace xmlns:c="${C}" xmlns:r="${R}"><c:chart><c:plotArea><c:${chartType}>${groupExtras}${axes}${seriesParts.join("")}</c:${chartType}></c:plotArea></c:chart>${external}</c:chartSpace>`;
}

export interface SourceFixture {
  source: EditorDocxSourcePackage;
  run: EditorOpaqueRunData;
  chartXml: string;
  workbookBase64: string;
}

export async function buildSourceFixture(
  options: ChartFixtureOptions & WorkbookFixtureOptions = {},
): Promise<SourceFixture> {
  const workbookBase64 = await buildWorkbookBase64(options);
  const chartXml = buildChartXml(options);
  const mainXml = `<w:document xmlns:w="${W}" xmlns:wp="${WP}" xmlns:a="${A}" xmlns:c="${C}" xmlns:r="${R}"><w:body><w:p><w:r><w:drawing><wp:inline><wp:extent cx="3810000" cy="2857500"/><wp:docPr id="1" name="Chart"/><a:graphic><a:graphicData uri="${C}"><c:chart r:id="rId1"/></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p></w:body></w:document>`;
  const main: EditorDocxSourcePackage["parts"][string] = {
    path: MAIN_PATH,
    kind: "xml",
    encoding: "utf8",
    data: mainXml,
    originalHash: "main",
    relationships: [
      {
        id: "rId1",
        type: R + "/chart",
        target: "charts/chart1.xml",
        resolvedTarget: CHART_PATH,
      },
    ],
  };
  const chart: EditorDocxSourcePackage["parts"][string] = {
    path: CHART_PATH,
    kind: "xml",
    encoding: "utf8",
    data: chartXml,
    originalHash: "chart",
    contentType: CHART_CONTENT_TYPE,
    relationships:
      options.externalData === false
        ? []
        : [
            {
              id: "rId2",
              type: R + "/package",
              target: "../embeddings/data.xlsx",
              resolvedTarget: WORKBOOK_PATH,
            },
          ],
  };
  const workbook: EditorDocxSourcePackage["parts"][string] = {
    path: WORKBOOK_PATH,
    kind: "binary",
    encoding: "base64",
    data: workbookBase64,
    originalHash: "workbook",
    contentType: XLSX_CONTENT_TYPE,
  };
  const source: EditorDocxSourcePackage = {
    format: "docx",
    mainDocumentPart: MAIN_PATH,
    contentTypes: { defaults: {}, overrides: {} },
    rootRelationships: [],
    parts: {
      [MAIN_PATH]: main,
      [CHART_PATH]: chart,
      [WORKBOOK_PATH]: workbook,
    },
  };
  source.opaqueObjects = inspectDocxOpaqueObjects(source).objects;
  const original = source.opaqueObjects[0]!;
  const run: EditorOpaqueRunData = {
    objectKind: original.kind,
    signature: original.signature,
    fragmentXml: original.fragmentXml,
    relationshipIds: original.relationshipIds,
    placement: "inline",
    width: 400,
    height: 300,
  };
  return { source, run, chartXml, workbookBase64 };
}

export async function buildDocxFixture(
  options: ChartFixtureOptions & WorkbookFixtureOptions = {},
): Promise<{
  buffer: ArrayBuffer;
  chartXml: string;
  workbookBase64: string;
}> {
  const { source, chartXml, workbookBase64 } =
    await buildSourceFixture(options);
  const zip = new JSZip();
  const P = "http://schemas.openxmlformats.org/package/2006/relationships";
  const CT = "http://schemas.openxmlformats.org/package/2006/content-types";
  const rel = (id: string, type: string, target: string): string =>
    `<Relationship Id="${id}" Type="${R}/${type}" Target="${target}"/>`;
  const rels = (body: string): string =>
    `<Relationships xmlns="${P}">${body}</Relationships>`;
  zip.file(
    "[Content_Types].xml",
    `<Types xmlns="${CT}"><Default Extension="xml" ContentType="application/xml"/><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xlsx" ContentType="${XLSX_CONTENT_TYPE}"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/${CHART_PATH}" ContentType="${CHART_CONTENT_TYPE}"/><Override PartName="/${WORKBOOK_PATH}" ContentType="${XLSX_CONTENT_TYPE}"/></Types>`,
  );
  zip.file(
    "_rels/.rels",
    rels(rel("rIdOffice", "officeDocument", "word/document.xml")),
  );
  for (const part of Object.values(source.parts)) {
    zip.file(part.path, part.data, { base64: part.encoding === "base64" });
  }
  zip.file(
    "word/_rels/document.xml.rels",
    rels(rel("rId1", "chart", "charts/chart1.xml")),
  );
  if (options.externalData !== false) {
    zip.file(
      "word/charts/_rels/chart1.xml.rels",
      rels(rel("rId2", "package", "../embeddings/data.xlsx")),
    );
  }
  return {
    buffer: await zip.generateAsync({ type: "arraybuffer" }),
    chartXml,
    workbookBase64,
  };
}
