# GH-Fabric 官网

客户使用 `https://gh-fabric.com/`。网站由 Cloudflare Workers Static Assets 提供，页面、样布图和分享封面一起发布。编辑内容的地址是 `https://ghfabriccom.wordpress.com/wp-admin/edit.php?post_type=page`。

## 日常上新

1. 在 WordPress 的「页面」中点击「添加页面」，标题写面料名和真实款号。可将产品照设为「特色图片」，或直接插入正文。写清已确认的成分、克重、门幅等信息。
2. 发布页面。带图的公开页面会出现在首页面料目录中，原有 `new collection` 作为档案页。详情页取用公开正文，普通产品页会自动生成带该款标题的 WhatsApp 索样按钮。
3. 更新已有页面时继续使用原条目。保留原别名可以让从社交平台分享出去的链接继续使用。草稿、私密和密码保护的页面不会进入构建。

## 发布和恢复

`npm ci && npm run build && npm run check` 会从公开的 WordPress 内容生成 `dist/`。生成器把本站媒体库的图片下载并转换成适合手机的图片和社交分享封面。发布前检查目录链接、规范网址、图片和 WhatsApp 号码。内容或图片获取失败时构建失败，线上继续使用上一次成功版本。

WordPress 的 `publish_page` 通知会启动 “Publish GH-Fabric”。通知只带页面编号及修改时间，网站从 WordPress 公开内容生成。另有每 15 分钟计划执行的核对，用于补上漏发通知、撤回和首页模板修改，实际时间取决于 GitHub 排队。需要立即发布时，在该流程点击 “Run workflow”。主分支里的站点代码更新也会触发构建。部署凭据存于此仓库的加密设置中，授权范围仅限 Cloudflare 上的 `gh-fabric`。

每次部署后会从正式域名回读页面、图片、WhatsApp 链接和 www 跳转。发布系统另外每周复查一次，把最新通过验证的月份及版本写入仓库，方便长期核对。

发布通知的接收地址保存在 WordPress 后台的 [Webhooks 设置](https://ghfabriccom.wordpress.com/wp-admin/options-general.php?page=webhooks)。对应的 GitHub 凭据只限本仓库的 Actions；它和通知校验值储存在此 Worker 的加密设置中。访客访问页面与图片时继续使用静态托管。

网站的旧跳转规则名为 `Restore WordPress website`。如果需要恢复旧站，可以在 Cloudflare 重新启用这条规则。域名邮箱记录和卫浴站单独管理。

## 首页内容（content/home.json）

首页的文字不再来自 WordPress，而是写在仓库的 `content/home.json`：标题、面向谁、女装/男装分组、下单流程、联系方式都在这一个文件里，页面样式在 `site.css`，生成逻辑在 `scripts/home.mjs`。只有首页的两张照片（封面、样布排列）和面料目录里的款式仍然取自 WordPress。订单要点（起订量、样品、交期、价格说明）在 `content/order-terms.json`，首页和每个产品页共用。

- 改文案：改 `content/home.json`，同时在 `i18n/es.json`、`i18n/fr.json`、`i18n/ar.json` 里加上对应的新英文原句的译文（`npm test` 会检查是否漏译）。
- 男装面料：目前首页“男装”区有一张 TR 面料卡，只写了已确认的信息（涤粘、男装、可索样）。拿到型号、成分、克重、门幅、颜色后，在 WordPress 新建 TR 的产品页，再把该页面路径写进 `catalogue.menswearPages`，并删去 `catalogue.menswearCards` 里的占位卡。
- 信任信息（工厂/贸易公司、成立年份、检测报告、发货国家）：写进 `trust.items`，有内容时首页才会出现“Who you are buying from”一节，空着就不显示。
- 法语版首页把男装区放在最前（`i18n/locales.mjs` 的 `leadGroup`），西语和阿语版先女装后男装。
- 网站任何一页都不应出现价格或阿尔及利亚字样，`npm run check` 会逐页检查。
- 只改 `content/` 或 `i18n/` 不会自动触发发布（发布流程只监视 `scripts/`、`site.css` 等）。改完后在 GitHub 的 “Publish GH-Fabric” 流程里点 “Run workflow”。

## 多语言版本（西班牙语 / 法语 / 阿拉伯语）

英文页面之外，网站还发布西班牙语 `/es/`、法语 `/fr/`、阿拉伯语 `/ar/` 三个版本，阿拉伯语从右向左排版。这三个版本不在 WordPress 里另建页面，而是构建时把英文页面逐句换成译文：页面结构、图片、产品目录仍然完全跟着 WordPress，只有文字按 `i18n/es.json`、`i18n/fr.json`、`i18n/ar.json` 里的词典替换。每个页面都带 hreflang 互指链接和语言切换，`sitemap.xml` 也列出所有语言版本。`new collection` 档案页只有图片，保持英文。

上新或改文案后：

1. 照常在 WordPress 发布英文页面。新页面在有译文之前只以英文发布，不会出现在 `/es/` `/fr/` `/ar/`，也不影响英文发布。
2. 构建日志会列出 “Translations still to add”，每行是语言、页面和还没有译文的英文原句。
3. 在对应语言的 `strings` 里加一行 `"英文原句": "译文"`，标题、款名、说明、图片说明按页面上的英文原句逐字对应，款号和克重不用翻译。新页面的款名（`<h1>`）有了译文，该页面的这个语言版本才会生成。
4. 提交到 `master` 会自动发布。本地用 `npm test` 检查，它只用保存的样例页面，不访问 WordPress。

WhatsApp 索样按钮里预填的消息也一起翻译（词典里的 `wa`），客户点开看到的是自己的语言。新增语言时，在 `i18n/locales.mjs` 加一行并新建同名词典即可。译文发布前建议请母语者通读一遍。

## Fabric Notes 面料专栏

专栏独立于 WordPress 产品目录。导航和首页会链接到 `/fabric-notes/`。现有产品、历史档案和专栏分别维护，样卡参数只描述照片中的样品。

1. 将可公开、已去定位和客户资料的 JPG 放入 `content/notes/`。图片文件名用小写英文、数字或短横线，不要提交原始订单、报价或有客户信息的卡头。
2. 在 `content/notes.json` 的 `stories` 中按展示顺序放置稿件。第一篇为主推，前三篇显示在首页。保持旧稿 `slug` 不变。首图 `image` 和配图只填文件名主体。用 `request` 指定整篇询样内容，单款链接用 `samples[].ref`。日期对照表用 `dates`；讲交期的文章加 `"enquiry": "delivery"`，WhatsApp 按钮会改为询问交期。图文不能替代大货参数确认。
3. 按英文原句补全 `i18n/{es,fr,ar}.json`，包括标题、正文、图片说明和询样短语，货号保持原样。克重对比工具只适用该篇 150 cm 宽的 135 和 170 g/m² 样卡。
4. 在项目目录运行 `npm ci`、`npm test`、`GHF_I18N_STRICT=1 npm run build`、`npm run check`。用 `python3 -m http.server 8080 --bind 127.0.0.1 --directory dist` 预览，打开 `http://127.0.0.1:8080/fabric-notes/`。
5. 含专栏代码或素材的更新进入远程 master 后会触发原有发布工作流。只有本地提交不会上线。授权发布后需回读正式网站的文章、图片、语言链接和询样信息。
