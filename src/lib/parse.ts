import Papa from "papaparse";
import { BIG_ID_COLUMNS, EXPECTED_COLUMNS } from "./columns";
import { contactNameFromRaw, emailFromRaw, emailHeaderScore } from "./email";
import {
  buildAddress,
  dayKey,
  expandScientific,
  normalizePhone,
  parseBool,
  parseNum,
} from "./format";
import type { ImportOptions, ImportSummary, Lead } from "./types";

export interface ParsedTable {
  fileName: string;
  headers: string[];
  rows: Record<string, string>[];
  matchedHeaders: string[];
  missingHeaders: string[];
  extraHeaders: string[];
}

type Row = Record<string, string>;

/**
 * Header key used for matching: case-, space-, underscore- and punctuation-insensitive,
 * so `phoneUnformatted`, `Phone Unformatted`, `phone_unformatted` and `Phone.Number`
 * all resolve to the same column.
 */
const norm = (h: string) =>
  h
    .replace(/^\uFEFF/, "")
    .replace(/[\s_\-./\\]+/g, "")
    .toLowerCase();

/** Column names seen in lead exports for phone data, in any casing/format. */
const PHONE_ALIASES = new Set([
  "phone",
  "phones",
  "phonenumber",
  "phonenumbers",
  "phoneunformatted",
  "phonenumberunformatted",
  "telephone",
  "telephonenumber",
  "tel",
  "telno",
  "mobile",
  "mobilephone",
  "mobilenumber",
  "cell",
  "cellphone",
  "cellnumber",
  "contactphone",
  "contactnumber",
  "businessphone",
  "businessnumber",
  "primaryphone",
  "secondaryphone",
  "formattedphone",
  "internationalphone",
  "nationalphone",
  "whatsapp",
  "whatsappnumber",
  "directphone",
  "officephone",
  "mainphone",
  "mainnumber",
  "landline",
]);

const PHONE_HEADER = /(phone|telephone|mobile|whatsapp|landline|cellnumber|contactnumber|^tel$|^telno$)/;

const KNOWN_HEADERS = new Set<string>([...EXPECTED_COLUMNS.map(norm), ...PHONE_ALIASES]);

type PhoneRole = "raw" | "display" | "other";

interface PhoneColumn {
  header: string;
  role: PhoneRole;
}

/**
 * Build the row objects. When a file repeats a header name, the first non-empty
 * cell wins instead of the last one silently overwriting the phone column.
 */
function objectRows(headers: string[], rows: string[][]): Row[] {
  const groups = new Map<string, number[]>();
  headers.forEach((header, index) => {
    if (!header.trim()) return;
    const key = norm(header);
    groups.set(key, [...(groups.get(key) ?? []), index]);
  });

  const columns: { header: string; indexes: number[] }[] = [];
  const used = new Set<string>();
  headers.forEach((header) => {
    if (!header.trim()) return;
    const key = norm(header);
    if (used.has(key)) return;
    used.add(key);
    columns.push({ header, indexes: groups.get(key) ?? [] });
  });

  return rows
    .filter((cells) => cells.some((cell) => (cell ?? "").trim() !== ""))
    .map((cells) => {
      const row: Row = {};
      for (const column of columns) {
        const value = column.indexes.map((index) => cells[index] ?? "").find((cell) => String(cell).trim() !== "");
        row[column.header] = value === undefined ? "" : String(value);
      }
      return row;
    });
}

/** Decode the file, honouring UTF-16LE BOMs written by “Unicode Text” exports. */
async function readTextFile(file: File): Promise<string> {
  const buffer = await file.arrayBuffer();
  const bytes = new Uint8Array(buffer);
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  return new TextDecoder("utf-8").decode(bytes);
}

function countDelimiter(line: string, delimiter: string): number {
  let count = 0;
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const char = line[i];
    if (char === '"') {
      if (quoted && line[i + 1] === '"') {
        i++;
        continue;
      }
      quoted = !quoted;
    } else if (!quoted && char === delimiter) {
      count++;
    }
  }
  return count;
}

/** Best guess from the first non-empty line, used when Papa sees a single column. */
function guessDelimiter(text: string): string | null {
  const line = text.split(/\r?\n/).find((candidate) => candidate.trim()) ?? "";
  let best: string | null = null;
  let bestCount = 0;
  for (const delimiter of [",", "\t", ";", "|"]) {
    const count = countDelimiter(line, delimiter);
    if (count > bestCount) {
      bestCount = count;
      best = delimiter;
    }
  }
  return best;
}

/** Find the real header row when an export has a title or `sep=` preamble line. */
function detectHeaderRow(matrix: string[][]): number {
  let bestIndex = 0;
  let bestScore = -1;
  const limit = Math.min(matrix.length, 8);
  for (let index = 0; index < limit; index++) {
    const score = (matrix[index] ?? []).reduce(
      (total, cell) => {
        const value = String(cell ?? "");
        return total + (KNOWN_HEADERS.has(norm(value)) || emailHeaderScore(value) > 0 ? 1 : 0);
      },
      0,
    );
    if (score > bestScore) {
      bestScore = score;
      bestIndex = index;
    }
  }
  return bestScore >= 3 ? bestIndex : 0;
}

function resolvePhoneColumns(headers: string[]): PhoneColumn[] {
  const columns: PhoneColumn[] = [];
  for (const header of headers) {
    if (!header.trim()) continue;
    const key = norm(header);
    if (!PHONE_ALIASES.has(key) && !PHONE_HEADER.test(key)) continue;
    const role: PhoneRole =
      key.includes("unformatted") || key.includes("international") || key.includes("e164")
        ? "raw"
        : key === "phone" || key.includes("formatted")
          ? "display"
          : "other";
    columns.push({ header, role });
  }
  const rank: Record<PhoneRole, number> = { raw: 0, display: 1, other: 2 };
  return columns.sort((a, b) => rank[a.role] - rank[b.role]);
}

/** Columns whose cells can look like phone numbers but never are. */
const PHONE_IGNORE =
  /(cid|fid|kgmid|placeid|businessprofile|postal|zipcode|zip|reviews|rank|latitude|longitude|^lat$|^lng$|imagescount|price|hotelstars|openinghours)/;

/**
 * Last resort when the export has no phone column at all: scan every cell for a
 * value that parses as a phone number, preferring loose/number-like columns.
 */
function scanRowForPhone(row: Row, countryCode: string): { phone: string; value: string } | null {
  let best: { phone: string; value: string; score: number } | null = null;
  for (const [header, cell] of Object.entries(row)) {
    const text = (cell ?? "").trim();
    if (!text || text.length > 48) continue;
    if (/@|https?:\/\//i.test(text)) continue;
    const key = norm(header);
    if (PHONE_IGNORE.test(key)) continue;
    const phone = normalizePhone(text, "", countryCode);
    if (!phone) continue;
    let score = 0;
    if (PHONE_HEADER.test(key)) score += 4;
    if (/[()+.-]/.test(text)) score += 2;
    if (/\d{3}\D+\d{3}\D+\d{4}/.test(text)) score += 1;
    if (!best || score > best.score) best = { phone, value: text, score };
  }
  return best ? { phone: best.phone, value: best.value } : null;
}

function readPhone(row: Row, columns: PhoneColumn[], countryCode: string) {
  let raw = "";
  let display = "";
  let best: { phone: string; value: string; priority: number } | null = null;

  for (const column of columns) {
    const value = getCell(row, column.header).trim();
    if (!value) continue;
    if (column.role === "raw" && !raw) raw = value;
    if (column.role === "display" && !display) display = value;
    const phone = normalizePhone(value, "", countryCode);
    if (!phone) continue;
    const priority = column.role === "raw" ? 3 : column.role === "display" ? 2 : 1;
    if (!best || priority > best.priority) best = { phone, value, priority };
  }

  if (!best && columns.length === 0) {
    const scanned = scanRowForPhone(row, countryCode);
    if (scanned) best = { ...scanned, priority: 0 };
  }

  return {
    phone: best?.phone ?? "",
    raw: raw || best?.value || "",
    display: display || best?.value || "",
  };
}

export async function parseFile(file: File): Promise<ParsedTable> {
  const lower = file.name.toLowerCase();
  const isExcel = lower.endsWith(".xlsx") || lower.endsWith(".xls") || lower.endsWith(".xlsm");
  let headers: string[] = [];
  let rows: Row[] = [];
  let matrix: string[][] = [];

  if (isExcel) {
    // SheetJS is heavy and only needed for Excel imports.
    const XLSX = await import("xlsx");
    const buffer = await file.arrayBuffer();
    const workbook = XLSX.read(buffer, { type: "array", cellText: true, cellDates: false });
    const sheetName = workbook.SheetNames[0];
    if (!sheetName) throw new Error("The workbook has no sheets.");
    const sheet = workbook.Sheets[sheetName];
    // raw:false keeps every cell as its displayed text, never a JS number.
    matrix = XLSX.utils.sheet_to_json<string[]>(sheet, {
      header: 1,
      raw: false,
      defval: "",
      blankrows: false,
    });
    if (!matrix.length) throw new Error("The first sheet is empty.");
  } else {
    const text = await readTextFile(file);
    const parseMatrix = (input: string, delimiter?: string) => {
      const result = Papa.parse<string[]>(input.replace(/^\uFEFF/, ""), {
        header: false,
        dynamicTyping: false,
        skipEmptyLines: "greedy",
        ...(delimiter ? { delimiter } : {}),
      });
      if (result.errors.length && result.data.length <= 1) {
        throw new Error(result.errors[0]?.message ?? "Could not parse the CSV file.");
      }
      return result.data.map((row) => row.map((cell) => (cell == null ? "" : String(cell))));
    };

    matrix = parseMatrix(text);
    // Papa's guess occasionally lands on a single column (unusual delimiter or a
    // preamble line). Retry with the delimiter that actually appears most often.
    if ((matrix[0]?.length ?? 0) <= 1) {
      const delimiter = guessDelimiter(text);
      if (delimiter) {
        const retry = parseMatrix(text, delimiter);
        if ((retry[0]?.length ?? 0) > (matrix[0]?.length ?? 0)) matrix = retry;
      }
    }
  }

  if (!matrix.length) throw new Error("The file is empty.");
  const headerIndex = detectHeaderRow(matrix);
  headers = (matrix[headerIndex] ?? []).map((h) => String(h ?? ""));
  rows = objectRows(
    headers,
    matrix.slice(headerIndex + 1).map((row) => row.map((cell) => String(cell ?? ""))),
  );

  if (!headers.some((h) => norm(h))) {
    throw new Error("No header row found. Export the sheet with column headers.");
  }

  const headerLookup = new Set(headers.map(norm));
  const matchedHeaders = EXPECTED_COLUMNS.filter((c) => headerLookup.has(norm(c)));
  const missingHeaders = EXPECTED_COLUMNS.filter((c) => !headerLookup.has(norm(c)));
  const expectedLookup = new Set(EXPECTED_COLUMNS.map(norm));
  const extraHeaders = headers.filter((h) => h.trim() && !expectedLookup.has(norm(h)));

  return {
    fileName: file.name,
    headers,
    rows,
    matchedHeaders,
    missingHeaders,
    extraHeaders,
  };
}

export function getCell(row: Row, column: string): string {
  const target = norm(column);
  const key = Object.keys(row).find((k) => norm(k) === target);
  return key ? (row[key] ?? "") : "";
}

function fallbackId(row: Row): string {
  const placeId = getCell(row, "placeId").trim();
  if (placeId) return placeId;
  const cid = getCell(row, "cid").trim();
  if (cid) return `cid:${cid}`;
  const fingerprint = [
    getCell(row, "title"),
    getCell(row, "street"),
    getCell(row, "city"),
    getCell(row, "phoneUnformatted") || getCell(row, "phone"),
  ]
    .join("|")
    .toLowerCase();
  let hash = 0;
  for (let i = 0; i < fingerprint.length; i++) {
    hash = (hash * 31 + fingerprint.charCodeAt(i)) >>> 0;
  }
  return `local:${hash.toString(36)}`;
}

function text(row: Row, column: string): string {
  const value = getCell(row, column);
  if (BIG_ID_COLUMNS.has(column.toLowerCase())) return expandScientific(value);
  return value;
}

export interface BuildResult {
  leads: Lead[];
  summary: ImportSummary;
}

export function buildLeads(
  table: ParsedTable,
  options: ImportOptions,
  existingIds: Set<string>,
  defaultCountry: string,
): BuildResult {
  const leads: Lead[] = [];
  const seen = new Set(existingIds);
  let duplicates = 0;
  let noPhone = 0;
  let permanentlyClosed = 0;
  let temporarilyClosed = 0;
  let emptyCategory = 0;
  let missingPlaceId = 0;
  let withPhone = 0;
  const phoneColumns = resolvePhoneColumns(table.headers);

  for (const row of table.rows) {
    const placeId = fallbackId(row);
    if (!getCell(row, "placeId").trim()) missingPlaceId++;

    if (seen.has(placeId)) {
      duplicates++;
      continue;
    }
    seen.add(placeId);

    const closed = parseBool(text(row, "permanentlyClosed"));
    if (closed && !options.importClosed) {
      permanentlyClosed++;
      continue;
    }

    const countryCode = text(row, "countryCode").trim() || defaultCountry;
    const matchedPhone = readPhone(row, phoneColumns, countryCode);
    const phone = matchedPhone.phone;
    const rawPhone = matchedPhone.raw;
    const displayPhone = matchedPhone.display;

    if (phone) withPhone++;

    if (!phone && !options.importNoPhone) {
      noPhone++;
      continue;
    }

    const categoryName = text(row, "categoryName").trim();
    if (!categoryName || /^area$/i.test(categoryName)) emptyCategory++;

    const tempClosed = parseBool(text(row, "temporarilyClosed"));
    if (tempClosed) temporarilyClosed++;

    const hours: Record<string, string> = {};
    for (let i = 0; i < 7; i++) {
      const day = text(row, `openingHours/${i}/day`);
      const value = text(row, `openingHours/${i}/hours`);
      if (day) hours[dayKey(day).toLowerCase()] = value;
    }

    const raw: Record<string, string> = {};
    for (const [key, value] of Object.entries(row)) {
      raw[key] = BIG_ID_COLUMNS.has(norm(key)) ? expandScientific(value) : value;
    }

    const street = text(row, "street").trim();
    const city = text(row, "city").trim();
    const state = text(row, "state").trim();
    const postalCode = text(row, "postalCode").trim();
    const address = text(row, "address").trim();
    const formattedAddress = buildAddress({ street, city, state, postalCode }) || address;

    const email = emailFromRaw(raw);
    const contactName = contactNameFromRaw(raw);

    leads.push({
      placeId,
      title: text(row, "title").trim() || "Untitled business",
      categoryName,
      email,
      contactName,
      emailLog: [],
      phone,
      phoneRaw: displayPhone,
      phoneUnformatted: rawPhone,
      totalScore: parseNum(text(row, "totalScore")),
      reviewsCount: parseNum(text(row, "reviewsCount")),
      reviewsDistribution: {
        "5": parseNum(text(row, "reviewsDistribution/fiveStar")) ?? 0,
        "4": parseNum(text(row, "reviewsDistribution/fourStar")) ?? 0,
        "3": parseNum(text(row, "reviewsDistribution/threeStar")) ?? 0,
        "2": parseNum(text(row, "reviewsDistribution/twoStar")) ?? 0,
        "1": parseNum(text(row, "reviewsDistribution/oneStar")) ?? 0,
      },
      street,
      city,
      state,
      postalCode,
      neighborhood: text(row, "neighborhood").trim(),
      countryCode,
      formattedAddress,
      url: text(row, "url").trim() || (text(row, "placeId") ? `https://www.google.com/maps/place/?q=place_id:${text(row, "placeId")}` : ""),
      website: text(row, "website").trim(),
      claimThisBusiness: parseBool(text(row, "claimThisBusiness")),
      price: text(row, "price").trim(),
      permanentlyClosed: closed,
      temporarilyClosed: tempClosed,
      description: text(row, "description").trim(),
      ownerDescription: text(row, "ownerDescription").trim(),
      hours,
      rank: parseNum(text(row, "rank")),
      lat: parseNum(text(row, "location/lat")),
      lng: parseNum(text(row, "location/lng")),
      raw,
      status: "new",
      attempts: 0,
      lastCalledAt: null,
      nextCallbackAt: null,
      snoozeUntil: null,
      notes: "",
      history: [],
      importedAt: new Date().toISOString(),
      searchString: [
        text(row, "title"),
        categoryName,
        street,
        city,
        state,
        postalCode,
        text(row, "neighborhood"),
        text(row, "phone"),
        rawPhone,
        email,
        contactName,
      ]
        .join(" ")
        .toLowerCase(),
    });
  }

  const summary: ImportSummary = {
    fileName: table.fileName,
    totalRows: table.rows.length,
    imported: leads.length,
    duplicates,
    noPhone,
    withPhone,
    permanentlyClosed,
    temporarilyClosed,
    emptyCategory,
    missingPlaceId,
    headersMatched: table.matchedHeaders.length,
    headersTotal: EXPECTED_COLUMNS.length,
    at: new Date().toISOString(),
  };

  return { leads, summary };
}
