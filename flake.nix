{
  description = "NixOS electron dev environment";

  inputs = {
    mysystem.url = "path:/home/ray/.nixos-dots";
    nixpkgs.follows = "mysystem/nixpkgs";
    flake-utils.url = "github:numtide/flake-utils";
  };

  outputs = {
    self,
    nixpkgs,
    flake-utils,
    mysystem,
  } @ inputs:
    flake-utils.lib.eachDefaultSystem (
      system: let
        pkgs = import nixpkgs {inherit system;};
        fhs = pkgs.buildFHSEnv {
          name = "electron-fhs-shell";
          targetPkgs = pkgs:
            with pkgs; [
              alsa-lib
              atkmm
              at-spi2-atk
              cairo
              cups
              dbus
              expat
              glib
              glibc
              gtk2
              gtk3
              gtk4
              libdrm
              libsecret
              libxkbcommon
              libgbm
              mesa
              nspr
              nss
              nodejs_22
              pango
              udev
              libxcrypt-legacy
              libGL
              zlib
              vulkan-headers
              vulkan-loader
              libxcomposite
              libxdamage
              libxext
              libxfixes
              libxrandr
              libx11
              libxcb-util
              libxcb
            ];
        };
      in {
        devShells.default = fhs.env;
      }
    );
}
