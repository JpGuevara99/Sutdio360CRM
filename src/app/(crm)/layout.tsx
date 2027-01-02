import { Suspense } from "react";
import { Sidebar } from "@/components/crm/Sidebar";
import { GeneralBar } from "@/components/crm/GeneralBar";
import { MobileNav } from "@/components/crm/MobileNav";
import { PageScroller } from "@/components/crm/PageScroller";
import { NavigationTracker } from "@/components/crm/NavigationTracker";
import { ClientMatchReviewHost } from "@/components/crm/ClientMatchReviewHost";
import { requirePageSession } from "@/lib/auth/require-page-session";
import { getDriveRootFolderId } from "@/lib/google/auth";

export const dynamic = "force-dynamic";

export default async function CrmLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requirePageSession();

  const driveRootId = getDriveRootFolderId();
  const driveUrl = driveRootId
    ? `https://drive.google.com/drive/folders/${driveRootId}`
    : "https://drive.google.com/drive/my-drive";

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-background md:flex-row">
      <Sidebar driveUrl={driveUrl} />
      <div className="crm-content flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
        <GeneralBar />
        <PageScroller>{children}</PageScroller>
      </div>
      <MobileNav driveUrl={driveUrl} />
      <ClientMatchReviewHost />
      <Suspense fallback={null}>
        <NavigationTracker />
      </Suspense>
    </div>
  );
}
