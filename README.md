<h1 align="center">🪨 Pebble</h1>

<p align="center">
  <strong>A quick-capture notepad for Obsidian that lives in your menu bar.</strong>
</p>

<p align="center">
  <a href="https://github.com/pedrojreis/Pebble/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/pedrojreis/Pebble?style=flat-square&color=7c3aed"></a>
  <a href="https://community.obsidian.md/plugins/pebble"><img alt="Obsidian community plugin" src="https://img.shields.io/badge/Obsidian-community%20plugin-7c3aed?style=flat-square&logo=obsidian&logoColor=white"></a>
</p>

<p align="center">
  <img src="https://raw.githubusercontent.com/pedrojreis/Pebble/HEAD/images/pebble-demo.gif" alt="Animated demo: selecting the Pebble menu bar icon opens a small note window; typed markdown for a quote and a task renders live, a task is checked off, and clicking outside closes the window" width="660">
</p>

Pebble adds a small writing window to your menu bar or system tray. Point it at one markdown file in your vault, then select the icon whenever you need to jot something down. You don't have to bring the whole Obsidian window to the front.

## Features

- **One click away**: select the Pebble icon to open or close the window. It opens right next to the icon.
- **Stays out of your way**: the window closes as soon as you click somewhere else.
- **Live markdown**: headings, bold, italics, lists, tasks, quotes, code and links render as you type. The line you're editing shows its raw markdown. Select a checkbox to toggle a task, or a link to open it.
- **Single-file focus**: Pebble reads and writes only the note you choose.
- **Autosave**: your edits are written to disk as you type.
- **Remembers its place**: the window keeps its size and position on each device you use.
- **Your look**: choose a light or dark editor and a color or monochrome tray icon.

## Installation

### From community plugins

1. Open **Settings → Community plugins → Browse**.
2. Search for **Pebble**.
3. Select **Install**, then **Enable**.

You can also install it from Pebble's [community plugin page](https://community.obsidian.md/plugins/pebble).

### Manual installation

1. Download `main.js`, `manifest.json`, and `styles.css` from the [latest release](https://github.com/pedrojreis/Pebble/releases/latest).
2. Create a folder at `<your-vault>/.obsidian/plugins/pebble/`.
3. Copy the downloaded files into that folder.
4. Reload Obsidian and enable **Pebble** in **Settings → Community plugins**.

> [!NOTE]
> Pebble is desktop only. It uses the system tray, which isn't available on mobile.

## Usage

1. Open **Settings → Pebble** and choose a note from your vault.
2. Select the Pebble icon in your menu bar or system tray to show or hide the window.
3. Start writing.

## Settings

You can also find Pebble's settings by searching for them in Obsidian's settings.

| Setting                  | Description                                      | Default |
| ------------------------ | ------------------------------------------------ | ------- |
| **Note**                 | The vault note that Pebble reads and writes to.  | None    |
| **Monochrome tray icon** | Use a monochrome tray icon that blends in.       | Off     |
| **Show note title**      | Show the note title as a subtle background hint. | On      |
| **Color mode**           | Choose a white or dark editor background.        | Dark    |
