import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type App, TFile } from "obsidian";
import type { PebbleSettings } from "../settings";
import { NativeWindow } from "./native-window";

const { win, BrowserWindow, screen, desktop } = vi.hoisted(() => {
	const win = {
		loadURL: vi.fn(),
		close: vi.fn(),
		getPosition: vi.fn(),
		getSize: vi.fn(),
		show: vi.fn(),
		focus: vi.fn(),
		on: vi.fn(),
		isDestroyed: vi.fn(),
		setPosition: vi.fn(),
		webContents: { executeJavaScript: vi.fn() },
	};
	return {
		desktop: { platform: "linux" },
		win,
		screen: {
			getPrimaryDisplay: vi.fn(),
			getDisplayNearestPoint: vi.fn(),
		},
		BrowserWindow: vi.fn(),
	};
});

vi.mock("obsidian", () => ({
	TFile: class { extension = "md"; },
	normalizePath: (path: string) => path,
	Notice: vi.fn(),
	Platform: {
		get isMacOS() { return desktop.platform === "darwin"; },
		get isWin() { return desktop.platform === "win32"; },
	},
}));
vi.mock("../electron/utils", () => ({
	getRemote: () => ({ BrowserWindow, screen }),
}));
vi.mock("./editor-html", () => ({
	buildEditorHTML: () => "<textarea></textarea>",
}));

describe("NativeWindow", () => {
	let settings: PebbleSettings;
	let editor: NativeWindow;
	const saveSettings = vi.fn();
	const processNote = vi.fn<(file: TFile, update: (content: string) => string) => Promise<string>>();

	beforeEach(() => {
		vi.resetAllMocks();
		desktop.platform = "linux";
		BrowserWindow.mockImplementation(function () { return win; });
		win.loadURL.mockResolvedValue(undefined);
		win.webContents.executeJavaScript.mockResolvedValue(undefined);
		win.getPosition.mockReturnValue([100, 50]);
		win.getSize.mockReturnValue([420, 320]);
		screen.getPrimaryDisplay.mockReturnValue({ workArea: { x: 0, y: 0, width: 1920, height: 1080 } });
		win.isDestroyed.mockReturnValue(false);
		saveSettings.mockResolvedValue(undefined);

		const app = {
			vault: {
				getAbstractFileByPath: () => new TFile(),
				read: () => Promise.resolve("An idea"),
				process: processNote,
			},
			workspace: { getActiveFile: () => null },
		} as unknown as App;
		settings = {
			notePath: "Inbox.md",
			monochromeTrayIcon: false,
			showNoteTitle: true,
			themeMode: "dark",
			windowPositions: {},
			windowWidth: 420,
			windowHeight: 320,
			trayOffsetX: 0,
			trayOffsetY: 0,
		};
		editor = new NativeWindow(app, () => settings, saveSettings);
	});

	afterEach(() => {
		vi.unstubAllGlobals();
	});

	it("saves the last edit before closing even with a vault write in progress", async () => {
		const firstWrite = Promise.withResolvers<void>();
		const lastUpdate = Promise.withResolvers<{ content: string; links: string[]; done: boolean }>();
		const saved: string[] = [];
		processNote.mockImplementationOnce(async (_file, update) => {
			await firstWrite.promise;
			const content = update("An idea");
			saved.push(content);
			return content;
		});
		processNote.mockImplementation(async (_file, update) => {
			const content = update("First edit");
			saved.push(content);
			return content;
		});
		win.webContents.executeJavaScript
			.mockResolvedValueOnce({ content: "First edit", links: [], done: false })
			.mockReturnValueOnce(lastUpdate.promise)
			.mockImplementationOnce(() => {
				lastUpdate.resolve({ content: "Last edit", links: [], done: true });
				return Promise.resolve();
			});

		await editor.toggle();
		const closing = editor.close();
		await lastUpdate.promise;
		expect(win.close).not.toHaveBeenCalled();
		firstWrite.resolve();
		await closing;

		expect(saved).toEqual(["First edit", "Last edit"]);
		expect(win.close).toHaveBeenCalledOnce();
	});

	it("opens web and mail links but ignores unsupported schemes", async () => {
		const openLink = vi.fn();
		vi.stubGlobal("window", { open: openLink });
		win.webContents.executeJavaScript.mockResolvedValueOnce({
			content: null,
			links: [
				"www.example.com",
				"http://example.org",
				"mailto:hi@example.com",
				"file:///note.md",
				"https://[invalid",
			],
			done: false,
		});

		await editor.toggle();
		await editor.close();

		expect(openLink.mock.calls).toEqual([
			["https://www.example.com", "_blank"],
			["http://example.org", "_blank"],
			["mailto:hi@example.com", "_blank"],
		]);
	});

	it("follows tray clicks between displays after saving the previous position", async () => {
		desktop.platform = "darwin";
		settings.windowPositions.darwin = { x: 100, y: 50 };
		const primary = { x: 0, y: 0, width: 1920, height: 1080 };
		const secondary = { x: 1920, y: -200, width: 1920, height: 1080 };
		const primaryTray = { x: 900, y: 0, width: 40, height: 32 };
		const secondaryTray = { x: 2820, y: -200, width: 40, height: 32 };
		screen.getDisplayNearestPoint
			.mockReturnValueOnce({ workArea: primary })
			.mockReturnValueOnce({ workArea: secondary })
			.mockReturnValueOnce({ workArea: primary });
		win.getPosition
			.mockReturnValueOnce([100, 50])
			.mockReturnValueOnce([2630, -160]);

		await editor.toggle(primaryTray);
		expect(win.setPosition).toHaveBeenLastCalledWith(100, 50, false);
		await editor.toggle(primaryTray);
		expect(BrowserWindow).toHaveBeenCalledTimes(1);
		expect(editor.isOpen()).toBe(false);

		await editor.toggle(secondaryTray);
		expect(win.setPosition).toHaveBeenLastCalledWith(2630, -160, false);
		await editor.close();
		expect(settings.windowPositions.darwin).toEqual({ x: 2630, y: -160 });

		await editor.toggle(primaryTray);
		expect(win.setPosition).toHaveBeenLastCalledWith(710, 40, false);
		expect(screen.getDisplayNearestPoint.mock.calls).toEqual([
			[{ x: 920, y: 16 }],
			[{ x: 2840, y: -184 }],
			[{ x: 920, y: 16 }],
		]);
		expect(BrowserWindow).toHaveBeenCalledTimes(3);
		expect(win.close).toHaveBeenCalledTimes(2);
		expect(saveSettings).toHaveBeenCalledTimes(2);
	});

	it.each([
		{ platform: "darwin", themeMode: "dark", type: "panel", backgroundColor: "#0f1114" },
		{ platform: "darwin", themeMode: "light", type: "panel", backgroundColor: "#ffffff" },
		{ platform: "win32", themeMode: "dark", type: undefined, backgroundColor: "#0f1114" },
		{ platform: "linux", themeMode: "dark", type: undefined, backgroundColor: "#0f1114" },
	] as const)(
		"opens a focused editor on $platform with the $themeMode theme",
		async ({ platform, themeMode, type, backgroundColor }) => {
			desktop.platform = platform;
			settings.themeMode = themeMode;
			settings.windowPositions[platform] = { x: 100, y: 50 };

			await editor.toggle();

			expect(BrowserWindow).toHaveBeenCalledOnce();
			expect(BrowserWindow).toHaveBeenCalledWith(
				expect.objectContaining({ type, backgroundColor }),
			);
			expect(win.setPosition).toHaveBeenCalledWith(100, 50, false);
			expect(win.show).toHaveBeenCalledOnce();
			expect(win.focus).toHaveBeenCalledOnce();
		},
	);
});
