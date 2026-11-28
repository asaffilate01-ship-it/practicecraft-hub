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

interface TopBarProps {
  onMenuClick?: () => void;
}

export function TopBar({ onMenuClick }: TopBarProps) {
  const { user, signOut } = useAuth();
  const navigate = useNavigate();
  const branding = usePracticeBranding();

  const initials = user?.user_metadata?.full_name
    ? user.user_metadata.full_name.split(" ").map((n: string) => n[0]).join("").toUpperCase().slice(0, 2)
    : user?.email?.slice(0, 2).toUpperCase() || "U";

  const displayName = user?.user_metadata?.full_name || user?.email || "User";
  const firmName = branding?.practiceName || user?.user_metadata?.firm_name || "My Practice";

  const handleSignOut = async () => {
    await signOut();
    navigate("/login");
  };

  return (
    <header className="sticky top-0 z-30 flex h-16 shrink-0 items-center justify-between gap-2 border-b border-border/80 bg-background/95 px-3 backdrop-blur-xl sm:px-4 md:px-7">
      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        {onMenuClick && (
          <Button variant="ghost" size="icon" onClick={onMenuClick} className="h-11 w-11 shrink-0 md:hidden" aria-label="Open navigation">
            <Menu className="w-5 h-5" />
          </Button>
        )}
        <div className="flex min-w-0 items-center gap-2 sm:hidden">
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-primary font-serif text-base font-bold text-primary-foreground">{branding?.practiceName?.slice(0, 1).toUpperCase() || "T"}</span>
          <div className="min-w-0"><div className="truncate text-xs font-semibold leading-none">{branding?.practiceName || TAXLOUNGE.name}</div><div className="mt-1 text-[8px] uppercase tracking-[0.16em] text-muted-foreground">Practice & accounts</div></div>
        </div>
        <div className="hidden sm:block"><GlobalPracticeSearch /></div>
      </div>

      <div className="flex min-w-0 shrink-0 items-center gap-2 md:gap-3">
        <div className="sm:hidden"><GlobalPracticeSearch /></div>
        <div className="hidden sm:block"><ClientSelector /></div>

        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" aria-label="Account menu" className="min-h-11 gap-2 rounded-xl pl-2 pr-2 sm:pr-3">
              <Avatar className="w-7 h-7">
                <AvatarFallback className="text-xs bg-primary text-primary-foreground">{initials}</AvatarFallback>
              </Avatar>
              <div className="hidden min-w-0 max-w-[10rem] flex-col items-start lg:flex">
                <span className="max-w-full truncate text-sm font-medium leading-none">{displayName}</span>
                <span className="mt-0.5 max-w-full truncate text-[10px] leading-none text-muted-foreground">{firmName}</span>
              </div>
              <ChevronDown className="w-3 h-3 text-muted-foreground" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuItem onClick={() => navigate("/settings")}>Settings</DropdownMenuItem>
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
