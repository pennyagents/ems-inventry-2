import { useState } from "react";
import { useSuspenseQuery } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import {
  Building2,
  ChevronRight,
  Layers,
  Mail,
  MapPin,
  Package,
  PackageOpen,
  Phone,
  Search,
  Wrench,
} from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { supplierDirectoryQueryOptions } from "@/lib/supplier-queries";
import { getStockStatus } from "@/lib/inventory";
import type { PublicSupplier } from "@/lib/suppliers.functions";

const CARD_GRADIENTS = [
  "from-tone-emerald to-tone-emerald-end",
  "from-tone-sky to-tone-sky-end",
  "from-tone-violet to-tone-violet-end",
  "from-tone-amber to-tone-amber-end",
  "from-tone-rose to-tone-rose-end",
] as const;

export const Route = createFileRoute("/")({
  loader: ({ context }) => context.queryClient.ensureQueryData(supplierDirectoryQueryOptions()),
  head: () => ({
    meta: [
      { title: "Suppliers | Supply Ledger" },
      { name: "description", content: "Browse suppliers, products, services, and current stock." },
      { property: "og:title", content: "Suppliers | Supply Ledger" },
      { property: "og:description", content: "Browse supplier products, services, and stock." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: SupplierDirectory,
});

function SupplierDirectory() {
  const { data: suppliers } = useSuspenseQuery(supplierDirectoryQueryOptions());
  const [search, setSearch] = useState("");
  const [selectedSupplier, setSelectedSupplier] = useState<PublicSupplier | null>(null);
  const [selectedGradient, setSelectedGradient] = useState<string>(CARD_GRADIENTS[0]);

  const searchTerm = search.trim().toLocaleLowerCase();
  const visibleSuppliers = suppliers.filter((supplier) => {
    const contents = [
      supplier.name,
      supplier.category ?? "",
      ...supplier.items.flatMap((item) => [item.name, item.sku ?? "", item.category ?? ""]),
    ]
      .join(" ")
      .toLocaleLowerCase();
    return contents.includes(searchTerm);
  });

  const productCount = suppliers.reduce(
    (total, supplier) => total + supplier.items.filter((item) => item.item_type === "product").length,
    0,
  );
  const serviceCount = suppliers.reduce(
    (total, supplier) => total + supplier.items.filter((item) => item.item_type === "service").length,
    0,
  );
  const lowStockCount = suppliers.reduce(
    (total, supplier) =>
      total +
      supplier.items.filter((item) => {
        const status = getStockStatus(item);
        return status === "low" || status === "out";
      }).length,
    0,
  );

  return (
    <main className="mx-auto w-full max-w-7xl px-4 py-8 sm:px-6 lg:py-10">
      <section className="rounded-2xl bg-gradient-to-br from-tone-emerald via-tone-sky to-tone-violet p-6 text-primary-foreground shadow-lg sm:p-8">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] opacity-90">
          Supplier network
        </p>
        <h1 className="mt-2 text-3xl font-bold sm:text-4xl">Suppliers & Stock Directory</h1>
        <p className="mt-2 max-w-2xl text-sm opacity-90">
          Click any supplier card to open its full products, services, and live inventory details.
        </p>

        <div className="mt-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
          <SummaryTile icon={<Building2 className="size-4" />} label="Suppliers" value={suppliers.length} />
          <SummaryTile icon={<Package className="size-4" />} label="Products" value={productCount} />
          <SummaryTile icon={<Wrench className="size-4" />} label="Services" value={serviceCount} />
          <SummaryTile icon={<Layers className="size-4" />} label="Low / Out" value={lowStockCount} />
        </div>
      </section>

      <div className="mt-6 flex items-center gap-3 rounded-xl border bg-card p-3 shadow-sm">
        <div className="relative flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            aria-label="Search suppliers, products, and services"
            className="border-0 bg-muted/50 pl-9 focus-visible:ring-1"
            onChange={(event) => setSearch(event.currentTarget.value)}
            placeholder="Search suppliers, products, SKU, or services..."
            value={search}
          />
        </div>
      </div>

      {visibleSuppliers.length === 0 ? (
        <div className="flex min-h-64 flex-col items-center justify-center py-16 text-center">
          <div className="flex size-14 items-center justify-center rounded-xl bg-gradient-to-br from-tone-sky to-tone-violet text-primary-foreground">
            {search ? <Search className="size-6" /> : <PackageOpen className="size-6" />}
          </div>
          <h2 className="mt-4 text-lg font-semibold text-foreground">
            {search ? "No matching suppliers" : "No suppliers listed"}
          </h2>
          <p className="mt-1 max-w-sm text-sm text-muted-foreground">
            {search ? "Try a different supplier, product, or service name." : "Supplier listings will appear here."}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-5 py-6 md:grid-cols-2 xl:grid-cols-3">
          {visibleSuppliers.map((supplier, index) => {
            const gradient = CARD_GRADIENTS[index % CARD_GRADIENTS.length] ?? CARD_GRADIENTS[0];
            return (
              <SupplierCard
                key={supplier.id}
                supplier={supplier}
                gradient={gradient}
                onOpen={() => {
                  setSelectedGradient(gradient);
                  setSelectedSupplier(supplier);
                }}
              />
            );
          })}
        </div>
      )}

      <Dialog
        open={selectedSupplier !== null}
        onOpenChange={(open) => !open && setSelectedSupplier(null)}
      >
        <DialogContent className="max-h-[85vh] w-full max-w-2xl overflow-y-auto p-0">
          {selectedSupplier ? (
            <SupplierDetails supplier={selectedSupplier} gradient={selectedGradient} />
          ) : null}
        </DialogContent>
      </Dialog>
    </main>
  );
}

function SummaryTile({
  icon,
  label,
  value,
}: {
  icon: React.ReactNode;
  label: string;
  value: number;
}) {
  return (
    <div className="rounded-xl border border-primary-foreground/20 bg-primary-foreground/15 p-3 backdrop-blur-sm">
      <div className="flex items-center gap-2 text-xs font-medium opacity-90">
        {icon}
        <span>{label}</span>
      </div>
      <p className="mt-1 text-2xl font-bold tabular-nums">{value}</p>
    </div>
  );
}

function SupplierCard({
  supplier,
  gradient,
  onOpen,
}: {
  supplier: PublicSupplier;
  gradient: string;
  onOpen: () => void;
}) {
  const productCount = supplier.items.filter((item) => item.item_type === "product").length;
  const serviceCount = supplier.items.filter((item) => item.item_type === "service").length;
  const lowStockCount = supplier.items.filter((item) => {
    const status = getStockStatus(item);
    return status === "low" || status === "out";
  }).length;

  return (
    <Button
      aria-label={`Open ${supplier.name} supplier details`}
      className="group flex h-full min-h-56 w-full flex-col items-stretch justify-between overflow-hidden rounded-xl border bg-card p-0 text-left shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:bg-card hover:shadow-lg"
      onClick={onOpen}
      type="button"
      variant="ghost"
    >
      <div className={`h-2 w-full bg-gradient-to-r ${gradient}`} />
      <div className="flex flex-1 flex-col justify-between p-5">
        <div className="flex items-start gap-3">
          <span
            className={`flex size-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br ${gradient} text-primary-foreground shadow-sm`}
          >
            <Building2 className="size-5" aria-hidden="true" />
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="truncate text-base font-semibold text-card-foreground">{supplier.name}</h2>
            <p className="mt-1 truncate text-sm text-muted-foreground">
              {supplier.category || "General supplier"}
            </p>
          </div>
          <ChevronRight
            className="mt-1 size-4 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-1"
            aria-hidden="true"
          />
        </div>

        <div className="mt-5 grid grid-cols-3 gap-2 rounded-lg bg-muted/50 p-3 text-left">
          <div>
            <p className="text-lg font-bold tabular-nums text-foreground">{productCount}</p>
            <p className="text-xs text-muted-foreground">Products</p>
          </div>
          <div>
            <p className="text-lg font-bold tabular-nums text-foreground">{serviceCount}</p>
            <p className="text-xs text-muted-foreground">Services</p>
          </div>
          <div>
            <p
              className={`text-lg font-bold tabular-nums ${
                lowStockCount > 0 ? "text-status-warning" : "text-status-good"
              }`}
            >
              {lowStockCount}
            </p>
            <p className="text-xs text-muted-foreground">Low stock</p>
          </div>
        </div>

        <div className="mt-4 flex min-w-0 items-center gap-2 border-t pt-3 text-xs text-muted-foreground">
          <span className="truncate">
            {supplier.email || supplier.phone || supplier.website || "Supplier details"}
          </span>
          <span className="ml-auto shrink-0 font-medium text-primary">Open modal</span>
        </div>
      </div>
    </Button>
  );
}

function SupplierDetails({
  supplier,
  gradient,
}: {
  supplier: PublicSupplier;
  gradient: string;
}) {
  const productCount = supplier.items.filter((item) => item.item_type === "product").length;
  const serviceCount = supplier.items.filter((item) => item.item_type === "service").length;

  return (
    <>
      <div className={`bg-gradient-to-br ${gradient} px-6 py-7 pr-12 text-primary-foreground`}>
        <DialogHeader className="text-left">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] opacity-85">
            Supplier profile
          </p>
          <DialogTitle className="mt-1 text-2xl text-primary-foreground">
            {supplier.name}
          </DialogTitle>
          <DialogDescription className="text-primary-foreground/85">
            {supplier.category || "General supplier"}
          </DialogDescription>
        </DialogHeader>
        <div className="mt-4 flex flex-wrap gap-3 text-sm">
          {supplier.email ? (
            <ContactLink href={`mailto:${supplier.email}`} icon={<Mail />} label={supplier.email} />
          ) : null}
          {supplier.phone ? (
            <ContactLink href={`tel:${supplier.phone}`} icon={<Phone />} label={supplier.phone} />
          ) : null}
          {supplier.address ? (
            <span className="inline-flex items-center gap-1.5 opacity-90">
              <MapPin className="size-4" aria-hidden="true" />
              {supplier.address}
            </span>
          ) : null}
        </div>
        {supplier.description ? (
          <p className="mt-3 max-w-xl text-sm leading-6 opacity-90">{supplier.description}</p>
        ) : null}
      </div>

      <div className="px-6 py-6">
        <div className="flex items-end justify-between gap-4">
          <div>
            <h3 className="text-lg font-semibold text-foreground">Products & services</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              {productCount} products <span aria-hidden="true">·</span> {serviceCount} services
            </p>
          </div>
          {supplier.website ? (
            <a
              className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
              href={supplier.website.startsWith("http") ? supplier.website : `https://${supplier.website}`}
              target="_blank"
              rel="noreferrer"
            >
              Website <ChevronRight className="size-4" aria-hidden="true" />
            </a>
          ) : null}
        </div>

        {supplier.items.length === 0 ? (
          <p className="mt-6 py-8 text-center text-sm text-muted-foreground">
            No active catalog items.
          </p>
        ) : (
          <div className="mt-4 divide-y rounded-xl border">
            {supplier.items.map((item) => {
              const status = getStockStatus(item);
              return (
                <div
                  key={item.id}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-4 py-3.5 sm:grid-cols-[minmax(0,1fr)_auto_auto]"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="font-medium text-foreground">{item.name}</p>
                      <Badge variant="outline" className="font-normal">
                        {item.item_type === "product" ? "Product" : "Service"}
                      </Badge>
                    </div>
                    <p className="mt-1 truncate text-xs text-muted-foreground">
                      {[item.sku ? `SKU ${item.sku}` : null, item.category, item.description]
                        .filter(Boolean)
                        .join(" · ") || "Catalog item"}
                    </p>
                  </div>
                  {item.item_type === "product" ? (
                    <div className="text-right">
                      <p className="font-semibold tabular-nums text-foreground">
                        {formatQuantity(item.quantity_on_hand)}{" "}
                        <span className="text-xs font-normal text-muted-foreground">{item.unit}</span>
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Reorder at {formatQuantity(item.reorder_point)}
                      </p>
                    </div>
                  ) : (
                    <div className="inline-flex items-center gap-1.5 text-sm text-muted-foreground">
                      <Wrench className="size-4" aria-hidden="true" />
                      Service
                    </div>
                  )}
                  <div className="col-span-2 flex justify-end sm:col-span-1">
                    <StockBadge status={status} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </>
  );
}

function ContactLink({
  href,
  icon,
  label,
}: {
  href: string;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <a className="inline-flex max-w-full items-center gap-1.5 opacity-95 hover:underline" href={href}>
      <span className="size-4 shrink-0 [&_svg]:size-4" aria-hidden="true">
        {icon}
      </span>
      <span className="truncate">{label}</span>
    </a>
  );
}

function StockBadge({ status }: { status: "service" | "out" | "low" | "healthy" }) {
  const properties = {
    service: { label: "Service", className: "bg-secondary text-secondary-foreground" },
    out: { label: "Out of stock", className: "bg-status-danger-soft text-status-danger" },
    low: { label: "Low stock", className: "bg-status-warning-soft text-status-warning" },
    healthy: { label: "In stock", className: "bg-status-good-soft text-status-good" },
  }[status];

  return <Badge className={`border-transparent ${properties.className}`}>{properties.label}</Badge>;
}

function formatQuantity(quantity: number) {
  return new Intl.NumberFormat(undefined, { maximumFractionDigits: 3 }).format(quantity);
}
