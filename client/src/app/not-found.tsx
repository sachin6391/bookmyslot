import Link from "next/link";
import { Logo } from "@/components/Logo";
import { buttonClass } from "@/lib/cx";

export default function NotFound() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center gap-6 px-4 py-16 text-center">
      <Logo />
      <div>
        <p className="text-sm font-semibold text-indigo-600">404</p>
        <h1 className="mt-1 text-3xl font-semibold tracking-tight text-slate-900">Page not found</h1>
        <p className="mt-2 text-slate-500">The page you&apos;re looking for doesn&apos;t exist or has moved.</p>
      </div>
      <Link href="/" className={buttonClass("primary")}>Go home</Link>
    </main>
  );
}
