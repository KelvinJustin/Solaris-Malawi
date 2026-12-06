import { useEffect, useRef, useState } from "react";
import {
  LogOutIcon,
  UserIcon as LucideUserIcon,
} from "lucide-react";
import {
  BellIcon,
  CaretDownIcon,
  CloseIcon,
  CommandIcon,
  SearchIcon,
} from "./icons";
import { Button, buttonVariants } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from "@/components/ui/input-group";
import { SidebarTrigger } from "@/components/ui/sidebar";
import { useAuth } from "@/lib/auth";
import { api } from "@/lib/api";
import {
  buildNotifications,
  notificationsReadKey,
  readNotificationIds,
  type ApiKeySummary,
  type TransactionsPageSummary,
} from "@/lib/notifications";
import type { MerchantProfile } from "@/lib/profile";
import { useResource } from "@/lib/use-resource";
import { DashboardLink, useDashboardNavigation } from "./navigation";
import { cn } from "@/lib/utils";

export function DashboardTopbar() {
  const { merchant, logout } = useAuth();
  const { searchQuery, setSearchQuery } = useDashboardNavigation();
  const [isMobileSearchOpen, setIsMobileSearchOpen] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  const [logoutError, setLogoutError] = useState<string | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const mobileSearchInputRef = useRef<HTMLInputElement>(null);
  const displayName =
    merchant?.name.trim() || merchant?.email.split("@")[0] || "Account";
  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();

  const profile = useResource(() =>
    api<MerchantProfile>("/merchants/profile"),
  );
  const transactions = useResource(() =>
    api<TransactionsPageSummary>("/transactions?limit=20"),
  );
  const apiKeys = useResource(() =>
    api<ApiKeySummary[]>("/merchants/api-keys"),
  );
  const [readIds] = useState<string[]>(() =>
    readNotificationIds(notificationsReadKey(merchant?.email)),
  );
  const unreadCount =
    profile.status === "success" &&
    transactions.status === "success" &&
    apiKeys.status === "success"
      ? buildNotifications(
          profile.data,
          transactions.data.data,
          apiKeys.data,
        ).filter((item) => !readIds.includes(item.id)).length
      : 0;

  async function handleLogout() {
    setLogoutError(null);
    setIsLoggingOut(true);
    try {
      await logout();
    } catch {
      setLogoutError("Couldn't log out. Please try again.");
      setIsLoggingOut(false);
    }
  }

  const openMobileSearch = () => {
    setIsMobileSearchOpen(true);
    requestAnimationFrame(() => {
      mobileSearchInputRef.current?.focus();
    });
  };

  const closeMobileSearch = () => {
    setIsMobileSearchOpen(false);
  };

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();

        if (window.matchMedia("(max-width: 767px)").matches) {
          setIsMobileSearchOpen(true);
          requestAnimationFrame(() => {
            mobileSearchInputRef.current?.focus();
          });
          return;
        }

        searchInputRef.current?.focus();
      }

      if (event.key === "Escape") {
        setIsMobileSearchOpen(false);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  return (
    <header className="flex h-16 shrink-0 items-center justify-between gap-2 border-b bg-card px-4 md:h-20 md:px-8">
      {isMobileSearchOpen ? (
        <div className="flex w-full items-center gap-2 md:hidden">
          <InputGroup className="h-11 flex-1 rounded-lg border-none bg-secondary py-1 pr-2 pl-3">
            <InputGroupAddon className="pl-0 text-muted-foreground">
              <SearchIcon />
            </InputGroupAddon>
            <InputGroupInput
              ref={mobileSearchInputRef}
              className="h-full p-0 px-1.5! text-sm leading-5 tracking-tight placeholder:text-muted-foreground"
              aria-label="Search transactions and payments"
              placeholder="Search transactions and payments"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
            />
          </InputGroup>
          <Button
            type="button"
            variant="outline"
            size="icon-lg"
            className="size-8.5 shrink-0 rounded-lg"
            aria-label="Close search"
            onClick={closeMobileSearch}
          >
            <CloseIcon />
          </Button>
        </div>
      ) : (
        <>
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <SidebarTrigger className="size-8.5 shrink-0 md:hidden [&_svg]:size-5!" />

            <InputGroup className="hidden h-11 w-105.25 max-w-full rounded-lg border-none bg-secondary py-1 pr-2 pl-3 md:flex">
              <InputGroupAddon className="pl-0 text-muted-foreground">
                <SearchIcon />
              </InputGroupAddon>
              <InputGroupInput
                ref={searchInputRef}
                className="h-full p-0 px-1.5! text-sm leading-5 tracking-tight placeholder:text-muted-foreground"
                aria-label="Search transactions and payments"
                placeholder="Search transactions and payments"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
              />
              {searchQuery === "" ? (
                <InputGroupAddon
                  align="inline-end"
                  className="pr-0 text-muted-foreground"
                >
                  <div className="flex h-5.5 w-9.5 items-center justify-center gap-1 rounded-md bg-background px-2 py-1.5">
                    <CommandIcon />
                    <span className="text-sm leading-none">K</span>
                  </div>
                </InputGroupAddon>
              ) : null}
            </InputGroup>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="icon-lg"
              className="size-10 rounded-lg text-muted-foreground hover:bg-transparent hover:text-foreground md:hidden"
              aria-label="Open search"
              onClick={openMobileSearch}
            >
              <SearchIcon className="size-4" />
            </Button>

            <DashboardLink
              href="/notifications"
              aria-label={
                unreadCount > 0
                  ? `Notifications, ${unreadCount} unread`
                  : "Notifications"
              }
              className="relative flex size-11 items-center justify-center rounded-full hover:bg-muted"
            >
              <BellIcon className="size-6" />
              {unreadCount > 0 ? (
                <span
                  aria-hidden="true"
                  className="absolute -right-0.5 -top-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-destructive px-1 text-[11px] font-semibold text-destructive-foreground"
                >
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              ) : null}
            </DashboardLink>

            <DropdownMenu>
              <DropdownMenuTrigger
                type="button"
                className={cn(
                  buttonVariants({
                    variant: "ghost",
                    className:
                      "account-menu-trigger h-12 gap-2 rounded-full border bg-card px-2.5 py-1 hover:bg-muted aria-expanded:bg-muted [&_svg]:size-4",
                  }),
                )}
                aria-label="Account menu"
              >
                <span
                  aria-hidden="true"
                  className="flex size-8.5 items-center justify-center rounded-full border border-border bg-muted text-xs font-semibold text-muted-foreground"
                >
                  {initials}
                </span>
                <CaretDownIcon className="hidden md:block" />
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                className="tallie-dashboard w-56"
              >
                <DropdownMenuLabel className="font-normal">
                  <div className="leading-tight">
                    <p className="text-sm font-medium text-foreground">
                      {displayName}
                    </p>
                    <p>{merchant?.email}</p>
                  </div>
                </DropdownMenuLabel>
                <DropdownMenuSeparator />
                <DropdownMenuGroup>
                  <DropdownMenuItem asChild>
                    <DashboardLink href="/account">
                      <LucideUserIcon />
                      Account
                    </DashboardLink>
                  </DropdownMenuItem>
                </DropdownMenuGroup>
                <DropdownMenuSeparator />
                <DropdownMenuItem
                  variant="destructive"
                  disabled={isLoggingOut}
                  onSelect={(event) => {
                    event.preventDefault();
                    void handleLogout();
                  }}
                >
                  <LogOutIcon />
                  {isLoggingOut ? "Logging out…" : "Log out"}
                </DropdownMenuItem>
                {logoutError ? (
                  <p role="alert" className="px-2 py-1 text-xs text-destructive">
                    {logoutError}
                  </p>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </>
      )}
    </header>
  );
}
