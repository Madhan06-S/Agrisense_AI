"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Bell, CheckCheck, Link2 } from "lucide-react";
import { apiFetch } from "@/lib/api";

interface Notif {
  id: string;
  title: string;
  message: string;
  type?: string;
  is_read: boolean;
  action_url?: string;
}

export default function NotificationBell({
  onUnreadFound,
}: {
  onUnreadFound?: () => void;
} = {}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<Notif[]>([]);
  const [unread, setUnread] = useState(0);

  async function load() {
    try {
      const res = await apiFetch("/notifications");
      const data = await res.json();
      setItems(Array.isArray(data) ? data : []);
    } catch {}
    try {
      const res = await apiFetch("/notifications/unread-count");
      const data = await res.json();
      const count = data?.unread_count ?? 0;
      setUnread(count);
      if (count > 0 && onUnreadFound) onUnreadFound();
    } catch {}
  }

  useEffect(() => {
    load();
    const t = setInterval(load, 60000);
    return () => clearInterval(t);
  }, []);

  async function markRead(id: string) {
    try {
      await apiFetch(`/notifications/${id}/read`, { method: "POST" });
      setItems((prev) => prev.map((n) => (n.id === id ? { ...n, is_read: true } : n)));
      setUnread((u) => Math.max(0, u - 1));
    } catch {}
  }

  async function markAllRead() {
    try {
      await apiFetch("/notifications/read-all", { method: "POST" });
      setItems((prev) => prev.map((n) => ({ ...n, is_read: true })));
      setUnread(0);
    } catch {}
  }

  return (
    <div className="relative">
      <button
        onClick={() => setOpen((o) => !o)}
        className="p-1.5 text-slate-400 hover:text-slate-700 relative"
        aria-label="Notifications"
      >
        <Bell className="w-4 h-4" />
        {unread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 w-4 h-4 bg-red-600 text-white text-[9px] font-bold rounded-full flex items-center justify-center">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 top-8 w-80 max-h-96 overflow-y-auto bg-white border border-slate-200 rounded-xl shadow-lg z-50">
          <div className="flex items-center justify-between p-3 border-b border-slate-200">
            <span className="text-xs font-bold text-slate-700">Notifications</span>
            {unread > 0 && (
              <button
                onClick={markAllRead}
                className="flex items-center gap-1 text-[10px] font-semibold text-emerald-700 hover:text-emerald-900 hover:underline"
              >
                <CheckCheck className="w-3 h-3" />
                Mark all read
              </button>
            )
            }
          </div>
          {items.length === 0 ? (
            <div className="p-4 text-xs text-slate-500">No notifications yet.</div>
          ) : (
            items.map((n) => (
              <button
                key={n.id}
                onClick={() => { markRead(n.id); if (n.action_url) router.push(n.action_url); }}
                className={`w-full text-left p-3 border-b border-slate-100 hover:bg-slate-50 ${n.is_read ? "opacity-60" : ""}`}
              >
                <p className="text-xs font-bold text-slate-900">{n.title}</p>
                <p className="text-xs text-slate-600 mt-0.5">{n.message}</p>
                {n.action_url && (
                  <Link2 className="w-3 h-3 text-slate-400 mt-1.5 inline-flex align-middle" />
                )}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}