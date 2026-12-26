import Link from "next/link";
import { redirect } from "next/navigation";
import { canViewPracticeLogs } from "@/lib/access";
import { requireSession } from "@/server/auth/session";
import { listPracticeLogs } from "@/server/actions/practice-logs";

export default async function PracticeLogsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const session = await requireSession();
  if (!canViewPracticeLogs(session)) {
    redirect("/settings/account");
  }

  const params = await searchParams;
  const requested = Number(params.page ?? "1");
  let result: Awaited<ReturnType<typeof listPracticeLogs>> = {
    rows: [],
    page: 1,
    pageCount: 1,
  };
  try {
    result = await listPracticeLogs(requested);
  } catch {
    result = { rows: [], page: 1, pageCount: 1 };
  }

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-bold uppercase tracking-[0.14em] text-sea">
          Practice admin
        </p>
        <h1 className="display mt-1 text-3xl text-ink">Logs</h1>
      </div>

      <div className="overflow-hidden rounded-xl border border-line bg-white">
        {result.rows.length === 0 ? (
          <p className="px-4 py-10 text-center text-sm text-ink-soft">
            No activity logged yet.
          </p>
        ) : (
          <ul>
            {result.rows.map((row) => (
              <li
                key={row.id}
                className="border-b border-line/70 px-4 py-3 last:border-0"
              >
                <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
                  <p className="font-medium text-ink">{row.summary}</p>
                  <p className="text-xs text-ink-soft">
                    {new Date(row.at).toLocaleString("en-GB")}
                  </p>
                </div>
                <p className="mt-1 text-sm text-ink-soft">
                  {[
                    row.clientName,
                    row.actor ? `By ${row.actor}` : null,
                    row.source,
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </p>
                {row.detail ? (
                  <p className="mt-0.5 text-xs text-ink-soft">{row.detail}</p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </div>

      {result.pageCount > 1 ? (
        <div className="flex items-center justify-between text-sm">
          {result.page > 1 ? (
            <Link
              href={`/settings/logs?page=${result.page - 1}`}
              className="font-semibold text-sea"
            >
              Previous
            </Link>
          ) : (
            <span />
          )}
          <span className="text-ink-soft">
            Page {result.page} of {result.pageCount}
          </span>
          {result.page < result.pageCount ? (
            <Link
              href={`/settings/logs?page=${result.page + 1}`}
              className="font-semibold text-sea"
            >
              Next
            </Link>
          ) : (
            <span />
          )}
        </div>
      ) : null}
    </div>
  );
}
