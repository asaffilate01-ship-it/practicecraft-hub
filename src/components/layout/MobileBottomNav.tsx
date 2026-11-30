import { BookOpenCheck, FileSearch, LayoutDashboard, ListTodo, Users, Menu } from "lucide-react";
import { Link,useLocation } from "react-router-dom";
import { cn } from "@/lib/utils";
import { useWorkspaceNavigation } from "@/hooks/useWorkspaceNavigation";
import {activeWorkspacePath} from "@/lib/practiceNavigation";
import { visibleMobileNavigation, type MobileNavId } from "@/lib/mobileNavigation";

const icons = {
  home: LayoutDashboard,
  clients: Users,
  tasks: ListTodo,
  review: FileSearch,
  accounts: BookOpenCheck,
} satisfies Record<MobileNavId, typeof LayoutDashboard>;

export function MobileBottomNav({ onMore, moreOpen = false }: { onMore?: () => void; moreOpen?: boolean } = {}) {
  const nav=useWorkspaceNavigation();
  const location=useLocation();
  const items=visibleMobileNavigation({can:nav.access.can,features:nav.access.features,role:nav.access.role}).filter(item=>nav.hasWorkspace(item.to));
  const active=activeWorkspacePath(location.pathname,items.map(item=>item.to));
  const currentWorkspace=activeWorkspacePath(location.pathname,nav.workspaces.map(item=>item.url));
  const moreActive=!!currentWorkspace&&!active;
  if(!items.length)return null;

  return (
    <nav className="mobile-safe-bottom fixed inset-x-0 bottom-0 z-40 border-t border-border/80 bg-card/95 px-2 pt-2 shadow-[0_-12px_30px_rgba(23,34,31,0.08)] backdrop-blur-xl lg:hidden" aria-label="Primary navigation">
      <div className="mx-auto flex max-w-2xl gap-1">
        {items.map(item => {
          const Icon = icons[item.id];
          return (
            <Link
              key={item.to}
              to={item.to}
              aria-current={active===item.to?"page":undefined}
              className={cn(
                "flex min-h-12 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl px-1 text-[11px] font-medium text-muted-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                active===item.to && "bg-accent text-accent-foreground",
              )}
            >
              <Icon aria-hidden="true" className="h-[18px] w-[18px] shrink-0" />
              <span className="max-w-full truncate">{item.label}</span>
            </Link>
          );
        })}
        {onMore && <button type="button" aria-label="More workspaces" aria-haspopup="dialog" aria-expanded={moreOpen}
          onClick={onMore} className={cn("flex min-h-12 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-xl px-1 text-[11px] font-medium text-muted-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring", (moreActive||moreOpen)&&"bg-accent text-accent-foreground")}>
          <Menu aria-hidden="true" className="h-[18px] w-[18px] shrink-0"/>
          <span>More</span>
        </button>}
      </div>
    </nav>
  );
}
