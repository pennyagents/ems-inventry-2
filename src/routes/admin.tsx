import { useCallback, useEffect, useMemo, useState } from "react";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeftRight,
  Building2,
  Package,
  ShieldCheck,
  Tags,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { ADMIN_PERMISSION_OPTIONS, type AdminPermissionKey } from "@/lib/admin-access";
import {
  inviteAdminMember,
  listAdminMembers,
  removeAdminMember,
  updateAdminPermissions,
  type AdminMember,
} from "@/lib/admin.functions";
import { getStockStatus } from "@/lib/inventory";
import { adjustInventory } from "@/lib/inventory.functions";

type SupplierRow = Tables<"suppliers">;
type CatalogItemRow = Tables<"catalog_items">;
type TransactionRow = Tables<"inventory_transactions">;
type MovementType = "received" | "issued" | "adjustment";

type CategoryRow = {
  id: string;
  name: string;
  description: string | null;
  is_active: boolean;
};

type UnitRow = {
  id: string;
  name: string;
  symbol: string | null;
  is_active: boolean;
};

type AdminSection = "suppliers" | "catalog" | "taxonomy" | "stock" | "admins";

type AdminAccess = {
  isAdmin: boolean;
  isSuperAdmin: boolean;
  permissions: Set<string>;
};

export const Route = createFileRoute("/admin")({
  ssr: false,
  head: () => ({
    meta: [
      { title: "Administration | Supply Ledger" },
      { name: "description", content: "Manage suppliers, catalog items, stock, and admins." },
      { property: "og:title", content: "Administration | Supply Ledger" },
      {
        property: "og:description",
        content: "Manage suppliers, catalog items, stock, and admins.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AdminPage,
});

function AdminPage() {
  const navigate = useNavigate();
  const queryClient = useQueryClient();

  const [loading, setLoading] = useState(true);
  const [access, setAccess] = useState<AdminAccess | null>(null);
  const [notice, setNotice] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const [suppliers, setSuppliers] = useState<SupplierRow[]>([]);
  const [items, setItems] = useState<CatalogItemRow[]>([]);
  const [categories, setCategories] = useState<CategoryRow[]>([]);
  const [units, setUnits] = useState<UnitRow[]>([]);
  const [transactions, setTransactions] = useState<TransactionRow[]>([]);
  const [admins, setAdmins] = useState<AdminMember[]>([]);
  const [activeTab, setActiveTab] = useState<AdminSection | null>(null);

  // Category form
  const [editingCategoryId, setEditingCategoryId] = useState<string | null>(null);
  const [categoryName, setCategoryName] = useState("");
  const [categoryDescription, setCategoryDescription] = useState("");
  const [categoryActive, setCategoryActive] = useState(true);

  // Unit form
  const [editingUnitId, setEditingUnitId] = useState<string | null>(null);
  const [unitName, setUnitName] = useState("");
  const [unitSymbol, setUnitSymbol] = useState("");
  const [unitActive, setUnitActive] = useState(true);

  // Supplier form
  const [editingSupplierId, setEditingSupplierId] = useState<string | null>(null);
  const [supplierName, setSupplierName] = useState("");
  const [supplierCategory, setSupplierCategory] = useState("");
  const [supplierContact, setSupplierContact] = useState("");
  const [supplierEmail, setSupplierEmail] = useState("");
  const [supplierPhone, setSupplierPhone] = useState("");
  const [supplierWebsite, setSupplierWebsite] = useState("");
  const [supplierAddress, setSupplierAddress] = useState("");
  const [supplierDescription, setSupplierDescription] = useState("");
  const [supplierActive, setSupplierActive] = useState(true);

  // Catalog form
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [itemSupplierId, setItemSupplierId] = useState("");
  const [itemType, setItemType] = useState<"product" | "service">("product");
  const [itemName, setItemName] = useState("");
  const [itemSku, setItemSku] = useState("");
  const [itemCategory, setItemCategory] = useState("");
  const [itemUnit, setItemUnit] = useState("unit");
  const [itemReorderPoint, setItemReorderPoint] = useState("0");
  const [itemDescription, setItemDescription] = useState("");
  const [itemActive, setItemActive] = useState(true);

  // Stock adjustment form
  const [stockItemId, setStockItemId] = useState("");
  const [movementType, setMovementType] = useState<MovementType>("received");
  const [quantityChange, setQuantityChange] = useState("");
  const [referenceNumber, setReferenceNumber] = useState("");
  const [stockNotes, setStockNotes] = useState("");

  // Admin invite form
  const [inviteEmail, setInviteEmail] = useState("");
  const [invitePermissions, setInvitePermissions] = useState<AdminPermissionKey[]>([
    "suppliers.manage",
    "catalog.manage",
    "inventory.read",
  ]);

  const canManageSuppliers =
    Boolean(access?.isSuperAdmin) || Boolean(access?.permissions.has("suppliers.manage"));
  const canManageCatalog =
    Boolean(access?.isSuperAdmin) || Boolean(access?.permissions.has("catalog.manage"));
  const canReadInventory =
    Boolean(access?.isSuperAdmin) || Boolean(access?.permissions.has("inventory.read"));
  const canManageInventory =
    Boolean(access?.isSuperAdmin) || Boolean(access?.permissions.has("inventory.manage"));

  const loadData = useCallback(async (nextAccess: AdminAccess) => {
    const [supplierRes, itemRes, categoryRes, unitRes] = await Promise.all([
      supabase.from("suppliers").select("*").order("name"),
      supabase.from("catalog_items").select("*").order("name"),
      supabase.from("categories").select("*").order("name"),
      supabase.from("units").select("*").order("name"),
    ]);

    if (supplierRes.data) setSuppliers(supplierRes.data);
    if (itemRes.data) setItems(itemRes.data);
    if (categoryRes.data) setCategories(categoryRes.data);
    if (unitRes.data) setUnits(unitRes.data);

    if (nextAccess.isSuperAdmin || nextAccess.permissions.has("inventory.read")) {
      const txRes = await supabase
        .from("inventory_transactions")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(100);
      if (txRes.data) setTransactions(txRes.data);
    }

    if (nextAccess.isSuperAdmin) {
      const list = await listAdminMembers();
      setAdmins(list);
    }
  }, []);

  useEffect(() => {
    let active = true;

    async function init() {
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        if (active) await navigate({ to: "/auth", search: { from: "admin" }, replace: true });
        return;
      }

      const [roleRes, permRes, superRes] = await Promise.all([
        supabase
          .from("user_roles")
          .select("role")
          .eq("user_id", user.id)
          .eq("role", "admin")
          .maybeSingle(),
        supabase.from("admin_permissions").select("permission_key").eq("user_id", user.id),
        supabase.rpc("is_project_super_admin"),
      ]);

      const permissions = new Set((permRes.data ?? []).map((row) => row.permission_key));
      const isSuperAdmin = superRes.data === true;
      const isAdmin = roleRes.data?.role === "admin" || isSuperAdmin;
      const nextAccess: AdminAccess = { isAdmin, isSuperAdmin, permissions };

      if (!active) return;
      setAccess(nextAccess);

      if (isAdmin) {
        try {
          await loadData(nextAccess);
        } catch (err) {
          setNotice({
            kind: "error",
            text: err instanceof Error ? err.message : "Could not load admin data.",
          });
        }
      }
      setLoading(false);
    }

    void init();
    return () => {
      active = false;
    };
  }, [loadData, navigate]);

  const supplierNameById = useMemo(
    () => new Map(suppliers.map((s) => [s.id, s.name])),
    [suppliers],
  );
  const itemById = useMemo(() => new Map(items.map((i) => [i.id, i])), [items]);
  const productItems = useMemo(
    () => items.filter((item) => item.item_type === "product"),
    [items],
  );

  async function refresh() {
    if (!access) return;
    await loadData(access);
    await queryClient.invalidateQueries({ queryKey: ["supplier-directory"] });
  }

  function resetCategoryForm() {
    setEditingCategoryId(null);
    setCategoryName("");
    setCategoryDescription("");
    setCategoryActive(true);
  }

  function startEditCategory(category: CategoryRow) {
    setEditingCategoryId(category.id);
    setCategoryName(category.name);
    setCategoryDescription(category.description ?? "");
    setCategoryActive(category.is_active);
  }

  async function handleSaveCategory(event: React.FormEvent) {
    event.preventDefault();
    setNotice(null);
    const payload = {
      name: categoryName.trim(),
      description: categoryDescription.trim() || null,
      is_active: categoryActive,
    };
    const { error } = editingCategoryId
      ? await supabase.from("categories").update(payload).eq("id", editingCategoryId)
      : await supabase.from("categories").insert(payload);

    if (error) {
      setNotice({ kind: "error", text: error.message });
      return;
    }
    resetCategoryForm();
    await refresh();
    setNotice({ kind: "ok", text: editingCategoryId ? "Category updated." : "Category created." });
  }

  function resetUnitForm() {
    setEditingUnitId(null);
    setUnitName("");
    setUnitSymbol("");
    setUnitActive(true);
  }

  function startEditUnit(unit: UnitRow) {
    setEditingUnitId(unit.id);
    setUnitName(unit.name);
    setUnitSymbol(unit.symbol ?? "");
    setUnitActive(unit.is_active);
  }

  async function handleSaveUnit(event: React.FormEvent) {
    event.preventDefault();
    setNotice(null);
    const payload = {
      name: unitName.trim(),
      symbol: unitSymbol.trim() || null,
      is_active: unitActive,
    };
    const { error } = editingUnitId
      ? await supabase.from("units").update(payload).eq("id", editingUnitId)
      : await supabase.from("units").insert(payload);

    if (error) {
      setNotice({ kind: "error", text: error.message });
      return;
    }
    resetUnitForm();
    await refresh();
    setNotice({ kind: "ok", text: editingUnitId ? "Unit updated." : "Unit created." });
  }

  function resetSupplierForm() {
    setEditingSupplierId(null);
    setSupplierName("");
    setSupplierCategory("");
    setSupplierContact("");
    setSupplierEmail("");
    setSupplierPhone("");
    setSupplierWebsite("");
    setSupplierAddress("");
    setSupplierDescription("");
    setSupplierActive(true);
  }

  function startEditSupplier(supplier: SupplierRow) {
    setEditingSupplierId(supplier.id);
    setSupplierName(supplier.name);
    setSupplierCategory(supplier.category ?? "");
    setSupplierContact(supplier.contact_name ?? "");
    setSupplierEmail(supplier.email ?? "");
    setSupplierPhone(supplier.phone ?? "");
    setSupplierWebsite(supplier.website ?? "");
    setSupplierAddress(supplier.address ?? "");
    setSupplierDescription(supplier.description ?? "");
    setSupplierActive(supplier.is_active);
  }

  async function handleSaveSupplier(event: React.FormEvent) {
    event.preventDefault();
    setNotice(null);

    const payload = {
      name: supplierName.trim(),
      category: supplierCategory.trim() || null,
      contact_name: supplierContact.trim() || null,
      email: supplierEmail.trim() || null,
      phone: supplierPhone.trim() || null,
      website: supplierWebsite.trim() || null,
      address: supplierAddress.trim() || null,
      description: supplierDescription.trim() || null,
      is_active: supplierActive,
    };

    const { error } = editingSupplierId
      ? await supabase.from("suppliers").update(payload).eq("id", editingSupplierId)
      : await supabase.from("suppliers").insert(payload);

    if (error) {
      setNotice({ kind: "error", text: error.message });
      return;
    }

    resetSupplierForm();
    await refresh();
    setNotice({ kind: "ok", text: editingSupplierId ? "Supplier updated." : "Supplier created." });
  }

  function resetItemForm() {
    setEditingItemId(null);
    setItemSupplierId("");
    setItemType("product");
    setItemName("");
    setItemSku("");
    setItemCategory("");
    setItemUnit("unit");
    setItemReorderPoint("0");
    setItemDescription("");
    setItemActive(true);
  }

  function startEditItem(item: CatalogItemRow) {
    setEditingItemId(item.id);
    setItemSupplierId(item.supplier_id);
    setItemType(item.item_type);
    setItemName(item.name);
    setItemSku(item.sku ?? "");
    setItemCategory(item.category ?? "");
    setItemUnit(item.unit);
    setItemReorderPoint(String(item.reorder_point));
    setItemDescription(item.description ?? "");
    setItemActive(item.is_active);
  }

  async function handleSaveItem(event: React.FormEvent) {
    event.preventDefault();
    setNotice(null);

    const payload = {
      supplier_id: itemSupplierId,
      item_type: itemType,
      name: itemName.trim(),
      sku: itemSku.trim() || null,
      category: itemCategory.trim() || null,
      unit: itemUnit.trim() || "unit",
      reorder_point: Math.max(0, Number(itemReorderPoint) || 0),
      description: itemDescription.trim() || null,
      is_active: itemActive,
    };

    const { error } = editingItemId
      ? await supabase.from("catalog_items").update(payload).eq("id", editingItemId)
      : await supabase.from("catalog_items").insert(payload);

    if (error) {
      setNotice({ kind: "error", text: error.message });
      return;
    }

    resetItemForm();
    await refresh();
    setNotice({ kind: "ok", text: editingItemId ? "Item updated." : "Item added." });
  }

  async function handleAdjustStock(event: React.FormEvent) {
    event.preventDefault();
    setNotice(null);

    const raw = Number(quantityChange);
    if (!Number.isFinite(raw) || raw === 0) {
      setNotice({ kind: "error", text: "Enter a non-zero quantity." });
      return;
    }

    const signedQuantity =
      movementType === "received"
        ? Math.abs(raw)
        : movementType === "issued"
          ? -Math.abs(raw)
          : raw;

    try {
      await adjustInventory({
        data: {
          itemId: stockItemId,
          movementType,
          quantityChange: signedQuantity,
          ...(referenceNumber.trim() ? { referenceNumber: referenceNumber.trim() } : {}),
          ...(stockNotes.trim() ? { notes: stockNotes.trim() } : {}),
        },
      });
      setQuantityChange("");
      setReferenceNumber("");
      setStockNotes("");
      await refresh();
      setNotice({ kind: "ok", text: "Stock updated." });
    } catch (err) {
      setNotice({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not update stock.",
      });
    }
  }

  async function handleInviteAdmin(event: React.FormEvent) {
    event.preventDefault();
    setNotice(null);
    try {
      await inviteAdminMember({
        data: { email: inviteEmail.trim(), permissions: invitePermissions },
      });
      setInviteEmail("");
      await refresh();
      setNotice({ kind: "ok", text: "Administrator access updated." });
    } catch (err) {
      setNotice({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not invite administrator.",
      });
    }
  }

  async function handleTogglePermission(member: AdminMember, key: AdminPermissionKey) {
    const next = member.permissions.includes(key)
      ? member.permissions.filter((p) => p !== key)
      : [...member.permissions, key];

    setNotice(null);
    try {
      await updateAdminPermissions({ data: { userId: member.userId, permissions: next } });
      await refresh();
      setNotice({ kind: "ok", text: `Updated permissions for ${member.email}.` });
    } catch (err) {
      setNotice({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not update permissions.",
      });
    }
  }

  async function handleRemoveAdmin(member: AdminMember) {
    setNotice(null);
    try {
      await removeAdminMember({ data: { userId: member.userId } });
      await refresh();
      setNotice({ kind: "ok", text: `Removed admin access for ${member.email}.` });
    } catch (err) {
      setNotice({
        kind: "error",
        text: err instanceof Error ? err.message : "Could not remove administrator.",
      });
    }
  }

  if (loading) {
    return (
      <main className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6" aria-busy="true">
        Checking administrator access…
      </main>
    );
  }

  if (!access?.isAdmin) {
    return (
      <main className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6">
        <h1 className="text-2xl font-semibold text-foreground">Access restricted</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Administrator access is required to open this area.
        </p>
        <Button asChild className="mt-6" variant="outline">
          <Link to="/">Back to suppliers</Link>
        </Button>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-10 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.12em] text-primary">
            Supply Ledger
          </p>
          <h1 className="mt-1 text-3xl font-semibold text-foreground">Administration</h1>
        </div>
        <Button asChild variant="outline">
          <Link to="/">View public directory</Link>
        </Button>
      </div>

      {notice && (
        <div
          className={`mt-6 rounded-md border px-4 py-3 text-sm ${
            notice.kind === "error"
              ? "border-destructive/40 bg-destructive/10 text-destructive"
              : "border-primary/30 bg-primary/10 text-foreground"
          }`}
        >
          {notice.text}
        </div>
      )}

      <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
        {canManageSuppliers && (
          <AdminSectionCard
            active={activeTab === "suppliers"}
            count={suppliers.length}
            gradient="from-tone-emerald to-tone-emerald-end"
            icon={<Building2 className="size-5" aria-hidden="true" />}
            label="Suppliers"
            subtitle="Vendors & contacts"
            onClick={() =>
              setActiveTab((current) => (current === "suppliers" ? null : "suppliers"))
            }
          />
        )}
        {canManageCatalog && (
          <AdminSectionCard
            active={activeTab === "catalog"}
            count={items.length}
            gradient="from-tone-sky to-tone-sky-end"
            icon={<Package className="size-5" aria-hidden="true" />}
            label="Products & Services"
            subtitle="Catalog items"
            onClick={() => setActiveTab((current) => (current === "catalog" ? null : "catalog"))}
          />
        )}
        {canManageCatalog && (
          <AdminSectionCard
            active={activeTab === "taxonomy"}
            count={categories.length + units.length}
            gradient="from-tone-violet to-tone-violet-end"
            icon={<Tags className="size-5" aria-hidden="true" />}
            label="Categories & Units"
            subtitle={`${categories.length} cat · ${units.length} unit`}
            onClick={() =>
              setActiveTab((current) => (current === "taxonomy" ? null : "taxonomy"))
            }
          />
        )}
        {(canReadInventory || canManageInventory) && (
          <AdminSectionCard
            active={activeTab === "stock"}
            count={transactions.length}
            gradient="from-tone-amber to-tone-amber-end"
            icon={<ArrowLeftRight className="size-5" aria-hidden="true" />}
            label="Stock & History"
            subtitle="Movements ledger"
            onClick={() => setActiveTab((current) => (current === "stock" ? null : "stock"))}
          />
        )}
        {access.isSuperAdmin && (
          <AdminSectionCard
            active={activeTab === "admins"}
            count={admins.length}
            gradient="from-tone-rose to-tone-rose-end"
            icon={<ShieldCheck className="size-5" aria-hidden="true" />}
            label="Administrators"
            subtitle="Roles & access"
            onClick={() => setActiveTab((current) => (current === "admins" ? null : "admins"))}
          />
        )}
      </div>

      {activeTab !== null && (
        <section className="mt-6 space-y-4" aria-label="Selected administration section">
          <div className="flex justify-end">
            <Button type="button" variant="outline" onClick={() => setActiveTab(null)}>
              Close details
            </Button>
          </div>
          <Tabs
            value={activeTab}
            onValueChange={(value) => setActiveTab(value as AdminSection)}
            className="space-y-6"
          >
        {canManageSuppliers && (
          <TabsContent value="suppliers" className="space-y-6">
            <form
              onSubmit={handleSaveSupplier}
              className="grid gap-4 rounded-lg border bg-card p-5 sm:grid-cols-2"
            >
              <h2 className="text-lg font-semibold sm:col-span-2">
                {editingSupplierId ? "Edit supplier" : "Add supplier"}
              </h2>
              <div className="space-y-1.5">
                <Label htmlFor="supplier-name">Name *</Label>
                <Input
                  id="supplier-name"
                  required
                  value={supplierName}
                  onChange={(e) => setSupplierName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="supplier-category">Category</Label>
                <Input
                  id="supplier-category"
                  value={supplierCategory}
                  onChange={(e) => setSupplierCategory(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="supplier-contact">Contact person</Label>
                <Input
                  id="supplier-contact"
                  value={supplierContact}
                  onChange={(e) => setSupplierContact(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="supplier-email">Email</Label>
                <Input
                  id="supplier-email"
                  type="email"
                  value={supplierEmail}
                  onChange={(e) => setSupplierEmail(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="supplier-phone">Phone</Label>
                <Input
                  id="supplier-phone"
                  value={supplierPhone}
                  onChange={(e) => setSupplierPhone(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="supplier-website">Website</Label>
                <Input
                  id="supplier-website"
                  value={supplierWebsite}
                  onChange={(e) => setSupplierWebsite(e.target.value)}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="supplier-address">Address</Label>
                <Input
                  id="supplier-address"
                  value={supplierAddress}
                  onChange={(e) => setSupplierAddress(e.target.value)}
                />
              </div>
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="supplier-description">Description</Label>
                <Textarea
                  id="supplier-description"
                  value={supplierDescription}
                  onChange={(e) => setSupplierDescription(e.target.value)}
                />
              </div>
              <div className="flex items-center gap-2 sm:col-span-2">
                <Switch
                  id="supplier-active"
                  checked={supplierActive}
                  onCheckedChange={setSupplierActive}
                />
                <Label htmlFor="supplier-active">Visible in public directory</Label>
              </div>
              <div className="flex gap-2 sm:col-span-2">
                <Button type="submit">
                  {editingSupplierId ? "Save changes" : "Add supplier"}
                </Button>
                {editingSupplierId && (
                  <Button type="button" variant="outline" onClick={resetSupplierForm}>
                    Cancel
                  </Button>
                )}
              </div>
            </form>

            <div className="overflow-x-auto rounded-lg border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Name</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Contact</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {suppliers.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={5} className="text-center text-muted-foreground">
                        No suppliers yet.
                      </TableCell>
                    </TableRow>
                  ) : (
                    suppliers.map((s) => (
                      <TableRow key={s.id}>
                        <TableCell className="font-medium">{s.name}</TableCell>
                        <TableCell>{s.category ?? "—"}</TableCell>
                        <TableCell>{s.contact_name ?? s.email ?? "—"}</TableCell>
                        <TableCell>
                          <Badge variant={s.is_active ? "default" : "secondary"}>
                            {s.is_active ? "Active" : "Hidden"}
                          </Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button size="sm" variant="outline" onClick={() => startEditSupplier(s)}>
                            Edit
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
            </div>
          </TabsContent>
        )}

        {canManageCatalog && (
          <TabsContent value="catalog" className="space-y-6">
            <form
              onSubmit={handleSaveItem}
              className="grid gap-4 rounded-lg border bg-card p-5 sm:grid-cols-2"
            >
              <h2 className="text-lg font-semibold sm:col-span-2">
                {editingItemId ? "Edit item" : "Add product or service"}
              </h2>
              <div className="space-y-1.5">
                <Label htmlFor="item-supplier">Supplier *</Label>
                <select
                  id="item-supplier"
                  required
                  value={itemSupplierId}
                  onChange={(e) => setItemSupplierId(e.target.value)}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="">Select supplier…</option>
                  {suppliers.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="item-type">Type *</Label>
                <select
                  id="item-type"
                  value={itemType}
                  onChange={(e) => setItemType(e.target.value as "product" | "service")}
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                >
                  <option value="product">Product</option>
                  <option value="service">Service</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="item-name">Name *</Label>
                <Input
                  id="item-name"
                  required
                  value={itemName}
                  onChange={(e) => setItemName(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="item-sku">SKU</Label>
                <Input
                  id="item-sku"
                  value={itemSku}
                  onChange={(e) => setItemSku(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="item-category">Category</Label>
                <select
                  id="item-category"
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={itemCategory}
                  onChange={(e) => setItemCategory(e.currentTarget.value)}
                >
                  <option value="">Select category</option>
                  {categories
                    .filter((cat) => cat.is_active || cat.name === itemCategory)
                    .map((cat) => (
                      <option key={cat.id} value={cat.name}>
                        {cat.name}
                      </option>
                    ))}
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="item-unit">Unit *</Label>
                <select
                  id="item-unit"
                  required
                  className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  value={itemUnit}
                  onChange={(e) => setItemUnit(e.currentTarget.value)}
                >
                  <option value="">Select unit</option>
                  {units
                    .filter((unit) => unit.is_active || (unit.symbol || unit.name) === itemUnit)
                    .map((unit) => {
                      const val = unit.symbol || unit.name;
                      return (
                        <option key={unit.id} value={val}>
                          {unit.name} ({val})
                        </option>
                      );
                    })}
                </select>
              </div>

              {itemType === "product" && (
                <div className="space-y-1.5">
                  <Label htmlFor="item-reorder">Reorder point</Label>
                  <Input
                    id="item-reorder"
                    type="number"
                    min="0"
                    step="any"
                    value={itemReorderPoint}
                    onChange={(e) => setItemReorderPoint(e.target.value)}
                  />
                </div>
              )}
              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="item-description">Description</Label>
                <Textarea
                  id="item-description"
                  value={itemDescription}
                  onChange={(e) => setItemDescription(e.target.value)}
                />
              </div>
              <div className="flex items-center gap-2 sm:col-span-2">
                <Switch
                  id="item-active"
                  checked={itemActive}
                  onCheckedChange={setItemActive}
                />
                <Label htmlFor="item-active">Active in catalog</Label>
              </div>
              <div className="flex gap-2 sm:col-span-2">
                <Button type="submit">{editingItemId ? "Save changes" : "Add item"}</Button>
                {editingItemId && (
                  <Button type="button" variant="outline" onClick={resetItemForm}>
                    Cancel
                  </Button>
                )}
              </div>
            </form>

            <div className="overflow-x-auto rounded-lg border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Item</TableHead>
                    <TableHead>Supplier</TableHead>
                    <TableHead>Type</TableHead>
                    <TableHead>Stock</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {items.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={6} className="text-center text-muted-foreground">
                        No products or services yet.
                      </TableCell>
                    </TableRow>
                  ) : (
                    items.map((item) => {
                      const status = getStockStatus(item);
                      return (
                        <TableRow key={item.id}>
                          <TableCell className="font-medium">{item.name}</TableCell>
                          <TableCell>{supplierNameById.get(item.supplier_id) ?? "—"}</TableCell>
                          <TableCell className="capitalize">{item.item_type}</TableCell>
                          <TableCell>
                            {item.item_type === "product"
                              ? `${item.quantity_on_hand} ${item.unit}`
                              : "—"}
                          </TableCell>
                          <TableCell>
                            <Badge variant={status === "out" ? "destructive" : "secondary"}>
                              {status === "service"
                                ? "Service"
                                : status === "out"
                                  ? "Out of stock"
                                  : status === "low"
                                    ? "Low stock"
                                    : "In stock"}
                            </Badge>
                          </TableCell>
                          <TableCell className="text-right">
                            <Button size="sm" variant="outline" onClick={() => startEditItem(item)}>
                              Edit
                            </Button>
                          </TableCell>
                        </TableRow>
                      );
                    })
                  )}
                </TableBody>
              </Table>
            </div>
          </TabsContent>
        )}

        {canManageCatalog && (
          <TabsContent value="taxonomy" className="mt-6 grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Categories */}
            <div className="rounded-2xl border bg-card p-5 shadow-sm">
              <h2 className="text-lg font-semibold">
                {editingCategoryId ? "Edit Category" : "Create Category"}
              </h2>
              <form onSubmit={handleSaveCategory} className="mt-4 space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="cat-name">Category name *</Label>
                  <Input
                    id="cat-name"
                    required
                    value={categoryName}
                    onChange={(e) => setCategoryName(e.currentTarget.value)}
                    placeholder="e.g. Packaging"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cat-desc">Description</Label>
                  <Textarea
                    id="cat-desc"
                    value={categoryDescription}
                    onChange={(e) => setCategoryDescription(e.currentTarget.value)}
                    placeholder="Optional description"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Switch
                    id="cat-active"
                    checked={categoryActive}
                    onCheckedChange={setCategoryActive}
                  />
                  <Label htmlFor="cat-active">Active</Label>
                </div>
                <div className="flex gap-2">
                  <Button type="submit">
                    {editingCategoryId ? "Update category" : "Create category"}
                  </Button>
                  {editingCategoryId ? (
                    <Button type="button" variant="outline" onClick={resetCategoryForm}>
                      Cancel
                    </Button>
                  ) : null}
                </div>
              </form>

              <div className="mt-5 divide-y border-t">
                {categories.length === 0 ? (
                  <p className="py-4 text-sm text-muted-foreground">No categories yet.</p>
                ) : (
                  categories.map((cat) => (
                    <div key={cat.id} className="flex items-center justify-between gap-2 py-2.5">
                      <div>
                        <p className="text-sm font-medium">{cat.name}</p>
                        {cat.description ? (
                          <p className="text-xs text-muted-foreground">{cat.description}</p>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant={cat.is_active ? "default" : "secondary"}>
                          {cat.is_active ? "Active" : "Hidden"}
                        </Badge>
                        <Button size="sm" variant="outline" onClick={() => startEditCategory(cat)}>
                          Edit
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Units */}
            <div className="rounded-2xl border bg-card p-5 shadow-sm">
              <h2 className="text-lg font-semibold">
                {editingUnitId ? "Edit Unit" : "Create Unit"}
              </h2>
              <form onSubmit={handleSaveUnit} className="mt-4 space-y-3">
                <div className="space-y-1.5">
                  <Label htmlFor="unit-name">Unit name *</Label>
                  <Input
                    id="unit-name"
                    required
                    value={unitName}
                    onChange={(e) => setUnitName(e.currentTarget.value)}
                    placeholder="e.g. box, piece, hour"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="unit-symbol">Short symbol</Label>
                  <Input
                    id="unit-symbol"
                    value={unitSymbol}
                    onChange={(e) => setUnitSymbol(e.currentTarget.value)}
                    placeholder="e.g. pcs, kg, hr"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <Switch id="unit-active" checked={unitActive} onCheckedChange={setUnitActive} />
                  <Label htmlFor="unit-active">Active</Label>
                </div>
                <div className="flex gap-2">
                  <Button type="submit">{editingUnitId ? "Update unit" : "Create unit"}</Button>
                  {editingUnitId ? (
                    <Button type="button" variant="outline" onClick={resetUnitForm}>
                      Cancel
                    </Button>
                  ) : null}
                </div>
              </form>

              <div className="mt-5 divide-y border-t">
                {units.length === 0 ? (
                  <p className="py-4 text-sm text-muted-foreground">No units yet.</p>
                ) : (
                  units.map((unit) => (
                    <div key={unit.id} className="flex items-center justify-between gap-2 py-2.5">
                      <div>
                        <p className="text-sm font-medium">{unit.name}</p>
                        <p className="text-xs text-muted-foreground">{unit.symbol || unit.name}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant={unit.is_active ? "default" : "secondary"}>
                          {unit.is_active ? "Active" : "Hidden"}
                        </Badge>
                        <Button size="sm" variant="outline" onClick={() => startEditUnit(unit)}>
                          Edit
                        </Button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </TabsContent>
        )}

        {(canReadInventory || canManageInventory) && (
          <TabsContent value="stock" className="space-y-6">
            {canManageInventory && (
              <form
                onSubmit={handleAdjustStock}
                className="grid gap-4 rounded-lg border bg-card p-5 sm:grid-cols-2"
              >
                <h2 className="text-lg font-semibold sm:col-span-2">Record stock movement</h2>
                <div className="space-y-1.5">
                  <Label htmlFor="stock-item">Product *</Label>
                  <select
                    id="stock-item"
                    required
                    value={stockItemId}
                    onChange={(e) => setStockItemId(e.target.value)}
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  >
                    <option value="">Select product…</option>
                    {productItems.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name} ({item.quantity_on_hand} {item.unit})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="stock-type">Movement type *</Label>
                  <select
                    id="stock-type"
                    value={movementType}
                    onChange={(e) => setMovementType(e.target.value as MovementType)}
                    className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
                  >
                    <option value="received">Received (+)</option>
                    <option value="issued">Issued (-)</option>
                    <option value="adjustment">Adjustment (+/-)</option>
                  </select>
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="stock-qty">Quantity *</Label>
                  <Input
                    id="stock-qty"
                    type="number"
                    step="any"
                    required
                    value={quantityChange}
                    onChange={(e) => setQuantityChange(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="stock-ref">Reference number</Label>
                  <Input
                    id="stock-ref"
                    value={referenceNumber}
                    onChange={(e) => setReferenceNumber(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="stock-notes">Notes</Label>
                  <Textarea
                    id="stock-notes"
                    value={stockNotes}
                    onChange={(e) => setStockNotes(e.target.value)}
                  />
                </div>
                <div className="sm:col-span-2">
                  <Button type="submit">Save stock movement</Button>
                </div>
              </form>
            )}

            {canReadInventory && (
              <div className="overflow-x-auto rounded-lg border bg-card">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Date</TableHead>
                      <TableHead>Product</TableHead>
                      <TableHead>Type</TableHead>
                      <TableHead>Change</TableHead>
                      <TableHead>Reference</TableHead>
                      <TableHead>Notes</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {transactions.length === 0 ? (
                      <TableRow>
                        <TableCell colSpan={6} className="text-center text-muted-foreground">
                          No stock movements recorded yet.
                        </TableCell>
                      </TableRow>
                    ) : (
                      transactions.map((tx) => (
                        <TableRow key={tx.id}>
                          <TableCell className="whitespace-nowrap">
                            {new Date(tx.created_at).toLocaleString()}
                          </TableCell>
                          <TableCell>{itemById.get(tx.item_id)?.name ?? tx.item_id}</TableCell>
                          <TableCell className="capitalize">{tx.movement_type}</TableCell>
                          <TableCell>
                            {tx.quantity_change > 0 ? `+${tx.quantity_change}` : tx.quantity_change}
                          </TableCell>
                          <TableCell>{tx.reference_number ?? "—"}</TableCell>
                          <TableCell>{tx.notes ?? "—"}</TableCell>
                        </TableRow>
                      ))
                    )}
                  </TableBody>
                </Table>
              </div>
            )}
          </TabsContent>
        )}

        {access.isSuperAdmin && (
          <TabsContent value="admins" className="space-y-6">
            <form
              onSubmit={handleInviteAdmin}
              className="space-y-4 rounded-lg border bg-card p-5"
            >
              <h2 className="text-lg font-semibold">Invite or grant administrator access</h2>
              <div className="max-w-md space-y-1.5">
                <Label htmlFor="invite-email">Email address *</Label>
                <Input
                  id="invite-email"
                  type="email"
                  required
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                {ADMIN_PERMISSION_OPTIONS.map((option) => (
                  <label key={option.key} className="flex items-start gap-2 text-sm">
                    <Checkbox
                      checked={invitePermissions.includes(option.key)}
                      onCheckedChange={(checked) =>
                        setInvitePermissions((prev) =>
                          checked === true
                            ? [...prev, option.key]
                            : prev.filter((k) => k !== option.key),
                        )
                      }
                    />
                    <span>
                      <span className="font-medium">{option.label}</span>
                      <span className="block text-xs text-muted-foreground">
                        {option.description}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
              <Button type="submit">Save administrator</Button>
            </form>

            <div className="overflow-x-auto rounded-lg border bg-card">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Account</TableHead>
                    <TableHead>Permissions</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {admins.map((member) => (
                    <TableRow key={member.userId}>
                      <TableCell>
                        <div className="font-medium">{member.email}</div>
                        {member.isSuperAdmin && (
                          <Badge className="mt-1" variant="secondary">
                            Super Admin
                          </Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        <div className="flex flex-wrap gap-3">
                          {ADMIN_PERMISSION_OPTIONS.map((option) => (
                            <label key={option.key} className="flex items-center gap-1.5 text-xs">
                              <Checkbox
                                checked={
                                  member.isSuperAdmin || member.permissions.includes(option.key)
                                }
                                disabled={member.isSuperAdmin}
                                onCheckedChange={() =>
                                  void handleTogglePermission(member, option.key)
                                }
                              />
                              {option.label}
                            </label>
                          ))}
                        </div>
                      </TableCell>
                      <TableCell className="text-right">
                        {!member.isSuperAdmin && (
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => void handleRemoveAdmin(member)}
                          >
                            Remove
                          </Button>
                        )}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </TabsContent>
        )}
          </Tabs>
        </section>
      )}
    </main>
  );
}

function AdminSectionCard({
  active,
  count,
  gradient,
  icon,
  label,
  subtitle,
  onClick,
}: {
  active: boolean;
  count: number;
  gradient: string;
  icon: React.ReactNode;
  label: string;
  subtitle: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`group rounded-2xl bg-gradient-to-br ${gradient} p-4 text-left text-primary-foreground shadow-sm transition-all hover:-translate-y-0.5 hover:shadow-md focus-visible:outline-hidden focus-visible:ring-2 focus-visible:ring-ring ${
        active
          ? "ring-2 ring-foreground/80 ring-offset-2 ring-offset-background"
          : "opacity-90 hover:opacity-100"
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="flex size-9 items-center justify-center rounded-xl bg-primary-foreground/20 backdrop-blur-sm">
          {icon}
        </span>
        <span className="text-2xl font-bold tabular-nums">{count}</span>
      </div>
      <p className="mt-3 text-sm font-semibold">{label}</p>
      <p className="text-xs opacity-85">{subtitle}</p>
    </button>
  );
}
