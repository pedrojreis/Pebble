import {
	App,
	Plugin,
	PluginSettingTab,
	type Setting,
	type SettingDefinition,
	normalizePath,
} from "obsidian";
import { getDesktopPlatform, type DesktopPlatform } from "../electron/platform";

export type PebbleThemeMode = "light" | "dark";

export interface WindowPosition {
	x: number;
	y: number;
}

export interface PebbleSettings {
	notePath: string;
	monochromeTrayIcon: boolean;
	showNoteTitle: boolean;
	themeMode: PebbleThemeMode;
	/** Saved window position per OS platform — a position saved on one device
	 * (e.g. Windows) shouldn't be reused on another (e.g. macOS) when settings
	 * are synced across devices. */
	windowPositions: Partial<Record<DesktopPlatform, WindowPosition>>;
	windowWidth: number;
	windowHeight: number;
	/** Extra offset applied on first open (before any saved position) */
	trayOffsetX: number;
	trayOffsetY: number;
}

export const DEFAULT_SETTINGS: PebbleSettings = {
	notePath: "",
	monochromeTrayIcon: false,
	showNoteTitle: true,
	themeMode: "dark",
	windowPositions: {},
	windowWidth: 420,
	windowHeight: 320,
	trayOffsetX: 0,
	trayOffsetY: 0,
};

type SettingsTabPluginHost = Plugin & {
	settings: PebbleSettings;
	saveSettings(): Promise<void>;
	refreshTrayIcon(): void;
};

export class PebbleSettingTab extends PluginSettingTab {
	private plugin: SettingsTabPluginHost;

	constructor(app: App, plugin: SettingsTabPluginHost) {
		super(app, plugin);
		this.plugin = plugin;
	}

	override getSettingDefinitions(): SettingDefinition<keyof PebbleSettings>[] {
		return [
			{
				name: "Note",
				desc: "Choose the note that Pebble opens and saves as you type.",
				render: (setting) => this.renderNotePicker(setting),
			},
			{
				name: "Monochrome tray icon",
				desc: "Use a monochrome tray icon that blends with the system tray or menu bar.",
				render: (setting) => {
					setting.addToggle((toggle) => {
						toggle
							.setValue(this.plugin.settings.monochromeTrayIcon)
							.onChange(async (value) => {
								this.plugin.settings.monochromeTrayIcon = value;
								await this.plugin.saveSettings();
								this.plugin.refreshTrayIcon();
							});
					});
				},
			},
			{
				name: "Show note title",
				desc: "Show the current note title as a subtle watermark in the editor.",
				control: { type: "toggle", key: "showNoteTitle" },
			},
			{
				name: "Color mode",
				desc: "Choose whether the Pebble editor uses a white or dark background.",
				control: {
					type: "dropdown",
					key: "themeMode",
					options: { light: "White mode", dark: "Dark mode" },
				},
			},
			{
				name: "Horizontal tray offset",
				desc: "Horizontal offset in pixels applied when the window first opens near the tray icon. Positive moves right, negative moves left.",
				render: (setting) => this.renderTrayOffset(setting, "trayOffsetX"),
			},
			{
				name: "Vertical tray offset",
				desc: "Vertical offset in pixels applied when the window first opens near the tray icon. Positive moves down, negative moves up.",
				render: (setting) => this.renderTrayOffset(setting, "trayOffsetY"),
			},
			{
				name: "Reset window position",
				desc: "Clear the saved window position for this device so it recalculates near the tray icon on next open.",
				render: (setting) => {
					setting.addButton((button) => {
						button.setButtonText("Reset").onClick(() => this.resetWindowPosition());
					});
				},
			},
		];
	}

	private renderNotePicker(setting: Setting): void {
		setting.addDropdown((dropdown) => {
			dropdown.addOption("", "Select a note");
			const notes = this.plugin.app.vault
				.getMarkdownFiles()
				.sort((a, b) => a.path.localeCompare(b.path));
			for (const note of notes) {
				dropdown.addOption(note.path, note.path);
			}
			dropdown
				.setValue(this.plugin.settings.notePath)
				.onChange((value) => {
					this.plugin.settings.notePath = normalizePath(value);
					return this.plugin.saveSettings();
				});
		});
	}

	private renderTrayOffset(setting: Setting, key: "trayOffsetX" | "trayOffsetY"): void {
		setting.addText((text) => {
			text.setPlaceholder("0")
				.setValue(String(this.plugin.settings[key]))
				.onChange((value) => {
					const offset = Number(value);
					this.plugin.settings[key] = Number.isFinite(offset) ? offset : 0;
					// Otherwise the saved position masks the new offset.
					return this.resetWindowPosition();
				});
		});
	}

	private resetWindowPosition(): Promise<void> {
		delete this.plugin.settings.windowPositions[getDesktopPlatform()];
		return this.plugin.saveSettings();
	}
}
