import { describe, expect, it } from "vitest";
import {
  describePracticeLog,
  practiceLogActorLabel,
  practiceLogTypeLabel,
} from "./practice-log-summary";

describe("describePracticeLog", () => {
  it("names the promo code and the discount", () => {
    expect(
      describePracticeLog("billing.promo_created", "promo_code", {
        code: "NEWYEAR27",
        percentOff: 50,
      }),
    ).toEqual({
      summary: "Promo code created: NEWYEAR27",
      detail: "50% off",
    });
  });

  it("names the accounts item from the stored summary", () => {
    expect(
      describePracticeLog("ledger.loan_create", "accounts_pack", {
        summary: "Director loan (3% p.a.)",
      }),
    ).toEqual({
      summary: "Loan added: Director loan (3% p.a.)",
      detail: null,
    });
  });

  it("names the Self Assessment person", () => {
    expect(
      describePracticeLog("sa.taxpayer.update", "sa_taxpayer", {
        fullName: "James Whitfield",
        role: "director",
      }).summary,
    ).toBe("Self Assessment person updated: James Whitfield");
  });
});

describe("practice log labels", () => {
  it("uses plain type names", () => {
    expect(practiceLogTypeLabel("accounts_pack")).toBe("Accounts");
    expect(practiceLogTypeLabel("promo_code")).toBe("Promo code");
  });

  it("shows a person instead of an internal id", () => {
    const labels = new Map([["user-1", "apple-review@hydratax.uk"]]);
    expect(practiceLogActorLabel("user-1", labels)).toBe(
      "apple-review@hydratax.uk",
    );
    expect(practiceLogActorLabel("missing", labels)).toBeNull();
  });
});
