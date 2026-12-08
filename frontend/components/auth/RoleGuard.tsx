"use client";

import { useEffect, useState } from "react";
import { useRouter, usePathname } from "next/navigation";

export default function RoleGuard({
  allowedRoles,
  children,
}: {
  allowedRoles: string[];
  children: React.ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [authorized, setAuthorized] = useState(false);

  useEffect(() => {
    const token = localStorage.getItem("access_token");
    const role = localStorage.getItem("user_role");

    if (!token) {
      router.push("/login");
      return;
    }

    if (!role || !allowedRoles.includes(role)) {
      if (role === "farmer") router.push("/dashboard/farmer");
      else if (role === "officer") router.push("/dashboard/officer/claims");
      else router.push("/login");
      return;
    }

    setAuthorized(true);
  }, [router, pathname, allowedRoles]);

  if (!authorized) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-bg">
        <div className="text-center">
          <div
            className="mx-auto mb-4 h-8 w-8 animate-spin rounded-full border-2 border-gold border-t-transparent"
            role="status"
            aria-label="Checking access"
          />
          <p className="text-sm text-muted">Checking your access…</p>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}
