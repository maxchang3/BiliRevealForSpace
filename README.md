<p align="center">
  <img width="300" src="https://github.com/user-attachments/assets/98e82a51-d85d-49cf-aed8-01ba1d8fb383">
</p>

# BiliReveal For Space - 哔哩哔哩主页显示 IP 属地

![Greasy Fork 总下载量](https://img.shields.io/greasyfork/dt/534807?style=flat-square&color=444) ![](https://img.shields.io/badge/安装方式:-777) [![使用 Greasy Fork 安装](https://img.shields.io/badge/Greasy_Fork-7D160D)](https://greasyfork.org/scripts/534807)

在哔哩哔哩主页显示 IP 属地。仅支持显示个人主页。为了获得完整体验，建议配合「[BiliReveal](https://github.com/maxchang3/BiliReveal)」使用。

> [!IMPORTANT]
> 首次使用需要在脚本菜单发起扫码授权。具体操作见[安装教程](#安装教程)。

## 使用说明

1. 脚本通过手机客户端 API 查询主页属地，授权信息保存在脚本管理器中，后续访问时无需重复扫码。
2. 如果脚本管理器询问跨域请求权限，可允许脚本访问 `app.bilibili.com` 和 `passport.bilibili.com`。
3. 页面没有显示属地时，可以在脚本菜单点「测试当前主页」。反馈问题时，可点「复制诊断信息」并附上报告。

## 安装教程

1. 安装并启用此脚本。
2. 打开任意个人主页，在脚本管理器菜单选择「扫码授权」。
3. 用哔哩哔哩 App 扫描二维码并确认授权。二维码过期时，可在弹窗里点击「重新获取二维码」。
4. 授权完成后，脚本会查询当前主页。B 站返回属地时，会显示在用户名旁。

   <p>
     <img src="https://github.com/user-attachments/assets/98e82a51-d85d-49cf-aed8-01ba1d8fb383" width="50%"/>
   </p>

5. 授权失效或需要更换授权时，再从脚本菜单发起扫码。

## 感谢

- [bilibili-API-collect 存档](https://github.com/pskdje/bilibili-API-collect/blob/master/docs/login/login_action/QR.md) 提供了 TV 扫码授权接口的文档。
- [lzghzr](https://github.com/lzghzr) 的 [libBilibiliToken](https://github.com/lzghzr/TampermonkeyJS/blob/master/libBilibiliToken/libBilibiliToken.ts) 提供了原版客户端参数。
- [Bilibili 哔哩哔哩视频点踩](https://greasyfork.org/scripts/487644) 提供了部分实现参考。
- 青椒种子协助测试。
