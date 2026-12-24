import { useAtom, useSetAtom } from "jotai";
import {
  ArrowUpRight,
  LayoutDashboard,
  LogIn,
  LogOut,
  Star,
  UserIcon,
  Zap,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { ELECTRON_COMMANDS } from "@common/electron-commands";
import {
  cloudEnhancementsAtom,
  cloudModeAtom,
  desktopCreditsAtom,
  desktopUserAtom,
} from "@/atoms/user-settings-atom";
import {
  HistoryIcon,
  HomeIcon,
  ImageOffIcon,
  SettingsIcon,
} from "@/components/animated-icons";

import { showSettingsDialogAtom } from "@/atoms/toggle-settings";
import useTranslation from "@/components/hooks/use-translation";
import NavItem from "@/components/nav-item";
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

  return (
    <nav className="relative flex shrink-0 flex-col items-center justify-between gap-3 py-2 pl-2">
      <div className="flex flex-col gap-1 rounded-full border border-border/60 bg-card p-1">
        {children}
        <NavItem
          label={t("Home")}
          icon={HomeIcon}
          active={activeTab === "home"}
          onClick={() => onTabChange("home")}
        />
        <NavItem
          label={t("Remove background")}
          icon={ImageOffIcon}
          active={activeTab === "remove-background"}
          onClick={() => onTabChange("remove-background")}
        />
        <NavItem
          label={t("History")}
          icon={HistoryIcon}
          active={activeTab === "history"}
          onClick={() => onTabChange("history")}
        />
      </div>

      <div className="flex flex-col gap-2 rounded-full border border-border/60 bg-card p-1">
        <NavItem
          label={t("Settings")}
          icon={SettingsIcon}
          onClick={() => setShowSettings(true)}
        />

        <AccountMenu />
      </div>
    </nav>
  );
};

function AccountMenu() {
  const t = useTranslation();
  const setShowSettings = useSetAtom(showSettingsDialogAtom);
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
            className="rounded-full focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
          >
            <Avatar className="size-10 p-1">
              <AvatarImage
                src={user.photoURL}
                alt=""
                referrerPolicy="no-referrer"
              />
              <AvatarFallback>
                <UserIcon className="size-5" />
              </AvatarFallback>
            </Avatar>
          </button>
        ) : (
          <Button
            variant="outline"
            size="icon-lg"
            className="rounded-full"
            aria-label={t("Account and settings")}
          >
            <UserIcon className="size-5" />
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

        <DropdownMenuItem onSelect={() => setShowSettings(true)}>
          <SettingsIcon className="size-4" />
          {t("Settings")}
        </DropdownMenuItem>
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

            <DropdownMenuItem
              onSelect={getMoreCredits}
              className="justify-center rounded-2xl border font-medium"
            >
              <Zap />
              {t("Get More Credits")}
            </DropdownMenuItem>
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export default Sidenav;
