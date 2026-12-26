import { describe, expect, it } from "vitest";
import {
  canViewPracticeLogs,
  normaliseModuleAccesses,
} from "./access";

describe("practice log access", () => {
  it("lets the account holder see logs", () => {
    expect(
      canViewPracticeLogs({ role: "owner", moduleAccesses: ["full"] }),
    ).toBe(true);
  });

  it("hides logs from an admin who was not granted Logs", () => {
    expect(
      canViewPracticeLogs({ role: "admin", moduleAccesses: ["full"] }),
    ).toBe(false);
  });

  it("shows logs to a member invited with Logs", () => {
    expect(
      canViewPracticeLogs({
        role: "practitioner",
        moduleAccesses: ["vat", "logs"],
      }),
    ).toBe(true);
  });

  it("keeps Logs when Full access is also granted", () => {
    expect(normaliseModuleAccesses(["full", "logs", "vat"])).toEqual([
      "full",
      "logs",
    ]);
  });
});
