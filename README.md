<a id="english"></a>

# FigNest · 图匣

[English](#english) · [简体中文](#中文) · [User guide](docs/USER_GUIDE.md) · [4.5 changes](docs/releases/v4.5.0.md) · [Downloads](https://github.com/QiushanHuang/FigNest/releases)

<img src="docs/brand/fignest-icon.png" width="88" alt="FigNest">

**Compare figures across projects, mark the differences, and share a review in one HTML file.**

Keep a plot in both a paper folder and a presentation shortlist without moving its source file. Add a note explaining why you chose it. When a new result arrives, put the two versions side by side and zoom in together.

[![CI](https://github.com/QiushanHuang/FigNest/actions/workflows/ci.yml/badge.svg)](https://github.com/QiushanHuang/FigNest/actions/workflows/ci.yml)
[![Latest release](https://img.shields.io/github/v/release/QiushanHuang/FigNest)](https://github.com/QiushanHuang/FigNest/releases/latest)
[![Source runtime](https://img.shields.io/badge/Python-3.10%2B-356592)](CONTRIBUTING.md)

![Two synthetic plots with linked views, a guide at x = 400 px and a highlighted region](docs/images/comparison-4.5.png)

*The interface is in Simplified Chinese. The screenshots use synthetic figures from the included demo.*

## Choose a starting point

| You want to… | Start here |
| --- | --- |
| Install the published Mac app | [Download 4.4.0](https://github.com/QiushanHuang/FigNest/releases/tag/v4.4.0) for Apple Silicon and macOS 27+. The DMG and ZIP include the runtime. The app is ad-hoc signed and has no Apple notarization. |
| Try the 4.5.0 source preview | Run the demo below on macOS or Linux with Python 3.10+ and a current browser. The browser edition uses the Python standard library. |
| Build a separate Mac preview | Follow the [preview build instructions](CONTRIBUTING.md). The preview app uses its own library by default. |
| Read a shared gallery | Open the exported HTML directly in a browser. It works offline without FigNest or Python. |

**Updating an existing library?** Save edits, finish transfers, close live viewers and [stop the old service and back up the full library](docs/USER_GUIDE.md#backup-en) before switching versions.

## Try a comparison with 12 sample figures

Run these commands from the repository root. The demo creates a fresh directory for the sample images, library and offline export.

```sh
demo_dir="$(mktemp -d)"
python3 examples/create_demo.py --output "$demo_dir/figures" --data "$demo_dir/library"
python3 scripts/library.py --data "$demo_dir/library" launch
```

1. Open **Materials review**. Check the boxes on **Relaxation profile · 01** and **Response comparison · 01**.
2. Choose **并排比较** (Compare), then **联动视图** (Link views). Zoom in on either plot.
3. Choose **单独查看** (View alone), then **返回比较** (Return). The comparison restores the zoom, position and active image.
4. Open **标注工具** (Annotation tools) to mark a region. Save with **⌘S** or **Ctrl+S**. Choose **导出** (Export) in the main window to create a new read-only snapshot.

After closing the demo, stop its service in the same shell.

```sh
python3 scripts/library.py --data "$demo_dir/library" stop
```

## What's new in 4.5

![The 4.5 workspace showing a selected figure, its source, notes, tags and folders](docs/images/workspace-4.5.png)

- **Find your place again.** Back and Forward restore filters, page and scroll position. Filter by an exact tag or find items missing a metadata field.
- **Keep a shortlist across libraries.** The bottom bar offers preview for one item, comparison for 2–4 images, and sequential review for larger or mixed selections.
- **Work on the active image.** A shared toolbar keeps comparison panes aligned. Each image retains its own marks and save state.
- **Review offline.** New library snapshots support linked two-image comparisons across groups and pages. Earlier exports stay unchanged.

The grid reuses cards during selection, and the editor reuses existing marks when you pan. Large raster images on macOS can take longer to display the first time while FigNest creates smaller previews. See the [measurements and trade-offs](docs/releases/v4.5.0.md#performance).

## Use your own files

Run `python3 scripts/library.py launch` to open the regular local library. Choose **导入** (Import) to add files or a directory. You can preserve the folder hierarchy, assign tags and save rules for repeat imports. The [CLI and API guide](docs/automation.md) covers refresh and export by library ID.

| Task | Shortcut or control |
| --- | --- |
| Search in the current scope | ⌘K / ⌘F |
| Move across results | Arrow keys, Home / End, Page Up / Page Down |
| Select a range or all filtered items | Shift + select, ⌘A |
| Open a preview or compare selected images | Space / Enter, ⌘Enter |
| Pan, box zoom or measure pixels | V / Z / R |
| Save marks or undo an edit | ⌘S / ⌘Z |
| Open Mac settings | ⌘, |

**Import limits.** A browser import accepts up to 5,000 items and 256 MiB per batch, with a 20 MiB limit per file. Each note attachment can be up to 2 GiB.

**Storage and sharing.** The regular library keeps managed copies and a SQLite database under `~/Pictures/ImageCollectionViewer`. Back up the entire folder to include file contents. Virtual folders and annotations leave originals untouched. Exported HTML includes original file bytes, notes and saved marks. Note attachments are listed by name only. Check the export scope before sharing.

[User guide](docs/USER_GUIDE.md) · [Import rules](references/configuration.md) · [Automation](docs/automation.md) · [Changelog](CHANGELOG.md) · [Build and test](CONTRIBUTING.md)

---

<a id="中文"></a>

## 图匣 · 整理、比较与标注图片

[English](#english) · [简体中文](#中文) · [使用指南](docs/USER_GUIDE.md#中文) · [4.5 更新说明](docs/releases/v4.5.0.md#中文) · [下载](https://github.com/QiushanHuang/FigNest/releases)

<img src="docs/brand/fignest-icon.png" width="88" alt="图匣 FigNest">

**用图匣跨项目选图、并排对照、标出差异，再把整组图导出为一个离线 HTML 文件。**

同一张图可以同时放进论文插图和组会汇报两个文件夹，源文件留在原处。用备注记下选图理由。下次有了新结果，把两版图并排放大，就能接着看上次关注的细节。

![两张合成曲线图联动查看，参考线位于横向 400 像素处，左图用矩形标出关注区域](docs/images/comparison-4.5.png)

*界面使用简体中文。截图中的图表来自仓库自带的合成示例。*

### 选择使用方式

| 你想做什么 | 从这里开始 |
| --- | --- |
| 安装已发布的 Mac 应用 | [下载 4.4.0](https://github.com/QiushanHuang/FigNest/releases/tag/v4.4.0)。适用于 Apple Silicon 和 macOS 27+，DMG 与 ZIP 自带运行环境。应用采用本地临时签名，尚未经过 Apple 公证。 |
| 体验 4.5.0 源码预览版 | 在 macOS 或 Linux 上用 Python 3.10+ 和现代浏览器运行下方示例。网页版只依赖 Python 标准库。 |
| 单独构建 Mac 预览应用 | 参阅[预览版构建方法](CONTRIBUTING.md)。预览应用默认使用独立图库。 |
| 打开别人分享的图库 | 直接用浏览器打开导出的 HTML 文件，离线可用，无需安装图匣或 Python。 |

**已有图库需要升级？** 先保存编辑、完成文件传输并关闭实时窗口。按[备份与更新说明](docs/USER_GUIDE.md#backup-zh)停止旧服务，完整备份数据目录后再切换版本。

### 用 12 张示例图体验一次比较

在仓库根目录运行以下命令。示例图、图库和离线快照都会写入新建的临时目录。

```sh
demo_dir="$(mktemp -d)"
python3 examples/create_demo.py --output "$demo_dir/figures" --data "$demo_dir/library"
python3 scripts/library.py --data "$demo_dir/library" launch
```

1. 打开 **Materials review**，勾选 **Relaxation profile · 01** 和 **Response comparison · 01**。
2. 点击底部的**并排比较**，勾选**联动视图**，放大任意一张图。
3. 点击**单独查看**，再点**返回比较**。原来的倍率、观察位置和当前操作图都会恢复。
4. 展开**标注工具**，框出关注区域，用 **⌘S** 或 **Ctrl+S** 保存。在主窗口点**导出**，生成新的只读快照。

关闭演示窗口后，在同一个终端里停止示例服务。

```sh
python3 scripts/library.py --data "$demo_dir/library" stop
```

### 4.5 有哪些变化

![4.5 工作区显示选中图片的来源、备注、标签和所属文件夹](docs/images/workspace-4.5.png)

- **回到刚才的位置。** 后退、前进会恢复筛选、页码和滚动位置。可以按完整标签筛选，也可以找出缺少某个参数的素材。
- **跨图库挑图。** 单选时底部栏提供预览，选中 2–4 张图片可以并排比较，更多素材或混合文件则可逐项查看。
- **看清正在编辑的图。** 多图共用一条标注工具栏，画布保持对齐。每张图独立保存标注和编辑状态。
- **离线对照。** 新导出的图库快照支持跨组、跨页选择两张图片联动比较。以前导出的文件保持原样。

点选时复用现有卡片，平移时复用已绘制的标注。在 Mac 上首次浏览大位图时，生成缩略图可能增加等待时间。详见[性能实测与取舍](docs/releases/v4.5.0.md#性能实测)。

### 使用自己的文件

运行 `python3 scripts/library.py launch` 打开日常图库。点击**导入**添加文件或文件夹，可保留目录层级、添加标签并保存重复导入规则。[自动化指南](docs/automation.md)介绍如何按图库 ID 刷新与导出。

| 操作 | 快捷键 |
| --- | --- |
| 在当前范围搜索 | ⌘K / ⌘F |
| 在结果中移动 | 方向键、Home / End、Page Up / Page Down |
| 连续多选或全选筛选结果 | Shift + 选择、⌘A |
| 预览或比较已选图片 | 空格 / Enter、⌘Enter |
| 平移、框选放大、像素测距 | V / Z / R |
| 保存标注、撤销编辑 | ⌘S / ⌘Z |
| 打开 Mac 设置 | ⌘, |

**导入上限。** 浏览器每批最多导入 5,000 项、合计 256 MiB，单文件最大 20 MiB。备注附件每个最大 2 GiB。

**存储与分享。** 日常图库把托管副本和 SQLite 数据库放在 `~/Pictures/ImageCollectionViewer`。完整备份需要复制整个目录。虚拟文件夹和标注不会改写原文件。离线 HTML 包含原文件内容、备注和已保存的标注，备注附件只列出文件名。分享前请核对导出范围。

[使用指南](docs/USER_GUIDE.md#中文) · [导入规则](references/configuration.md) · [自动化](docs/automation.md) · [更新记录](CHANGELOG.md) · [构建与测试](CONTRIBUTING.md)

---

[Qiushan · @QiushanHuang](https://github.com/QiushanHuang) · [Contributors / 贡献者](CONTRIBUTORS.md) · [Third-party notices / 第三方声明](THIRD_PARTY_NOTICES.md)
