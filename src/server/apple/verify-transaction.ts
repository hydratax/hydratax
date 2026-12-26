import {
  Environment,
  SignedDataVerifier,
} from "@apple/app-store-server-library";
import { appleProductForId, planKeyForApplePurchase } from "@/lib/apple-iap";

const BUNDLE_ID = "uk.hydratax.app";
const APP_APPLE_ID = 6852131158;

const APPLE_ROOT_CERTS = [
  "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",
].map((cert) => Buffer.from(cert, "base64"));

export type VerifiedApplePurchase = {
  productId: string;
  planKey: string;
  transactionId: string;
  originalTransactionId: string;
  expiresAt: string | null;
};

function verifier(environment: Environment) {
  return new SignedDataVerifier(
    APPLE_ROOT_CERTS,
    false,
    environment,
    BUNDLE_ID,
    environment === Environment.PRODUCTION ? APP_APPLE_ID : undefined,
  );
}

async function decodeTransaction(jws: string, environment: Environment) {
  return verifier(environment).verifyAndDecodeTransaction(jws);
}

export async function verifyAppleTransaction(
  jws: string,
  companyCount?: number | null,
): Promise<VerifiedApplePurchase> {
  let payload;
  try {
    payload = await decodeTransaction(jws, Environment.PRODUCTION);
  } catch {
    payload = await decodeTransaction(jws, Environment.SANDBOX);
  }

  if (payload.bundleId && payload.bundleId !== BUNDLE_ID) {
    throw new Error("App Store purchase is for another app");
  }

  const productId = payload.productId ?? "";
  const product = appleProductForId(productId);
  const planKey = planKeyForApplePurchase(productId, companyCount);
  const transactionId = payload.transactionId ?? "";
  const originalTransactionId = payload.originalTransactionId ?? transactionId;
  if (!product || !planKey || !transactionId || !originalTransactionId) {
    throw new Error("Unrecognised App Store purchase");
  }
  if (payload.revocationDate) {
    throw new Error("App Store purchase was revoked");
  }
  if (
    product.kind === "subs" &&
    payload.expiresDate &&
    payload.expiresDate < Date.now()
  ) {
    throw new Error("App Store subscription has expired");
  }

  return {
    productId,
    planKey,
    transactionId,
    originalTransactionId,
    expiresAt: payload.expiresDate
      ? new Date(payload.expiresDate).toISOString()
      : null,
  };
}

export async function verifyAppleNotification(signedPayload: string) {
  let decoded;
  try {
    decoded = await verifier(Environment.PRODUCTION).verifyAndDecodeNotification(
      signedPayload,
    );
  } catch {
    decoded = await verifier(Environment.SANDBOX).verifyAndDecodeNotification(
      signedPayload,
    );
  }

  const signedTransaction = decoded.data?.signedTransactionInfo;
  if (!signedTransaction) {
    return { notificationType: decoded.notificationType ?? "", purchase: null };
  }

  const environment =
    decoded.data?.environment === Environment.SANDBOX
      ? Environment.SANDBOX
      : Environment.PRODUCTION;
  const payload = await decodeTransaction(signedTransaction, environment);
  const productId = payload.productId ?? "";
  const product = appleProductForId(productId);
  const transactionId = payload.transactionId ?? "";
  const originalTransactionId = payload.originalTransactionId ?? transactionId;
  if (!product || !originalTransactionId) {
    return { notificationType: decoded.notificationType ?? "", purchase: null };
  }

  return {
    notificationType: String(decoded.notificationType ?? ""),
    purchase: {
      productId,
      planKey: product.planKey,
      transactionId,
      originalTransactionId,
      expiresAt: payload.expiresDate
        ? new Date(payload.expiresDate).toISOString()
        : null,
      revoked: Boolean(payload.revocationDate),
    },
  };
}
