import RoleGuard from "@/components/auth/RoleGuard";
import { FarmerTabBar } from "@/components/farmer/FarmerShell";

export default function FarmerLayout({ children }: { children: React.ReactNode }) {
  return (
    <RoleGuard allowedRoles={["farmer"]}>
      <div className="officer-theme min-h-screen bg-bg text-text pb-[68px] md:pb-0">
        {children}
        <FarmerTabBar />
      </div>
    </RoleGuard>
  );
}
