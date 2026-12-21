"use client";

import { LogOut } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Logo } from "./Logo";
import { buttonClass } from "./ui";
import { homeFor, useAuth } from "@/lib/auth";
import { initials } from "@/lib/format";

export function UserChip() {
  const { user, logout } = useAuth();
  if (!user) return null;
  return (
    <div className="flex items-center gap-2">
      <span className="flex h-8 w-8 items-center justify-center rounded-full bg-indigo-100 text-xs font-semibold text-indigo-700" aria-hidden>
        {initials(user.name)}
      </span>
      <span className="hidden flex-col leading-tight sm:flex">
        <span className="text-sm font-medium text-slate-900">{user.name}</span>
        <span className="text-xs text-slate-500 capitalize">{user.role}</span>
      </span>
      <button onClick={() => void logout()} className="ml-1 rounded-lg p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900" aria-label="Log out" title="Log out">
        <LogOut className="h-4 w-4" />
      </button>
    </div>
  );
}

export function SiteHeader({ start, hideHomeLink }: { start?: ReactNode; hideHomeLink?: boolean }) {
  const { user } = useAuth();
  return (
    <header className="sticky top-0 z-40 border-b border-slate-200/80 bg-white/85 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6">
        <div className="flex items-center gap-2">
          {start}
          <Logo />
        </div>
        <nav className="flex items-center gap-2 text-sm">
          {user ? (
            <>
              {!hideHomeLink && <Link href={homeFor(user)} className="hidden rounded-lg px-3 py-2 font-medium text-slate-600 hover:bg-slate-100 hover:text-slate-900 sm:block">
                {user.role === "customer" ? "My bookings" : "Dashboard"}
              </Link>}
              <UserChip />
            </>
          ) : (
            <>
              <Link href="/login" className={buttonClass("ghost", "md")}>Log in</Link>
              <Link href="/register" className={buttonClass("primary", "md")}>Get started</Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
