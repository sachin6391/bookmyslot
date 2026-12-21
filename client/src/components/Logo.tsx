import { CalendarCheck2 } from "lucide-react";
import Link from "next/link";
import { cx } from "@/lib/cx";

export function Logo({ className, href = "/", inverted }: { className?: string; href?: string; inverted?: boolean }) {
  return (
    <Link href={href} className={cx("inline-flex items-center gap-2 font-semibold tracking-tight", inverted ? "text-white" : "text-slate-900", className)}>
      <span className={cx("flex h-8 w-8 items-center justify-center rounded-lg shadow-sm", inverted ? "bg-white text-indigo-600" : "bg-gradient-to-br from-indigo-500 to-violet-600 text-white")}>
        <CalendarCheck2 className="h-4.5 w-4.5" aria-hidden />
      </span>
      <span>
        BookMy<span className={inverted ? "text-indigo-200" : "text-indigo-600"}>Slot</span>
      </span>
    </Link>
  );
}
