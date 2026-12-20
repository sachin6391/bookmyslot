"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { RequireAuth } from "@/components/RequireAuth";
import { SiteHeader } from "@/components/SiteHeader";
import { useAuth } from "@/lib/auth";

const links = [
  { href: "/dashboard", label: "Overview" },
  { href: "/dashboard/bookings", label: "Bookings" },
  { href: "/dashboard/services", label: "Services", ownerOnly: true },
  { href: "/dashboard/staff", label: "Staff", ownerOnly: true },
  { href: "/dashboard/holidays", label: "Holidays", ownerOnly: true },
  { href: "/dashboard/business", label: "Business settings", ownerOnly: true },
];

function Sidebar() {
  const pathname = usePathname();
  const { user } = useAuth();
  return (
    <nav className="flex gap-1 overflow-x-auto md:flex-col">
      {links
        .filter((l) => !l.ownerOnly || user?.role === "owner")
        .map((l) => (
          <Link
            key={l.href}
            href={l.href}
            className={`whitespace-nowrap rounded-lg px-3 py-2 text-sm ${
              pathname === l.href ? "bg-indigo-50 font-medium text-indigo-700" : "text-slate-600 hover:bg-slate-100"
            }`}
          >
            {l.label}
          </Link>
        ))}
    </nav>
  );
}

function NeedsBusiness({ children }: { children: React.ReactNode }) {
  const { user } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (user && !user.businessId) router.replace("/onboarding");
  }, [user, router]);
  return user?.businessId ? <>{children}</> : null;
}

export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return (
    <RequireAuth roles={["owner", "staff"]}>
      <NeedsBusiness>
        <SiteHeader />
        <div className="mx-auto flex w-full max-w-7xl flex-1 flex-col gap-6 p-4 md:flex-row md:p-6">
          <aside className="md:w-52 md:shrink-0">
            <Sidebar />
          </aside>
          <main className="min-w-0 flex-1">{children}</main>
        </div>
      </NeedsBusiness>
    </RequireAuth>
  );
}
