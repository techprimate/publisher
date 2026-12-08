cask "audiopatch-hal" do
  version "{{VERSION}}"
  sha256 "{{SHA_DARWIN_ARM64}}"

  url "https://packages.techprimate.com/audiopatch/downloads/v#{version}/AudioPatch-HAL-Installer.pkg"
  name "AudioPatch HAL Plug-in"
  desc "Virtual microphone driver for AudioPatch"
  homepage "https://github.com/techprimate/AudioPatch"

  depends_on arch: :arm64
  depends_on macos: :golden_gate

  pkg "AudioPatch-HAL-Installer.pkg"

  uninstall pkgutil: "^com\\.techprimate\\.AudioPatchHAL\\.pkg$"

  zap :not_required

  caveats do
    reboot
  end
end
