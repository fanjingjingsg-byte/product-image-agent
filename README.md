# 产品图生成 agent

上传一张商品照，设置画面比例、场景和张数，可得到一组能放大查看和单独下载的商品图。网页通过本地 Node.js 服务调用你自己的 Dify Chatflow，在对话记录里实时显示实际运行的节点。

## 本地运行

准备 macOS 或 Linux、Node.js 22 或更高版本、npm，以及一个已发布且能生成图片的 Dify Cloud Chatflow。

```sh
git clone https://github.com/fanjingjingsg-byte/product-image-agent.git
cd product-image-agent
npm ci
npm run configure
npm start
```

在配置提示处输入自己的 Dify 应用 API Key。打开 [本地工作台](http://127.0.0.1:4317/)，上传 JPG、PNG、WebP 或 HEIC 商品照。浏览器会先把图片处理至 3 MB 以内，点击「生成」后再发送。支持 7 种比例，每次可生成 1–4 张，默认 2 张。

## 配置 Dify Chatflow

在 Dify Cloud 发布自己的 Chatflow，设置以下开始节点变量，并让回答节点输出图片文件或 Markdown 图片。模型、出图服务和工作流由运行者在 Dify 中配置。接口调用方式见 [Dify Chatflow 官方文档](https://docs.dify.ai/en/api-reference/guides/chatflow)。

| 变量 | 类型 | 可选值 |
| --- | --- | --- |
| `product_image` | 单文件 | 图片，启用本地上传 |
| `ratio` | 单选 | 1:1、3:4、4:3、2:3、3:2、16:9、9:16 |
| `scene` | 单选 | 两种都要、纯商品展示场景、人机交互场景 |
| `count` | 数字 | 1–4 |

服务端连接 `https://api.dify.ai/v1`。如工作流返回其他图片 CDN 的 HTTPS 地址，可在启动时用 `IMAGE_CDN_HOSTS` 指定可信主机名，多个主机用逗号隔开。

## 数据与密钥

服务仅监听本机。成片存入 `.local/results/`。Dify 凭据使用 AES-256-GCM 加密，密文位于 `.local/`，随机主密钥保存在当前用户的 `~/Library/Application Support/StillStudio/` 下。移动项目目录后重新运行 `npm run configure`。浏览器只与本地服务通信，生成时服务端会把所选照片和拍摄要求发送至 Dify。

首次打开即可使用自己的图片。若要显示本地示例，可在 `public/` 下同时放置 `reference.jpg`、`sample-1.png` 和 `sample-2.png`，分别对应商品原图、纯展示图和交互场景图。这些文件已加入 Git 忽略列表。

## 许可证

原创代码使用 [MIT 许可证](LICENSE)。HEIC 解码依赖 heic-to 1.3.0，使用 LGPL-3.0。[第三方许可说明](licenses/heic-to.txt)

## Vercel 托管

导入本仓库即可使用仓库中的 Vercel 构建配置。为生产环境设置三个 Sensitive 变量：`STUDIO_ACCESS_CODE` 为随机生成访问码，`STUDIO_MASTER_KEY` 为 Base64 编码的 32 字节随机密钥，`DIFY_CREDENTIAL` 为用这个主密钥加密的 Dify 凭据（AES-256-GCM，Base64 编码的 12 字节 IV、16 字节认证标签和密文依次拼接）。修改生产变量后需重新部署。请在可信环境生成并保存这些值。

线上页面可分享，生成接口在每次调用 Dify 前验证访问码。生成进度通过流式响应显示。成片经绑定当前会话的短时链接传送至浏览器，下载按钮在当前页面有效，离开前请保存。部署包仅包含应用文件，示例照片与本地凭据保留在本机。

## GitHub Pages

[Pages 工作台](https://fanjingjingsg-byte.github.io/product-image-agent/) 和 [Vercel 工作台](https://product-image-agent-five.vercel.app/) 共享生产生成接口和访问码。Pages 在当前页面内存中保存短期会话，支持浏览器关闭第三方 Cookie 的情况。发布前运行 `node scripts/build-cloud.mjs --pages`，将 `dist-pages/` 中的静态文件发布到 `gh-pages` 分支根目录。GitHub Pages 的发布源选择该分支和 `/ (root)`。
