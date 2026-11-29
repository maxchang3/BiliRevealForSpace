<p align="center">
  <img width="300" src="https://github.com/user-attachments/assets/98e82a51-d85d-49cf-aed8-01ba1d8fb383">
</p>

# BiliReveal For Space - 哔哩哔哩主页显示 IP 属地

![Greasy Fork 总下载量](https://img.shields.io/greasyfork/dt/534807?style=flat-square&color=444)

在哔哩哔哩个人主页显示 IP 属地。仅支持显示个人主页。为了获得完整体验，建议配合「[BiliReveal](https://github.com/maxchang3/BiliReveal)」使用。

> [!IMPORTANT]
> 首次使用需要在脚本菜单发起扫码授权，具体操作见[安装教程](#安装教程)。

## 使用环境

- **浏览器**：最新版 Chrome / Edge / Firefox / Safari 等支持 [扩展 API](https://developer.chrome.google.cn/docs/extensions) 的现代浏览器。
- **用户脚本管理器**：**推荐**
  - Chrome / Edge / Firefox：[Tampermonkey](https://www.tampermonkey.net/)、[Violentmonkey](https://violentmonkey.github.io/) 或 [ScriptCat](https://scriptcat.org/)
  - Safari：[Stay](https://github.com/shenruisi/Stay)（主要功能免费）或 [Tampermonkey](https://apps.apple.com/app/tampermonkey/id6738342400)（付费）。

> [!TIP]
> 脚本依赖用户脚本管理器提供的存储、菜单命令、剪贴板与跨域请求能力。如果脚本管理器询问跨域请求权限，请允许脚本访问 `app.bilibili.com` 和 `passport.bilibili.com`。

## 安装方式

推荐使用 Tampermonkey、Violentmonkey、ScriptCat、Stay 等用户脚本管理器，任选一种方式安装：

- [从 Greasy Fork 安装](https://greasyfork.org/scripts/534807)
- [从 ScriptCat 安装](https://scriptcat.org/zh-CN/script-show-page/9322)
- [从 GitHub Release 安装](https://github.com/maxchang3/BiliRevealForSpace/releases/latest/download/BiliRevealForSpace.user.js)

## 安装教程

1. 通过上面的任意一种方式安装并启用脚本。
2. 打开任意个人主页，在脚本管理器菜单选择「扫码授权」。
3. 用哔哩哔哩 App 扫描二维码并确认授权。二维码过期时，可在弹窗里点击「重新获取二维码」。
4. 授权完成后，脚本会查询当前主页。B 站返回属地时，会显示在用户名旁。
5. 授权失效或需要更换授权时，再从脚本菜单发起扫码。

## 使用说明

1. 脚本通过手机客户端 API 查询主页属地，授权信息保存在脚本管理器中，后续访问时无需重复扫码。
2. 在个人主页之间切换或使用浏览器前进后退时，脚本会自动查询并更新显示，无需手动刷新。
3. 页面没有显示属地时，可以在脚本菜单点「测试当前主页」。反馈问题时，可点「复制诊断信息」并附上报告。
4. 部分用户本身没有 IP 属地信息，或 B 站本次查询未返回属地，此时用户名旁不会显示。

## 常见问题

- **为什么页面没有显示属地？**
  - 先确认脚本已启用并完成扫码授权，再在脚本菜单点「测试当前主页」查看具体原因。
  - 若提示「授权已失效」或「接口要求登录」，请重新扫码授权。
  - 部分用户本身没有 IP 属地信息，或 B 站未返回属地，属于正常情况。
  - 请确保脚本为最新版本且运行正常。可尝试关闭其他可能冲突的脚本来排查问题。
  - 如果您是首次使用用户脚本管理器，需要开启[「开发者模式」与「允许用户脚本」](https://www.tampermonkey.net/faq.php?locale=zh#Q209)。
- **授权信息会被上传吗？**
  - 不会。授权信息只保存在本机用户脚本管理器的存储中，脚本直接向 B 站接口发起请求。
- **如何反馈问题？**
  - 在脚本菜单点「复制诊断信息」，然后到 [Issues](https://github.com/maxchang3/BiliRevealForSpace/issues) 附上诊断信息和问题描述。

## 感谢

- [bilibili-API-collect 存档](https://github.com/pskdje/bilibili-API-collect/blob/master/docs/login/login_action/QR.md) 提供了 TV 扫码授权接口的文档。
- [lzghzr](https://github.com/lzghzr) 的 [libBilibiliToken](https://github.com/lzghzr/TampermonkeyJS/blob/master/libBilibiliToken/libBilibiliToken.ts) 提供了原版客户端参数。
- [Bilibili 哔哩哔哩视频点踩](https://greasyfork.org/scripts/487644) 提供了部分实现参考。
- 青椒种子协助测试。
