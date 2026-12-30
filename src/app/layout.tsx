import type { Metadata } from "next";
import "./globals.css";
import { AuthProvider } from "@/contexts/AuthContext";
import { NetworkStateProvider } from "@/contexts/NetworkStateContext";
import RouteGuard from "@/components/auth/RouteGuard";
import DemoSwitcher from "@/components/demo/DemoSwitcher";
import CareRouteAssistant from "@/components/assistant/CareRouteAssistant";
import EmergencySOSAccess from "@/components/emergency/EmergencySOSAccess";

export const metadata: Metadata = {
  title: "CARE ROUTE — Predictive Healthcare Referral & Capacity Management",
  description:
    "Intelligent healthcare referral orchestration. Don't just find the nearest hospital — find the right hospital at the right time. Capacity-aware, AI-assisted professional decision support.",
  keywords: [
    "healthcare referral",
    "hospital capacity",
    "predictive healthcare",
    "patient transfer",
    "capacity management",
    "hospital coordination",
  ],
  openGraph: {
    title: "CARE ROUTE — The Right Care. At the Right Time.",
    description:
      "Predictive healthcare referral orchestration for faster, capacity-aware hospital coordination.",
    type: "website",
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col">
        <AuthProvider>
          <NetworkStateProvider>
            <RouteGuard>
              {children}
              <DemoSwitcher />
              <CareRouteAssistant />
              <EmergencySOSAccess />
            </RouteGuard>
          </NetworkStateProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
