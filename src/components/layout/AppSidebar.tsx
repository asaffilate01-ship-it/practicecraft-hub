import { ChevronLeft, ChevronDown } from "lucide-react";
import { NavLink } from "@/components/NavLink";
import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { cn } from "@/lib/utils";
import { isPracticeAdministrator } from "@/lib/tenantAdminSummary";
import { usePermissions } from "@/hooks/usePermissions";
import { TAXLOUNGE } from "@/lib/productIdentity";
import { useAuth } from "@/contexts/AuthContext";
import { usePracticeBranding } from "@/practice/branding/PracticeBrandingProvider";
import { usePracticeFeatures } from "@/practice/features/PracticeFeaturesProvider";
import { TenantSwitcher } from "@/practice/components/TenantSwitcher";
import { buildStaffSession } from "@/practice/auth/staffSession";

import { navGroups, bottomNav, canOpenWorkspace, visibleWorkspaces, activeWorkspacePath, type NavItem } from "@/lib/practiceNavigation";

interface AppSidebarProps {
  onNavigate?: () => void;
  defaultCollapsed?: boolean;
}

export function AppSidebar({ onNavigate, defaultCollapsed = false }: AppSidebarProps) {
  const [collapsed, setCollapsed] = useState(defaultCollapsed);
  const [navSearch, setNavSearch] = useState("");
  const { pathname } = useLocation();
  const { can, loading, role, tenantId, userKind } = usePermissions();
  const { user } = useAuth();
  const branding = usePracticeBranding();
  const features = usePracticeFeatures();
  const session = buildStaffSession(role, user?.user_metadata?.full_name, user?.email);

  // Track which groups are open
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(navGroups.map((g) => [g.label, g.defaultOpen ?? false]))
  );

  useEffect(() => {
    const active = activeWorkspacePath(pathname,navGroups.flatMap(group=>group.items.map(item=>item.url)));
    const group = navGroups.find(group => group.items.some(item => item.url === active));
    if (group) setOpenGroups(previous => ({ ...previous, [group.label]: true }));
  }, [pathname]);

  const toggleGroup = (label: string) => {
    setOpenGroups((prev) => ({ ...prev, [label]: !prev[label] }));
  };

  const access={can,features,role:session.role,staff:!!user&&!!tenantId&&!!role&&!loading&&userKind==="staff",administrator:isPracticeAdministrator({userId:user?.id,tenantId,role,userKind,loading,canViewSettings:can("settings","view")})};
  const isVisible=(item:NavItem)=>canOpenWorkspace(item,access);
  const activePath=activeWorkspacePath(pathname,visibleWorkspaces(access).map(item=>item.url));
  useEffect(()=>{if(!onNavigate)setCollapsed(defaultCollapsed);},[defaultCollapsed,onNavigate]);

  const visibleBottomNav = bottomNav.filter(isVisible);

  const handleNavClick = () => {
    onNavigate?.();
  };

  return (
    <aside
      className={cn(
        "flex flex-col h-dvh max-h-dvh shrink-0 bg-sidebar text-sidebar-foreground border-r border-sidebar-border transition-all duration-300 sticky top-0",
        onNavigate ? "w-full" : collapsed ? "w-16" : "w-60"
      )}
    >
      {/* Logo / Branding */}
      <div className="flex items-center gap-3 px-3 h-16 border-b border-sidebar-border shrink-0">
        {branding?.logoUrl ? (
          <img src={branding.logoUrl} alt={branding.practiceName} className={cn("h-8 object-contain shrink-0",collapsed?"max-w-8":"max-w-[9rem]")} />
        ) : (
          <div className="w-9 h-9 rounded-xl bg-sidebar-primary flex items-center justify-center shrink-0 font-bold text-lg text-sidebar-primary-foreground" style={{ fontFamily: "Georgia, serif" }}>
            {branding?.practiceName?.slice(0, 1).toUpperCase() || "T"}
          </div>
        )}
        {!collapsed && !branding?.logoUrl && (
          <div className="overflow-hidden">
            <h1 className="text-sm font-bold text-sidebar-accent-foreground tracking-tight" style={{ fontFamily: 'var(--font-heading)' }}>
              {branding?.practiceName ?? TAXLOUNGE.name}
            </h1>
            <p className="mt-0.5 text-[9px] uppercase tracking-[0.18em] text-sidebar-foreground/45">Practice & accounts</p>
          </div>
        )}
        {!onNavigate && !collapsed && (
          <button
            aria-label={collapsed ? "Expand navigation" : "Collapse navigation"}
            onClick={() => setCollapsed(!collapsed)}
            className={cn(
              "ml-auto p-1 rounded-md hover:bg-sidebar-accent transition-colors shrink-0",
              collapsed && "mx-auto ml-0"
            )}
          >
            <ChevronLeft className={cn("w-4 h-4 text-sidebar-foreground transition-transform", collapsed && "rotate-180")} />
          </button>
        )}
      </div>

      {/* Tenant Switcher */}
      {!collapsed && (
        <div className="py-3 border-b border-sidebar-border">
          <TenantSwitcher />
        </div>
      )}

      {!collapsed && <div className="px-3 py-3"><input aria-label="Find a workspace" placeholder="Find a workspace…" value={navSearch} onChange={event => setNavSearch(event.target.value)} className="w-full rounded-lg border border-sidebar-border bg-sidebar-accent px-3 py-2.5 text-sm text-sidebar-accent-foreground placeholder:text-sidebar-foreground/60 focus:outline-none focus:ring-2 focus:ring-sidebar-ring" /></div>}
      {/* Main nav */}
      <nav className="flex-1 overflow-y-auto py-2 px-2 space-y-1" aria-label="Practice workspaces">
        {collapsed && !onNavigate && <button type="button" aria-label="Expand navigation" onClick={()=>setCollapsed(false)} className="flex min-h-11 w-full items-center justify-center rounded-lg hover:bg-sidebar-accent"><ChevronLeft className="h-4 w-4 rotate-180"/></button>}
        {loading ? (
          <div className="space-y-2 px-3 py-2">
            {Array.from({ length: 6 }).map((_, i) => (
              <div key={i} className="h-8 rounded-lg bg-sidebar-accent/50 animate-pulse" />
            ))}
          </div>
        ) : (
          navGroups.map((group) => {
            const visibleItems = group.items.filter(isVisible).filter(item => !navSearch || `${group.label} ${item.title}`.toLowerCase().includes(navSearch.toLowerCase()));
            if (visibleItems.length === 0) return null;
            const isOpen = !!navSearch || (openGroups[group.label] ?? false);

            if (collapsed) {
              // In collapsed mode, just show icons without groups
              return visibleItems.map((item) => (
                <NavLink
                  key={item.url}
                  to={item.url}
                  end={activePath!==item.url || item.url==="/"}
                  onClick={handleNavClick}
                  className="flex items-center justify-center min-h-11 p-2 rounded-lg text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground transition-colors"
                  activeClassName={activePath===item.url?"bg-sidebar-primary text-sidebar-primary-foreground font-semibold shadow-sm":""}
                  title={item.title} aria-label={item.title}
                >
                  <item.icon className="w-4 h-4 shrink-0" />
                </NavLink>
              ));
            }

            return (
              <div key={group.label}>
                <button
                  aria-expanded={isOpen}
                  onClick={() => toggleGroup(group.label)}
                  className="flex items-center justify-between w-full px-3 py-1.5 text-[11px] uppercase tracking-wider font-semibold text-sidebar-foreground/50 hover:text-sidebar-foreground/80 transition-colors"
                >
                  <span>{group.label}</span>
                  <ChevronDown className={cn("w-3 h-3 transition-transform", isOpen && "rotate-180")} />
                </button>
                {isOpen && (
                  <div className="space-y-0.5 mt-0.5">
                    {visibleItems.map((item) => (
                      <NavLink
                        key={item.url}
                        to={item.url}
                        end={activePath!==item.url || item.url==="/"}
                        onClick={handleNavClick}
                        className="flex items-center gap-3 min-h-11 px-3 py-2 rounded-lg text-sm text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground transition-colors"
                        activeClassName={activePath===item.url?"bg-sidebar-primary text-sidebar-primary-foreground font-semibold shadow-sm":""}
                      >
                        <item.icon className="w-4 h-4 shrink-0" />
                        <span>{item.title}</span>
                      </NavLink>
                    ))}
                  </div>
                )}
              </div>
            );
          })
        )}
      </nav>

      {/* Support footer */}
      {!collapsed && branding?.supportEmail && (
        <div className="border-t border-sidebar-border p-3 space-y-1">
          <div className="text-[10px] uppercase tracking-wider text-sidebar-foreground/60 font-medium">Support</div>
          <div className="text-xs text-sidebar-foreground">{branding.supportEmail}</div>
        </div>
      )}

      {/* Bottom nav */}
      <div className="border-t border-sidebar-border p-2 space-y-0.5">
        {visibleBottomNav.map((item) => (
          <NavLink
            key={item.url}
            to={item.url}
            aria-label={item.title}
            onClick={handleNavClick}
            className={cn(
              "flex items-center gap-3 min-h-11 px-3 py-2 rounded-lg text-sm text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground transition-colors",
              collapsed && "justify-center"
            )}
            activeClassName={activePath===item.url?"bg-sidebar-primary text-sidebar-primary-foreground font-semibold shadow-sm":""}
          >
            <item.icon className="w-4 h-4 shrink-0" />
            {!collapsed && <span>{item.title}</span>}
          </NavLink>
        ))}
      </div>
    </aside>
  );
}
