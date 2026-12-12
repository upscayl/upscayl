import { useSetAtom } from "jotai";
import {
  HistoryIcon,
  HomeIcon,
  ImageOffIcon,
  SettingsIcon,
} from "@/components/animated-icons";

import { showSettingsDialogAtom } from "@/atoms/toggle-settings";
import useTranslation from "@/components/hooks/use-translation";
import NavItem from "@/components/nav-item";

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
      <div className="flex flex-col gap-2 rounded-full border border-border/60 bg-card p-1">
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

      <NavItem
        variant="outline"
        label={t("Settings")}
        icon={SettingsIcon}
        onClick={() => setShowSettings(true)}
      />
    </nav>
  );
};

export default Sidenav;
