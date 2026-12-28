import React from "react";
import SelectTheme from "../select-theme";
import LanguageSwitcher from "../language-switcher";
import ExpandedModeToggle from "../expanded-mode-toggle";
import ReduceAnimationsToggle from "../reduce-animations-toggle";

function AppearanceSection() {
  return (
    <div className="flex flex-col gap-5 [&_label]:capitalize">
      <div data-setting="language">
        <LanguageSwitcher />
      </div>
      <div data-setting="expanded-mode">
        <ExpandedModeToggle />
      </div>
      <div data-setting="reduce-animations">
        <ReduceAnimationsToggle />
      </div>
      <div data-setting="theme">
        <SelectTheme />
      </div>
    </div>
  );
}

export default AppearanceSection;
