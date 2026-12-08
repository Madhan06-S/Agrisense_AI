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
        className="relative grid h-9 w-9 place-items-center rounded-full border border-line text-muted transition-colors hover:text-cream"
        aria-label={unread > 0 ? `Notifications, ${unread} unread` : "Notifications"}
        aria-expanded={open}
      >
        <Bell className="h-4 w-4" aria-hidden="true" />
        {unread > 0 && (
          <span className="absolute -right-1 -top-1 grid h-4 w-4 place-items-center rounded-full bg-gold text-[9px] font-medium text-bg">
            {unread > 9 ? "9+" : unread}
          </span>
        )}
      </button>
      {open && (
        <div className="absolute right-0 top-11 z-50 max-h-96 w-80 overflow-y-auto rounded-[10px] border border-line bg-surface shadow-xl shadow-black/40">
          <div className="flex items-center justify-between border-b border-line p-3">
            <span className="text-sm text-cream">Notifications</span>
            {unread > 0 && (
              <button
                onClick={markAllRead}
                className="flex items-center gap-1 text-xs text-gold hover:underline"
              >
                <CheckCheck className="h-3 w-3" aria-hidden="true" />
                Mark all read
              </button>
            )}
          </div>
          {items.length === 0 ? (
            <div className="p-4 text-sm text-muted">No notifications yet.</div>
          ) : (
            items.map((n) => (
              <button
                key={n.id}
                onClick={() => {
                  markRead(n.id);
                  if (n.action_url) router.push(n.action_url);
                }}
                className={`block w-full border-b border-line p-3 text-left transition-colors hover:bg-[color-mix(in_srgb,var(--text)_5%,transparent)] ${
                  n.is_read ? "opacity-60" : ""
                }`}
              >
                <p className="text-sm text-cream">{n.title}</p>
                <p className="mt-0.5 text-sm text-muted">{n.message}</p>
                {n.action_url && (
                  <Link2 className="mt-1.5 inline-flex h-3 w-3 align-middle text-muted" aria-hidden="true" />
                )}
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
