# 月薪喵 Codex 皮肤管家

面向当前 Windows 设备制作的 Codex 桌面主题管理器。管理器使用 Electron 提供窗口与托盘界面，
底层打包经过修复的 Dream Skin 运行时，通过本机回环 CDP 会话应用主题，不修改 `WindowsApps`
或官方 `app.asar`。

## 功能

- 双击启动、关闭后驻留系统托盘
- 一键启动并应用、暂停/继续、恢复官方外观
- 内置“月薪喵”和原创“虚空哥特”主题，并保留本机主题库
- 从图片制作主题：默认自动提取主色、辅助色与明暗倾向，生成协调的完整色板；也可关闭自动取色并逐项手动微调外观、构图与壁纸强度
- 新增“海报首页”版式：把真实的 Codex 欢迎标题和四张原生建议卡放入横幅，不覆盖按钮、输入框或交互控件
- 五个原创风格模板：月下花园、虚空哥特、赛博霓虹、深海纸感、玫瑰海报
- 可自定义品牌副标题、欢迎语、状态标签、首页短句，以及海报标题、眉题、副句、角标和建议卡质感
- 导入/导出不含执行脚本的 `.ymskin` 主题包
- 可选开机自启动：登录 Windows 后先启动带当前皮肤的 Codex；已按普通方式打开的 Codex 不会被后台强制重启
- Store 包身份、端口归属、进程身份和配置备份校验

## 本机要求

- Windows x64
- Microsoft Store 版 Codex
- PowerShell 7（可回退 Windows PowerShell）
- Node.js 22 或更高版本

## 启动方式

已在桌面创建 **“月薪喵 Codex 皮肤管家”** 快捷方式，双击即可打开，不会显示终端窗口。

若 Windows 应用控制策略拦截未签名 EXE，可使用项目根目录的 `月薪喵 Codex 皮肤管家.vbs` 静默启动器。
它会优先从系统 `PATH` 查找 Node.js，并回退到常见安装路径；不会写入或依赖任何用户电脑的固定绝对路径。

当前安装版和便携版产出位于 `release/<版本>/final`。开机自启动使用 Windows“启动”文件夹快捷方式，
因此便携版即使路径中包含空格也能正常启动；移动便携版后，请在新位置打开管理器并重新开关一次“开机自启动”。

发布的 EXE 当前未进行代码签名；Windows SmartScreen 或企业应用控制可能显示警告或阻止运行。遇到这种情况，
请使用本项目源码与上述静默启动器，或在确认来源可信后按本机组织策略处理。

## 开发

```powershell
npm install
npm test
npm run check
npm start
```

## 打包

```powershell
npm run dist:win
```

安装版和便携版生成在 `dist`。安装版适合启用“登录后驻留托盘”。

若网络无法从 GitHub 下载构建工具，可先设置镜像：

```powershell
$env:ELECTRON_MIRROR = 'https://npmmirror.com/mirrors/electron/'
$env:ELECTRON_BUILDER_BINARIES_MIRROR = 'https://npmmirror.com/mirrors/electron-builder-binaries/'
npm run dist:win
```

## 数据位置

主题、状态、日志和可逆配置备份位于：

```text
%LOCALAPPDATA%\CodexDreamSkin
```

## 来源

界面管理思路基于 [ZhjGo/codex-skin-manager](https://github.com/ZhjGo/codex-skin-manager)。
本次主题契约与可读性策略也参考了 [Fei-Away/Codex-Dream-Skin](https://github.com/Fei-Away/Codex-Dream-Skin)
的公开设计方向；本项目未打包其人物、截图、预览图或其他受限素材。运行时始终保持
`codex-dream-skin` 的安全边界。详见 `THIRD_PARTY_NOTICES.md`。
