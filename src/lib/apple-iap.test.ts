import { describe, expect, it } from "vitest";
import {
  APPLE_IAP_PRODUCTS,
  isAppleAccountToken,
  isAppleSubscriptionId,
  planKeyForAppleProduct,
  planKeyForApplePurchase,
  secretarialScaleProductId,
} from "@/lib/apple-iap";
import { secretarialMonthlyPounds } from "@/lib/company-secretarial";
import { planUpgradeHref } from "@/lib/native-app";

describe("Apple in-app products", () => {
  it("maps each App Store product to a desk plan", () => {
    expect(planKeyForAppleProduct("uk.hydratax.solo.monthly")).toBe(
      "practice:Solo",
    );
    expect(planKeyForAppleProduct("uk.hydratax.smallfirm.yearly")).toBe(
      "practice:Practice:yearly",
    );
    expect(planKeyForAppleProduct("uk.hydratax.vat.one.monthly")).toBe(
      "vat:One company or sole trader",
    );
    expect(planKeyForAppleProduct("unknown")).toBeNull();
    expect(secretarialScaleProductId(25)).toBe("uk.hydratax.secretarial.s30");
    expect(secretarialMonthlyPounds(25)).toBe(15);
    expect(planKeyForApplePurchase("uk.hydratax.secretarial.s30", 25)).toBe(
      "company-secretarial:Scale:25",
    );
    expect(planKeyForApplePurchase("uk.hydratax.secretarial.s30", 31)).toBeNull();
    expect(planKeyForAppleProduct("uk.hydratax.secretarial.scale.monthly")).toBeNull();
    expect(new Set(APPLE_IAP_PRODUCTS.map((p) => p.productId)).size).toBe(
      APPLE_IAP_PRODUCTS.length,
    );
  });

  it("sends native upgrades to the App Store plan screen", () => {
    expect(planUpgradeHref(true, "/pricing#vat")).toBe("/subscribe");
    expect(planUpgradeHref(false, "/pricing#vat")).toBe("/pricing#vat");
    expect(isAppleSubscriptionId("apple:1000001")).toBe(true);
    expect(isAppleSubscriptionId("sub_123")).toBe(false);
    expect(isAppleAccountToken("2c1d0f6a-7b8e-4c2d-9a11-0f3e6b8c1d22")).toBe(
      true,
    );
    expect(isAppleAccountToken("user_local_owner")).toBe(false);
  });
});
