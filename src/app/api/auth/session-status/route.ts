import { NextResponse } from "next/server";
import { getOptionalSession } from "@/server/auth/session";

/**
 * Lightweight signed-in probe for public chrome (header / book-demo FAB).
 * Uses httpOnly cookies on the server — never create a browser Supabase client
 * just to paint “Open desk”, which can auto-refresh and clear the desk session.
 */
export async function GET() {
  try {
    const session = await getOptionalSession();
    return NextResponse.json(
      { signedIn: Boolean(session?.userId) },
      {
        headers: {
          "Cache-Control": "private, no-store",
        },
      },
    );
  } catch {
    return NextResponse.json(
      { signedIn: false },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  }
}
