import type { Metadata } from "next";
import { OwnerShell } from "./owner-shell";
import { getPlatformAdmin } from "@/lib/auth";
import { ADMIN_ROLE_LABELS } from "@/lib/admin-roles";
import OwnerChat from "@/components/owner/OwnerChat";
import WebNotificationToast from "@/components/notifications/WebNotificationToast";
import Footer from "@/components/Footer";
import UsageBeacon from "@/components/UsageBeacon";

export const metadata: Metadata = {
  title: {
    default: "بوابة المالك",
    template: "%s | بوابة المالك",
  },
  robots: {
    index: false,
    follow: false,
    googleBot: {
      index: false,
      follow: false,
    },
  },
};

export default async function OwnerLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  // الدور والنطاقات للتنقّل بس؛ كل صفحة وAPI بتفرض نطاقها على السيرفر.
  const admin = await getPlatformAdmin().catch(() => null);
  return (
    <OwnerShell
      scopes={admin ? [...admin.scopes] : []}
      roleLabel={admin ? ADMIN_ROLE_LABELS[admin.role] : undefined}
    >
      {children}
      {admin ? <Footer variant="compact" /> : null}
      {admin ? <OwnerChat /> : null}
      {admin ? <WebNotificationToast role="owner" /> : null}
      {admin ? <UsageBeacon /> : null}
    </OwnerShell>
  );
}
