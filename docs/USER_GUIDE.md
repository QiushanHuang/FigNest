<a id="english"></a>
# FigNest user guide

[English](#english) · [简体中文](#中文)

The 4.6.0 Mac download requires Apple Silicon and macOS 27+ and includes its runtime.
The browser edition requires Python 3.10+ on macOS or Linux.

## Choose your language

Use the **globe** in the main toolbar or preview, or open **Settings → Display → Language** (⌘, on a Mac). The globe shows the current language. On small screens it may show just a language code.

- **English** and **Simplified Chinese** apply immediately and persist in the data directory. Other windows read the change when they regain focus.
- **System default** uses Chinese for a Chinese system or browser language, and English otherwise. New databases start in this mode. Databases created by older versions retain Chinese until you change it.
- Switching keeps the current selection, annotation coordinates, view positions, notes and drafts intact. Finder and some system file picker controls use the macOS language.
- Readers can change the language in newly exported offline HTML for the current session. The source library and saved HTML are unchanged.

## 1. Start a library

The published Mac app comes in a DMG or ZIP. It is ad-hoc signed and has no Apple notarization. Open the DMG and drag **图匣.app** into Applications, or extract the ZIP and move the app there. The [4.6.0 packages](https://github.com/QiushanHuang/FigNest/releases/tag/v4.6.0) also include source code, an optional `image-collection-viewer` skill and checksums as separate downloads.

Click **Import**. Choose individual files or a directory, select an existing library or name a new one, then import. The result reports new, updated and skipped items. Reimport into the same library to retain its curation.

Expand **Import options** and choose **Keep folder hierarchy** to create virtual folders matching the selected directory structure. Assign an existing folder to keep a particular project under a stable parent. Add comma-separated tags and choose whether each import should also generate an offline HTML.

## 2. Organize and find

- Use the sidebar **＋** beside Folders to create a manual or smart folder. Choose a parent to make a subfolder. In a narrow window, expand the navigation control to reach libraries and folders.
- Click a thumbnail once to select. In wide windows the optional inspector shows types and tags, then details or the selection order. Open Details in a narrow window. Double-click/press Space to preview. Clicking the title opens the preview. Use More or the right-click menu for Finder access.
- Check boxes or use ⌘A for the current filtered result. Shift-select covers a continuous range. Selection remains when switching libraries.
- The bottom selection bar stays available while scrolling. View all selected items, including ones outside the current filters, then return to your original view. Use folders, tags, favorites or More for batch actions. The folder picker supports search and partial-membership feedback.
- Right-click a card or folder for contextual actions. Compare appears when 2–4 selected items are images. Permanent removal is kept in recovery.
- Search matches titles, paths, notes, tags and metadata within the displayed scope. Remove filter chips or clear filters; an empty result can search all assets with the same keywords. Use **Save filters** in All assets, a library or Favorites to create a smart folder. Folder membership, Unfiled, Duplicates and Hidden cannot currently be represented by a saved filter.
- Back and Forward (⌘[ / ⌘]) restore the previous scope, filters, page and scroll position. Arrow keys, Home/End and Page Up/Down move across results. Enter opens one item. Space on a selected thumbnail browses the selection when several items are selected.
- A missing metadata field is separate from a field containing the literal text “未标注”. Only the latter can be saved in a smart folder. You can filter by an exact tag.
- Batch edits and moves to recovery accept up to 5,000 items per operation. Narrow the selection first if you have more.
- Smart folders match all their selected conditions; manual membership is managed separately. The duplicate-content view indicates identical bytes, not visually similar images.

## 3. Compare and annotate

Select 2–4 image items, then **right-click → Compare**, click Compare in the persistent selection bar, or press ⌘Enter. Click a pane to make it the current image; a blue outline identifies it. The shared toolbar controls that image. Choose automatic/one-row/two-column layout (two columns for 3–4 images), optional relative zoom/pan linking, and fill-window view. **View alone → Back to comparison** restores the group, layout, active image, relative view positions and link setting. Previous and next stay within that comparison.

Pan (**V**), box zoom (**Z**), pixel distance (**R**), fit, 100%, pixel rulers and annotation visibility remain available with the annotation panel closed. Hold Space for temporary pan. Expand **Annotation tools** for arrows (**A**), lines (**L**), rectangles (**M**), ellipses (**O**), freehand (**B**), text (**T**), horizontal (**H**) and vertical (**G**) reference lines. These keys act on the current image and do not interrupt typing in text fields.

For text, enter the content and click the image to place it; Escape cancels an unplaced draft. Draw inside the image. Use Select to move a mark, Delete to remove the selected mark, and Undo/Redo to recover edits. **Clear annotations** clears the current image and can be undone. Choose **Open annotation tools by default** in the panel or Display settings; observation tools stay available either way.

Save explicitly with **Save annotations** or ⌘S / Ctrl+S, including when the text field has focus. Comparison offers **Save all**. Save state is separate from coordinates and mode. A close/navigation/quit/reload guard protects unsaved edits. On an error or version conflict, keep the editor open; failed saves preserve edits. An unplaced text draft must be placed or canceled before saving.

Export a marked PNG or annotation JSON for an independent copy of the marks. Saved annotations use original decoded pixel coordinates and remain separate from source bytes. Pixel distances are not calibrated physical measurements. New offline HTML exports show saved marks read-only; editing or creating marks requires the live library.

Open **Notes & attachments** from the inspector or context menu. Save the note explicitly. Closing a draft offers Save, Discard or Continue. Uploads persist independently, even if you discard the text or a later upload fails. Right-click a source-group button within a library to favorite or annotate the whole group.

## 4. Settings

The toolbar button and native **FigNest → Settings… / ⌘,** reach the same settings panel.

| Tab | Options |
| --- | --- |
| Display | Language, light/dark appearance, grid/list, thumbnail size, sorting, inspector, default annotation expansion |
| Import & export | Per-library target folder, tags, directory hierarchy, automatic HTML |
| Storage | Data location, managed-file/database sizes, open folder, database backup |
| About | Version, build, copyright and maintainer |

Display preferences and import rules save when changed. The native app menu also includes **About FigNest** in a standard Mac About panel.

## 5. Export and share

Choose a library, nested folder or smart folder in **Export**. Hidden items are excluded unless enabled. A new export leaves earlier exports intact. Download or locate its HTML file and open it in a browser without starting FigNest.

The HTML contains the chosen image/general-file bytes and saved annotations. Ordinary files are downloadable cards. Note attachments are listed by name; use the live library for those attachment bytes. New offline exports allow two-image comparison across groups and pages. Library exports support linked pan and zoom. Offline actions leave the live library untouched.

<a id="backup-en"></a>

## 6. Recovery, backup and update

**Move to Recovery** removes an item from ordinary views and allows restoration. A folder operation affects its virtual subtree; the member assets stay in the library. Removing a folder also clears import destinations pointing into that subtree, so future imports can continue.

**Delete permanently** and **Empty Recovery** show a current item count and require a typed phrase. They remove FigNest records and unreferenced managed data, not the source files or previously exported HTML.

Save notes and marks, finish transfers and close the live viewers. For the regular Mac app installed in Applications, stop its service with the bundled backend.

```sh
"/Applications/图匣.app/Contents/Resources/backend/library-backend" stop
```

For the source edition, run `python3 scripts/library.py stop` from the repository root. Adjust the app path if needed. For a custom library, pass `--data "/path/to/library"` **before** `stop`. The command verifies the service, process owner and library path. If verification fails, resolve the mismatch before replacing the app.

Copy the entire data directory, including the database, managed files and exports. The regular default is `~/Pictures/ImageCollectionViewer`. The isolated Mac preview defaults to `~/Pictures/FigNest Preview`. Settings backs up the database alone. Keep the previous app and full backup until you have reopened your library and checked the files.

## 7. Command-line automation

Run `python3 scripts/library.py --language en --help`. Use `state` for exact IDs, `import` or `refresh` for repeatable ingestion, and `export` for snapshots. See [automation](automation.md) and [metadata configuration](../references/configuration.md). The local service uses a loopback address; do not expose it on a shared network.

---
<a id="中文"></a>
## 图匣使用指南

[English](#english) · [简体中文](#中文)

4.6.0 Mac 下载包要求 Apple Silicon 与 macOS 27+，自带运行环境。
应用使用本地临时签名，尚未经过 Apple 公证。源码网页版支持 macOS 或 Linux，需要 Python 3.10+。

### 选择界面语言

点击主窗口或预览窗口工具栏的**地球图标**，或打开**设置 → 显示 → 界面语言**。Mac 快捷键为 ⌘,。地球旁显示当前语言，窄屏可能只显示语言简称。

- **简体中文**与 **English** 即时生效，偏好保存在当前数据目录。其他窗口重新获得焦点时读取更新。
- **跟随系统**根据系统或浏览器语言选择界面，中文环境使用简体中文，其他环境使用英文。新建的数据目录默认跟随系统，旧图库沿用中文，直到主动切换。
- 切换时保留所选素材、标注坐标、观察位置、备注和草稿。Finder 与系统文件选择框的部分按钮由 macOS 控制语言。
- 新导出的离线 HTML 支持读者在当前页面切换语言。读者的操作不会改写图库或原 HTML。

### 1. 建立图库

正式 Mac 应用可通过 DMG 或 ZIP 安装。打开 DMG，把 **图匣.app** 拖到“应用程序”目录，或先解压 ZIP 再移动应用。[4.6.0 下载页](https://github.com/QiushanHuang/FigNest/releases/tag/v4.6.0)还提供单独的源码包、可选的 `image-collection-viewer` 技能包和校验值。

点击**＋ 导入**，选择文件或目录，指定已有图库或填写新名称。导入结果会显示新增、更新和跳过数量。更新已有集合时请选择同一个图库，以保留之前的整理。

展开**导入选项**，可选择“保留目录层级”，按所选目录生成虚拟文件夹。也可以指定一个稳定的父文件夹，添加逗号分隔的标签，并选择导入后是否自动生成 HTML。

### 2. 整理和查找

- 点击侧栏文件夹旁的 **＋**，建立手动或智能文件夹；选择上级目录即可创建子文件夹。窄窗口中可展开导航进入图库和文件夹。
- 单击缩略图选择。宽窗启用详情时，右侧先显示可筛选的类型和常用标签，选中后显示素材详情或多选顺序。窄窗点“详情”打开侧栏。点击标题、双击或空格预览。通过更多或右键菜单在 Finder 定位原文件或图库副本。
- 通过复选框或 ⌘A 批量选择；Shift 连续多选。切换图库仍保留选择，方便跨项目比较。
- 底部选择栏随滚动常驻，可查看筛选范围外的已选项，再返回原页面。支持文件夹、标签、收藏和更多批量操作；文件夹选择支持搜索与部分成员提示。
- 图片与目录支持右键菜单。选中 2–4 张图片时可直接右键比较；永久删除入口留在回收区。
- 搜索在所显示的范围内匹配标题、路径、备注、标签和参数。可移除筛选条目或清空条件；无结果时保留关键词搜索全部素材。在全部素材、图库或收藏中可用**保存筛选**建立智能文件夹；文件夹成员、未分类、重复内容和已隐藏范围目前不能保存为筛选条件。
- 用后退、前进（⌘[ / ⌘]）恢复浏览范围、筛选、页码和滚动位置。方向键、Home / End、Page Up / Down 可以跨页移动。Enter 打开当前项，焦点在多选中的缩略图上时按空格可逐项预览。
- 支持按完整标签筛选。“缺少此项”匹配字段缺失或空字符串，和实际值“未标注”分开。缺字段条件暂时不能保存为智能文件夹。
- 批量编辑和移入回收区每次最多 5,000 项。超过时可先缩小选择范围。
- 智能文件夹要求同时满足选中的条件；手动分类单独管理。“重复内容”表示字节完全相同，不代表视觉相似。

### 3. 对比、标注和备注

选择 2–4 张图片，通过**右键 → 并排比较**、底部选择栏或 ⌘Enter 进入。点击面板使其成为当前图，蓝色边框明确操作目标，共享工具栏控制该图。支持自动/一行/两列布局（两列适用于 3–4 张图）、相对缩放和平移联动、铺满窗口。**单独查看 → 返回比较**恢复图片组、布局、当前图、相对观察位置和联动开关。前后切换只在当前比较组内进行。

平移（**V**）、框选放大（**Z**）、像素测距（**R**）、适应窗口、100%、像素标尺和标注显隐常驻；按住空格可临时平移。展开**标注工具**后，可用箭头（**A**）、直线（**L**）、矩形（**M**）、椭圆（**O**）、画笔（**B**）、文字（**T**）、水平（**H**）和垂直（**G**）参考线。快捷键作用于当前图片，输入文字时不会抢占单键。

文字输入后点击图片放置，Escape 取消未放置草稿。绘制需从图片内开始。选择工具可移动标注，Delete 删除选中的标注，撤销/重做恢复修改。**清除标注**一键清空当前图片，可撤销。在面板或显示设置里选择**默认展开标注工具**，收起后观察工具仍可用。

点击**保存标注**或 ⌘S / Ctrl+S 明确保存，文字框内同样有效；比较支持**保存全部**。保存状态与坐标、操作模式分开显示。关闭、切换、退出和重新载入前保护未保存修改；保存错误或版本冲突会保留编辑内容。未放置的文字须先放置或取消再保存。

可导出标注 PNG 或 JSON，独立保留标注数据。标注使用解码图片的原始像素坐标，单独保存，不改写源文件；像素距离不等于标定后的物理尺寸。新导出的离线 HTML 只读显示已保存标注，编辑标注需要实时图库。

在详情或右键菜单里打开**备注与附件**。关闭未保存的文字时可选择保存、放弃或继续编辑。附件逐个独立保存，放弃文字或后续文件上传失败时，已上传的附件仍会保留。在图库组别按钮上右键，可收藏或备注整个组。

### 4. 设置

右上角按钮和原生菜单 **FigNest → 设置… / ⌘,** 打开同一个设置面板。

| 分类 | 内容 |
| --- | --- |
| 显示 | 界面语言、深浅外观、网格/列表、缩略图、排序、详情面板、标注默认展开 |
| 导入与导出 | 各图库的默认目录、标签、目录层级和自动 HTML |
| 存储 | 数据位置、托管文件和数据库大小、打开目录、数据库备份 |
| 关于 | 版本、构建号、版权与维护者 |

显示与导入规则修改后保存到数据库。Mac 左上角应用菜单也提供标准的**关于 FigNest**窗口。

### 5. 导出与分享

点击**导出**，选择图库、目录及其子目录，或智能目录的结果。默认不包含隐藏项；每次产生一个新快照，之前的版本继续保留。拿到 HTML 后可直接用浏览器离线打开。

HTML 内嵌所选图片、普通文件内容及保存的说明。普通文件以可下载卡片呈现；备注附件只列名称，访问附件文件请回实时图库。新离线页支持跨组、跨页挑选两张图片比较。图库导出的快照还可以联动缩放和平移。离线操作不会修改本机数据库。

<a id="backup-zh"></a>

### 6. 回收、备份和更新

**移入回收区**可恢复。文件夹操作只影响虚拟目录树，成员素材仍在图库内。删除目录时会清除指向其子树的导入目标，以便后续导入继续执行。

**永久删除**与**清空回收区**会显示当前数量并要求输入确认词，移除图库记录及不再使用的托管内容；不会删除原始来源文件或已经导出的独立 HTML。

保存备注和标注，等文件传输结束，再关闭实时窗口。按安装方式停止对应的服务。正式应用装在“应用程序”目录时，用以下命令停止服务。

```sh
"/Applications/图匣.app/Contents/Resources/backend/library-backend" stop
```

使用源码版时，在仓库根目录运行 `python3 scripts/library.py stop`。应用装在其他位置时，请调整路径。使用自定义图库时，在 `stop` **前面**加上 `--data "/path/to/library"`。命令会核对服务身份、进程所属账号和图库路径。若核对失败，请先解决不一致再更换应用。

完整备份要复制整个数据目录，包括数据库、托管文件和导出快照。日常图库默认位于 `~/Pictures/ImageCollectionViewer`，独立 Mac 预览应用默认使用 `~/Pictures/FigNest Preview`。设置里的备份功能只复制数据库。在新版成功打开图库并核对文件前，请保留旧应用和完整备份。

### 7. 命令行自动化

运行 `python3 scripts/library.py --language zh-CN --help`。用 `state` 查看准确 ID，通过 `import` 或 `refresh` 重复导入，用 `export` 生成快照。详见[自动化接口](automation.md)和[元数据配置](../references/configuration.md)。服务仅监听本机，不要暴露到共享网络。
