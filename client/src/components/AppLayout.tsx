import { useAuth } from "@/_core/hooks/useAuth";
import {AccountNotice} from "./AccountNotice";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Briefcase,
  ChevronDown,
  DollarSign,
  Hammer,
  House,
  LayoutDashboard,
  LifeBuoy,
  Loader2,
  LogOut,
  MessageSquare,
  Plus,
  Search,
  Shield,
  User,
  Users,
} from "lucide-react";
import { ReactNode, useEffect, useState } from "react";
import { Link, useLocation, useSearch } from "wouter";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { MessagesCounterBadge, NotificationBell } from "@/components/NotificationBell";

interface NavItem {
  href: string;
  label: string;
  mobileLabel?: string;
  icon: React.ElementType;
}

const HOMEOWNER_NAV: NavItem[] = [
  { href: "/dashboard", label: "Your jobs", mobileLabel: "Home", icon: LayoutDashboard },
  { href: "/post-job", label: "Request help", mobileLabel: "Request", icon: Plus },
  { href: "/messages", label: "Messages", icon: MessageSquare },
  { href: "/support", label: "Support", icon: LifeBuoy },
];

const MY_HOME_NAV: NavItem = { href: "/my-home", label: "My Home", icon: House };

const HANDYMAN_NAV: NavItem[] = [
  { href: "/handyman/dashboard", label: "Dashboard", mobileLabel: "Home", icon: LayoutDashboard },
  { href: "/handyman/browse", label: "Find work", mobileLabel: "Browse", icon: Search },
  { href: "/handyman/bids", label: "My quotes", mobileLabel: "Quotes", icon: Briefcase },
  { href: "/handyman/messages", label: "Messages", icon: MessageSquare },
  { href: "/handyman/earnings", label: "Earnings", icon: DollarSign },
  { href: "/handyman/profile", label: "Profile", icon: User },
  { href: "/support", label: "Support", icon: LifeBuoy },
];

const ADMIN_BOTTOM_NAV: NavItem[] = [
  { href: "/admin", label: "Overview", icon: LayoutDashboard },
  { href: "/admin?view=jobs", label: "Jobs", icon: Briefcase },
  { href: "/admin?view=users", label: "Users", icon: Users },
  { href: "/admin/sms", label: "SMS", icon: MessageSquare },
  { href: "/admin/support", label: "Support", icon: LifeBuoy },
];

const HOMEOWNER_BOTTOM_NAV = HOMEOWNER_NAV.filter((item) =>
  ["/dashboard", "/post-job", "/messages"].includes(item.href)
);

const HANDYMAN_BOTTOM_NAV = HANDYMAN_NAV.filter((item) =>
  [
    "/handyman/dashboard",
    "/handyman/browse",
    "/handyman/bids",
    "/handyman/messages",
    "/handyman/profile",
  ].includes(item.href)
);

interface AppLayoutProps {
  children: ReactNode;
  title?: string;
}

function isActiveRoute(location: string, href: string) {
  if (location === href) return true;

  if (href === "/handyman/browse" && location.startsWith("/handyman/jobs/")) {
    return true;
  }

  if (href === "/dashboard" && location.startsWith("/jobs/")) {
    return true;
  }

  return false;
}

export function AppLayout({ children, title }: AppLayoutProps) {
  const { user, logout, isLoggingOut } = useAuth();
  const [location] = useLocation();
  const search = useSearch();
  const adminWorkspace = user?.role === "admin" && (location === "/admin" || location.startsWith("/admin/"));
  const adminView = new URLSearchParams(search).get("view") ?? "overview";
  const [isTextInputFocused, setIsTextInputFocused] = useState(false);

  const homeStatus = trpc.myHome.status.useQuery(undefined, {
    enabled: user?.userType === "homeowner" && user.role !== "admin",
    retry: false, staleTime: 60_000,
  });
  const showMyHome = user?.userType === "homeowner" && user.role !== "admin" && homeStatus.data?.enabled;
  const navItems = user?.userType === "handyman" ? HANDYMAN_NAV : showMyHome
    ? [...HOMEOWNER_NAV.slice(0, 2), MY_HOME_NAV, ...HOMEOWNER_NAV.slice(2)]
    : HOMEOWNER_NAV;
  const visibleNavItems = !user ? [] : adminWorkspace ? [{...navItems[0],label:"My dashboard"}] : user.role === "admin" ? navItems.filter((item) => item.href !== "/support") : navItems;
  const bottomNavItems = adminWorkspace ? ADMIN_BOTTOM_NAV :
    user?.userType === "handyman" ? HANDYMAN_BOTTOM_NAV : showMyHome ? [{...HOMEOWNER_BOTTOM_NAV[0],mobileLabel:"Jobs"}, HOMEOWNER_BOTTOM_NAV[1], MY_HOME_NAV, HOMEOWNER_BOTTOM_NAV[2]] : HOMEOWNER_BOTTOM_NAV;

  const { data: handymanProfile } = trpc.handymanProfiles.get.useQuery(undefined, {
    enabled: user?.userType === "handyman",
  });

  const profileImageUrl =
    user?.userType === "handyman" ? handymanProfile?.profileImageUrl : null;

  useEffect(() => {
    const isTypingTarget = (target: EventTarget | null) => {
      if (!(target instanceof HTMLElement)) return false;

      return target.matches(
        'textarea, [contenteditable="true"], input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]):not([type="file"])'
      );
    };

    const handleFocusIn = (event: FocusEvent) => {
      if (isTypingTarget(event.target)) setIsTextInputFocused(true);
    };

    const handleFocusOut = () => {
      window.setTimeout(() => {
        setIsTextInputFocused(isTypingTarget(document.activeElement));
      }, 0);
    };

    document.addEventListener("focusin", handleFocusIn);
    document.addEventListener("focusout", handleFocusOut);

    return () => {
      document.removeEventListener("focusin", handleFocusIn);
      document.removeEventListener("focusout", handleFocusOut);
    };
  }, []);

  const handleLogout = async () => {
    try {
      await logout();
      window.location.href = "/";
    } catch {
      toast.error("Failed to sign out");
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[100] focus:bg-white focus:p-3 focus:rounded-lg focus:outline-primary">Skip to content</a>
      <nav aria-label="Main navigation" className="fixed top-0 left-0 right-0 z-50 bg-white/95 backdrop-blur border-b border-border/60 shadow-sm">
        <div className="container flex items-center justify-between h-14">
          <Link href={adminWorkspace ? "/admin" : !user ? "/" : user.userType === "handyman" ? "/handyman/dashboard" : "/dashboard"}>
            <div className="flex items-center gap-2 cursor-pointer">
              <div className="w-7 h-7 bg-primary rounded-md flex items-center justify-center">
                <Hammer className="w-3.5 h-3.5 text-primary-foreground" />
              </div>
              <span className="font-semibold text-base tracking-tight">SaskHandy</span>
            </div>
          </Link>

          <div className="hidden md:flex items-center gap-1">
            {visibleNavItems.map((item) => {
              const isActive = isActiveRoute(location, item.href);

              return (
                <Link key={item.href} href={item.href} aria-current={isActive?"page":undefined}>
                  <div
                    className={cn(
                      "flex items-center gap-1.5 px-2 py-1.5 rounded-lg text-sm font-medium transition-colors cursor-pointer lg:px-3",
                      isActive
                        ? "bg-primary/10 text-primary"
                        : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
                    )}
                  >
                    <item.icon className="w-3.5 h-3.5" />
                    {item.label}
                    {item.label === "Messages" && <MessagesCounterBadge />}
                  </div>
                </Link>
              );
            })}

            {user?.role === "admin" && (
              <>
                <Link href="/admin">
                  <div
                    className={cn(
                      "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors cursor-pointer",
                      (location === "/admin" || location === "/admin/sms")
                        ? "bg-primary/10 text-primary"
                        : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
                    )}
                  >
                    <Shield className="w-3.5 h-3.5" />
                    Admin
                  </div>
                </Link>

                <Link href="/admin/support">
                  <div
                    className={cn(
                      "flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-sm font-medium transition-colors cursor-pointer",
                      location === "/admin/support"
                        ? "bg-primary/10 text-primary"
                        : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
                    )}
                  >
                    <LifeBuoy className="w-3.5 h-3.5" />
                    Support
                  </div>
                </Link>
              </>
            )}
          </div>

          <div className="flex items-center gap-1">
            {!user ? <Button asChild variant="outline" size="sm"><Link href="/sign-in">Sign in</Link></Button> : <>
            <NotificationBell />

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="gap-2 px-2 sm:px-3">
                  <div className="w-7 h-7 bg-primary/20 rounded-full flex items-center justify-center overflow-hidden">
                    {profileImageUrl ? (
                      <img
                        src={profileImageUrl}
                        alt={`${user?.name ?? "User"} profile`}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <span className="text-xs font-semibold text-primary">
                        {user?.name?.charAt(0)?.toUpperCase() ?? "U"}
                      </span>
                    )}
                  </div>
                  <span className="hidden sm:block text-sm font-medium max-w-24 truncate">
                    {user?.name}
                  </span>
                  <ChevronDown className="hidden sm:block w-3.5 h-3.5 text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>

              <DropdownMenuContent align="end" className="w-56">
                <div className="px-3 py-2">
                  <p className="text-sm font-medium truncate">{user?.name}</p>
                  <p className="text-xs text-muted-foreground capitalize">{user?.userType}</p>
                </div>

                <DropdownMenuSeparator />

                <div className="md:hidden">
                  {visibleNavItems.map((item) => (
                    <DropdownMenuItem key={item.href} asChild>
                      <Link href={item.href}>
                        <item.icon className="w-4 h-4 mr-2" />
                        {item.label}
                      </Link>
                    </DropdownMenuItem>
                  ))}

                  {user?.role === "admin" && (
                    <>
                      <DropdownMenuItem asChild>
                        <Link href="/admin">
                          <Shield className="w-4 h-4 mr-2" />
                          Admin Panel
                        </Link>
                      </DropdownMenuItem>
                      <DropdownMenuItem asChild>
                        <Link href="/admin/support">
                          <LifeBuoy className="w-4 h-4 mr-2" />
                          Support Inbox
                        </Link>
                      </DropdownMenuItem>
                    </>
                  )}

                  <DropdownMenuSeparator />
                </div>

                <DropdownMenuItem
                  onClick={handleLogout}
                  disabled={isLoggingOut}
                  className="text-destructive focus:text-destructive"
                >
                  {isLoggingOut ? (
                    <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  ) : (
                    <LogOut className="w-4 h-4 mr-2" />
                  )}
                  Sign Out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
            </>}
          </div>
        </div>
      </nav>

      <main id="main-content" tabIndex={-1}
        className="pt-14 pb-[calc(7rem+env(safe-area-inset-bottom))] md:pb-0"
        style={{ scrollPaddingBottom: "calc(7rem + env(safe-area-inset-bottom))" }}
      >
        {title && (
          <div className="border-b border-border/40 bg-white">
            <div className="container py-4 md:py-6">
              <h1 className="text-xl md:text-2xl font-serif text-foreground">{title}</h1>
            </div>
          </div>
        )}
        <div className="container py-5 md:py-8"><AccountNotice/>{children}</div>
      </main>

      {user&&<nav
        aria-label="Primary mobile navigation"
        className={cn(
          "fixed inset-x-0 bottom-0 z-50 border-t border-border/70 bg-white/95 backdrop-blur transition-transform duration-150 md:hidden",
          isTextInputFocused && "pointer-events-none translate-y-full"
        )}
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <div
          className={cn(
            "mx-auto grid h-16 max-w-lg items-stretch",
            bottomNavItems.length === 3 ? "grid-cols-3" : bottomNavItems.length === 4 ? "grid-cols-4" : "grid-cols-5"
          )}
        >
          {bottomNavItems.map((item) => {
            const isActive = isActiveRoute(location, item.href);
            const isPrimaryAction = item.href === "/post-job";

            return (
              <Link key={`mobile-${item.href}`} href={item.href} aria-current={isActive?"page":undefined}>
                <div
                  className={cn(
                    "relative flex h-full flex-col items-center justify-center gap-1 px-1 text-[11px] font-medium transition-all active:scale-95",
                    isActive ? "text-primary" : "text-muted-foreground"
                  )}
                >
                  <div
                    className={cn(
                      "relative flex h-8 w-8 items-center justify-center rounded-xl transition-colors",
                      isPrimaryAction
                        ? "bg-primary text-primary-foreground shadow-sm"
                        : isActive
                          ? "bg-primary/10 text-primary"
                          : "text-muted-foreground"
                    )}
                  >
                    <item.icon className="h-[18px] w-[18px]" />
                    {item.label === "Messages" && (
                      <span className="absolute -right-2 -top-2">
                        <MessagesCounterBadge />
                      </span>
                    )}
                  </div>
                  <span className={cn(isActive && "font-semibold")}>
                    {item.mobileLabel ?? item.label}
                  </span>
                </div>
              </Link>
            );
          })}
        </div>
      </nav>}
    </div>
  );
}
