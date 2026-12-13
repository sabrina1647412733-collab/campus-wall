<div align="center">

# 校园墙 · Campus Wall

**校园匿名社区管理系统**

![Node.js](https://img.shields.io/badge/Node.js-后端-339933?style=flat&logo=node.js&logoColor=white)
![MySQL](https://img.shields.io/badge/MySQL-8.0-4479A1?style=flat&logo=mysql&logoColor=white)
![JavaScript](https://img.shields.io/badge/JavaScript-原生前端-F7DF1E?style=flat&logo=javascript&logoColor=black)
<br>
![匿名社区](https://img.shields.io/badge/固定匿名身份-可溯源审计-purple?style=flat)
![内容审核](https://img.shields.io/badge/内容审核-举报处罚-orange?style=flat)
![二手交易](https://img.shields.io/badge/二手交易-模拟支付托管-green?style=flat)
![在线演示](https://img.shields.io/badge/在线演示-47.114.60.34:3100-blue?style=flat)

</div>

面向对象分析与设计课程五人小组作品。固定匿名社区、内容审核、私信、
二手交易与模拟支付，支持电脑和手机。演示账号 student1 / Campus123!

---
# 校园墙管理系统本地课程版

这是面向对象分析与设计课程的五人小组作品，使用 Node.js、原生网页前端与 MySQL。包含固定匿名社区、内容审核、私信、二手交易和模拟支付，界面按米白与墨绿的参考方向实现，支持电脑和手机。

## 在这台电脑上启动

双击根目录的 **启动校园墙.bat**，保持窗口开启，然后打开：

[校园墙本地地址](http://127.0.0.1:3100)

首次安装依赖需要联网；安装完成后，本地功能与已下载的示例图片均可离线运行。电脑无需购买云服务器。本机已经有 MySQL 8.0，启动器复用其程序文件，使用校园墙自己的数据目录和 3307 端口，不修改原 MySQL80 服务。

如果提示端口占用，先检查是否已经启动校园墙，不要重复双击。网站端口在 `.env` 的 `PORT` 中设置；修改后使用对应地址。

## 演示账号

统一密码：**Campus123!**。这是新版本演示密码，与旧 Demo 的密码不同。

| 身份 | 账号 | 说明 |
|---|---|---|
| 学生 | student1、student2、student3、student5 | 已完成模拟认证 |
| 禁言学生 | student4 | 演示禁言限制与对应处罚申诉 |
| 版主 | moderator、moderator2 | 内容审核与举报处置 |
| 管理员 | admin | 用户、分类、敏感词、申诉、争议和审计管理 |
| 游客 | 无需登录 | 浏览公开帖子和在售商品 |

演示账号初始有 1000 元模拟余额。数据库含 8 个演示用户、20 篇不同状态帖子、评论、6 件在售商品、待审核任务、通知和匿名会话。运行后的数量会随操作变化。

## 已实现的业务

- 注册、学号与演示验证码认证、公开昵称、资料编辑、密码修改、持久化会话。
- 固定匿名身份、管理员填写事由溯源并审计，普通版主不返回真实身份。
- 帖子草稿、文字多图、分类标签、审核、退回修改、编辑后下线重新审核、解决标记、删除。
- 正常评论直接发布，敏感评论转审核或拒绝；评论回复、点赞、收藏、搜索、分页、最新热门与基础推荐。
- 举报、证据快照、警告、隐藏、删除、禁言、交易限制、封禁、一次申诉、撤销对应处罚。
- 普通和匿名私信会话隔离、历史消息、未读、已读、举报、跨身份拉黑。新消息每 7 秒轮询，不使用 WebSocket。
- 商品审核上架、编辑、下架、成色价格与图片，两种交付方式。
- 商品预订、15 分钟未付款超时、订单快照、模拟付款托管、交付、确认收货、结算。
- 退款申请、退货确认、争议、管理员裁决、已结算售后的有余额约束退款。
- 模拟钱包、演示充值、付款退款结算流水、业务唯一约束和事务。
- 通知、用户角色、分类、敏感词、统计、审计、数据库与上传文件备份恢复脚本。

模拟校园认证不连接学校；模拟支付不连接微信、支付宝或银行卡；物流只记录手工输入的承运方和单号，不查询真实运输状态。演示充值不发生真实资金转移。

## 换一台电脑运行

需要 Node.js 22 或更新版本与 MySQL 8.0 或更新版本。

方案一：Windows 电脑安装 MySQL，运行启动器；默认会在常见安装路径寻找 `mysqld.exe`，为这个项目创建独立实例。自定义安装位置可通过 `MYSQL_BIN` 配置。

方案二：连接自己已经配置的 MySQL。复制 `.env.example` 为 `.env`，填写 `DB_HOST`、`DB_PORT`、`DB_USER`、`DB_PASSWORD`、`DB_NAME`。创建空的 `campus_wall` 库，并授予项目用户该库的权限，再执行：

```powershell
npm ci
npm run db:init
npm start
```

`.env` 中不要设置 `LOCAL_MYSQL=1`，启动器会使用已有连接。首次初始化自动建表并生成演示数据，已有数据不重置。

也可在 MySQL 客户端中选择一个空库，先导入 `database/schema.sql`，再导入 `database/seed.sql`。这两个 SQL 不包含数据库账号密码。导入后 `npm start` 即可。

## 文件结构

课程材料入口：[Word 分析设计报告](docs/校园墙管理系统V2分析设计报告.docx)、[需求实现追踪表](docs/需求实现追踪表.md)、[数据字典](docs/数据库设计与数据字典.md)、[答辩演示与学习说明](docs/答辩演示与学习说明.md)。Word 报告含 16 个核心用例与实际界面附图，小组姓名、学号和实际贡献需要按真实情况填写。

`docs/uml` 提供可编辑的 Mermaid / PlantUML 源文件，`docs/diagrams` 提供已渲染的 PNG 图片。运行网站无需安装 UML 渲染工具；重新渲染 PlantUML 时需安装 Java，并将官方 PlantUML JAR 放到 `.runtime/tools/plantuml.jar` 后运行 `node scripts/render-uml.js`。Word 生成脚本另需 Python、python-docx 与 Pillow，属于材料工具，不影响网站启动。

| 位置 | 内容 |
|---|---|
| src/app.js | HTTP 路由、会话、上传与错误处理 |
| src/services/ | 认证、内容、审核、私信、交易和管理服务 |
| src/domain.js | 订单、金额及公共校验 |
| src/repository.js | 身份投影、权限、通知、审计和流水数据操作 |
| src/db.js | MySQL 连接与事务 |
| public/ | 网页界面、样式和本地图片 |
| database/ | 建表 SQL 与演示数据 SQL |
| scripts/ | 初始化、本机启动、备份恢复和材料生成 |
| tests/ | 使用独立 campus_wall_test 库的集成测试 |
| docs/ | 分析设计报告、UML、数据字典、接口、测试及答辩说明 |
| ui-references/ | 三张原始视觉参考图及生成说明 |

## 测试与备份

本次验证结果：30 张 MySQL 表、62 个 API 路由，18 组集成测试全部通过。完整运行记录见交付包内 `test-results/integration.txt`；具体场景及验证边界见 [测试报告](docs/测试报告.md)。

```powershell
npm run check
npm test
npm run db:backup
```

测试只重建 `campus_wall_test`，代码会拒绝操作其他数据库。使用自己的 MySQL 时，需另建这个测试库并给项目测试账号权限；不能把个人数据库命名为这个测试库。

备份位于 `.runtime/backups/时间戳/`，含表结构、业务数据与上传图片，不复制登录会话和临时验证码。恢复时先配置一个新的空数据库，然后运行：

```powershell
node --env-file-if-exists=.env scripts/restore.js "备份目录绝对路径" --into-empty-database
```

恢复脚本拒绝覆盖非空数据库。恢复后重新登录。备份包含私信、认证信息和模拟交易记录，应保留在本机。

## 本机状态与数据位置

`.env` 保存本机生成的连接配置，已加入 Git 忽略。Windows 独立数据库数据位于 `%LOCALAPPDATA%/CampusWall/项目标识/`，实际位置记录在 `.runtime/runtime-path.txt`。采用英文目录是为兼容本机 MySQL 的启动参数路径。不要删除该数据目录，否则会丢失本版本的数据。

旧版程序和 JSON 数据仍在原来的“面向对象分析与设计”目录中，本次未覆盖。本版本按旧演示内容重新建立 MySQL 演示数据，不自动导入旧版运行期间新产生的用户数据。

## 图片来源

示例照片已保存到 `public/assets`，来自 Unsplash 图片服务，原始图片地址记录在 `public/assets/credits.json`。仅作为课程演示配图，不表示对应商品是真实出售物品。参考界面图由 imagegen 生成，实际程序使用独立的 HTML、CSS 和 JavaScript。
