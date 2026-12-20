"use client";

import Link from "next/link";
import { homeFor, useAuth } from "@/lib/auth";

export function SiteHeader() {
  const { user, logout } = useAuth();
  return (
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4">
        <Link href="/" className="text-lg font-bold text-indigo-600">
          BookMySlot
        </Link>
        <nav className="flex items-center gap-4 text-sm">
          {user ? (
            <>
              <Link href={homeFor(user)} className="text-slate-700 hover:text-indigo-600">
                {user.role === "customer" ? "My bookings" : "Dashboard"}
              </Link>
              <button onClick={() => void logout()} className="text-slate-500 hover:text-slate-900">
                Log out
              </button>
            </>
          ) : (
            <>
              <Link href="/login" className="text-slate-700 hover:text-indigo-600">
                Log in
              </Link>
              <Link href="/register" className="rounded-lg bg-indigo-600 px-3 py-1.5 font-medium text-white">
                Get started
              </Link>
            </>
          )}
        </nav>
      </div>
    </header>
  );
}
