import { useAtom, useSetAtom } from "jotai";
import {
  ArrowUpRight,
  LayoutDashboard,
  LogIn,
  LogOut,
  PanelLeftClose,
  PanelLeftOpen,
  Star,
  UserIcon,
  Zap,
} from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { toast } from "sonner";
import { ELECTRON_COMMANDS } from "@common/electron-commands";
import {
  cloudEnhancementsAtom,
  cloudModeAtom,
  desktopCreditsAtom,
  desktopUserAtom,
  sidenavExpandedAtom,
} from "@/atoms/user-settings-atom";
import { cn } from "@/lib/utils";
import {
  EraserIcon,
  HistoryIcon,
  HomeIcon,
  SettingsIcon,
} from "@/components/animated-icons";

import { showSettingsDialogAtom } from "@/atoms/toggle-settings";
import useTranslation from "@/components/hooks/use-translation";
import NavItem, { NavLabel } from "@/components/nav-item";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "./ui/dropdown-menu";
import { Avatar, AvatarFallback, AvatarImage } from "./ui/avatar";
import { Badge } from "./ui/badge";
import { Button } from "./ui/button";

const LEAD_SPRING = { type: "spring", stiffness: 520, damping: 34 } as const;
const TRAIL_SPRING = { type: "spring", stiffness: 180, damping: 17 } as const;

export type AppTab = "home" | "remove-background" | "history";

const Sidenav = ({
  activeTab,
  onTabChange,
  children,
}: {
  activeTab: AppTab;
  onTabChange: (tab: AppTab) => void;
  children?: React.ReactNode;
}) => {
  const t = useTranslation();
  const setShowSettings = useSetAtom(showSettingsDialogAtom);
  const [expanded, setExpanded] = useAtom(sidenavExpandedAtom);

  const pillRef = useRef<HTMLDivElement>(null);
  const [indicator, setIndicator] = useState<{
    top: number;
    bottom: number;
    dir: number;
  } | null>(null);

  useLayoutEffect(() => {
    const pill = pillRef.current;
    const active = pill?.querySelector<HTMLElement>('[aria-current="page"]');
    if (!pill || !active) return;
    const top = active.offsetTop;
    const bottom = pill.clientHeight - top - active.offsetHeight;
    setIndicator((prev) => {
      if (prev && prev.top === top && prev.bottom === bottom) return prev;
      return { top, bottom, dir: prev ? Math.sign(top - prev.top) : 0 };
    });
  }, [activeTab, expanded]);

  const toggleLabel = expanded ? t("Collapse sidebar") : t("Expand sidebar");

  return (
    <nav
      className={cn(
        "relative flex shrink-0 flex-col items-center justify-between gap-3 py-2 pl-2 transition-[width] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
        expanded ? "w-56" : "w-[62px]",
      )}
    >
      <div
        ref={pillRef}
        className="relative isolate flex w-full flex-col gap-2 rounded-[27px] border border-border/60 bg-card p-1.5"
      >
        {indicator && (
          <motion.div
            aria-hidden
            className="pointer-events-none absolute inset-x-1.5 -z-10 rounded-full bg-primary/20"
            initial={false}
            animate={{ top: indicator.top, bottom: indicator.bottom }}
            transition={{
              top: indicator.dir < 0 ? LEAD_SPRING : TRAIL_SPRING,
              bottom: indicator.dir > 0 ? LEAD_SPRING : TRAIL_SPRING,
            }}
            style={{ top: indicator.top, bottom: indicator.bottom }}
          />
        )}
        <Button
          variant="ghost"
          size="default"
          aria-label={toggleLabel}
          aria-expanded={expanded}
          title={toggleLabel}
          onClick={() => setExpanded(!expanded)}
          className={cn(
            "size-8 justify-center rounded-full border-none p-0 text-muted-foreground hover:bg-transparent! hover:text-foreground focus-visible:ring-0",
            expanded ? "self-end" : "self-center",
          )}
        >
          {expanded ? (
            <PanelLeftClose className="size-4.5 shrink-0" />
          ) : (
            <PanelLeftOpen className="size-4.5 shrink-0" />
          )}
        </Button>
        {children}
        <NavItem
          label={t("Home")}
          icon={HomeIcon}
          expanded={expanded}
          active={activeTab === "home"}
          onClick={() => onTabChange("home")}
        />
        <NavItem
          label={t("Remove background")}
          icon={EraserIcon}
          expanded={expanded}
          active={activeTab === "remove-background"}
          onClick={() => onTabChange("remove-background")}
        />
        <NavItem
          label={t("History")}
          icon={HistoryIcon}
          expanded={expanded}
          active={activeTab === "history"}
          onClick={() => onTabChange("history")}
        />
      </div>

      <div
        className={cn(
          "flex w-full flex-col gap-2 rounded-[27px] border border-border/60 bg-card p-1.5",
        )}
      >
        <NavItem
          label={t("Settings")}
          icon={SettingsIcon}
          expanded={expanded}
          onClick={() => setShowSettings(true)}
        />

        <AccountMenu expanded={expanded} />
      </div>
    </nav>
  );
};

function AccountMenu({ expanded }: { expanded?: boolean }) {
  const t = useTranslation();
  const [user, setUser] = useAtom(desktopUserAtom);
  const setCloud = useSetAtom(cloudModeAtom);

  const [profile, setProfile] = useAtom(desktopCreditsAtom);
  const credits = profile?.credits;
  const upgrade = profile?.planAction === "upgrade";
  const setEnhancements = useSetAtom(cloudEnhancementsAtom);

  const [busy, setBusy] = useState(true);
  const warnedInsecure = useRef(false);

  const openCloudPage = async (page: string) => {
    try {
      await window.electron.invoke(ELECTRON_COMMANDS.OPEN_CLOUD_PAGE, page);
    } catch {
      toast.error(t("Could not open Upscayl Cloud."));
    }
  };

  const getMoreCredits = () => openCloudPage("/pricing?tab=payg");

  const accountSummary = (
    <NavLabel show={!!expanded}>
      <span className="flex flex-col leading-tight">
        <span className="truncate">
          {user
            ? user.displayName || user.email?.split("@")[0] || t("Upscayl user")
            : t("Log In")}
        </span>
        {user && typeof credits === "number" && (
          <span className="truncate text-xs text-muted-foreground">
            {credits.toLocaleString()} {t("credits")}
          </span>
        )}
      </span>
    </NavLabel>
  );

  const loadAccount = async () => {
    const account = await window.electron.invoke(
      ELECTRON_COMMANDS.GET_DESKTOP_USER,
    );
    setUser(account?.user ?? undefined);

    if (account?.user && !account.secureStorage && !warnedInsecure.current) {
      warnedInsecure.current = true;
      toast.warning(
        t(
          "Secure storage is unavailable. You'll need to log in again next time.",
        ),
      );
    }
  };

  useEffect(() => {
    loadAccount()
      .catch(() => toast.error(t("Could not load your account.")))
      .finally(() => setBusy(false));
  }, []);

  useEffect(() => {
    setProfile(undefined);
    setEnhancements(undefined);

    if (!user) {
      setCloud(false);
      return;
    }

    return window.electron.onDesktopCredits((data) => {
      if (!data) {
        setUser(undefined);
        return;
      }

      setProfile(data);

      setEnhancements((current) => {
        if (!data.canUseEnhancements) {
          return undefined;
        }

        return current ?? { enhanceFace: "off", restoreDetails: "off" };
      });
    });
  }, [user, setCloud, setEnhancements, setProfile, setUser]);

  const handleAuth = async () => {
    setBusy(true);

    try {
      if (user) {
        await window.electron.invoke(ELECTRON_COMMANDS.LOGOUT_DESKTOP);
        setUser(undefined);
        return;
      }

      await window.electron.invoke(ELECTRON_COMMANDS.GENERATE_PKCE_CHALLENGE);
      await loadAccount();
    } catch {
      toast.error(
        user
          ? t("Could not log out.")
          : t("Could not log in. Please try again."),
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        {user?.photoURL?.startsWith("https://") ? (
          <button
            type="button"
            aria-label={t("Account and settings")}
            className="flex w-full items-center rounded-full text-left focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <Avatar className="size-10 shrink-0 p-1">
              <AvatarImage
                src={user.photoURL}
                alt=""
                referrerPolicy="no-referrer"
              />
              <AvatarFallback>
                <UserIcon className="size-5" />
              </AvatarFallback>
            </Avatar>
            {accountSummary}
          </button>
        ) : (
          <Button
            variant="outline"
            size="default"
            className="h-10 w-full justify-start gap-0 rounded-full px-[11px]"
            aria-label={t("Account and settings")}
          >
            <UserIcon className="size-5 shrink-0" />
            {accountSummary}
          </Button>
        )}
      </DropdownMenuTrigger>
      <DropdownMenuContent
        className={user ? "w-68 border p-2" : "w-60"}
        side="right"
        align="end"
        sideOffset={8}
      >
        {user && (
          <>
            <DropdownMenuLabel className="space-y-1 px-3 py-2">
              <div
                className="truncate text-sm text-foreground"
                title={user.displayName || undefined}
              >
                {user.displayName ||
                  user.email?.split("@")[0] ||
                  t("Upscayl user")}
              </div>
              {user.email && (
                <div
                  className="truncate text-xs font-normal text-muted-foreground"
                  title={user.email}
                >
                  {user.email}
                </div>
              )}
              {profile?.planStatus && (
                <Badge variant="outline" className="mt-1 capitalize">
                  {t("Plan")}: {profile.planStatus.replaceAll("_", " ")}
                </Badge>
              )}
            </DropdownMenuLabel>

            <div className="my-2 flex items-center justify-between gap-2 rounded-2xl border bg-foreground/4 p-1 pl-3 text-sm">
              <span aria-live="polite">
                {credits === undefined ? (
                  t("Loading credits…")
                ) : credits === null ? (
                  t("Credits unavailable")
                ) : (
                  <>
                    <strong>{credits.toLocaleString()}</strong> {t("credits")}
                  </>
                )}
              </span>

              <DropdownMenuItem
                onSelect={getMoreCredits}
                className="shrink-0 cursor-pointer gap-1 rounded-xl bg-primary px-2 py-1.5 text-primary-foreground data-highlighted:bg-primary/80! data-highlighted:text-primary-foreground!"
              >
                <Zap stroke="var(--primary-foreground)" />
                {t("Get More")}
              </DropdownMenuItem>
            </div>

            <DropdownMenuSeparator />

            <DropdownMenuItem onSelect={() => openCloudPage("/dashboard")}>
              <LayoutDashboard />
              {t("Dashboard")}
              <ArrowUpRight className="ml-auto text-muted-foreground" />
            </DropdownMenuItem>

            <DropdownMenuItem onSelect={() => openCloudPage("/account")}>
              <UserIcon />
              {t("Account")}
              <ArrowUpRight className="ml-auto text-muted-foreground" />
            </DropdownMenuItem>
          </>
        )}

        <DropdownMenuItem disabled={busy} onSelect={handleAuth}>
          {user ? <LogOut /> : <LogIn />}
          {busy ? t("Please wait…") : user ? t("Log Out") : t("Log In")}
        </DropdownMenuItem>

        {user && (
          <>
            <DropdownMenuSeparator />

            {profile?.planAction && (
              <DropdownMenuItem
                onSelect={() =>
                  openCloudPage(upgrade ? "/pricing" : "/account")
                }
                className="mb-1 justify-center rounded-2xl border border-border/60 bg-foreground/5 font-medium"
              >
                {upgrade ? <Star /> : <SettingsIcon className="size-4" />}
                {upgrade
                  ? t("Upgrade")
                  : profile.planAction === "fix"
                    ? t("Fix Payment")
                    : t("Manage Plan")}
              </DropdownMenuItem>
            )}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export default Sidenav;
