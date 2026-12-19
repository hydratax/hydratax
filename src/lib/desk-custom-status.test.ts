import { describe, expect, it } from "vitest";
import {
  activeCustomStatusId,
  buildDefaultPrefs,
  customStatusOptions,
  rowMatchesStatusFilter,
  type DeskFilterPrefs,
} from "@/lib/desk-filter-prefs";
import {
  frsFaceGroupForCategory,
  headNeedsAllocation,
} from "@/lib/accounts-head-frs";

const LOST = "custom_abc123_xyz";

function prefsWithLost(): DeskFilterPrefs {
  const base = buildDefaultPrefs("ct", [
    { id: "all", label: "All" },
    { id: "not_started", label: "Not started" },
  ]);
  return {
    ...base,
    filters: [
      ...base.filters,
      {
        id: LOST,
        label: "Lost client",
        mapsTo: LOST,
        color: "red",
        system: false,
        hidden: false,
      },
    ],
  };
}

describe("custom desk statuses", () => {
  it("counts only clients assigned the custom status under it", () => {
    expect(rowMatchesStatusFilter(null, LOST, () => true)).toBe(false);
    expect(rowMatchesStatusFilter(LOST, LOST, () => false)).toBe(true);
  });

  it("removes custom-status clients from system stage filters", () => {
    expect(rowMatchesStatusFilter(LOST, "not_started", () => true)).toBe(false);
    expect(rowMatchesStatusFilter(null, "not_started", () => true)).toBe(true);
  });

  it("keeps everyone under All", () => {
    expect(rowMatchesStatusFilter(LOST, "all", () => false)).toBe(true);
    expect(rowMatchesStatusFilter(null, "all", () => false)).toBe(true);
  });

  it("ignores a custom status whose filter was deleted", () => {
    const prefs = prefsWithLost();
    expect(activeCustomStatusId(prefs, LOST)).toBe(LOST);
    expect(activeCustomStatusId(prefs, "custom_gone_1")).toBe(null);
    expect(activeCustomStatusId(prefs, "submitted")).toBe(null);
  });

  it("lists custom statuses for the status dropdown", () => {
    const opts = customStatusOptions(prefsWithLost());
    expect(opts).toEqual([{ id: LOST, label: "Lost client", hidden: false }]);
  });
});

describe("accounts heads → FRS face", () => {
  it("routes turnover, cost of sales, admin, finance and excluded heads", () => {
    expect(frsFaceGroupForCategory("turnover")).toBe("turnover");
    expect(frsFaceGroupForCategory("cost_of_sales")).toBe("cost_of_sales");
    expect(frsFaceGroupForCategory("salaries")).toBe("admin_expenses");
    expect(frsFaceGroupForCategory("finance")).toBe("finance");
    expect(frsFaceGroupForCategory("drawings")).toBe("excluded");
    expect(frsFaceGroupForCategory("tax")).toBe("tax");
    expect(frsFaceGroupForCategory("expense_queries")).toBe("debtors");
  });

  it("flags uncategorised and review heads as needing allocation", () => {
    expect(headNeedsAllocation("uncategorised", "Uncategorised")).toBe(true);
    expect(headNeedsAllocation("expense_queries", "Expense queries")).toBe(true);
    expect(
      headNeedsAllocation("custom:1", "Review: Unknown payee"),
    ).toBe(true);
    expect(headNeedsAllocation("salaries", "Salaries & wages")).toBe(false);
  });
});
