import { describe, expect, it } from "vitest";
import { matchesClientSearch } from "./client-search";

describe("matchesClientSearch", () => {
  const person = {
    name: "Samira Khan",
    dateOfBirth: "1988-04-15",
    utr: "1234567890",
    nino: "QQ123456C",
    phone: "07700 900123",
  };

  it("shows every client when the query is empty", () => {
    expect(matchesClientSearch("", person)).toBe(true);
  });

  it("matches name, UK date of birth, UTR, NI and phone", () => {
    expect(matchesClientSearch("samira", person)).toBe(true);
    expect(matchesClientSearch("15/04/1988", person)).toBe(true);
    expect(matchesClientSearch("12345 67890", person)).toBe(true);
    expect(matchesClientSearch("qq 12 34 56 c", person)).toBe(true);
    expect(matchesClientSearch("07700900123", person)).toBe(true);
  });

  it("rejects a query that matches none of the identifiers", () => {
    expect(matchesClientSearch("northbridge", person)).toBe(false);
  });
});
