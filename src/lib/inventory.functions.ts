import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const inventoryAdjustmentSchema = z.object({
  itemId: z.string().uuid(),
  movementType: z.enum(["received", "issued", "adjustment"]),
  quantityChange: z.number().finite().refine((value) => value !== 0),
  referenceNumber: z.string().max(120).optional(),
  notes: z.string().max(1000).optional(),
});

export const adjustInventory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((input) => inventoryAdjustmentSchema.parse(input))
  .handler(async ({ data, context }) => {
       const { data: canManageStock, error: roleError } = await context.supabase.rpc(
      "has_admin_permission",
      { _permission_key: "inventory.manage" },
    );

    if (roleError || canManageStock !== true) {
      throw new Error("You do not have permission to change stock.");
    }


    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const rpcArguments = {
      _actor_user_id: context.userId,
      _item_id: data.itemId,
      _movement_type: data.movementType,
      _quantity_change: data.quantityChange,
      ...(data.referenceNumber?.trim()
        ? { _reference_number: data.referenceNumber.trim() }
        : {}),
      ...(data.notes?.trim() ? { _notes: data.notes.trim() } : {}),
    };
    const { data: transactionId, error } = await supabaseAdmin.rpc("adjust_inventory", {
      ...rpcArguments,
    });

    if (error || !transactionId) {
      throw new Error("The stock change could not be saved. Check the quantity and try again.");
    }

    return { transactionId };
  });
