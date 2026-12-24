import { createServerFn } from "@tanstack/react-start";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  ADMIN_PERMISSION_KEYS,
  inviteAdminSchema,
  removeAdminSchema,
  updateAdminSchema,
  type AdminPermissionKey,
} from "@/lib/admin-access";

export type AdminMember = {
  userId: string;
  email: string;
  displayName: string | null;
  isSuperAdmin: boolean;
  permissions: AdminPermissionKey[];
};

const PERMISSION_KEY_SET = new Set<string>(ADMIN_PERMISSION_KEYS);

async function assertSuperAdmin(supabase: {
  rpc: (fn: "is_project_super_admin") => PromiseLike<{ data: boolean | null; error: unknown }>;
}) {
  const { data, error } = await supabase.rpc("is_project_super_admin");
  if (error || data !== true) {
    throw new Error("Only the Super Admin can manage administrator access.");
  }
}

export const listAdminMembers = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }): Promise<AdminMember[]> => {
    await assertSuperAdmin(context.supabase);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const [rolesResult, permissionsResult, usersResult] = await Promise.all([
      supabaseAdmin.from("user_roles").select("user_id").eq("role", "admin"),
      supabaseAdmin.from("admin_permissions").select("user_id, permission_key"),
      supabaseAdmin.auth.admin.listUsers({ page: 1, perPage: 200 }),
    ]);

    if (rolesResult.error || permissionsResult.error || usersResult.error) {
      throw new Error("Could not load administrator accounts.");
    }

    const adminIds = [...new Set((rolesResult.data ?? []).map((r) => r.user_id))];
    const userById = new Map(usersResult.data.users.map((u) => [u.id, u]));
    const permsByUser = new Map<string, string[]>();

    for (const row of permissionsResult.data ?? []) {
      const list = permsByUser.get(row.user_id) ?? [];
      list.push(row.permission_key);
      permsByUser.set(row.user_id, list);
    }

    return adminIds
      .map((userId) => {
        const user = userById.get(userId);
        const rawPerms = permsByUser.get(userId) ?? [];
        const isSuperAdmin = rawPerms.includes("admin.manage");
        const permissions = rawPerms.filter((p): p is AdminPermissionKey =>
          PERMISSION_KEY_SET.has(p),
        );
        const fullName =
          typeof user?.user_metadata?.["full_name"] === "string"
            ? user.user_metadata["full_name"]
            : null;

        return {
          userId,
          email: user?.email ?? "Unknown email",
          displayName: fullName,
          isSuperAdmin,
          permissions,
        };
      })
      .sort((a, b) => a.email.localeCompare(b.email));
  });

export const inviteAdminMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => inviteAdminSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context.supabase);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: usersPage, error: listError } = await supabaseAdmin.auth.admin.listUsers({
      page: 1,
      perPage: 200,
    });
    if (listError) {
      throw new Error("Could not look up accounts.");
    }

    let targetUserId =
      usersPage.users.find((u) => u.email?.toLowerCase() === data.email)?.id ?? null;

    if (!targetUserId) {
      const { data: invited, error: inviteError } =
        await supabaseAdmin.auth.admin.inviteUserByEmail(data.email);
      if (inviteError || !invited.user) {
        throw new Error(inviteError?.message ?? "Could not invite this email address.");
      }
      targetUserId = invited.user.id;
    }

    const { error: rpcError } = await supabaseAdmin.rpc("set_admin_access", {
      _user_id: targetUserId,
      _permission_keys: data.permissions,
      _grant_admin: true,
      _granted_by: context.userId,
    });

    if (rpcError) {
      throw new Error(rpcError.message);
    }

    return { userId: targetUserId };
  });

export const updateAdminPermissions = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => updateAdminSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context.supabase);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { error } = await supabaseAdmin.rpc("set_admin_access", {
      _user_id: data.userId,
      _permission_keys: data.permissions,
      _grant_admin: true,
      _granted_by: context.userId,
    });

    if (error) {
      throw new Error(error.message);
    }

    return { ok: true };
  });

export const removeAdminMember = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => removeAdminSchema.parse(input))
  .handler(async ({ data, context }) => {
    await assertSuperAdmin(context.supabase);
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { error } = await supabaseAdmin.rpc("set_admin_access", {
      _user_id: data.userId,
      _permission_keys: [],
      _grant_admin: false,
      _granted_by: context.userId,
    });

    if (error) {
      throw new Error(error.message);
    }

    return { ok: true };
  });
