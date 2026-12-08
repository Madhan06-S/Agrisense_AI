import RoleGuard from "@/components/auth/RoleGuard";
import { FarmerBackdrop } from "@/components/farmer/FarmerBackdrop";
import { FarmerTabBar } from "@/components/farmer/FarmerShell";

export default function FarmerLayout({ children }: { children: React.ReactNode }) {
  return (
    <RoleGuard allowedRoles={["farmer"]}>
      <FarmerBackdrop />
      <div className="farmer-glass-scope relative z-10 pb-[68px] md:pb-0">{children}</div>
      <FarmerTabBar />
    </RoleGuard>
  );
}
