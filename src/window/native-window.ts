import { App, Notice, TAbstractFile, TFile, normalizePath } from "obsidian";
import { getDesktopPlatform } from "../electron/platform";
import {
	ElectronBrowserWindowInstance,
	ElectronRectangle,
	getRemote,
} from "../electron/utils";
import { buildEditorHTML } from "./editor-html";
import { calculateWindowPosition } from "./position";
import { PebbleSettings } from "../settings";

export class NativeWindow {
	private win: ElectronBrowserWindowInstance | null = null;
	private opening = false;
	private app: App;
	private readSettings: () => PebbleSettings;
	private saveSettings: () => Promise<void>;
	private noteFile: TFile | null = null;
	private pendingContent: string | null = null;
	private closePromise: Promise<void> | null = null;
	private editorUpdates: Promise<void> | null = null;
	private savePromise: Promise<void> | null = null;
	private suppressModifyUntil = 0;
	private lastKnownContent = "";

	constructor(
		app: App,
		readSettings: () => PebbleSettings,
		saveSettings: () => Promise<void>,
	) {
		this.app = app;
		this.readSettings = readSettings;
		this.saveSettings = saveSettings;
	}

	async toggle(anchorBounds?: ElectronRectangle): Promise<void> {
		if (this.opening) {
			return;
		}

		if (this.closePromise) {
			await this.closePromise;
		}

		if (this.isOpen()) {
			await this.close();
			return;
		}
		await this.open(anchorBounds);
	}

	async close(): Promise<void> {
		if (this.closePromise) return this.closePromise;
		this.closePromise = this.doClose();
		try {
			await this.closePromise;
		} finally {
			this.closePromise = null;
		}
	}

	private async doClose(): Promise<void> {
		const win = this.win;
		const updates = this.editorUpdates;
		if (win && !win.isDestroyed() && updates) {
			try {
				await win.webContents.executeJavaScript("window.__pebbleEditor?.finish()");
				await updates;
			} catch {
				// The window may already have been closed by Electron.
			}
		}
		await this.savePromise;

		const file = this.noteFile;
		const content = this.pendingContent;
		if (file && content !== null && content !== this.lastKnownContent) {
			this.suppressModifyUntil = Date.now() + 1500;
			try {
				await this.app.vault.process(file, () => content);
			} catch {
				// Best effort on close
			}
		}

		this.noteFile = null;
		this.pendingContent = null;
		this.lastKnownContent = "";
		this.suppressModifyUntil = 0;
		this.editorUpdates = null;

		if (!this.win || this.win.isDestroyed()) {
			this.win = null;
			return;
		}

		this.persistWindowBounds(this.win);
		this.win.close();
		this.win = null;
	}

	private persistWindowBounds(win: ElectronBrowserWindowInstance): void {
		try {
			const [x, y] = win.getPosition();
			const [width, height] = win.getSize();
			const settings = this.readSettings();
			settings.windowPositions[getDesktopPlatform()] = { x, y };
			settings.windowWidth = width;
			settings.windowHeight = height;
			void this.saveSettings();
		} catch {
			// Non-critical — ignore if window is already destroyed
		}
	}

	isOpen(): boolean {
		if (!this.win) return false;
		if (this.win.isDestroyed()) {
			this.win = null;
			return false;
		}
		return true;
	}

	handleNotePathRenamed(oldPath: string, newPath: string): void {
		if (!this.noteFile || this.noteFile.path !== oldPath) {
			return;
		}

		const abstract = this.app.vault.getAbstractFileByPath(
			normalizePath(newPath),
		);
		if (abstract instanceof TFile && abstract.extension === "md") {
			this.noteFile = abstract;
		}
	}

	onVaultModify(file: TAbstractFile): void {
		if (
			!(file instanceof TFile) ||
			file.extension !== "md" ||
			!this.noteFile ||
			file.path !== this.noteFile.path ||
			!this.isOpen() ||
			this.savePromise ||
			this.closePromise ||
			Date.now() < this.suppressModifyUntil
		) {
			return;
		}

		void this.reloadEditorFromVault(file);
	}

	private async open(anchorBounds?: ElectronRectangle): Promise<void> {
		if (this.opening || this.isOpen() || this.closePromise) {
			return;
		}

		this.opening = true;
		const noteFile = this.resolveNoteFile();
		if (!noteFile) {
			this.opening = false;
			return;
		}
		this.noteFile = noteFile;

		const remote = getRemote();
		if (!remote) {
			new Notice("Pebble: electron remote is not available.");
			this.opening = false;
			return;
		}

		const settings = this.readSettings();
		const platform = getDesktopPlatform();
		const initialContent = await this.readInitialContent(noteFile);
		this.lastKnownContent = initialContent;
		const basename =
			settings.notePath.split("/").pop()?.replace(/\.md$/, "") ??
			"Pebble";

		try {
			const win = new remote.BrowserWindow({
				width: settings.windowWidth,
				height: settings.windowHeight,
				title: `${basename} — Pebble`,
				// Prevent a white flash when the editor's web contents close.
				backgroundColor: settings.themeMode === "light" ? "#ffffff" : "#0f1114",
				// Panels accept input over fullscreen apps without activating Obsidian.
				type: platform === "darwin" ? "panel" : undefined,
				frame: platform === "darwin" ? false : undefined,
				skipTaskbar: true,
				show: false,
				webPreferences: {
					nodeIntegration: false,
					contextIsolation: true,
				},
			});

			win.on("closed", () => {
				if (this.win === win) {
					this.win = null;
					this.editorUpdates = null;
				}
			});

			win.on("blur", () => {
				window.setTimeout(() => {
					if (!this.win || this.win !== win || win.isDestroyed()) {
						return;
					}
					void this.close();
				}, 80);
			});

			this.win = win;

			const html = buildEditorHTML(
				initialContent,
				basename,
				settings.showNoteTitle,
				settings.themeMode,
			);
			const editorDataUrl = `data:text/html;charset=utf-8,${encodeURIComponent(
				html,
			)}`;
			await win.loadURL(editorDataUrl);
			this.editorUpdates = this.readEditorUpdates(win);

			const savedPosition = settings.windowPositions[platform];
			// Without a tray display to check, keep the saved-position fallback.
			if (savedPosition && (!anchorBounds || !remote.screen)) {
				const { x, y } = savedPosition;
				win.setPosition(x, y, false);
			} else {
				this.positionNearTray(win, remote, anchorBounds, settings);
			}
			win.show();
			win.focus();
		} catch (err) {
			this.win = null;
			const errorMessage =
				err instanceof Error ? err.message : String(err);
			new Notice(`Pebble: failed to open window — ${errorMessage}`);
			console.error("Pebble: failed to open window", err);
		} finally {
			this.opening = false;
		}
	}

	private positionNearTray(
		win: ElectronBrowserWindowInstance,
		remote: NonNullable<ReturnType<typeof getRemote>>,
		anchorBounds: ElectronRectangle | undefined,
		settings: PebbleSettings,
	): void {
		if (!remote.screen) return;

		const [winWidth, winHeight] = win.getSize();
		const screen = remote.screen;

		const workArea = anchorBounds
			? (() => {
					const cx =
						anchorBounds.x + Math.round(anchorBounds.width / 2);
					const cy =
						anchorBounds.y + Math.round(anchorBounds.height / 2);
					return (
						screen.getDisplayNearestPoint({ x: cx, y: cy }) ??
						screen.getPrimaryDisplay()
					).workArea;
				})()
			: screen.getPrimaryDisplay().workArea;

		const { x, y } = calculateWindowPosition({
			anchor: anchorBounds,
			workArea,
			winSize: { width: winWidth, height: winHeight },
			offsets: { x: settings.trayOffsetX, y: settings.trayOffsetY },
			savedPosition: settings.windowPositions[getDesktopPlatform()],
		});
		win.setPosition(x, y, false);
	}

	private resolveNoteFile(): TFile | null {
		const notePath = this.readSettings().notePath.trim();
		if (!notePath) {
			new Notice("Pebble: select a note in plugin settings first.");
			return null;
		}

		const normalizedPath = normalizePath(notePath);
		if (!normalizedPath.endsWith(".md")) {
			new Notice("Pebble: selected note is not a Markdown file.");
			return null;
		}

		const abstract = this.app.vault.getAbstractFileByPath(normalizedPath);
		if (!(abstract instanceof TFile) || abstract.extension !== "md") {
			new Notice("Pebble: selected note does not exist in the vault.");
			return null;
		}

		return abstract;
	}

	private async readInitialContent(file: TFile): Promise<string> {
		try {
			return await this.app.vault.read(file);
		} catch {
			return "";
		}
	}

	private async readEditorUpdates(win: ElectronBrowserWindowInstance): Promise<void> {
		while (this.win === win && !win.isDestroyed()) {
			let update: unknown;
			try {
				update = await win.webContents.executeJavaScript("window.__pebbleEditor?.nextUpdate()");
			} catch {
				// A destroyed renderer can no longer send updates.
				return;
			}
			if (this.win !== win || !update || typeof update !== "object") return;
			if ("content" in update && typeof update.content === "string") {
				this.onEditorInput(update.content);
			}
			if ("links" in update && Array.isArray(update.links)) {
				for (const link of update.links) {
					if (typeof link === "string") this.openExternalLink(link);
				}
			}
			if (!("done" in update) || update.done !== false) return;
		}
	}

	/** Opens a link clicked in the editor; only web and mail links. */
	private openExternalLink(raw: string): void {
		// GFM autolinks like `www.example.com` have no scheme.
		const url = /^www\./i.test(raw) ? `https://${raw}` : raw;
		if (/^(https?:|mailto:)/i.test(url) && URL.canParse(url)) {
			// Obsidian routes window.open to the system browser.
			window.open(url, "_blank");
		}
	}

	private onEditorInput(content: string): void {
		this.pendingContent = content;
		void this.flushPendingContent();
	}

	private async flushPendingContent(): Promise<void> {
		if (this.savePromise || this.closePromise || !this.noteFile) return;

		const content = this.pendingContent;
		if (content === null || content === this.lastKnownContent) return;

		const save = this.saveToVault(this.noteFile, content);
		this.savePromise = save;
		await save;
		this.savePromise = null;

		// Only retry when new content arrived while saving.
		if (this.pendingContent !== content) {
			void this.flushPendingContent();
		}
	}

	private async saveToVault(file: TFile, content: string): Promise<void> {
		this.suppressModifyUntil = Date.now() + 1500;

		try {
			const activeFile = this.app.workspace.getActiveFile();
			const activeEditor = this.app.workspace.activeEditor?.editor;
			if (activeFile?.path === file.path && activeEditor) {
				activeEditor.setValue(content);
				this.lastKnownContent = content;
				return;
			}

			await this.app.vault.process(file, () => content);
			this.lastKnownContent = content;
		} catch (err) {
			const errorMessage =
				err instanceof Error ? err.message : String(err);
			new Notice(`Pebble: failed to save note — ${errorMessage}`);
		}
	}

	private async reloadEditorFromVault(file: TFile): Promise<void> {
		const content = await this.readInitialContent(file);
		if (content === this.lastKnownContent) {
			return;
		}

		this.lastKnownContent = content;
		this.pendingContent = null;
		await this.writeEditorContent(content);
	}

	private async writeEditorContent(content: string): Promise<void> {
		if (!this.win || this.win.isDestroyed()) {
			return;
		}

		try {
			await this.win.webContents.executeJavaScript(
				`window.__pebbleEditor?.setContent?.(${JSON.stringify(content)});`,
			);
		} catch {
			/* no-op */
		}
	}
}
