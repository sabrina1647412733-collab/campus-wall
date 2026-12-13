# 校园墙管理系统 UML 模型

以下模型与 V2 实现对应，覆盖社区、治理、私信、商品和模拟交易。Mermaid 源码可在支持 Mermaid 的 Markdown 工具中渲染；用例模型使用 PlantUML 的标准用例符号，源文件见 uml/use-cases.puml。

## 一 用例模型

游客浏览公开帖子和商品；已认证学生发布、互动、私信、交易、举报和申诉；版主审核与处置；管理员维护规则、管理权限、溯源与复核。

登录与认证是受保护业务的前置条件，不把每一次已登录操作都画成重新执行登录的 include。付款是独立用例，下单不强制立即完成付款。

## 二 分析类模型

本图表达领域概念，不表示每个框都对应一个 JavaScript 类或一张物理表。

```mermaid
classDiagram
  class User {
    id
    nickname
    studentId
    role
    verified
  }
  class AnonymousIdentity {
    publicId
    nickname
  }
  class Post {
    title
    content
    identityMode
    status
    version
  }
  class Comment {
    content
    identityMode
    status
  }
  class Product {
    title
    priceCents
    deliveryModes
    status
    version
  }
  class Order {
    amountCents
    status
    deliveryMode
    escrowCents
  }
  class Wallet {
    balanceCents
  }
  class LedgerEntry {
    businessKey
    amountCents
    balanceAfterCents
  }
  class Payment {
    amountCents
  }
  class Refund {
    amountCents
    reason
  }
  class Conversation {
    identityMode
    sourcePost
  }
  class ConversationMember {
    memberId
    readAt
  }
  class Message {
    content
    createdAt
  }
  class ReviewTask {
    targetType
    targetVersion
    status
  }
  class Report {
    reason
    evidence
    status
  }
  class ModerationAction {
    action
    reason
    revokedAt
  }
  class Restriction {
    kind
    endsAt
    revokedAt
  }
  class Appeal {
    reason
    status
    result
  }
  class TradeDispute {
    reason
    response
    status
    result
  }
  User "1" -- "0..1" AnonymousIdentity : 固定匿名身份
  User "1" -- "0..*" Post : 发布
  Post "1" -- "0..*" Comment : 包含
  User "1" -- "0..*" Product : 出售
  Product "1" -- "0..*" Order : 历史订单
  Order "0..*" --> "1" User : 买家
  Order "0..*" --> "1" User : 卖家
  User "1" -- "1" Wallet : 模拟余额
  Wallet "1" -- "0..*" LedgerEntry : 收支记录
  Order "1" -- "0..1" Payment
  Order "1" -- "0..1" Refund
  Order "1" -- "0..1" TradeDispute
  Conversation "1" *-- "2" ConversationMember
  User "1" -- "0..*" ConversationMember
  Conversation "1" *-- "0..*" Message
  ReviewTask ..> Post : 按版本审核
  ReviewTask ..> Comment : 审核
  ReviewTask ..> Product : 按版本审核
  Report ..> ModerationAction : 处理结果
  ModerationAction "1" -- "0..1" Restriction
  ModerationAction "1" -- "0..1" Appeal
```

同一商品允许多笔历史取消或退款订单，但数据库事务保证同一时刻仅有一笔有效购买占用。用户角色以权限判断实现，不用学生、版主、管理员继承类模拟权限切换。

## 三 设计类与模块协作

```mermaid
classDiagram
 class AuthService {
    register()
    login()
    verify()
    profile()
    password()
  }
 class ContentService {
    writePost()
    comment()
    writeProduct()
    listPosts()
  }
 class ModerationService {
    review()
    report()
    handleReport()
    decideAppeal()
  }
 class MessagingService {
    start()
    messages()
    send()
    block()
  }
 class TradeService {
    create()
    pay()
    action()
    resolve()
    topup()
  }
 class AdminService {
    stats()
    role()
    trace()
    audit()
  }
 class Repository {
    authorize()
    identity()
    ledger()
    notify()
    audit()
  }
 class Database {
    query()
    one()
    transaction()
  }
 class Order {
    requireState()
    requireBuyer()
    requireSeller()
  }
 class Money {
    cents
  }
 AuthService --> Repository
 ContentService --> Repository
 ModerationService --> Repository
 MessagingService --> Repository
 TradeService --> Repository
 AdminService --> Repository
 Repository --> Database
 AuthService --> Database
 ContentService --> Database
 ModerationService --> Database
 MessagingService --> Database
 TradeService --> Database
 AdminService --> Database
 TradeService --> Order
 TradeService --> Money
 ContentService --> Money
```

HTTP 层创建服务对象，负责读取请求与返回状态。服务协调业务事务；Repository 封装身份投影、权限、流水、通知和审计等共用数据操作；Database 封装参数化 SQL 和事务。分析模型的 Post 等概念在当前实现中以数据库记录和服务规则表示，没有宣称已实现独立 Post 实体类。

## 四 帖子发布活动图

```mermaid
flowchart TD
 A([开始]) --> B[检查登录、认证与账号限制]
 B --> C[填写正文、图片、分类与身份]
 C --> D{校验通过?}
 D -- 否 --> C
 D -- 是 --> E{保存草稿?}
 E -- 是 --> F[保存草稿和版本快照]
 E -- 否 --> G[保存待审核版本并建立任务]
 G --> H[版主读取当前版本]
 H --> I{任务及版本仍有效?}
 I -- 否 --> J[拒绝过期审核]
 I -- 是 --> K{审核决定}
 K -- 通过 --> L[公开帖子]
 K -- 退回 --> M[记录修改意见]
 K -- 拒绝 --> N[保留拒绝原因]
 L --> O[通知作者并记录审计]
 M --> O
 N --> O
 F --> P([结束])
 J --> P
 O --> P
```

## 五 评论与举报活动图

```mermaid
flowchart TD
 A([提交评论]) --> B[验证公开帖子、认证与禁言状态]
 B --> C{敏感词分级}
 C -- 禁止内容 --> D[拒绝提交并提示修改]
 C -- 疑似敏感 --> E[仅保存待审核评论]
 C -- 正常 --> F[直接公开评论]
 E --> G[版主审核后公开或拒绝]
 F --> H{收到举报?}
 G --> H
 H -- 否 --> I([结束])
 H -- 是 --> J[保存证据快照]
 J --> K[审核人员判断并处置]
 K --> L[通知双方、记录具体处罚与审计]
 L --> M{内容作者申诉?}
 M -- 否 --> I
 M -- 是 --> N[管理员复核对应处罚]
 N --> O{申诉通过?}
 O -- 是 --> P[撤销该处罚并恢复应恢复的状态]
 O -- 否 --> Q[保留处罚并解释原因]
 P --> I
 Q --> I
 D --> I
```

## 六 帖子状态图

```mermaid
stateDiagram-v2
 [*] --> draft
 draft --> pending: 提交审核
 pending --> draft: 作者撤回
 pending --> published: 当前版本通过
 pending --> returned: 退回修改
 pending --> rejected: 拒绝发布
 returned --> pending: 修改并提交
 rejected --> pending: 修改并提交
 published --> pending: 编辑后下线并重新审核
 published --> hidden: 授权隐藏
 hidden --> published: 对应处罚申诉通过且无其他有效隐藏
 draft --> deleted: 作者删除
 pending --> deleted: 作者删除
 returned --> deleted: 作者删除
 rejected --> deleted: 作者删除
 published --> deleted: 作者删除或违规删除
 deleted --> published: 违规删除被复核撤销且原状态为已发布
```

删除是业务状态，保留审核、处置和交易所需关联数据。一般作者删除不能通过申诉恢复；复核只撤销对应的管理处置。

## 七 商品与订单状态图

```mermaid
stateDiagram-v2
 [*] --> draft
 draft --> pending: 提交商品
 pending --> available: 审核通过
 pending --> returned: 退回
 pending --> rejected: 拒绝
 returned --> pending: 修改
 rejected --> pending: 修改
 available --> pending: 修改商品
 available --> reserved: 成功下单
 reserved --> available: 未付款关闭或托管退款
 reserved --> sold: 买家确认且结算
 available --> off: 卖家下架
 available --> hidden: 违规处置
 off --> pending: 编辑并重新提交
 hidden --> available: 对应处置被撤销
 sold --> off: 已结算售后退款
```

```mermaid
stateDiagram-v2
 [*] --> unpaid
 unpaid --> cancelled: 取消或15分钟超时
 unpaid --> paid: 模拟余额付款并托管
 paid --> delivered: 卖家当面交付或填写物流
 delivered --> completed: 买家确认并结算
 paid --> refunded: 卖家取消并退款
 paid --> refund_requested: 买家申请退款
 delivered --> refund_requested: 买家申请售后
 refund_requested --> refunded: 卖家同意并确认必要退货
 refund_requested --> paid: 拒绝且之前未交付
 refund_requested --> delivered: 拒绝且之前已交付
 paid --> disputed: 提交争议
 delivered --> disputed: 提交争议
 refund_requested --> disputed: 提交争议
 completed --> disputed: 已结算售后
 disputed --> refunded: 裁决退款且资金校验通过
 disputed --> completed: 裁决结算或维持原已结算结果
 disputed --> paid: 关闭并恢复原待交付状态
 disputed --> delivered: 关闭并恢复原待确认状态
```

同一订单当前只支持一次全额退款，不支持拆单、部分退款、分期或多库存。已发货退款在卖家确认物品退回或管理员核对说明后执行；没有独立自动物流退货子系统。

## 八 模拟认证时序图

```mermaid
sequenceDiagram
 actor S as 新注册学生
 participant UI as 网页
 participant A as AuthService
 participant DB as MySQL
 S->>UI: 填写学号并获取演示验证码
 UI->>A: 请求发送验证码
 A->>DB: 检查学号唯一和发送间隔
 A->>DB: 保存验证码摘要、期限与尝试计数
 A-->>UI: 返回演示验证码与模拟提示
 S->>UI: 提交验证码与认证姓名
 UI->>A: 验证
 A->>DB: 锁定账号与有效验证码
 alt 正确且未被占用
 A->>DB: 认证账号并建立固定匿名身份
 A->>DB: 删除验证码并提交事务
 A-->>UI: 认证完成
 else 错误
 A->>DB: 提交错误尝试次数
 A-->>UI: 错误或到期提示
 end
```

## 九 匿名会话时序图

```mermaid
sequenceDiagram
 actor A as 联系者
 participant UI as 网页
 participant M as MessagingService
 participant DB as MySQL
 A->>UI: 在匿名帖点击联系作者
 UI->>M: postId
 M->>DB: 验证公开帖子并在后台解析作者
 M->>DB: 检查真实账户之间的拉黑
 M->>DB: 建立或复用匿名模式会话及成员标识
 M-->>UI: 会话编号与匿名模式
 A->>UI: 发送文本消息
 UI->>M: conversationId和正文
 M->>DB: 校验参与者、限制与拉黑
 M->>DB: 保存消息并更新会话
 UI->>M: 获取会话消息
 M-->>UI: 固定匿名名称与会话成员标识
 Note over M,UI: 不返回普通账号编号、认证姓名或学号
```

## 十 模拟付款与结算时序图

```mermaid
sequenceDiagram
 actor B as 买家
 participant UI as 网页
 participant T as TradeService
 participant R as Repository
 participant DB as MySQL
 B->>UI: 选择交付方式并下单
 UI->>T: 商品编号和交付资料
 T->>DB: 事务锁定在售商品
 T->>DB: 创建订单快照并预订商品
 T-->>UI: 待付款订单及截止时间
 B->>UI: 模拟付款
 UI->>T: 订单编号
 T->>DB: 锁定订单，检查唯一付款记录
 T->>R: 余额扣款与流水
 R->>DB: 锁钱包、校验余额并记账
 T->>DB: 建立付款记录，增加订单托管款
 T-->>UI: 模拟付款成功
 Note over T,DB: 同一事务，失败全部回滚，重复请求不重复扣款
 B->>UI: 收到物品后确认收货
 UI->>T: 确认订单
 T->>DB: 锁定已交付订单
 T->>R: 给卖家结算并写唯一流水
 T->>DB: 清空托管款、标记订单完成与商品售出
 T-->>UI: 交易完成
```

## 十一 退款与争议时序图

```mermaid
sequenceDiagram
 actor B as 买家
 actor S as 卖家
 actor A as 管理员
 participant T as TradeService
 participant DB as MySQL
 B->>T: 申请退款并说明原因
 T->>DB: 保存前状态与退款申请
 alt 双方同意
 S->>T: 同意退款并确认必要退货
 T->>DB: 锁订单、退回托管款、记唯一退款与流水
 T->>DB: 释放符合条件的商品
 else 双方有分歧
 B->>T: 提交争议
 S->>T: 提供另一方说明
 T->>DB: 保留托管并冻结结算
 A->>T: 填写退款、结算或关闭决定
 alt 托管订单退款
 T->>DB: 托管款退买家
 else 已结算售后退款
 T->>DB: 锁双方钱包、校验卖家余额并冲正
 else 结算
 T->>DB: 托管款结算给卖家
 end
 T->>DB: 保存裁决与审计并通知双方
 end
```

## 十二 主要 ER 关系

```mermaid
erDiagram
 users ||--o| anonymous_identities : owns
 users ||--o{ posts : authors
 posts ||--o{ post_revisions : versions
 posts ||--o{ comments : contains
 users ||--o{ comments : writes
 users ||--o{ reactions : interacts
 posts ||--o{ reactions : receives
 users ||--o{ products : sells
 products ||--o{ product_revisions : versions
 products ||--o{ orders : history
 users ||--o{ orders : buyer_or_seller
 users ||--|| wallets : owns
 orders ||--o| payments : payment
 orders ||--o| refunds : refund
 orders ||--o{ ledger_entries : movements
 users ||--o{ ledger_entries : account_movements
 orders ||--o| disputes : dispute
 users ||--o{ conversation_members : participates
 conversations ||--|{ conversation_members : members
 conversations ||--o{ messages : contains
 users ||--o{ restrictions : restricted
 moderation_actions ||--o| appeals : appealed
 restrictions |o--o| moderation_actions : imposed_by
 users ||--o{ notifications : receives
```

完整物理外键、字段和索引以《数据库设计与数据字典》和 database/schema.sql 为准。
