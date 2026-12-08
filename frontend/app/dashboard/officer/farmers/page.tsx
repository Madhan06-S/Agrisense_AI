"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  FileText,
  LayoutGrid,
  List,
  Loader2,
  MapPin,
  Phone,
  Search,
  Upload,
  UserPlus,
  Users,
} from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api";
import { PageHeader } from "@/components/ds/page-header";
import { Button } from "@/components/ds/button";
import { Badge } from "@/components/ds/badge";
import { EmptyState } from "@/components/ds/empty-state";
import { Skeleton } from "@/components/ds/skeleton";
import { Table, THead, TBody, TR, TH, TD } from "@/components/ds/table";
import { Field, Input } from "@/components/ds/input";
import { StatTile } from "@/components/ds/stat-tile";
import { cn } from "@/lib/utils";

interface Farmer {
  id: number;
  full_name: string;
  phone: string;
  village?: string | null;
  district?: string | null;
  state?: string | null;
  is_active: boolean;
  created_at?: string | null;
}

const EMPTY_FORM = {
  full_name: "",
  phone: "",
  aadhaar_number: "",
  village: "",
  district: "",
  state: "",
};

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

export default function OfficerFarmersPage() {
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [farmers, setFarmers] = useState<Farmer[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [view, setView] = useState<"table" | "cards">("table");
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<{
    created: number;
    skipped: number;
    failed: number;
    total: number;
    rows?: { row: number; full_name?: string; phone?: string; status: string; message?: string }[];
  } | null>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const nameRef = useRef<HTMLInputElement | null>(null);

  const loadFarmers = useCallback(async () => {
    try {
      const res = await apiFetch("/officer/farmers?limit=100");
      const data = await res.json();
      setFarmers(Array.isArray(data) ? data : []);
    } catch (e) {
      console.error("Failed to load farmers:", e);
      setError(e instanceof ApiError ? e.message : "Could not load the registered farmer list.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadFarmers();
    if (new URLSearchParams(window.location.search).get("new") === "1") {
      nameRef.current?.focus();
    }
  }, [loadFarmers]);

  const visibleFarmers = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return farmers;
    return farmers.filter((f) =>
      [f.full_name, f.phone, f.village, f.district]
        .filter(Boolean)
        .some((value) => String(value).toLowerCase().includes(term))
    );
  }, [farmers, search]);

  const activeCount = farmers.filter((f) => f.is_active).length;
  const villages = new Set(farmers.map((f) => f.village).filter(Boolean)).size;
  const districts = new Set(farmers.map((f) => f.district).filter(Boolean)).size;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setSuccess(null);

    const name = form.full_name.trim();
    const phone = form.phone.replace(/\D/g, "").slice(-10);
    const aadhaar = form.aadhaar_number.replace(/\D/g, "");

    if (name.length < 2) {
      setError("Enter the farmer's full name.");
      return;
    }
    if (!/^[6-9]\d{9}$/.test(phone)) {
      setError("Enter a valid 10-digit Indian mobile number starting with 6-9.");
      return;
    }
    if (aadhaar && !/^\d{12}$/.test(aadhaar)) {
      setError("Aadhaar number must be 12 digits, or leave the field blank.");
      return;
    }

    setSaving(true);
    try {
      const res = await apiFetch("/officer/farmers", {
        method: "POST",
        body: JSON.stringify({
          full_name: name,
          phone,
          aadhaar_number: aadhaar || null,
          village: form.village.trim() || null,
          district: form.district.trim() || null,
          state: form.state.trim() || null,
        }),
      });
      const created: Farmer = await res.json();
      setFarmers((prev) => [created, ...prev]);
      setSuccess(
        `${created.full_name} is registered. They can now sign in with +91 ${created.phone} and an SMS OTP.`
      );
      setForm({ ...EMPTY_FORM });
      nameRef.current?.focus();
    } catch (e) {
      setError(e instanceof ApiError ? e.message : "Could not register this farmer.");
    } finally {
      setSaving(false);
    }
  }

  async function handleImport(file: File) {
    setImportError(null);
    setImportResult(null);
    setImporting(true);
    try {
      const token = typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
      const API_BASE = (process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000").replace(/\/$/, "");
      const formData = new FormData();
      formData.append("file", file);
      const res = await fetch(`${API_BASE}/api/v1/officer/farmers/import`, {
        method: "POST",
        headers: token ? { Authorization: `Bearer ${token}` } : {},
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data?.detail || `Import failed (${res.status})`);
      }
      setImportResult(data);
      await loadFarmers();
    } catch (e) {
      setImportError(e instanceof Error ? e.message : "Could not import this CSV.");
    } finally {
      setImporting(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Farmers"
        description="Register a farmer once, then they can sign in with an SMS OTP. This register feeds every claim and payout in your block."
        breadcrumbs={
          <span className="text-[13px] text-muted">
            Officer console <span aria-hidden="true">/</span>{" "}
            <span className="font-medium text-text">Farmers</span>
          </span>
        }
        actions={
          <label
            className={cn(
              "inline-flex min-h-9 cursor-pointer items-center gap-2 rounded-lg border border-line-strong bg-surface px-3 text-[13px] font-semibold text-text transition-colors hover:border-muted hover:bg-surface-2",
              importing && "pointer-events-none opacity-60"
            )}
          >
            {importing ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
            ) : (
              <Upload className="h-4 w-4" aria-hidden="true" />
            )}
            {importing ? "Importing…" : "Import CSV"}
            <input
              type="file"
              accept=".csv,text/csv"
              className="hidden"
              disabled={importing}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) handleImport(f);
                e.target.value = "";
              }}
            />
          </label>
        }
      />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatTile label="Registered farmers" value={farmers.length} icon={Users} tone="primary" />
        <StatTile
          label="Active accounts"
          value={activeCount}
          hint={farmers.length ? `${Math.round((activeCount / farmers.length) * 100)}% of the register` : undefined}
          icon={CheckCircle2}
          tone="success"
        />
        <StatTile label="Villages covered" value={villages} icon={MapPin} tone="info" />
        <StatTile label="Districts" value={districts} icon={MapPin} tone="default" />
      </div>

      {success ? (
        <div className="flex items-start gap-2 rounded-xl border border-ok/25 bg-ok-soft px-4 py-3 text-sm text-ok">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{success}</span>
        </div>
      ) : null}
      {error ? (
        <div className="flex items-start gap-2 rounded-xl border border-problem/25 bg-problem-soft px-4 py-3 text-sm text-problem">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{error}</span>
        </div>
      ) : null}

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-12">
        {/* Registration form */}
        <form onSubmit={handleSubmit} className="card h-fit p-5 sm:p-6 xl:col-span-4">
          <div className="border-b border-line pb-4">
            <h2 className="flex items-center gap-2 text-[16px] font-semibold text-text">
              <UserPlus className="h-[18px] w-[18px] text-primary" aria-hidden="true" />
              Register a farmer
            </h2>
            <p className="mt-1 text-[13px] text-muted">
              The mobile number becomes their login. No password is needed.
            </p>
          </div>

          <div className="mt-5 space-y-4">
            <Field label="Full name" htmlFor="full_name" required>
              <Input
                id="full_name"
                ref={nameRef}
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                placeholder="As per Aadhaar / PMFBY record"
                autoComplete="off"
              />
            </Field>

            <Field
              label="Mobile number"
              htmlFor="phone"
              required
              hint="This number becomes the farmer's login ID."
            >
              <div className="flex items-center gap-2">
                <span className="grid h-11 shrink-0 place-items-center rounded-lg border border-line bg-surface-2 px-3 text-[14px] font-medium text-muted">
                  +91
                </span>
                <Input
                  id="phone"
                  value={form.phone}
                  onChange={(e) =>
                    setForm({ ...form, phone: e.target.value.replace(/\D/g, "").slice(0, 10) })
                  }
                  placeholder="10-digit mobile number"
                  inputMode="numeric"
                  autoComplete="off"
                />
              </div>
            </Field>

            <Field label="Aadhaar number (optional)" htmlFor="aadhaar_number" hint="12 digits, if available.">
              <Input
                id="aadhaar_number"
                value={form.aadhaar_number}
                onChange={(e) =>
                  setForm({ ...form, aadhaar_number: e.target.value.replace(/\D/g, "").slice(0, 12) })
                }
                placeholder="12 digits"
                inputMode="numeric"
                autoComplete="off"
              />
            </Field>

            <div className="grid grid-cols-2 gap-3">
              <Field label="Village" htmlFor="village">
                <Input
                  id="village"
                  value={form.village}
                  onChange={(e) => setForm({ ...form, village: e.target.value })}
                  placeholder="Village"
                  autoComplete="off"
                />
              </Field>
              <Field label="District" htmlFor="district">
                <Input
                  id="district"
                  value={form.district}
                  onChange={(e) => setForm({ ...form, district: e.target.value })}
                  placeholder="District"
                  autoComplete="off"
                />
              </Field>
            </div>

            <Field label="State" htmlFor="state">
              <Input
                id="state"
                value={form.state}
                onChange={(e) => setForm({ ...form, state: e.target.value })}
                placeholder="State"
                autoComplete="off"
              />
            </Field>

            <Button type="submit" variant="primary" className="w-full" loading={saving}>
              {saving ? "Registering…" : "Register farmer"}
            </Button>
          </div>
        </form>

        {/* Directory */}
        <section className="card self-start xl:col-span-8">
          <div className="flex flex-col gap-3 border-b border-line p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-[16px] font-semibold text-text">
                Registered farmers{" "}
                <span className="text-[13px] font-normal text-muted">({farmers.length})</span>
              </h2>
              <p className="mt-0.5 text-[12px] text-muted">Search by name, mobile, village or district.</p>
            </div>

            <div className="flex items-center gap-2">
              <div className="relative min-w-0 flex-1 sm:w-56">
                <Search
                  className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted"
                  aria-hidden="true"
                />
                <Input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search the register"
                  aria-label="Search farmers"
                  className="pl-9 text-[14px]"
                />
              </div>
              <div className="flex rounded-lg border border-line p-0.5" role="group" aria-label="View mode">
                <button
                  type="button"
                  onClick={() => setView("table")}
                  aria-pressed={view === "table"}
                  aria-label="Table view"
                  className={cn(
                    "grid h-8 w-8 place-items-center rounded-md transition-colors",
                    view === "table" ? "bg-surface-2 text-text" : "text-muted hover:text-text"
                  )}
                >
                  <List className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setView("cards")}
                  aria-pressed={view === "cards"}
                  aria-label="Card view"
                  className={cn(
                    "grid h-8 w-8 place-items-center rounded-md transition-colors",
                    view === "cards" ? "bg-surface-2 text-text" : "text-muted hover:text-text"
                  )}
                >
                  <LayoutGrid className="h-4 w-4" />
                </button>
              </div>
            </div>
          </div>

          {loading ? (
            <div className="divide-y divide-line">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="flex items-center gap-3 px-5 py-4">
                  <Skeleton className="h-9 w-9 rounded-full" />
                  <div className="flex-1">
                    <Skeleton className="h-3.5 w-40" />
                    <Skeleton className="mt-2 h-3 w-24" />
                  </div>
                  <Skeleton className="h-6 w-16 rounded-full" />
                </div>
              ))}
            </div>
          ) : visibleFarmers.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon={Users}
                title={farmers.length === 0 ? "No farmers registered yet" : "No farmers match this search"}
                description={
                  farmers.length === 0
                    ? "Use the form to register the first farmer in your block, or import a CSV."
                    : "Try another name, mobile number or village."
                }
              />
            </div>
          ) : view === "table" ? (
            <div className="overflow-x-auto">
              <Table>
                <THead>
                  <tr>
                    <TH>Farmer</TH>
                    <TH>Mobile</TH>
                    <TH>Location</TH>
                    <TH>Status</TH>
                  </tr>
                </THead>
                <TBody>
                  {visibleFarmers.map((farmer) => (
                    <TR key={farmer.id}>
                      <TD>
                        <div className="flex items-center gap-2.5">
                          <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-primary-soft text-[12px] font-bold text-primary">
                            {initials(farmer.full_name) || "F"}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate font-medium text-text">{farmer.full_name}</p>
                            <p className="text-[11px] text-muted">ID {farmer.id}</p>
                          </div>
                        </div>
                      </TD>
                      <TD className="whitespace-nowrap text-[13px] tabular-nums text-muted">
                        +91 {farmer.phone}
                      </TD>
                      <TD className="text-[13px] text-muted">
                        {[farmer.village, farmer.district, farmer.state].filter(Boolean).join(", ") || "—"}
                      </TD>
                      <TD>
                        <Badge tone={farmer.is_active ? "success" : "neutral"} dot>
                          {farmer.is_active ? "Active" : "Inactive"}
                        </Badge>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>
          ) : (
            <ul className="grid gap-3 p-4 sm:grid-cols-2">
              {visibleFarmers.map((farmer) => (
                <li
                  key={farmer.id}
                  className="rounded-xl border border-line bg-surface p-4 transition-all duration-150 hover:-translate-y-0.5 hover:border-line-strong hover:shadow-md"
                >
                  <div className="flex items-start gap-3">
                    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-primary-soft text-[13px] font-bold text-primary">
                      {initials(farmer.full_name) || "F"}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14px] font-semibold text-text">{farmer.full_name}</p>
                      <p className="mt-0.5 flex items-center gap-1 text-[12px] text-muted">
                        <Phone className="h-3 w-3" aria-hidden="true" />
                        +91 {farmer.phone}
                      </p>
                    </div>
                    <Badge tone={farmer.is_active ? "success" : "neutral"} dot>
                      {farmer.is_active ? "Active" : "Inactive"}
                    </Badge>
                  </div>
                  <p className="mt-3 flex items-start gap-1 text-[12px] text-muted">
                    <MapPin className="mt-0.5 h-3 w-3 shrink-0" aria-hidden="true" />
                    {[farmer.village, farmer.district, farmer.state].filter(Boolean).join(", ") ||
                      "Location not recorded"}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {importError ? (
        <div className="flex items-start gap-2 rounded-xl border border-problem/25 bg-problem-soft px-4 py-3 text-sm text-problem">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          <span>{importError}</span>
        </div>
      ) : null}

      {importResult ? (
        <section className="card p-5">
          <div className="flex flex-wrap items-center gap-2">
            <FileText className="h-4 w-4 text-primary" aria-hidden="true" />
            <h2 className="text-[15px] font-semibold text-text">Import finished</h2>
            <div className="flex flex-wrap gap-2">
              <Badge tone="success">{importResult.created} created</Badge>
              <Badge tone="warning">{importResult.skipped} skipped</Badge>
              <Badge tone="danger">{importResult.failed} failed</Badge>
              <Badge tone="neutral">of {importResult.total} rows</Badge>
            </div>
          </div>

          {importResult.rows && importResult.rows.length > 0 ? (
            <div className="mt-4 max-h-64 overflow-auto rounded-lg border border-line">
              <Table>
                <THead>
                  <tr>
                    <TH>Row</TH>
                    <TH>Name</TH>
                    <TH>Phone</TH>
                    <TH>Status</TH>
                    <TH>Message</TH>
                  </tr>
                </THead>
                <TBody>
                  {importResult.rows.map((r, i) => (
                    <TR key={i}>
                      <TD className="text-[12px] tabular-nums text-muted">{r.row}</TD>
                      <TD className="text-[13px]">{r.full_name || "—"}</TD>
                      <TD className="whitespace-nowrap text-[12px] tabular-nums text-muted">
                        {r.phone ? `+91 ${r.phone}` : "—"}
                      </TD>
                      <TD>
                        <Badge
                          tone={
                            r.status === "created" ? "success" : r.status === "skipped" ? "warning" : "danger"
                          }
                        >
                          {r.status}
                        </Badge>
                      </TD>
                      <TD className="text-[12px] text-muted">{r.message || "—"}</TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </div>
          ) : null}
        </section>
      ) : null}
    </div>
  );
}
