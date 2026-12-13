const crypto = require('crypto');

function hashPassword(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function nowMinus(minutes) {
  return new Date(Date.now() - minutes * 60 * 1000).toISOString();
}

function createBaseSeedData() {
  const passwordHash = hashPassword('123456');

  function comment(id, authorId, content, minutes) {
    return { id, authorId, content, createdAt: nowMinus(minutes) };
  }

  function post(id, authorId, identityMode, anonymousName, content, categoryId, status, minutes, likes, comments, options) {
    const extra = options || {};
    return {
      id,
      authorId,
      identityMode,
      anonymousName: identityMode === 'anonymous' ? anonymousName : null,
      content,
      categoryId,
      imageUrl: extra.imageUrl || '',
      status,
      createdAt: nowMinus(minutes),
      updatedAt: nowMinus(extra.updatedMinutes || minutes),
      reviewedBy: extra.reviewedBy === undefined ? (status === 'pending' ? null : 'u_moderator') : extra.reviewedBy,
      reviewNote: extra.reviewNote || (status === 'pending' ? '' : '内容审核完成。'),
      likes: likes || [],
      comments: comments || [],
      history: extra.history || []
    };
  }

  const posts = [
    post('p_01', 'u_student2', 'real', '', '图书馆三楼今天下午有安静自习区空位，适合复习。', 'cat_2', 'published', 960, ['u_student1', 'u_student3', 'u_student4', 'u_student5'], [
      comment('c_01', 'u_student1', '收到了，谢谢分享！', 920),
      comment('c_02', 'u_student3', '请问晚上也开放到十点吗？', 880)
    ], { reviewNote: '学习信息正常，审核通过。' }),
    post('p_02', 'u_student1', 'anonymous', '星海匿名人', '有人捡到一张校园卡吗？大概在二号教学楼附近，姓名是陈同学。', 'cat_3', 'published', 870, ['u_student2', 'u_student4', 'u_student5'], [
      comment('c_03', 'u_student2', '我今天下午路过二号楼，可以帮忙留意。', 840)
    ], { reviewNote: '寻物信息可公开，但建议减少身份细节。' }),
    post('p_03', 'u_student3', 'anonymous', '晨雾匿名人', '摄影协会本周五晚在大学生活动中心举办招新分享会，欢迎喜欢摄影的同学参加。', 'cat_4', 'published', 790, ['u_student1', 'u_student2', 'u_student4', 'u_student5', 'u_moderator', 'u_student3', 'u_admin'], [
      comment('c_04', 'u_student1', '需要提前报名吗？', 760),
      comment('c_05', 'u_student3', '可以直接到场，也可以先联系社团负责人。', 730),
      comment('c_06', 'u_student5', '终于有摄影活动了，想去看看。', 710)
    ], { reviewNote: '社团公开活动信息，审核通过。' }),
    post('p_04', 'u_student4', 'real', '', '分享一套计算机二级备考资料，重点整理在评论区，有需要的同学可以自取。', 'cat_2', 'published', 690, ['u_student1', 'u_student2', 'u_student3', 'u_student5', 'u_moderator'], [
      comment('c_07', 'u_student2', '谢谢整理，正好需要。', 660),
      comment('c_08', 'u_student5', '请问有选择题的错题总结吗？', 640)
    ], { reviewNote: '资料分享正常，审核通过。' }),
    post('p_05', 'u_student5', 'anonymous', '青柠匿名人', '食堂三楼新开的窗口味道不错，推荐番茄牛腩饭，中午排队大概十分钟。', 'cat_1', 'published', 590, ['u_student1', 'u_student2', 'u_student3', 'u_student4', 'u_moderator', 'u_admin'], [
      comment('c_09', 'u_student4', '周末去试试，感谢分享。', 560)
    ], { reviewNote: '校园生活分享，审核通过。' }),
    post('p_06', 'u_student1', 'real', '', '周六下午想在操场打羽毛球，目前还缺两位同学，有兴趣可以评论。', 'cat_4', 'published', 520, ['u_student2', 'u_student3', 'u_student4', 'u_student5'], [
      comment('c_10', 'u_student2', '我可以参加，大概几点？', 500),
      comment('c_11', 'u_student1', '下午三点，操场东侧集合。', 480)
    ], { reviewNote: '活动信息正常，审核通过。' }),
    post('p_07', 'u_student2', 'anonymous', '晚风匿名人', '今天在一教门口丢了一把深蓝色雨伞，伞柄上有一个白色小熊挂件。', 'cat_3', 'published', 430, ['u_student1'], [], { reviewNote: '寻物信息正常，审核通过。' }),
    post('p_08', 'u_student3', 'real', '', '今晚七点在报告厅有一场人工智能与职业发展讲座，感兴趣的同学可以提前入场。', 'cat_1', 'published', 360, ['u_student1', 'u_student2', 'u_student4', 'u_student5', 'u_moderator'], [
      comment('c_12', 'u_student4', '需要校园卡签到吗？', 330)
    ], { reviewNote: '讲座通知正常，审核通过。' }),
    post('p_09', 'u_student4', 'anonymous', '纸飞机匿名人', '有同学了解校园内勤工助学岗位吗？想利用课余时间参加。', 'cat_5', 'published', 300, ['u_student2', 'u_student5'], [
      comment('c_13', 'u_student5', '学生事务中心一般会在月初发布通知。', 270)
    ], { reviewNote: '求职咨询信息正常，审核通过。' }),
    post('p_10', 'u_student5', 'real', '', '准备组建高数期末复习小组，计划每周二和周四晚上在图书馆讨论，欢迎基础相近的同学加入。', 'cat_2', 'published', 240, ['u_student1', 'u_student2', 'u_student3', 'u_student4', 'u_moderator'], [
      comment('c_14', 'u_student1', '我想加入，主要复习哪几章？', 220),
      comment('c_15', 'u_student5', '先从极限、导数和积分开始。', 200),
      comment('c_16', 'u_student4', '可以加我一个吗？', 180)
    ], { reviewNote: '学习小组信息正常，审核通过。' }),
    post('p_11', 'u_student3', 'anonymous', '晨雾匿名人', '最近傍晚操场西侧的晚霞很好看，喜欢拍照的同学可以去看。', 'cat_1', 'published', 160, ['u_student1', 'u_student2', 'u_student4', 'u_student5', 'u_student3', 'u_moderator', 'u_admin', 'u_moderator2'], [
      comment('c_17', 'u_student2', '昨天路过确实很好看。', 150),
      comment('c_18', 'u_student4', '感谢推荐，今晚去看看。', 135)
    ], { reviewNote: '校园生活内容正常，审核通过。' }),
    post('p_12', 'u_student1', 'anonymous', '星海匿名人', '在体育馆门口捡到一串钥匙，上面有蓝色门禁扣，失主可以评论描述。', 'cat_3', 'published', 120, ['u_student2', 'u_student3'], [], { reviewNote: '失物招领信息正常，审核通过。' }),
    post('p_13', 'u_student2', 'anonymous', '晚风匿名人', '周五晚上操场有人组织羽毛球吗？想加入。', 'cat_4', 'pending', 75, [], [], { reviewNote: '' }),
    post('p_14', 'u_student3', 'real', '', '求推荐学校附近打印质量比较好的打印店，最好支持彩色打印。', 'cat_6', 'pending', 62, [], [], { reviewNote: '' }),
    post('p_15', 'u_student4', 'anonymous', '纸飞机匿名人', '请问考研自习室国庆期间开放吗？有知道的同学麻烦回复一下。', 'cat_2', 'pending', 49, [], [], { reviewNote: '' }),
    post('p_16', 'u_student5', 'anonymous', '青柠匿名人', '街舞社本周六晚上在体育馆门口进行公开排练，欢迎围观。', 'cat_4', 'pending', 38, [], [], { reviewNote: '' }),
    post('p_17', 'u_student1', 'anonymous', '星海匿名人', '求助：在实验楼丢失一个黑色电脑充电器，型号是 65W。', 'cat_3', 'pending', 25, [], [], { reviewNote: '' }),
    post('p_18', 'u_student2', 'anonymous', '晚风匿名人', '转发一个兼职信息，详情请私聊并添加联系方式。', 'cat_5', 'returned', 210, [], [], { updatedMinutes: 180, reviewNote: '疑似广告，请补充真实来源并删除私人联系方式。' }),
    post('p_19', 'u_student4', 'real', '', '听说某食堂窗口下周全部关闭，大家不要去。', 'cat_1', 'rejected', 260, [], [], { updatedMinutes: 250, reviewNote: '信息未经证实，容易造成误解，审核未通过。' }),
    post('p_20', 'u_student3', 'anonymous', '晨雾匿名人', '测试内容：包含不当用语的帖子示例。', 'cat_1', 'removed', 340, [], [], { updatedMinutes: 320, reviewNote: '内容不适合公开，已由版主删除。' })
  ];

  return {
    categories: [
      { id: 'cat_1', name: '校园动态' },
      { id: 'cat_2', name: '学习交流' },
      { id: 'cat_3', name: '失物招领' },
      { id: 'cat_4', name: '社团活动' },
      { id: 'cat_5', name: '求职实习' },
      { id: 'cat_6', name: '求助问答' }
    ],
    users: [
      {
        id: 'u_student1', username: 'student1', passwordHash, role: 'student', realName: '林同学', status: 'active',
        anonymous: { id: 'anon_1', name: '星海匿名人' }, createdAt: nowMinus(6000)
      },
      {
        id: 'u_student2', username: 'student2', passwordHash, role: 'student', realName: '陈同学', status: 'active',
        anonymous: { id: 'anon_2', name: '晚风匿名人' }, createdAt: nowMinus(5900)
      },
      {
        id: 'u_student3', username: 'student3', passwordHash, role: 'student', realName: '周同学', status: 'active',
        anonymous: { id: 'anon_3', name: '晨雾匿名人' }, createdAt: nowMinus(5800)
      },
      {
        id: 'u_student4', username: 'student4', passwordHash, role: 'student', realName: '赵同学', status: 'muted',
        anonymous: { id: 'anon_4', name: '纸飞机匿名人' }, createdAt: nowMinus(5700)
      },
      {
        id: 'u_student5', username: 'student5', passwordHash, role: 'student', realName: '孙同学', status: 'active',
        anonymous: { id: 'anon_5', name: '青柠匿名人' }, createdAt: nowMinus(5600)
      },
      {
        id: 'u_moderator', username: 'moderator', passwordHash, role: 'moderator', realName: '王版主', status: 'active',
        anonymous: null, createdAt: nowMinus(5500)
      },
      {
        id: 'u_moderator2', username: 'moderator2', passwordHash, role: 'moderator', realName: '李版主', status: 'active',
        anonymous: null, createdAt: nowMinus(5400)
      },
      {
        id: 'u_admin', username: 'admin', passwordHash, role: 'admin', realName: '系统管理员', status: 'active',
        anonymous: null, createdAt: nowMinus(5300)
      }
    ],
    posts,
    reports: [
      {
        id: 'r_01', targetType: 'post', targetId: 'p_01', postId: 'p_01', reporterId: 'u_student1', reason: '信息可能过期',
        details: '请确认今天下午的最新情况。', status: 'pending', createdAt: nowMinus(82), handledBy: null, result: ''
      },
      {
        id: 'r_02', targetType: 'post', targetId: 'p_05', postId: 'p_05', reporterId: 'u_student4', reason: '广告引流',
        details: '怀疑是商家推广，请核实。', status: 'pending', createdAt: nowMinus(64), handledBy: null, result: ''
      },
      {
        id: 'r_03', targetType: 'post', targetId: 'p_09', postId: 'p_09', reporterId: 'u_student2', reason: '信息真实性存疑',
        details: '希望版主确认信息来源。', status: 'pending', createdAt: nowMinus(45), handledBy: null, result: ''
      },
      {
        id: 'r_04', targetType: 'post', targetId: 'p_18', postId: 'p_18', reporterId: 'u_student1', reason: '广告引流',
        details: '帖子要求私聊并添加联系方式。', status: 'resolved', createdAt: nowMinus(190), handledBy: 'u_moderator', result: '已退回作者修改。'
      },
      {
        id: 'r_05', targetType: 'post', targetId: 'p_03', postId: 'p_03', reporterId: 'u_student4', reason: '重复内容',
        details: '疑似重复发布社团活动。', status: 'resolved', createdAt: nowMinus(700), handledBy: 'u_moderator2', result: '内容不同，予以保留。'
      },
      {
        id: 'r_06', targetType: 'post', targetId: 'p_19', postId: 'p_19', reporterId: 'u_student5', reason: '虚假信息',
        details: '没有来源，可能误导同学。', status: 'resolved', createdAt: nowMinus(240), handledBy: 'u_moderator', result: '审核未通过，未公开。'
      }
    ],
    notifications: [
      { id: 'n_01', userId: 'u_student1', type: 'system', title: '欢迎使用校园墙', content: '所有帖子都会先审核，通过后才会公开。', read: false, createdAt: nowMinus(130) },
      { id: 'n_02', userId: 'u_student2', type: 'review', title: '帖子正在审核', content: '你的帖子“周五晚上操场有人组织羽毛球吗？”已提交审核。', read: false, createdAt: nowMinus(72) },
      { id: 'n_03', userId: 'u_student3', type: 'comment', title: '收到新评论', content: '陈同学评论了你的帖子：我今天的路过二号楼，可以帮忙留意。', read: false, createdAt: nowMinus(840) },
      { id: 'n_04', userId: 'u_student1', type: 'comment', title: '收到新评论', content: '王同学评论了你的帖子：请问晚上也开放到十点吗？', read: true, createdAt: nowMinus(880) },
      { id: 'n_05', userId: 'u_student4', type: 'moderation', title: '账号已被禁言', content: '你的账号因重复发布未经证实信息被暂时禁言。', read: false, createdAt: nowMinus(210) },
      { id: 'n_06', userId: 'u_student4', type: 'review', title: '审核拒绝', content: '你的帖子“听说某食堂窗口下周全部关闭”未通过审核，请勿发布未经证实的信息。', read: false, createdAt: nowMinus(250) },
      { id: 'n_07', userId: 'u_student2', type: 'review', title: '退回修改', content: '兼职信息疑似广告，请补充来源并删除私人联系方式。', read: false, createdAt: nowMinus(180) },
      { id: 'n_08', userId: 'u_moderator', type: 'report', title: '新增举报待处理', content: '当前有新的举报任务，请及时处理。', read: false, createdAt: nowMinus(82) },
      { id: 'n_09', userId: 'u_student5', type: 'report', title: '举报处理结果', content: '你举报的内容已完成处理。', read: true, createdAt: nowMinus(230) },
      { id: 'n_10', userId: 'u_student3', type: 'system', title: '匿名身份提醒', content: '你在校园墙使用固定匿名身份：晨雾匿名人。', read: false, createdAt: nowMinus(420) },
      { id: 'n_11', userId: 'u_student1', type: 'review', title: '审核通过', content: '你的帖子“周六下午想在操场打羽毛球”已审核通过。', read: true, createdAt: nowMinus(510) },
      { id: 'n_12', userId: 'u_admin', type: 'system', title: '审计提醒', content: '昨日新增 6 条审核与处置记录。', read: false, createdAt: nowMinus(55) }
    ],
    audit: [
      { id: 'a_01', actorId: 'u_moderator', action: '审核通过', targetType: 'post', targetId: 'p_01', detail: '审核通过帖子：图书馆三楼今天下午有安静自习区空位。', createdAt: nowMinus(950) },
      { id: 'a_02', actorId: 'u_moderator', action: '审核通过', targetType: 'post', targetId: 'p_03', detail: '审核通过社团活动：摄影协会招新分享会。', createdAt: nowMinus(780) },
      { id: 'a_03', actorId: 'u_moderator', action: '退回修改', targetType: 'post', targetId: 'p_18', detail: '兼职信息疑似广告，要求删除联系方式。', createdAt: nowMinus(180) },
      { id: 'a_04', actorId: 'u_moderator', action: '审核拒绝', targetType: 'post', targetId: 'p_19', detail: '信息未经证实，审核未通过。', createdAt: nowMinus(250) },
      { id: 'a_05', actorId: 'u_moderator', action: '删除内容', targetType: 'post', targetId: 'p_20', detail: '内容包含不当用语，已删除。', createdAt: nowMinus(320) },
      { id: 'a_06', actorId: 'u_moderator2', action: '处理举报', targetType: 'report', targetId: 'r_05', detail: '举报复查后决定保留社团活动信息。', createdAt: nowMinus(690) },
      { id: 'a_07', actorId: 'u_admin', action: '查看匿名映射', targetType: 'user', targetId: 'u_student4', detail: '因审核违规申诉需要，查看匿名身份与实名账号映射。', createdAt: nowMinus(220) },
      { id: 'a_08', actorId: 'u_admin', action: '修改用户', targetType: 'user', targetId: 'u_student4', detail: '状态修改为禁言，原因：重复发布未证实信息。', createdAt: nowMinus(215) },
      { id: 'a_09', actorId: 'u_moderator2', action: '审核通过', targetType: 'post', targetId: 'p_08', detail: '审核通过讲座通知。', createdAt: nowMinus(350) },
      { id: 'a_10', actorId: 'u_admin', action: '新增分类', targetType: 'category', targetId: 'cat_6', detail: '新增分类：求助问答。', createdAt: nowMinus(1200) }
    ]
  };
}

function createSeedData() {
  const data = createBaseSeedData();
  const studentMeta = {
    u_student1: { balance: 180.5, bio: '喜欢摄影和羽毛球。', favoritePostIds: ['p_04', 'p_10'] },
    u_student2: { balance: 96.0, bio: '计算机专业，准备考证。', favoritePostIds: ['p_01', 'p_11'] },
    u_student3: { balance: 125.8, bio: '摄影协会成员，常参加校园活动。', favoritePostIds: ['p_05', 'p_06'] },
    u_student4: { balance: 72.3, bio: '关注学习和求职信息。', favoritePostIds: ['p_09'] },
    u_student5: { balance: 210.0, bio: '喜欢运动和美食。', favoritePostIds: ['p_02', 'p_08'] },
    u_moderator: { balance: 0, bio: '负责校园动态和学习交流板块。', favoritePostIds: [] },
    u_moderator2: { balance: 0, bio: '负责社团活动和求助问答板块。', favoritePostIds: [] },
    u_admin: { balance: 0, bio: '平台管理员。', favoritePostIds: [] }
  };

  data.users = data.users.map(function (user) {
    return Object.assign({}, user, studentMeta[user.id] || { balance: 0, bio: '', favoritePostIds: [] });
  });

  data.sensitiveWords = [
    { id: 'sw_1', word: '刷单', enabled: true, level: 'high' },
    { id: 'sw_2', word: '博彩', enabled: true, level: 'high' },
    { id: 'sw_3', word: '代考', enabled: true, level: 'high' },
    { id: 'sw_4', word: '私人联系方式', enabled: true, level: 'medium' },
    { id: 'sw_5', word: '加微信', enabled: true, level: 'medium' },
    { id: 'sw_6', word: '退款链接', enabled: true, level: 'high' }
  ];

  data.conversations = [
    {
      id: 'conv_1', participantIds: ['u_student1', 'u_student2'], updatedAt: nowMinus(18),
      messages: [
        { id: 'm_1', senderId: 'u_student1', text: '你周六球拍带几支？', createdAt: nowMinus(45), readBy: ['u_student1', 'u_student2'] },
        { id: 'm_2', senderId: 'u_student2', text: '我带两支，可以借你一支。', createdAt: nowMinus(18), readBy: ['u_student2'] }
      ]
    },
    {
      id: 'conv_2', participantIds: ['u_student1', 'u_student3'], updatedAt: nowMinus(90),
      messages: [
        { id: 'm_3', senderId: 'u_student3', text: '摄影活动你会来吗？', createdAt: nowMinus(90), readBy: ['u_student3'] }
      ]
    },
    {
      id: 'conv_3', participantIds: ['u_student2', 'u_student4'], updatedAt: nowMinus(140),
      messages: [
        { id: 'm_4', senderId: 'u_student4', text: '计算机二级资料还能发我一份吗？', createdAt: nowMinus(150), readBy: ['u_student4', 'u_student2'] },
        { id: 'm_5', senderId: 'u_student2', text: '可以，我整理后发给你。', createdAt: nowMinus(140), readBy: ['u_student2'] }
      ]
    }
  ];

  data.listings = [
    { id: 'l_1', sellerId: 'u_student2', title: '九成新台灯', description: '宿舍搬走低价出，暖光可调，自提。', price: 35, status: 'active', createdAt: nowMinus(200) },
    { id: 'l_2', sellerId: 'u_student3', title: '摄影三脚架', description: '轻便铝合金三脚架，适合校园拍摄。', price: 68, status: 'active', createdAt: nowMinus(260) },
    { id: 'l_3', sellerId: 'u_student4', title: '计算机二级教材', description: '含真题册，书上有少量笔记。', price: 20, status: 'reserved', createdAt: nowMinus(310) },
    { id: 'l_4', sellerId: 'u_student5', title: '羽毛球拍', description: '入门级球拍，送三只球。', price: 55, status: 'active', createdAt: nowMinus(390) },
    { id: 'l_5', sellerId: 'u_student1', title: '桌面收纳盒', description: '多层收纳，适合宿舍桌面。', price: 15, status: 'sold', createdAt: nowMinus(520) },
    { id: 'l_6', sellerId: 'u_student2', title: '蓝牙键盘', description: '可连接平板和电脑，按键正常。', price: 42, status: 'active', createdAt: nowMinus(620) }
  ];

  data.orders = [
    { id: 'o_1', listingId: 'l_5', buyerId: 'u_student2', sellerId: 'u_student1', amount: 15, status: 'completed', createdAt: nowMinus(500), paidAt: nowMinus(495), completedAt: nowMinus(470) },
    { id: 'o_2', listingId: 'l_3', buyerId: 'u_student1', sellerId: 'u_student4', amount: 20, status: 'paid', createdAt: nowMinus(280), paidAt: nowMinus(275), completedAt: null }
  ];

  data.appeals = [
    { id: 'ap_1', userId: 'u_student4', actionId: 'a_08', reason: '帖子只是提醒同学，没有恶意，希望恢复账号。', status: 'pending', createdAt: nowMinus(190), handledBy: null, result: '' },
    { id: 'ap_2', userId: 'u_student2', actionId: 'a_03', reason: '兼职信息来自同学转发，已删除联系方式，申请重新审核。', status: 'approved', createdAt: nowMinus(150), handledBy: 'u_admin', result: '允许修改后重新提交审核。' },
    { id: 'ap_3', userId: 'u_student3', actionId: 'a_05', reason: '帖子没有不当用意，希望查看具体违规原因。', status: 'rejected', createdAt: nowMinus(280), handledBy: 'u_admin', result: '原处置符合规则，维持删除。' }
  ];

  return data;
}

module.exports = { createSeedData, hashPassword };
