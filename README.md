# 三角洲行动 24 小时盈亏助手

一个面向 Chrome / Edge 的本地浏览器扩展，用于统计 WeGame 三角洲助手页面中滚动近 24 小时的对局盈亏。

## 界面预览

![扩展运行界面](docs/screenshot.png)

截图中的战绩和统计数据仅用于展示本地运行效果。

> [!IMPORTANT]
> 本项目是非官方社区工具，与腾讯、WeGame、《三角洲行动》及其权利人无隶属、合作或背书关系。项目不包含或主张任何官方商标、图标及美术素材。

## 功能

- 捕获浏览器已经收到的战绩列表响应并计算滚动近 24 小时盈亏。
- 显示对局数、实际游玩时长、总带入、总带出、每小时平均带出和最近对局。
- 按账号隔离本地记录，保留最近 30 天，每个账号最多 3000 条。
- 提供捕获阶段与错误提示，便于排查 WeGame 接口变更。

## 隐私

- 不需要服务器或本地 Python 程序。
- 不申请 Cookie 权限，不读取 QQ 密码或原始 Cookie。
- 不上传任何数据，标准化后的计算字段仅保存在 `chrome.storage.local`。
- 扩展仅申请 `storage` 权限和 `https://www.wegame.com.cn/helper/df/*` 页面范围。

## 安装

1. 下载源码并解压。
2. Chrome 打开 `chrome://extensions`；Edge 打开 `edge://extensions`。
3. 开启“开发者模式”，点击“加载已解压的扩展程序”。
4. 选择项目中的 `extension` 目录。
5. 登录 WeGame 三角洲助手并打开战绩页，刷新一次页面。
6.超过单页显示的战绩需要自行翻页后会自动补齐
      
## 开发与测试

项目不需要安装运行时依赖。使用 Node.js 运行测试：

```powershell
node --test tests/*.test.js
```

仓库结构保持精简：可安装扩展全部位于 `extension/`，自动测试位于 `tests/`。扩展会识别 `DfmBattle/GetBattleList` 响应，图标源文件位于 `extension/icons/icon-source.svg`。

## 数据边界

扩展只保留对局编号、账号标识、时间、带入、带出、盈亏、地图和结果等计算字段。清除扩展数据或卸载扩展会删除本地记录。

“游玩时长”是近 24 小时战绩中各局 `gameTime` 的合计，不包含大厅和匹配等待时间。“每小时平均带出”按 `近24小时总带出 / 实际游玩小时数` 计算；若旧记录尚无时长字段，刷新 WeGame 战绩页后会自动补齐。

## 上游与许可

本项目基于 [BerryWoo/delta-force-data-center](https://github.com/BerryWoo/delta-force-data-center) 的工作流和接口研究进行浏览器扩展化开发。

代码使用 [GNU Affero General Public License v3.0 only](LICENSE) 发布。分发修改版本时请保留许可证、NOTICE 和对应源代码，并继续使用 AGPL-3.0-only。
