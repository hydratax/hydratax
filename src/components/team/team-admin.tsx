"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  addTeamMember,
  actAsTeamMember,
  deactivateTeamMember,
  updateTeamMemberAccess,
} from "@/server/actions/team";
import {
  MODULE_ACCESS_OPTIONS,
  moduleAccessLabel,
  normaliseModuleAccesses,
  type ModuleAccess,
} from "@/lib/access";
import type { MemoryTeamMember } from "@/server/demo/store";
import { FormErrorBanner } from "@/components/forms/form-error-banner";
import { ActionToast } from "@/components/ui/action-toast";

/** One rule for every access picker: "Full access" is exclusive; other modules combine. */
function nextAccesses(current: ModuleAccess[], toggled: ModuleAccess): ModuleAccess[] {
  let next: ModuleAccess[];
  const logs = current.includes("logs") && toggled !== "logs";
  if (toggled === "full") {
    next = current.includes("full") ? [] : ["full"];
  } else if (toggled === "logs") {
    next = current.includes("logs")
      ? current.filter((v) => v !== "logs")
      : [...current, "logs"];
  } else if (current.includes(toggled)) {
    next = current.filter((v) => v !== toggled);
  } else {
    next = [...current.filter((v) => v !== "full"), toggled];
  }
  if (logs && !next.includes("logs")) next = [...next, "logs"];
  const order = MODULE_ACCESS_OPTIONS.map((o) => o.value);
  return order.filter((v) => next.includes(v));
}

function AccessChecklist({
  value,
  onChange,
  disabled,
  columns = 2,
}: {
  value: ModuleAccess[];
  onChange: (next: ModuleAccess[]) => void;
  disabled?: boolean;
  columns?: 1 | 2;
}) {
  return (
    <div
      className={`grid gap-2 ${columns === 2 ? "sm:grid-cols-2" : ""}`}
      role="group"
      aria-label="Module access"
    >
      {MODULE_ACCESS_OPTIONS.map((o) => {
        const checked = value.includes(o.value);
        return (
          <label
            key={o.value}
            className={`flex cursor-pointer items-start gap-3 rounded-lg border p-3 text-sm ${
              checked ? "border-sea bg-sea/5" : "border-line"
            } ${disabled ? "opacity-60" : ""}`}
          >
            <input
              type="checkbox"
              className="mt-0.5 h-4 w-4 accent-sea"
              checked={checked}
              disabled={disabled}
              onChange={() => onChange(nextAccesses(value, o.value))}
            />
            <span>
              <span className="font-semibold text-ink">{o.label}</span>
              <span className="mt-0.5 block text-ink-soft">{o.blurb}</span>
            </span>
          </label>
        );
      })}
    </div>
  );
}

export function TeamAdmin({
  members,
  actingMemberId,
  isLocal,
}: {
  members: MemoryTeamMember[];
  actingMemberId: string | null;
  isLocal: boolean;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [accesses, setAccesses] = useState<ModuleAccess[]>(["payroll"]);

  return (
    <div className="space-y-8">
      <ActionToast message={toast} onClose={() => setToast(null)} />
      <form
        className="panel space-y-4 p-6"
        onSubmit={(e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const fd = new FormData(form);
          setError(null);
          start(async () => {
            try {
              const member = await addTeamMember({
                name: String(fd.get("name") ?? ""),
                email: String(fd.get("email") ?? ""),
                moduleAccesses: accesses,
              });
              form.reset();
              setAccesses(["payroll"]);
              setToast(
                member.id.startsWith("invite:")
                  ? `Invite sent to ${member.email}.`
                  : `Added ${member.name} to the team.`,
              );
              router.refresh();
            } catch (err) {
              setError(err instanceof Error ? err.message : "Failed");
            }
          });
        }}
      >
        <h2 className="display text-2xl text-ink">Invite team member</h2>
        <p className="text-sm text-ink-soft">
          Tick every module they should use. If they already have a HydraTax
          login we add them now; otherwise we email a create-account link to
          this address.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block text-sm font-semibold text-ink">
            Name
            <input name="name" required className="input mt-1.5 font-normal" />
          </label>
          <label className="block text-sm font-semibold text-ink">
            Email
            <input
              name="email"
              type="email"
              required
              className="input mt-1.5 font-normal"
            />
          </label>
        </div>
        <fieldset>
          <legend className="text-sm font-semibold text-ink">Access</legend>
          <div className="mt-2">
            <AccessChecklist
              value={accesses}
              onChange={setAccesses}
              disabled={pending}
            />
          </div>
        </fieldset>
        <FormErrorBanner error={error} />
        <button
          type="submit"
          className="btn btn-primary"
          disabled={pending || accesses.length === 0}
        >
          {pending ? "Sending…" : "Invite member"}
        </button>
      </form>

      <div className="panel overflow-hidden">
        <div className="border-b border-line px-4 py-3">
          <h2 className="font-semibold text-ink">Team</h2>
        </div>
        <table className="w-full text-left text-sm">
          <thead className="bg-sand/80 text-xs uppercase tracking-wide text-ink-soft">
            <tr>
              <th className="px-4 py-3">Member</th>
              <th className="px-4 py-3">Access</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {members.length === 0 && (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-ink-soft">
                  No team members yet.
                </td>
              </tr>
            )}
            {members.map((m) => (
              <tr key={m.id}>
                <td className="px-4 py-3">
                  <p className="font-semibold text-ink">{m.name}</p>
                  <p className="text-xs text-ink-soft">{m.email}</p>
                </td>
                <td className="px-4 py-3">
                  <details className="group min-w-[14rem]">
                    <summary className="input cursor-pointer list-none py-1 text-xs">
                      {moduleAccessLabel(m.moduleAccesses)}
                    </summary>
                    <div className="mt-2 w-[22rem] max-w-[90vw] rounded-lg border border-line bg-paper p-3 shadow-sm">
                      <AccessChecklist
                        columns={1}
                        value={m.moduleAccesses}
                        disabled={!m.active || pending}
                        onChange={(next) =>
                          start(async () => {
                            const list = normaliseModuleAccesses(next);
                            if (list.length === 0) return;
                            await updateTeamMemberAccess(m.id, list);
                            setToast(`Access updated for ${m.name}.`);
                            router.refresh();
                          })
                        }
                      />
                    </div>
                  </details>
                </td>
                <td className="px-4 py-3">
                  <span
                    className={`badge ${
                      m.id.startsWith("invite:")
                        ? "badge-muted"
                        : m.active
                          ? "badge-ok"
                          : "badge-muted"
                    }`}
                  >
                    {m.id.startsWith("invite:")
                      ? "invite sent"
                      : m.active
                        ? "active"
                        : "off"}
                    {actingMemberId === m.id ? " · viewing" : ""}
                  </span>
                </td>
                <td className="px-4 py-3">
                  <div className="flex flex-wrap gap-2">
                    {isLocal && m.active && (
                      <button
                        type="button"
                        className="text-sm font-semibold text-sea"
                        disabled={pending}
                        onClick={() =>
                          start(async () => {
                            await actAsTeamMember(
                              actingMemberId === m.id ? null : m.id,
                            );
                            router.refresh();
                          })
                        }
                      >
                        {actingMemberId === m.id ? "Exit view" : "View as"}
                      </button>
                    )}
                    {m.active && (
                      <button
                        type="button"
                        className="text-sm font-semibold text-danger"
                        disabled={pending}
                        onClick={() =>
                          start(async () => {
                            await deactivateTeamMember(m.id);
                            setToast(`Removed ${m.name} from the team.`);
                            router.refresh();
                          })
                        }
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {isLocal && actingMemberId && (
        <button
          type="button"
          className="btn btn-secondary"
          onClick={() =>
            start(async () => {
              await actAsTeamMember(null);
              router.refresh();
            })
          }
        >
          Back to owner account
        </button>
      )}
    </div>
  );
}
