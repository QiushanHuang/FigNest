<a id="english"></a>

# <img src="docs/brand/fignest-icon.png" width="42" alt="FigNest icon" align="absmiddle"> FigNest

[![English](docs/badges/english-active.svg)](#english) [![简体中文](docs/badges/chinese.svg)](#中文) [![4.6.0 release](docs/badges/release-en.svg)](https://github.com/QiushanHuang/FigNest/releases/tag/v4.6.0) [![User guide](docs/badges/guide-en.svg)](docs/USER_GUIDE.md#english) [![What’s new](docs/badges/changes-en.svg)](docs/releases/v4.6.0.md#english) [![Try the demo](docs/badges/demo-en.svg)](#demo-en)

**Compare figures across projects, mark the differences and share the review as one offline HTML file.**

Keep one figure in several virtual folders without moving the original. Select 2–4 images, link their views and zoom into the same detail. Notes, tags and annotations stay with the library item.

![Two plots in the English interface, with linked views, matching pixel guides and a marked region](docs/images/comparison-4.6-en.png)

## Download 4.6.0

[![Download the Mac DMG](docs/badges/dmg.svg)](https://github.com/QiushanHuang/FigNest/releases/download/v4.6.0/FigNest-v4.6.0-macOS-arm64.dmg) [![Download the Mac ZIP](docs/badges/zip.svg)](https://github.com/QiushanHuang/FigNest/releases/download/v4.6.0/FigNest-v4.6.0-macOS-arm64.zip) [![Download source](docs/badges/source-en.svg)](https://github.com/QiushanHuang/FigNest/releases/download/v4.6.0/FigNest-v4.6.0-source.zip) [![Download skill](docs/badges/skill-en.svg)](https://github.com/QiushanHuang/FigNest/releases/download/v4.6.0/FigNest-v4.6.0-skill.zip) [![SHA-256 checksums](docs/badges/hash-en.svg)](https://github.com/QiushanHuang/FigNest/releases/download/v4.6.0/SHA256SUMS.txt)

**Mac app** · Apple Silicon · macOS 27 or later · Runtime included. Open the DMG and drag the app to Applications, or unzip the Mac ZIP. The app is locally signed and has not been notarized by Apple.

**Browser edition** · macOS or Linux · Python 3.10+ and a modern browser. Extract the source ZIP and run `python3 scripts/library.py launch` from its top-level folder. The optional skill ZIP contains the `image-collection-viewer` folder for compatible assistants.

**Upgrading?** Save edits, finish transfers, close the live viewers, stop the matching service and back up the entire data folder before replacing the app. [Backup and update instructions](docs/USER_GUIDE.md#backup-en)

## Switch languages without losing your place

Choose the **globe** in the workspace or preview, or open **Settings → Display → Language**. Select **English**, **Simplified Chinese** or **System default**. The native menus and window title follow your choice. Your filenames, labels and notes keep their original text.

- **New libraries** follow the system or browser language. Existing libraries keep their Chinese interface until you choose another language.
- **While comparing**, switching languages preserves the active image, zoom, selection, unsaved marks and text drafts.
- **When sharing**, a reader can switch the language in a new offline snapshot without changing your library. Existing HTML files stay as exported.

![English workspace with the library tree, saved search, selected figure and its notes](docs/images/workspace-4.6-en.png)

<a id="demo-en"></a>

## Try it with 12 sample figures

From the source folder, run the following in a terminal. The demo creates a separate temporary library with synthetic plots.

```sh
demo_dir="$(mktemp -d)"
python3 examples/create_demo.py --output "$demo_dir/figures" --data "$demo_dir/library"
python3 scripts/library.py --data "$demo_dir/library" launch
```

1. Open **Materials review** and select **Relaxation profile · 01** and **Response comparison · 01**.
2. Choose **Compare → Link views**. Zoom in, choose **View alone**, then **Back to comparison**.
3. Open **Annotation tools**. Add a guide or a box and save with **⌘S** or **Ctrl+S**.
4. Choose **Export** in the workspace. Open the new HTML file in a browser to review the saved marks offline.

After closing the demo, stop its service in the same terminal.

```sh
python3 scripts/library.py --data "$demo_dir/library" stop
```

## Everyday shortcuts

| Task | Shortcut |
| --- | --- |
| Search the current scope | ⌘K or ⌘F |
| Go back or forward with filters intact | ⌘[ or ⌘] |
| Move through results and across pages | Arrow keys, Home, End, Page Up, Page Down |
| Select a range or all results | Shift + select, ⌘A |
| Preview or compare a selection | Space or Enter, ⌘Enter |
| Pan, box zoom or measure in pixels | V, Z, R |
| Save annotations or undo | ⌘S, ⌘Z |
| Open Mac settings | ⌘, |

**Library and privacy.** The regular app and browser edition use `~/Pictures/ImageCollectionViewer` by default. Copy that whole directory to back up both the SQLite database and managed files. Offline exports include original file contents, notes and saved annotations. Note attachments are listed by name only. Check the scope before sharing.

**Import limits.** The main browser import accepts up to 5,000 items and 256 MiB per batch, with a 20 MiB limit per file. Each note attachment can be up to 2 GiB.

[![Automation](docs/badges/api-en.svg)](docs/automation.md) [![Build and test](docs/badges/build-en.svg)](CONTRIBUTING.md) [![Validation](docs/badges/validate-en.svg)](docs/validation.md#release-46) [![Changelog](docs/badges/history-en.svg)](CHANGELOG.md) [![GitHub Actions](docs/badges/ci.svg)](https://github.com/QiushanHuang/FigNest/actions/workflows/ci.yml)

[Qiushan · @QiushanHuang](https://github.com/QiushanHuang) · [Contributors](CONTRIBUTORS.md) · [Third-party notices](THIRD_PARTY_NOTICES.md)

---

<a id="中文"></a>

## <img src="docs/brand/fignest-icon.png" width="42" alt="图匣图标" align="absmiddle"> 图匣 · FigNest

[![English](docs/badges/english.svg)](#english) [![简体中文](docs/badges/chinese-active.svg)](#中文) [![4.6.0 发行版](docs/badges/release-zh.svg)](https://github.com/QiushanHuang/FigNest/releases/tag/v4.6.0) [![使用指南](docs/badges/guide-zh.svg)](docs/USER_GUIDE.md#中文) [![更新说明](docs/badges/changes-zh.svg)](docs/releases/v4.6.0.md#中文) [![体验示例](docs/badges/demo-zh.svg)](#demo-zh)

**跨项目挑图、并排标出差异，再把整组图分享为一个能离线打开的 HTML 文件。**

同一张图可以同时放进论文插图和组会汇报两个虚拟文件夹，源文件留在原处。勾选 2–4 张图片，用联动视图放大同一处细节。备注、标签和标注都保存在图库中。

![中文双图比较界面，左右两图联动显示，参考线对齐到相同像素位置，左侧用矩形标出关注区域](docs/images/comparison-4.6-zh.png)

### 下载 4.6.0

[![下载 Mac DMG](docs/badges/dmg.svg)](https://github.com/QiushanHuang/FigNest/releases/download/v4.6.0/FigNest-v4.6.0-macOS-arm64.dmg) [![下载 Mac ZIP](docs/badges/zip.svg)](https://github.com/QiushanHuang/FigNest/releases/download/v4.6.0/FigNest-v4.6.0-macOS-arm64.zip) [![下载源码包](docs/badges/source-zh.svg)](https://github.com/QiushanHuang/FigNest/releases/download/v4.6.0/FigNest-v4.6.0-source.zip) [![下载技能包](docs/badges/skill-zh.svg)](https://github.com/QiushanHuang/FigNest/releases/download/v4.6.0/FigNest-v4.6.0-skill.zip) [![SHA-256 校验值](docs/badges/hash-zh.svg)](https://github.com/QiushanHuang/FigNest/releases/download/v4.6.0/SHA256SUMS.txt)

**Mac 应用** · Apple Silicon · macOS 27 或更高版本 · 自带运行环境。打开 DMG，把图匣拖入“应用程序”目录，或解压 Mac ZIP。应用采用本地签名，尚未经过 Apple 公证。

**网页版** · macOS 或 Linux · Python 3.10+ 和现代浏览器。解压源码包，在顶层目录运行 `python3 scripts/library.py launch`。可选的技能包内含 `image-collection-viewer` 文件夹，可供支持该格式的助手使用。

**从旧版升级？** 请先保存编辑、等传输完成、关闭实时窗口，停止对应图库服务并完整备份数据目录，再替换应用。[备份与更新步骤](docs/USER_GUIDE.md#backup-zh)

### 随时切换语言，保留观察位置

点击主窗口或预览窗口的**地球图标**，也可以打开**设置 → 显示 → 界面语言**，选择**简体中文**、**English** 或**跟随系统**。Mac 菜单与窗口标题同步切换，文件名、自定义标签和备注保留原文。

- **第一次打开**，新建的数据目录跟随系统或浏览器语言。旧图库沿用中文，直到你主动切换。
- **比较过程中**，切换语言会保留当前图、倍率、选择、未保存的标注和文字草稿。
- **分享以后**，读者可在新导出的离线快照中独立切换语言。你的图库偏好和过去导出的 HTML 文件都不会改变。

![中文工作区显示图库目录、智能文件夹、所选图片和原文备注](docs/images/workspace-4.6-zh.png)

<a id="demo-zh"></a>

### 用 12 张示例图体验一次比较

在源码目录打开终端，运行以下命令。示例会在独立临时目录生成合成曲线图和图库。

```sh
demo_dir="$(mktemp -d)"
python3 examples/create_demo.py --output "$demo_dir/figures" --data "$demo_dir/library"
python3 scripts/library.py --data "$demo_dir/library" launch
```

1. 打开 **Materials review**，勾选 **Relaxation profile · 01** 和 **Response comparison · 01**。
2. 点击**并排比较**，勾选**联动视图**。放大图片后点**单独查看**，再点**返回比较**。
3. 展开**标注工具**，加一条参考线或画一个矩形，用 **⌘S** 或 **Ctrl+S** 保存。
4. 在主窗口点击**导出**。用浏览器打开新生成的 HTML，即可离线查看已保存的标注。

关闭演示窗口后，在同一个终端停止示例服务。

```sh
python3 scripts/library.py --data "$demo_dir/library" stop
```

### 常用快捷键

| 操作 | 快捷键 |
| --- | --- |
| 搜索当前范围 | ⌘K 或 ⌘F |
| 后退或前进并恢复筛选 | ⌘[ 或 ⌘] |
| 在结果中移动和跨页浏览 | 方向键、Home、End、Page Up、Page Down |
| 连续多选或全选当前结果 | Shift + 选择、⌘A |
| 预览或比较所选图片 | 空格或 Enter、⌘Enter |
| 平移、框选放大、像素测距 | V、Z、R |
| 保存标注、撤销编辑 | ⌘S、⌘Z |
| 打开 Mac 设置 | ⌘, |

**图库与隐私。** 常规应用和网页版默认使用 `~/Pictures/ImageCollectionViewer`。完整备份需复制整个目录，包含 SQLite 数据库和托管文件。离线 HTML 包含原文件内容、备注和已保存的标注，备注附件仅列出文件名。分享前请核对范围。

**导入上限。** 网页主图库每批最多 5,000 项、合计 256 MiB，单文件最大 20 MiB。每个备注附件最大 2 GiB。

[![自动化接口](docs/badges/api-zh.svg)](docs/automation.md) [![构建与测试](docs/badges/build-zh.svg)](CONTRIBUTING.md) [![验收记录](docs/badges/validate-zh.svg)](docs/validation.md#release-46) [![版本记录](docs/badges/history-zh.svg)](CHANGELOG.md) [![GitHub Actions](docs/badges/ci.svg)](https://github.com/QiushanHuang/FigNest/actions/workflows/ci.yml)

[作者 · @QiushanHuang](https://github.com/QiushanHuang) · [贡献者](CONTRIBUTORS.md) · [第三方声明](THIRD_PARTY_NOTICES.md)
