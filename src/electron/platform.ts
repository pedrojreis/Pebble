import { Platform } from "obsidian";

export type DesktopPlatform = "darwin" | "win32" | "linux";

export function getDesktopPlatform(): DesktopPlatform {
	if (Platform.isMacOS) return "darwin";
	return Platform.isWin ? "win32" : "linux";
}
