# SillyTavern Image Generation — Chatu8 (`st-chatu8`)

**Author:** 从前跟你一样 ([damoshen123](https://github.com/damoshen123/st-chatu8))  
**Version:** 3.2.4  
**Localization Notice (AFPL v9 §2(c)(i)):** English UI and documentation localization performed on 2026-12-04 while preserving all original authorship credits, license terms, and SillyTavern extension compatibility.

A third-party extension for [SillyTavern](https://github.com/SillyTavern/SillyTavern) that seamlessly integrates AI image generation into your chat experience. Using simple start and end tags, you can invoke Stable Diffusion, NovelAI, or ComfyUI directly from conversations to turn text descriptions into vivid images.

## ✨ Features

- **Multi-Backend Support**:
    - **Stable Diffusion**: Connects via the A1111/Forge WebUI API.
    - **NovelAI**: Supports both the Official Site and third-party NovelAI APIs.
    - **ComfyUI**: Highly customizable image generation via imported ComfyUI workflows.
- **Simple Tag Triggering**: Wrap prompts in customizable Start and End Tags (such as `[prompt]`) inside chat messages to automatically generate images.
- **Highly Configurable**:
    - **General Settings**: Switch seamlessly between backends and customize global trigger tags.
    - **Fine-Grained Parameters**: Configure Model, Sampler, Size, Steps, CFG Scale, and other parameters independently for each backend (SD, NovelAI, ComfyUI).
    - **Advanced Capabilities**: Supports SD Hires. Fix and ADetailer; NovelAI Vibe Transfer and Character Reference; ComfyUI LoRA and custom workflows.
- **Prompt Management**:
    - **Fixed Prompts**: Define Fixed Positive and Fixed Negative Prompts per backend.
    - **Prompt Presets**: Save and load multiple prompt configurations to switch styles effortlessly.
    - **Dynamic Replacement**: Configure Prompt Replacement rules to automatically map specific chat terms to image-generation tags.
- **User Experience**:
    - **Image Cache**: Built-in image caching to preview, manage, and download generated images with configurable retention periods.
    - **Quick Actions**: Long-press an image to edit tags, or double-click an image to trigger regeneration and actions.
    - **UI Integration**: Adds a settings entry in the SillyTavern sidebar plus a customizable Floating Button.
    - **Update Checks**: Automatically checks and notifies you of extension updates on startup.

## 🚀 Installation

1. In SillyTavern's Extensions menu, install the extension from this URL:
   ```
   https://github.com/damoshen123/st-chatu8
   ```
2. Restart SillyTavern.
3. Enable `st-chatu8` in the Extensions menu.

## 📖 Usage

The core workflow is straightforward:

### 1. Open the Settings Panel

Click the extension settings entry in the SillyTavern sidebar, or open the settings panel via the Floating Button.

### 2. Configure a Backend

- In the **General** tab, choose your preferred **Mode** (SD / NovelAI / ComfyUI).
- Switch to that backend's tab (for example, **SD**), enter your **API URL** (e.g., `http://127.0.0.1:7860`), and click **Connect & Refresh** to verify the connection.
- Configure your Model, Sampler, default dimensions, and other parameters as desired.

### 3. Generate Images in Chat

In any chat message, wrap your drawing prompt with the **Start Tag** and **End Tag** configured under **General** (defaults to `[` and `]`).

**Example:**

```
[1girl, solo, beautiful detailed eyes, looking at viewer]
```

The extension automatically detects the prompt, calls your selected backend, and displays the generated image directly in the chat.

## ⚙️ Settings Overview

Settings are organized across dedicated tabs:

### General

- **Enable Extension**: Master toggle for the extension.
- **Mode**: Choose the active image generation backend (SD, NovelAI, ComfyUI).
- **Tags**: Customize the Start Tag and End Tag used to trigger image generation.
- **Cache Management**: Set image cache retention duration or clear all cached images in one click.

### SD / NovelAI / ComfyUI Tabs

Each backend provides its own configuration tab, typically including:

- **API URL**: Endpoint URL for the backend service.
- **Fixed Prompts**: Global positive and negative prompts with preset management.
- **Prompt Replacement**: Rules that automatically replace or inject prompt text (e.g., replacing a character name or keyword with tags).
- **Quality Presets**: Quickly toggle Positive and Negative Quality Presets.
- **Generation Parameters**:
    - Model, VAE, Sampler, Scheduler
    - Width and Height
    - Steps, CFG Scale
    - Seed
- **Advanced Options**:
    - **SD**: Hires. Fix, Restore Faces, ADetailer.
    - **NovelAI**: SMEA, Vibe Transfer, Character Reference, and more.
    - **ComfyUI**: Workflow management supporting imported ComfyUI API JSON files.

### Other Tabs

- **Theme**: Customize the settings panel color theme and UI styles.
- **Floating Button**: Toggle and customize the Floating Button's appearance and size.
- **Image Cache**: Browse and manage all generated images.
- **About**: View extension info, check for updates, and access help resources.

---
Enjoy creating freely in SillyTavern!

## ACU Entry Rebuild Compatibility

Modified by `yunx738` with Codex assistance on 2026-09-13; continues under the [Aladdin Free Public License](LICENSE).

For generated World Info entries prefixed with `ACU-[...]-` or `TavernDB-ACU-`, selections and character bindings are stored by full entry name within the same World Info book to prevent misalignment when UIDs are reused during rebuilds. Matching does not depend on table or column names.

On first upgrade, refresh World Info and verify your selections. This behavior requires entry names to remain unique and stable; if an entry is renamed, duplicated, or its underlying content changes under the same name, re-verify your selection. Entries without these generated prefixes continue to be tracked by UID.

## Help & Support

- [Upstream Documentation (Feishu / Chinese)](https://gxcgf4l6b2y.feishu.cn/docx/XDo7dLpvhov6AexuLu3c8mpynSC?from=from_copylink)

## License

- [Aladdin Free Public License (v9)](LICENSE)
