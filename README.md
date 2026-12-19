# Kitten4 协作聊天

![version](https://img.shields.io/badge/version-5.0-ff7829)
![manifest](https://img.shields.io/badge/manifest-v3-4285f4)
![chrome](https://img.shields.io/badge/Chrome%20%2F%20Edge-111%2B-34a853)

该项目基于编程猫 KITTEN4 多人协作的 WebSocket，不依赖额外服务器。

该项目仅在 **github** 发布，其他平台皆为盗版。请在 **github** 下载并使用。

安装或更新后，已经打开的 Kitten4 页面会自动刷新一次，马上就能用，不需要手动刷新。

## 功能

- 界面基于谷歌 Material Design 3（本地打包的 `@material/web` 现成组件），全套图标使用官方 Material Symbols Rounded，极简风格，无任何渐变与 Emoji，动效采用 iOS 风格的弹性缓动
- 配色跟随编辑器主题色，浅色 / 深色页面自动切换整套 MD3 语义色
- 消息伪装成一条原生注释走协作通道：只创建在「屏幕1 的背景」（第一个 `theatre.scenes`）里，坐标固定 `9999,9999`，收到创建回执后立即删除
- 只接受屏幕1 背景、坐标 `9999,9999` 的聊天注释；角色、其它屏幕背景里的暗号注释会被拦下，不会上屏也不会进入编辑器
- 图片不限制文件大小；超大图按 1080p 压缩发送，透明图保留透明通道
- 输入框带截屏键：进入选区模式后拖拽框选，底部可直接输入宽、高自定义截图尺寸，点「截取」把选区截图放进输入框，Esc 取消；截图时自动隐藏聊天 UI
- 输入框里的缩略图右上角没有关闭按钮，右侧保留「清空」一键取消全部待发图片
- 点击聊天里的图片打开全屏查看：鼠标滚轮缩放（1–8 倍，围绕指针）、放大后可拖动平移，Esc 或点空白处关闭；大图右上角没有关闭按钮
- 未读消息在页面标题提示（你有 n 条消息未读），切到其它界面也会保留；被 @ 时在面板顶部提供跳转按钮，直达那条消息
- 悬浮球可随意拖动放置，位置会记住；只在协作作品 / 协作会话中显示，普通单机作品不显示；协作频道尚未连上时也立刻显示并可展开面板查看「等待协作连接…」，WebSocket 一建立就立刻连接

## 文件结构

```
manifest.json
background.js     后台：安装/更新后自动刷新已打开的 Kitten4 页面、截屏 captureVisibleTab
inject.js         页面主世界：包装协作 WebSocket、收发注释
md3.js            页面主世界：打包好的 Material Design 3 组件库
content.js        页面主世界：聊天 UI、选区截图、图片处理、未读标题、主题跟随
bridge.js         隔离世界：把截图请求转交给后台
style.css         MD3 组件换肤与界面样式
icon.svg
icon16/32/48/128.png
```

## 安装

打开扩展管理页：

```
chrome://extensions/
```

或

```
edge://extensions/
```

打开 **开发者模式**，把 `Kitten4-Collaborative-Chat-v5.0.zip` 拖进去（或将 zip 解压后点「加载未打包的扩展程序」选择文件夹）。

> 截屏按钮使用 `chrome.tabs.captureVisibleTab`，因此扩展会申请 `<all_urls>` 权限；它只用于截取当前页面，不会上传任何数据。

## 开发与测试

测试全部在后台运行（Node 单测 + 无头 Edge，不会弹出可见窗口）：

```
node tests/protocol.test.js     # 协议 / 注释位置 / 图片限制 / 拦截        27/27
node tests/background.test.js   # 安装自动刷新 / 后台截屏消息               9/9
node tests/ui.test.js           # 无头浏览器 UI：连接、发送、选区截图、缩放、协作才显示  46/46
```

## 许可

代码仅供个人学习与交流使用，未附带正式开源许可；转发、二次开发请保留出处，并自行评估合规风险。
