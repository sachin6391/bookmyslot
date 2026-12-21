"use client";

import { CalendarDays, CalendarOff, Check, Copy, ExternalLink, LayoutDashboard, Menu, Scissors, Settings, Users, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { RequireAuth } from "@/components/RequireAuth";
import { SiteHeader } from "@/components/SiteHeader";
import { Skeleton, cx } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { BusinessProvider, useBusiness } from "@/lib/business";
import { initials } from "@/lib/format";

const links = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/dashboard/bookings", label: "Bookings", icon: CalendarDays },
  { href: "/dashboard/services", label: "Services", icon: Scissors, ownerOnly: true },
  { href: "/dashboard/staff", label: "Staff", icon: Users, ownerOnly: true },
  { href: "/dashboard/holidays", label: "Holidays", icon: CalendarOff, ownerOnly: true },
  { href: "/dashboard/business", label: "Business settings", icon: Settings, ownerOnly: true },
];

function BookingPageLink() {
  const { business } = useBusiness();
  const [copied, setCopied] = useState(false);
  if (!business) return null;
  const path = `/b/${business.slug}`;

  async function copy() {
    await navigator.clipboard.writeText(`${window.location.origin}${path}`);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <div className="rounded-xl border border-indigo-100 bg-indigo-50/60 p-3">
      <div className="text-xs font-medium text-indigo-900">Your booking page</div>
      <div className="mt-0.5 truncate font-mono text-xs text-indigo-700">{path}</div>
      <div className="mt-2 flex gap-1.5">
        <a href={path} target="_blank" rel="noreferrer" className="inline-flex flex-1 items-center justify-center gap-1 rounded-md bg-white px-2 py-1.5 text-xs font-medium text-indigo-700 shadow-sm ring-1 ring-indigo-100 hover:bg-indigo-50">
          <ExternalLink className="h-3.5 w-3.5" aria-hidden /> Open
        </a>
        <button onClick={() => void copy()} className="inline-flex flex-1 items-center justify-center gap-1 rounded-md bg-white px-2 py-1.5 text-xs font-medium text-indigo-700 shadow-sm ring-1 ring-indigo-100 hover:bg-indigo-50">
          {copied ? <Check className="h-3.5 w-3.5" aria-hidden /> : <Copy className="h-3.5 w-3.5" aria-hidden />}
          {copied ? "Copied" : "Copy link"}
        </button>
      </div>
    </div>
  );
}

function Sidebar({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const { user } = useAuth();
  const { business } = useBusiness();
  return (
    <div className="flex h-full flex-col gap-6">
      <div className="flex items-center gap-3 px-1">
        {business ? (
          <>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-900 text-sm font-semibold text-white" aria-hidden>
              {initials(business.name)}
            </span>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold text-slate-900">{business.name}</div>
              <div className="text-xs text-slate-500 capitalize">{business.category}</div>
            </div>
          </>
        ) : (
          <Skeleton className="h-10 w-full" />
        )}
      </div>
      <nav className="flex flex-col gap-0.5" aria-label="Dashboard">
        {links
          .filter((l) => !l.ownerOnly || user?.role === "owner")
          .map(({ href, label, icon: Icon }) => {
            const active = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                onClick={onNavigate}
                aria-current={active ? "page" : undefined}
                className={cx(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors",
                  active ? "bg-white text-indigo-700 shadow-sm ring-1 ring-slate-200" : "text-slate-600 hover:bg-white/70 hover:text-slate-900",
                )}
              >
                <Icon className={cx("h-4 w-4", active ? "text-indigo-600" : "text-slate-400")} aria-hidden />
                {label}
              </Link>
            );
          })}
      </nav>
      <div className="mt-auto">
        <BookingPageLink />
      </div>
    </div>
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

function Shell({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <SiteHeader
        hideHomeLink
        start={
          <button onClick={() => setOpen(true)} className="-ml-2 rounded-lg p-2 text-slate-600 hover:bg-slate-100 lg:hidden" aria-label="Open menu">
            <Menu className="h-5 w-5" />
          </button>
        }
      />
      <div className="mx-auto flex w-full max-w-7xl flex-1 gap-8 px-4 py-6 sm:px-6 lg:py-8">
        <aside className="hidden w-60 shrink-0 lg:block">
          <div className="sticky top-24 h-[calc(100vh-8rem)]">
            <Sidebar />
          </div>
        </aside>
        <main className="min-w-0 flex-1">{children}</main>
      </div>
      {open && (
        <div className="fixed inset-0 z-50 animate-fade-in bg-slate-900/40 lg:hidden" onClick={() => setOpen(false)}>
          <div className="h-full w-72 max-w-[85vw] bg-slate-50 p-4 shadow-xl" onClick={(e) => e.stopPropagation()} role="dialog" aria-modal="true" aria-label="Menu">
            <div className="mb-4 flex justify-end">
              <button onClick={() => setOpen(false)} className="rounded-lg p-2 text-slate-500 hover:bg-slate-200" aria-label="Close menu">
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="h-[calc(100%-3.5rem)]">
              <Sidebar onNavigate={() => setOpen(false)} />
            </div>
          </div>
        </div>
      )}
    </>
  );
}

export default function DashboardLayout({ children }: LayoutProps<"/dashboard">) {
  return (
    <RequireAuth roles={["owner", "staff"]}>
      <NeedsBusiness>
        <BusinessProvider>
          <Shell>{children}</Shell>
        </BusinessProvider>
      </NeedsBusiness>
    </RequireAuth>
  );
}
