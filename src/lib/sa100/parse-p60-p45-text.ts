/**
 * Parse extracted text from a UK HMRC P60 (End of Year Certificate) or
 * P45 (Details of employee leaving work) PDF into SA102 Employment fields.
 */

export type ParsedP60P45 = {
  documentType: "P60" | "P45" | "unknown";
  pay?: number;
  taxTakenOff?: number;
  payeRef?: string;
  employerName?: string;
  studentLoan?: number;
  postgradLoan?: number;
  matchedFields: string[];
};

function parseMoney(raw: string): number | undefined {
  const cleaned = raw.replace(/[£,\s]/g, "").trim();
  if (!cleaned) return undefined;
  const n = Number(cleaned);
  if (!Number.isFinite(n) || n < 0 || n > 50_000_000) return undefined;
  return Math.round(n * 100) / 100;
}

function moneyMatches(line: string): number[] {
  const out: number[] = [];
  const re = /£?\s*(\d{1,3}(?:,\d{3})*(?:\.\d{2})|\d+\.\d{2})/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(line)) !== null) {
    const val = parseMoney(m[1]);
    if (val !== undefined) out.push(val);
  }
  return out;
}

/**
 * Extract UK SA102 fields from P60 or P45 text (PDF text layer or OCR).
 */
export function parseP60P45Text(rawText: string): ParsedP60P45 {
  const text = rawText.replace(/\r\n/g, "\n").replace(/\u00a0/g, " ");
  const lines = text
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  const upper = text.toUpperCase();
  const documentType: ParsedP60P45["documentType"] = /\bP60\b|END OF YEAR CERTIFICATE/.test(
    upper,
  )
    ? "P60"
    : /\bP45\b|DETAILS OF EMPLOYEE LEAVING/.test(upper)
      ? "P45"
      : "unknown";

  let pay: number | undefined;
  let taxTakenOff: number | undefined;
  let payeRef: string | undefined;
  let employerName: string | undefined;
  let studentLoan: number | undefined;
  let postgradLoan: number | undefined;

  // 1. Employer PAYE reference
  // Standard UK format: 3 digits / 1-10 alphanumerics (e.g. 123/AB45678).
  // Official HMRC P45(Online) often puts "Office number Reference number" then "120 TE66564" with "/" on the next line.
  const payeContextMatch = text.match(
    /(?:employer(?:'s|’s)?\s*paye\s*ref(?:erence)?|paye\s*reference|tax\s*ref(?:erence)?|scheme\s*ref(?:erence)?)[^\n:]{0,30}[:\s]+(\d{3}\s*\/\s*[A-Z0-9]{1,10})/i,
  );
  if (payeContextMatch) {
    payeRef = payeContextMatch[1].replace(/\s+/g, "").toUpperCase();
  } else {
    const officeRefIdx = lines.findIndex((l) =>
      /\boffice\s+number\b.*\breference\s+number\b/i.test(l),
    );
    if (officeRefIdx >= 0) {
      for (let k = officeRefIdx + 1; k <= Math.min(lines.length - 1, officeRefIdx + 3); k += 1) {
        const splitMatch = lines[k].match(/^(\d{3})\s*[\/\s]\s*([A-Z]{1,3}\d{1,7}[A-Z0-9]?)$/i);
        if (splitMatch) {
          payeRef = `${splitMatch[1]}/${splitMatch[2].toUpperCase()}`;
          break;
        }
      }
    }
    if (!payeRef) {
      const barePaye = text.match(/\b(\d{3}\/[A-Z]{1,3}\d{1,7}[A-Z0-9]?)\b/i);
      if (barePaye) payeRef = barePaye[1].toUpperCase();
    }
  }

  // 2. Employer name
  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    if (
      /^(?:your\s+)?employer(?:'s|’s)?\s+(?:full\s+)?name(?:\s+and\s+address)?\s*[:\-]?$/i.test(
        line,
      ) &&
      lines[i + 1]
    ) {
      const next = lines[i + 1].trim();
      if (
        next.length >= 2 &&
        next.length <= 100 &&
        !/^(paye|address|reference|date|postcode|\d{3}\/)/i.test(next)
      ) {
        employerName = next;
        break;
      }
    }
    const inline = line.match(
      /^(?:your\s+)?employer(?:'s|’s)?\s+(?:full\s+)?name(?:\s+and\s+address)?\s*[:\-]\s*(.+)$/i,
    );
    if (inline && inline[1] && !/^(paye|address|and\s+address|reference|date)/i.test(inline[1].trim())) {
      const candidate = inline[1].replace(/\s{2,}.*$/, "").trim();
      if (candidate.length >= 2 && candidate.length <= 100) {
        employerName = candidate;
        break;
      }
    }
  }

  // 3. Pay & Tax (look up to 3 lines ahead because HMRC P45/P60 column text
  //    often interleaves leaving date or labels between the heading and £ amount).
  const lookAheadNums = (idx: number, maxOffset = 3): number[] => {
    for (let off = 0; off <= maxOffset && idx + off < lines.length; off += 1) {
      const nums = moneyMatches(lines[idx + off]);
      if (nums.length > 0) return nums;
    }
    return [];
  };

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const nextLine = lines[i + 1] ?? "";
    const combined = `${line} ${nextLine}`;

    if (
      pay === undefined &&
      /\b(?:in\s+this\s+employment|total\s+pay\s+in\s+this\s+employment|total\s+pay\s+to\s+date|pay\s+in\s+this\s+employment)\b/i.test(
        line,
      )
    ) {
      const nums = lookAheadNums(i, 2);
      if (nums.length >= 2) {
        pay = nums[0];
        if (taxTakenOff === undefined) taxTakenOff = nums[1];
      } else if (nums.length === 1) {
        pay = nums[0];
      }
    }

    if (
      pay === undefined &&
      /\b(?:total\s+for\s+year|total\s+taxable\s+pay|taxable\s+pay)\b/i.test(line)
    ) {
      const nums = lookAheadNums(i, 2);
      if (nums.length >= 2) {
        pay = nums[0];
        if (taxTakenOff === undefined) taxTakenOff = nums[1];
      } else if (nums.length === 1) {
        pay = nums[0];
      }
    }

    if (
      taxTakenOff === undefined &&
      /\b(?:total\s+tax\s+in\s+this\s+employment|total\s+tax\s+to\s+date|tax\s+deducted|income\s+tax\s+deducted)\b/i.test(
        line,
      )
    ) {
      const nums = lookAheadNums(i, 3);
      if (nums.length >= 1) {
        taxTakenOff = nums[nums.length - 1];
      }
    }

    if (
      studentLoan === undefined &&
      /\bstudent\s+loan\s+deductions?\b/i.test(line)
    ) {
      const nums = moneyMatches(combined);
      if (nums.length >= 1) studentLoan = nums[0];
    }

    if (
      postgradLoan === undefined &&
      /\bpostgraduate\s+loan\s+deductions?\b/i.test(line)
    ) {
      const nums = moneyMatches(combined);
      if (nums.length >= 1) postgradLoan = nums[0];
    }
  }

  const matchedFields: string[] = [];
  if (pay !== undefined) matchedFields.push(`Pay £${pay.toLocaleString("en-GB")}`);
  if (taxTakenOff !== undefined) {
    matchedFields.push(`Tax £${taxTakenOff.toLocaleString("en-GB")}`);
  }
  if (payeRef) matchedFields.push(`PAYE ${payeRef}`);
  if (employerName) matchedFields.push(employerName);

  return {
    documentType,
    pay,
    taxTakenOff,
    payeRef,
    employerName,
    studentLoan,
    postgradLoan,
    matchedFields,
  };
}
