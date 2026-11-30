import { AppSidebar } from "./AppSidebar";
import { TopBar } from "./TopBar";
import { DevBanner } from "@/components/DevBanner";
import { PracticeBrandingProvider } from "@/practice/branding/PracticeBrandingProvider";
import { PracticeFeaturesProvider } from "@/practice/features/PracticeFeaturesProvider";
import { useEffect, useState } from "react";

import { Sheet, SheetContent, SheetTitle, SheetDescription } from "@/components/ui/sheet";
import { MobileBottomNav } from "./MobileBottomNav";
import { ClientWorkspaceBar } from "./ClientWorkspaceBar";

interface AppLayoutProps {
  children: React.ReactNode;
}

export function AppLayout({ children }: AppLayoutProps) {
  const [compact,setCompact]=useState(()=>typeof window!=="undefined"&&window.innerWidth<1200);
  const [drawer,setDrawer]=useState(()=>typeof window!=="undefined"&&window.innerWidth<1024);
  useEffect(()=>{const tablet=window.matchMedia("(max-width:1199px)"),small=window.matchMedia("(max-width:1023px)");const sync=()=>{setCompact(tablet.matches);setDrawer(small.matches);};sync();tablet.addEventListener("change",sync);small.addEventListener("change",sync);return()=>{tablet.removeEventListener("change",sync);small.removeEventListener("change",sync);};},[]);
  const [sidebarOpen, setSidebarOpen] = useState(false);

  return (
    <PracticeBrandingProvider>
      <PracticeFeaturesProvider>
        <div className="flex min-h-dvh w-full bg-background">
          <a href="#practice-main" className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-md focus:bg-background focus:p-3 focus:ring-2 focus:ring-ring">Skip to main content</a>
          {drawer ? (
            <Sheet open={sidebarOpen} onOpenChange={setSidebarOpen}>
              <SheetContent side="left" className="p-0 w-72 max-w-[88vw]">
                <SheetTitle className="sr-only">Practice navigation</SheetTitle>
                <SheetDescription className="sr-only">Choose a workspace or accounting module.</SheetDescription>
                <AppSidebar onNavigate={() => setSidebarOpen(false)} />
              </SheetContent>
            </Sheet>
          ) : (
            <AppSidebar defaultCollapsed={compact} />
          )}
          <div className="flex-1 flex flex-col min-w-0">
            <DevBanner />
            <TopBar onMenuClick={drawer ? () => setSidebarOpen(true) : undefined} />
            <ClientWorkspaceBar />
            <main id="practice-main" tabIndex={-1} className="flex-1 min-w-0 overflow-auto px-3 pb-24 pt-4 sm:px-5 lg:p-7">
              <div className="mx-auto w-full max-w-[1540px]">{children}</div>
            </main>
            {drawer && <MobileBottomNav onMore={() => setSidebarOpen(true)} moreOpen={sidebarOpen} />}
          </div>
        </div>
      </PracticeFeaturesProvider>
    </PracticeBrandingProvider>
  );
}
