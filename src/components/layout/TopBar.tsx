import { ChevronDown, LogOut, Menu } from "lucide-react";
import { TAXLOUNGE } from "@/lib/productIdentity";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { useAuth } from "@/contexts/AuthContext";
import { useNavigate } from "react-router-dom";
import { usePracticeBranding } from "@/practice/branding/PracticeBrandingProvider";
import { ClientSelector } from "@/components/layout/ClientSelector";
import { GlobalPracticeSearch } from "@/components/layout/GlobalPracticeSearch";
import { useWorkspaceNavigation } from "@/hooks/useWorkspaceNavigation";
import { useClientContext } from "@/contexts/ClientContext";

interface TopBarProps {
  onMenuClick?: () => void;
}

export function TopBar({ onMenuClick }: TopBarProps) {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const branding = usePracticeBranding();
  const nav=useWorkspaceNavigation();
  const {clearClient}=useClientContext();

  const initials = user?.user_metadata?.full_name
    ? user.user_metadata.full_name.split(" ").map((n: string) => n[0]).join("").toUpperCase().slice(0, 2)
    : user?.email?.slice(0, 2).toUpperCase() || "U";

  const displayName = user?.user_metadata?.full_name || user?.email || "User";
  const firmName = branding?.practiceName || user?.user_metadata?.firm_name || "My Practice";

  const handleSignOut = async () => {
    clearClient();
    await signOut();
    navigate("/login");
  };

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-1 sm:gap-2 border-b border-border/80 bg-background/95 px-2 backdrop-blur-xl sm:px-4 md:px-7">
      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        {onMenuClick && (
          <Button variant="ghost" size="icon" onClick={onMenuClick} className="h-11 w-11 shrink-0 lg:hidden" aria-label="Open navigation">
            <Menu className="w-5 h-5" />
          </Button>
        )}
        <div className="flex min-w-0 items-center gap-1.5 sm:hidden">
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary font-serif text-base font-bold text-primary-foreground">{branding?.practiceName?.slice(0, 1).toUpperCase() || "T"}</span>
          <div className="min-w-0"><div className="truncate text-xs font-semibold leading-none">{branding?.practiceName || TAXLOUNGE.name}</div><div className="mt-1 text-[8px] uppercase tracking-[0.16em] text-muted-foreground">Practice & accounts</div></div>
        </div>
        <div className="hidden sm:block min-w-0"><span className="text-sm font-semibold truncate block max-w-[11rem]">{branding?.practiceName || TAXLOUNGE.name}</span></div>
      </div>

      <div className="flex min-w-0 shrink-0 items-center gap-1 sm:gap-2">
        <GlobalPracticeSearch />
        <ClientSelector />

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" aria-label="Account menu" className="min-h-11 min-w-11 gap-1 rounded-xl px-2 sm:gap-2 sm:pr-3">
              <Avatar className="w-7 h-7">
                <AvatarFallback className="text-xs bg-primary text-primary-foreground">{initials}</AvatarFallback>
              </Avatar>
              <div className="hidden min-w-0 max-w-[10rem] flex-col items-start lg:flex">
                <span className="max-w-full truncate text-sm font-medium leading-none">{displayName}</span>
                <span className="mt-0.5 max-w-full truncate text-[10px] leading-none text-muted-foreground">{firmName}</span>
              </div>
              <ChevronDown className="hidden sm:block w-3 h-3 text-muted-foreground" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            {nav.hasWorkspace("/settings")&&<DropdownMenuItem onClick={() => navigate("/settings")}>Settings</DropdownMenuItem>}
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={handleSignOut} className="text-destructive">
              <LogOut className="w-4 h-4 mr-2" />Sign out
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  );
}
