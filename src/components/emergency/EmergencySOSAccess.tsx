"use client";

import { usePathname, useRouter } from "next/navigation";
import { AlertTriangle } from "lucide-react";

export default function EmergencySOSAccess() {
  const pathname = usePathname();
  const router = useRouter();
  if (pathname === "/emergency") return null;
  return <button type="button" onClick={() => router.push("/emergency")} className="fixed bottom-5 left-5 z-[89] inline-flex min-h-14 items-center gap-2 rounded-full border-2 border-white bg-red-700 px-4 text-sm font-bold text-white shadow-lg hover:bg-red-800 focus:outline-none focus:ring-4 focus:ring-red-300" aria-label="Open emergency assistance and SOS contacts"><AlertTriangle size={18}/> SOS</button>;
}
