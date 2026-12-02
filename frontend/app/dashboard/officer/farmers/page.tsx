"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Shield,
  Loader2,
  LogOut,
  Search,
  CheckCircle2,
  AlertCircle,
  UserPlus,
  ArrowLeft,
  Upload,
  FileText,
} from "lucide-react";
import { apiFetch, ApiError } from "@/lib/api";
import GovFooter from "@/components/GovFooter";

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

export default function OfficerFarmersPage() {
  const [form, setForm] = useState({ ...EMPTY_FORM });
  const [farmers, setFarmers] = useState<Farmer[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<any>(null);
  const [importError, setImportError] = useState<string | null>(null);

  const loadFarmers = useCallback(async () => {
    try {
      const res = await apiFetch("/officer/farmers?limit=100");
      setFarmers(await res.json());
    } catch (e) {
      console.error("Failed to load farmers:", e);
      setError(e instanceof ApiError ? e.message : "Could not load the registered farmer list.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadFarmers();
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

  function handleLogout() {
    if (typeof window === "undefined") return;
    localStorage.removeItem("access_token");
    localStorage.removeItem("refresh_token");
    localStorage.removeItem("user_role");
    localStorage.removeItem("user_name");
    localStorage.removeItem("user_phone");
    document.cookie = "access_token=; path=/; max-age=0";
    document.cookie = "user_role=; path=/; max-age=0";
    window.location.href = "/login";
  }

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
        `${created.full_name} is registered as a farmer. They can now sign in with +91 ${created.phone} and an SMS OTP.`
      );
      setForm({ ...EMPTY_FORM });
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
      const token =
        typeof window !== "undefined" ? localStorage.getItem("access_token") : null;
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
      // Refresh list
      await loadFarmers();
    } catch (e: any) {
      setImportError(e?.message || "Could not import CSV.");
    } finally {
      setImporting(false);
    }
  }

  const inputClass =
    "w-full rounded border border-slate-300 px-2.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none focus:ring-1 focus:ring-emerald-600";

  return (
    <div className="min-h-screen bg-[#F7F9F5] text-slate-900 font-sans flex flex-col justify-between">
      <header className="bg-white border-b border-slate-200 py-3.5 px-4 sm:px-6 md:px-12">
        <div className="max-w-6xl mx-auto flex justify-between items-center">
          <div className="flex items-center gap-3">
            <Link href="/" className="flex items-center gap-2">
              <Shield className="w-5 h-5 text-[#15803d]" />
              <span className="font-extrabold text-slate-900 text-lg tracking-tight">
                AgriSense <span className="text-slate-900">Officer Portal</span>
              </span>
            </Link>
            <span className="text-slate-300">|</span>
            <Link
              href="/dashboard/officer/claims"
              className="type-xs font-medium text-slate-600 hover:text-slate-900 flex items-center gap-1"
            >
              <ArrowLeft className="w-3 h-3" /> Back to claims
            </Link>
          </div>

          <div className="flex items-center gap-4 type-sm">
            <span className="text-slate-700">
              Officer:{" "}
              <span className="font-semibold">
                {typeof window !== "undefined" ? localStorage.getItem("user_name") || "On duty" : "On duty"}
              </span>
            </span>
            <button onClick={handleLogout} className="p-1 text-slate-400 hover:text-slate-700" title="Logout">
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 md:px-12 py-8 flex-1 w-full space-y-6">
        <div>
          <h1 className="type-3xl text-slate-900">Register a farmer</h1>
          <p className="type-xs text-slate-500 mt-0.5">
            A registered mobile number is all a farmer needs to sign in — the OTP is sent to that number by SMS.
          </p>
        </div>

        {success && (
          <div className="flex items-start gap-2 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-lg px-3 py-2.5 type-sm">
            <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{success}</span>
          </div>
        )}
        {error && (
          <div className="flex items-start gap-2 bg-red-50 border border-red-200 text-red-900 rounded-lg px-3 py-2.5 type-sm">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Registration form */}
          <form
            onSubmit={handleSubmit}
            className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4 self-start"
          >
            <div className="flex items-center gap-2 border-b border-slate-200 pb-3">
              <UserPlus className="w-4 h-4 text-emerald-700" />
              <h2 className="font-bold text-slate-900 text-sm">Farmer details</h2>
            </div>

            <div className="space-y-1">
              <label className="type-xs font-semibold text-slate-700" htmlFor="full_name">
                Full name <span className="text-red-600">*</span>
              </label>
              <input
                id="full_name"
                className={inputClass}
                value={form.full_name}
                onChange={(e) => setForm({ ...form, full_name: e.target.value })}
                placeholder="As per Aadhaar / PMFBY record"
                autoComplete="off"
              />
            </div>

            <div className="space-y-1">
              <label className="type-xs font-semibold text-slate-700" htmlFor="phone">
                Mobile number <span className="text-red-600">*</span>
              </label>
              <div className="flex items-center gap-2">
                <span className="text-sm text-slate-500 font-mono">+91</span>
                <input
                  id="phone"
                  className={inputClass}
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value.replace(/\D/g, "").slice(0, 10) })}
                  placeholder="10-digit mobile number"
                  inputMode="numeric"
                  autoComplete="off"
                />
              </div>
              <p className="type-xs text-slate-400">This number becomes the farmer&apos;s login ID.</p>
            </div>

            <div className="space-y-1">
              <label className="type-xs font-semibold text-slate-700" htmlFor="aadhaar_number">
                Aadhaar number <span className="text-slate-400 font-normal">(optional)</span>
              </label>
              <input
                id="aadhaar_number"
                className={inputClass}
                value={form.aadhaar_number}
                onChange={(e) =>
                  setForm({ ...form, aadhaar_number: e.target.value.replace(/\D/g, "").slice(0, 12) })
                }
                placeholder="12 digits"
                inputMode="numeric"
                autoComplete="off"
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="type-xs font-semibold text-slate-700" htmlFor="village">
                  Village
                </label>
                <input
                  id="village"
                  className={inputClass}
                  value={form.village}
                  onChange={(e) => setForm({ ...form, village: e.target.value })}
                  placeholder="Village"
                  autoComplete="off"
                />
              </div>
              <div className="space-y-1">
                <label className="type-xs font-semibold text-slate-700" htmlFor="district">
                  District
                </label>
                <input
                  id="district"
                  className={inputClass}
                  value={form.district}
                  onChange={(e) => setForm({ ...form, district: e.target.value })}
                  placeholder="District"
                  autoComplete="off"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label className="type-xs font-semibold text-slate-700" htmlFor="state">
                State
              </label>
              <input
                id="state"
                className={inputClass}
                value={form.state}
                onChange={(e) => setForm({ ...form, state: e.target.value })}
                placeholder="State"
                autoComplete="off"
              />
            </div>

            <button
              type="submit"
              disabled={saving}
              className="w-full bg-[#15803d] hover:bg-[#166534] disabled:opacity-60 text-white font-semibold text-sm rounded-lg px-4 py-2.5 flex items-center justify-center gap-2"
            >
              {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <UserPlus className="w-4 h-4" />}
              {saving ? "Registering…" : "Register farmer"}
            </button>
          </form>

          {/* Registered farmers */}
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4 self-start">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-200 pb-3">
              <h2 className="font-bold text-slate-900 text-sm">
                Registered farmers{" "}
                <span className="font-mono font-normal text-slate-500">({farmers.length})</span>
              </h2>
              <div className="flex items-center gap-2 w-full sm:w-auto">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
                  {importing ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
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
                <div className="relative w-full sm:w-60">
                  <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    className="w-full rounded border border-slate-300 pl-8 pr-2.5 py-1.5 text-xs text-slate-900 placeholder:text-slate-400 focus:border-emerald-600 focus:outline-none"
                    placeholder="Search name, mobile, village"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                  />
                </div>
              </div>
            </div>

            {loading ? (
              <div className="py-10 flex items-center justify-center">
                <Loader2 className="w-5 h-5 animate-spin text-slate-500" />
              </div>
            ) : visibleFarmers.length === 0 ? (
              <p className="type-sm text-slate-500 py-8 text-center">
                No farmers match this search yet.
              </p>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-left type-xs">
                  <thead className="text-slate-500 border-b border-slate-200">
                    <tr>
                      <th className="py-2 pr-3 font-semibold">Farmer</th>
                      <th className="py-2 pr-3 font-semibold">Mobile</th>
                      <th className="py-2 pr-3 font-semibold">Location</th>
                      <th className="py-2 font-semibold">Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleFarmers.map((farmer) => (
                      <tr key={farmer.id} className="border-b border-slate-100 last:border-0">
                        <td className="py-2.5 pr-3 font-semibold text-slate-900">{farmer.full_name}</td>
                        <td className="py-2.5 pr-3 font-mono text-slate-700">+91 {farmer.phone}</td>
                        <td className="py-2.5 pr-3 text-slate-600">
                          {[farmer.village, farmer.district, farmer.state].filter(Boolean).join(", ") || "—"}
                        </td>
                        <td className="py-2.5">
                          <span
                            className={`px-2 py-0.5 rounded font-semibold ${
                              farmer.is_active
                                ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                                : "bg-slate-100 text-slate-600 border border-slate-200"
                            }`}
                          >
                            {farmer.is_active ? "Active" : "Inactive"}
                          </span>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
        {(importError || importResult) && (
          <div className="max-w-6xl mx-auto px-4 sm:px-6 md:px-12 pb-6 w-full">
            {importError && (
              <div className="flex items-start gap-2 bg-red-50 border border-red-200 text-red-900 rounded-lg px-3 py-2.5 type-sm mb-3">
                <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
                <span>{importError}</span>
              </div>
            )}
            {importResult && (
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
                <div className="flex items-center gap-2 text-sm font-semibold text-slate-900">
                  <FileText className="w-4 h-4 text-emerald-700" />
                  Import finished: {importResult.created} created, {importResult.skipped} skipped, {importResult.failed} failed (of {importResult.total})
                </div>
                <div className="max-h-64 overflow-y-auto">
                  <table className="w-full text-left type-xs">
                    <thead className="text-slate-500 border-b border-slate-200">
                      <tr>
                        <th className="py-1.5 pr-2 font-semibold">Row</th>
                        <th className="py-1.5 pr-2 font-semibold">Name</th>
                        <th className="py-1.5 pr-2 font-semibold">Phone</th>
                        <th className="py-1.5 pr-2 font-semibold">Status</th>
                        <th className="py-1.5 font-semibold">Message</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(importResult.rows || []).map((r: any, i: number) => (
                        <tr key={i} className="border-b border-slate-100 last:border-0">
                          <td className="py-1.5 pr-2 font-mono text-slate-500">{r.row}</td>
                          <td className="py-1.5 pr-2 text-slate-900">{r.full_name || "—"}</td>
                          <td className="py-1.5 pr-2 font-mono text-slate-700">{r.phone ? `+91 ${r.phone}` : "—"}</td>
                          <td className="py-1.5 pr-2">
                            <span
                              className={`px-1.5 py-0.5 rounded font-semibold ${
                                r.status === "created"
                                  ? "bg-emerald-50 text-emerald-800 border border-emerald-200"
                                  : r.status === "skipped"
                                  ? "bg-amber-50 text-amber-800 border border-amber-200"
                                  : "bg-red-50 text-red-800 border border-red-200"
                              }`}
                            >
                              {r.status}
                            </span>
                          </td>
                          <td className="py-1.5 text-slate-600">{r.message}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      <GovFooter />
    </div>
  );
}
