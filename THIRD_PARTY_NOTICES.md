# Third-party notices

The interface-management idea of this Windows build is based on
[ZhjGo/codex-skin-manager](https://github.com/ZhjGo/codex-skin-manager), which declares the MIT License.

The bundled runtime integration is a project-local implementation that preserves a non-invasive CDP
approach. It does not modify files under `WindowsApps` or the official Codex `app.asar`. This public
release deliberately excludes legacy screenshots and third-party character or portrait skin assets.

The theme-contract and readability work reviewed the public design direction of
[Fei-Away/Codex-Dream-Skin](https://github.com/Fei-Away/Codex-Dream-Skin). No upstream portrait,
character, screenshot, preview image, macOS runtime, or unlicensed artwork from that repository is
bundled here. The included “虚空哥特” background is original, project-generated, contains no people or
text, and is not a copy of any upstream preview.

Bundled JavaScript dependencies retain their own licenses in `node_modules` and in packaged application
metadata.
