"use server";

import { escapeHtml } from "@/lib/html-escape";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireSession } from "@/server/auth/session";
import { memoryStore, type MemoryTeamMember } from "@/server/demo/store";
import { isMemoryStore, isSupabaseConfigured } from "@/lib/env";
import {
  MODULE_ACCESS_OPTIONS,
  moduleAccessLabel,
  normaliseModuleAccesses,
  primaryModuleAccess,
  type ModuleAccess,
} from "@/lib/access";
import { appendAuditEvent } from "@/server/audit/log";

const accessValues = MODULE_ACCESS_OPTIONS.map((o) => o.value) as [
  ModuleAccess,
  ...ModuleAccess[],
];

const accessListSchema = z
  .array(z.enum(accessValues))
  .min(1, "Choose at least one module")
  .transform((list) => normaliseModuleAccesses(list))
  .refine((list) => list.length > 0, "Choose at least one module");

const addSchema = z.object({
  name: z.string().min(1).max(120),
  email: z.string().email(),
  moduleAccesses: accessListSchema,
});

export type TeamAddInput = {
  name: string;
  email: string;
  moduleAccesses: ModuleAccess[];
};

function assertOwner(session: Awaited<ReturnType<typeof requireSession>>) {
  if (session.role !== "owner" && session.role !== "admin") {
    throw new Error("Only the practice owner can manage the team");
  }
  if (!session.moduleAccesses.includes("full")) {
    throw new Error("Only full-access users can manage the team");
  }
}

/** Build the list from DB rows: prefer the array column, fall back to the legacy single value. */
function accessesFromRow(row: {
  module_accesses?: string[] | null;
  module_access?: string | null;
}): ModuleAccess[] {
  const fromArray = normaliseModuleAccesses(
    (row.module_accesses ?? []) as ModuleAccess[],
  );
  if (fromArray.length) return fromArray;
  const legacy = row.module_access
    ? normaliseModuleAccesses([row.module_access as ModuleAccess])
    : [];
  return legacy.length ? legacy : (["payroll"] as ModuleAccess[]);
}

function toMember(
  practiceId: string,
  m: {
    id: string;
    email?: string | null;
    display_name?: string | null;
    role?: string | null;
    module_access?: string | null;
    module_accesses?: string[] | null;
    created_at?: string | null;
  },
): MemoryTeamMember {
  return {
    id: m.id,
    practiceId,
    email: m.email ?? "",
    name: m.display_name ?? m.email ?? "Member",
    role: (m.role as MemoryTeamMember["role"]) ?? "practitioner",
    moduleAccesses: accessesFromRow(m),
    active: true,
    createdAt: m.created_at ?? new Date().toISOString(),
  };
}

export async function listTeamMembers(): Promise<MemoryTeamMember[]> {
  const session = await requireSession();
  assertOwner(session);

  if (isSupabaseConfigured()) {
    try {
      const { createClient } = await import("@/lib/supabase/server");
      const supabase = await createClient();
      const { data } = await supabase
        .from("practice_members")
        .select(
          "id, email, display_name, role, module_access, module_accesses, created_at",
        )
        .eq("practice_id", session.practiceId)
        .order("created_at", { ascending: true });
      const members = (data ?? []).map((m) => toMember(session.practiceId, m));

      const { data: invites } = await supabase
        .from("practice_team_invites")
        .select(
          "id, email, display_name, module_access, module_accesses, created_at, token",
        )
        .eq("practice_id", session.practiceId)
        .is("accepted_at", null)
        .order("created_at", { ascending: true });

      const pending = (invites ?? []).map((inv) => {
        const moduleAccesses = accessesFromRow(inv);
        return {
          id: `invite:${inv.token ?? inv.id}`,
          practiceId: session.practiceId,
          email: inv.email ?? "",
          name: inv.display_name ?? inv.email ?? "Invited",
          role: (moduleAccesses.includes("full")
            ? "admin"
            : "practitioner") as MemoryTeamMember["role"],
          moduleAccesses,
          active: false,
          createdAt: inv.created_at ?? new Date().toISOString(),
        } satisfies MemoryTeamMember;
      });

      return [...members, ...pending];
    } catch {
      /* fall through to memory */
    }
  }

  return memoryStore.teamMembers.filter(
    (m) => m.practiceId === session.practiceId && m.active,
  );
}

export async function addTeamMember(input: TeamAddInput) {
  const session = await requireSession();
  assertOwner(session);
  const data = addSchema.parse(input);
  const email = data.email.trim().toLowerCase();
  const name = data.name.trim();
  const accesses = data.moduleAccesses;
  const primary = primaryModuleAccess(accesses);
  const role = accesses.includes("full") ? "admin" : "practitioner";

  if (isSupabaseConfigured() && !isMemoryStore()) {
    const { createClient } = await import("@/lib/supabase/server");
    const supabase = await createClient();

    const { data: profile } = await supabase
      .from("profiles")
      .select("id, email, first_name, surname")
      .ilike("email", email)
      .maybeSingle();

    if (profile?.id) {
      const { data: existing } = await supabase
        .from("practice_members")
        .select("id")
        .eq("practice_id", session.practiceId)
        .eq("user_id", profile.id)
        .maybeSingle();
      if (existing) {
        throw new Error("A team member with this email already exists");
      }

      const { data: inserted, error } = await supabase
        .from("practice_members")
        .insert({
          practice_id: session.practiceId,
          user_id: profile.id,
          role,
          module_access: primary,
          module_accesses: accesses,
          email,
          display_name: name,
        })
        .select(
          "id, email, display_name, role, module_access, module_accesses, created_at",
        )
        .single();
      if (error) throw new Error(error.message);

      const member = toMember(session.practiceId, inserted);
      await appendAuditEvent({
        practiceId: session.practiceId,
        clientId: null,
        actorId: session.userId,
        action: "team.member_added",
        entityType: "team_member",
        entityId: member.id,
        detail: { email: member.email, moduleAccesses: member.moduleAccesses },
      });
      revalidatePath("/settings/team");
      revalidatePath("/settings/account");
      return member;
    }

    // Not registered yet — store invite and email a create-account link.
    const token = crypto.randomUUID().replace(/-/g, "");
    await supabase
      .from("practice_team_invites")
      .delete()
      .eq("practice_id", session.practiceId)
      .ilike("email", email)
      .is("accepted_at", null);
    const { error: insertInviteError } = await supabase
      .from("practice_team_invites")
      .insert({
        practice_id: session.practiceId,
        email,
        display_name: name,
        module_access: primary,
        module_accesses: accesses,
        invited_by: session.userId,
        token,
      });
    if (insertInviteError) throw new Error(insertInviteError.message);

    const appUrl = (
      process.env.NEXT_PUBLIC_APP_URL ?? "https://hydratax.uk"
    ).replace(/\/$/, "");
    const signupUrl = `${appUrl}/create-account?email=${encodeURIComponent(email)}&invite=${encodeURIComponent(token)}`;

    const { sendTransactionalEmail } = await import(
      "@/server/email/transactional"
    );
    const accessSummary = moduleAccessLabel(accesses);
    await sendTransactionalEmail({
      to: email,
      subject: `${session.practiceName} invited you to HydraTax`,
      text: `Hi ${name},\n\nYou have been invited to join ${session.practiceName} on HydraTax with access to: ${accessSummary}.\n\nSet your password to open your workspace:\n${signupUrl}\n\nYou can also turn on two-factor authentication afterwards from Account settings.`,
      html: `<h1 style="margin:0 0 12px 0;font-family:Georgia,'Times New Roman',serif;font-size:24px;font-weight:700;color:#111827;">You're invited to ${escapeHtml(session.practiceName)}</h1>
<p style="margin:0 0 14px 0;">Hi ${escapeHtml(name)},</p>
<p style="margin:0 0 14px 0;">You have been invited to join <strong>${escapeHtml(session.practiceName)}</strong> on HydraTax with access to <strong>${escapeHtml(accessSummary)}</strong>.</p>
<p style="margin:24px 0;">
  <a href="${escapeHtml(signupUrl)}" style="display:inline-block;background-color:#0f766e;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:12px 22px;border-radius:10px;">Set your password &amp; join</a>
</p>
<p style="margin:0 0 8px 0;font-size:13px;color:#4b5563;">This invitation is for <strong>${escapeHtml(email)}</strong>. You can turn on two-factor authentication afterwards from Account settings.</p>`,
    });

    await appendAuditEvent({
      practiceId: session.practiceId,
      clientId: null,
      actorId: session.userId,
      action: "team.member_invited",
      entityType: "team_invite",
      entityId: token,
      detail: { email, moduleAccesses: accesses },
    });
    revalidatePath("/settings/team");
    revalidatePath("/settings/account");

    return {
      id: `invite:${token}`,
      practiceId: session.practiceId,
      email,
      name,
      role,
      moduleAccesses: accesses,
      active: true,
      createdAt: new Date().toISOString(),
    } satisfies MemoryTeamMember;
  }

  if (
    memoryStore.teamMembers.some(
      (m) =>
        m.practiceId === session.practiceId &&
        m.email.toLowerCase() === email &&
        m.active,
    )
  ) {
    throw new Error("A team member with this email already exists");
  }

  const member: MemoryTeamMember = {
    id: crypto.randomUUID(),
    practiceId: session.practiceId,
    email,
    name,
    role,
    moduleAccesses: accesses,
    active: true,
    createdAt: new Date().toISOString(),
  };
  memoryStore.teamMembers.push(member);

  await appendAuditEvent({
    practiceId: session.practiceId,
    clientId: null,
    actorId: session.userId,
    action: "team.member_added",
    entityType: "team_member",
    entityId: member.id,
    detail: { email: member.email, moduleAccesses: member.moduleAccesses },
  });

  revalidatePath("/settings/team");
  revalidatePath("/settings/account");
  return member;
}

export async function updateTeamMemberAccess(
  memberId: string,
  moduleAccesses: ModuleAccess[],
) {
  const session = await requireSession();
  assertOwner(session);
  const accesses = normaliseModuleAccesses(moduleAccesses);
  if (!accesses.length) {
    throw new Error("Choose at least one module");
  }
  const primary = primaryModuleAccess(accesses);
  const role = accesses.includes("full") ? "admin" : "practitioner";

  if (isSupabaseConfigured() && !isMemoryStore()) {
    const { createClient } = await import("@/lib/supabase/server");
    const supabase = await createClient();
    const { data, error } = await supabase
      .from("practice_members")
      .update({
        module_access: primary,
        module_accesses: accesses,
        role,
      })
      .eq("id", memberId)
      .eq("practice_id", session.practiceId)
      // Never rewrite an owner's role/access from this screen (would demote them).
      .neq("role", "owner")
      .select(
        "id, email, display_name, role, module_access, module_accesses, created_at",
      )
      .single();
    if (error) throw new Error(error.message);
    revalidatePath("/settings/team");
    return toMember(session.practiceId, data);
  }

  const member = memoryStore.teamMembers.find(
    (m) => m.id === memberId && m.practiceId === session.practiceId,
  );
  if (!member) throw new Error("Team member not found");
  member.moduleAccesses = accesses;
  member.role = role;
  revalidatePath("/settings/team");
  return member;
}

export async function deactivateTeamMember(memberId: string) {
  const session = await requireSession();
  assertOwner(session);

  if (isSupabaseConfigured() && !isMemoryStore()) {
    const { createClient } = await import("@/lib/supabase/server");
    const supabase = await createClient();
    const { error } = await supabase
      .from("practice_members")
      .delete()
      .eq("id", memberId)
      .eq("practice_id", session.practiceId)
      .neq("user_id", session.userId);
    if (error) throw new Error(error.message);
    revalidatePath("/settings/team");
    return { ok: true as const };
  }

  const member = memoryStore.teamMembers.find(
    (m) => m.id === memberId && m.practiceId === session.practiceId,
  );
  if (!member) throw new Error("Team member not found");
  member.active = false;
  if (memoryStore.actingMemberId === memberId) {
    memoryStore.actingMemberId = null;
  }
  revalidatePath("/settings/team");
  return { ok: true as const };
}

/** Local demo: switch into a sub-account to verify module limits */
export async function actAsTeamMember(memberId: string | null) {
  const session = await requireSession();
  if (!session.local && session.role !== "owner") {
    throw new Error("Only available for practice owners");
  }
  if (memberId) {
    const member = memoryStore.teamMembers.find(
      (m) =>
        m.id === memberId &&
        m.practiceId === session.practiceId &&
        m.active,
    );
    if (!member) throw new Error("Team member not found");
    memoryStore.actingMemberId = memberId;
  } else {
    memoryStore.actingMemberId = null;
  }
  revalidatePath("/");
  revalidatePath("/settings/team");
  revalidatePath("/clients");
  return { ok: true as const };
}

export async function getActingMemberId() {
  await requireSession();
  return memoryStore.actingMemberId;
}
