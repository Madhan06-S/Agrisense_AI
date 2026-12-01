"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { User, Phone, Tractor, FileText, LogOut } from "lucide-react";
import Link from "next/link";
import { apiFetch } from "@/lib/api";

export default function FarmerProfilePage() {
  const router = useRouter();
  const [name, setName] = useState("Farmer");
  const [phone, setPhone] = useState("");
  const [farmCount, setFarmCount] = useState(0);
  const [claimCount, setClaimCount] = useState(0);

  useEffect(() => {
    if (typeof window !== "undefined") {
      setName(localStorage.getItem("user_name") || "Farmer");
      setPhone(localStorage.getItem("user_phone") || "");
    }
    (async () => {
      try {
        const f = await apiFetch("/farms");
        const farms = await f.json();
        setFarmCount(Array.isArray(farms) ? farms.length : 0);
      } catch {}
      try {
        const c = await apiFetch("/claims");
        const claims = await c.json();
        setClaimCount(Array.isArray(claims) ? claims.length : 0);
      } catch {}
    })();
  }, []);

  function handleLogout() {
    localStorage.removeItem("access_token");
    localStorage.removeItem("refresh_token");
    localStorage.removeItem("user_role");
    localStorage.removeItem("user_name");
    localStorage.removeItem("user_phone");
    router.push("/");
  }

  return (
    <div className="min-h-screen bg-[#F7F9F5]">
      <div className="bg-white border-b border-[#E5EBE3]">
        <div className="max-w-3xl mx-auto px-4 h-16 flex items-center gap-3">
          <Link href="/dashboard/farmer" className="p-2 hover:bg-[#F7F9F5] rounded-lg text-[#1B5E20]">
            <User className="w-5 h-5" />
          </Link>
          <h1 className="text-base font-bold text-[#1B5E20]">My account</h1>
        </div>
      </div>
      <main className="max-w-3xl mx-auto px-4 py-6 space-y-4">
        <div className="bg-white border border-[#E5EBE3] rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-[#E8F5E9] rounded-lg text-[#1B5E20]"><User className="w-5 h-5" /></div>
            <div>
              <p className="font-bold text-[#1B5E20]">{name}</p>
              <p className="text-xs text-[#5B6B5B]">Farmer account</p>
            </div>
          </div>
          <div className="flex items-center gap-2 text-sm text-[#374151]">
            <Phone className="w-4 h-4 text-[#5B6B5B]" />
            <span>{phone ? `+91 ${phone}` : "No phone on record"}</span>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div className="bg-white border border-[#E5EBE3] rounded-xl p-4">
            <div className="flex items-center gap-2 mb-1">
              <Tractor className="w-4 h-4 text-[#1B5E20]" />
              <span className="text-xs text-[#5B6B5B] uppercase tracking-wide">Farms</span>
            </div>
            <p className="text-2xl font-bold text-[#1B5E20]">{farmCount}</p>
          </div>
          <div className="bg-white border border-[#E5EBE3] rounded-xl p-4">
            <div className="flex items-center gap-2 mb-1">
              <FileText className="w-4 h-4 text-[#1B5E20]" />
              <span className="text-xs text-[#5B6B5B] uppercase tracking-wide">Claims</span>
            </div>
            <p className="text-2xl font-bold text-[#1B5E20]">{claimCount}</p>
          </div>
        </div>
        <button
          onClick={handleLogout}
          className="w-full bg-white hover:bg-red-50 text-red-700 border border-red-200 font-bold text-xs py-2.5 rounded-xl flex items-center justify-center gap-2"
        >
          <LogOut className="w-4 h-4" /> Sign out
        </button>
      </main>
    </div>
  );
}