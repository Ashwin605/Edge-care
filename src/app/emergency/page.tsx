import { Suspense } from "react";
import EmergencyCenter from "@/components/emergency/EmergencyCenter";

export default function EmergencyPage() {
  return <Suspense fallback={<div className="p-8 text-center">Loading emergency assistance…</div>}><EmergencyCenter/></Suspense>;
}
