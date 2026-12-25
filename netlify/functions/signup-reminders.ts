/**
 * Daily 20:15 UTC (8:15pm GMT / 9:15pm BST) scheduled function:
 * Sends every-other-day abandoned-signup reminder emails to users who created
 * an account but have not purchased any product yet. Stops automatically once
 * they buy a product.
 */

import { sendAbandonedSignupReminders } from "../../src/server/email/signup-reminders";

type NetlifyResponse = {
  statusCode: number;
  headers?: Record<string, string>;
  body: string;
};

export default async function handler(): Promise<NetlifyResponse> {
  try {
    const result = await sendAbandonedSignupReminders();
    return {
      statusCode: 200,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ok: true, ...result }),
    };
  } catch (err) {
    console.error("[signup-reminders]", err);
    return {
      statusCode: 500,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      }),
    };
  }
}
