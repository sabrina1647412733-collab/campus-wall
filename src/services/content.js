const { Repository } = require('../repository');
const { ensure, id, text, json, page, Money } = require('../domain');
class ContentService {
  constructor(db) { this.db = db; this.repo = new Repository(db); }
  async postView(row, user, withComments = false) {
    const counts = await this.db.one("SELECT SUM(kind='like') likes,SUM(kind='favorite') favorites,MAX(user_id=? AND kind='like') liked,MAX(user_id=? AND kind='favorite') favorited FROM reactions WHERE post_id=?", [user?.id || '', user?.id || '', row.id]);
    const commentCount = await this.db.one("SELECT COUNT(*) count FROM comments WHERE post_id=? AND status='published'", [row.id]);
    const result = { id: row.id, title: row.title, content: row.content, author: await this.repo.identity(row.author_id, row.identity_mode),
      categoryId: row.category_id, categoryName: row.category_name, tags: json(row.tags), images: json(row.images),
      status: row.status, version: row.version, reviewNote: row.review_note, resolved: !!row.resolved,
      createdAt: row.created_at, updatedAt: row.updated_at, mine: row.author_id === user?.id,
      likes: Number(counts.likes || 0), favorites: Number(counts.favorites || 0), liked: !!counts.liked, favorited: !!counts.favorited, commentsCount: commentCount.count };
    if (withComments) {
      const rows = await this.db.query("SELECT * FROM comments WHERE post_id=? AND (status='published' OR author_id=? OR ?=1) ORDER BY created_at LIMIT 200", [row.id, user?.id || '', ['moderator', 'admin'].includes(user?.role) ? 1 : 0]);
      result.comments = await Promise.all(rows.map(async c => ({ id: c.id, parentId: c.parent_id, content: c.content,
        author: await this.repo.identity(c.author_id, c.identity_mode), isAuthor: c.author_id === row.author_id,
        mine: c.author_id === user?.id, status: c.status, createdAt: c.created_at })));
    }
    return result;
  }
  async listPosts(user, query = {}) {
    const p = page(query), values = [], clauses = [];
    if (query.view === 'mine') { ensure(user, '请先登录', 401); clauses.push('p.author_id=?', "p.status<>'deleted'"); values.push(user.id); }
    else { clauses.push("p.status='published'"); }
    if (query.view === 'favorites') { ensure(user, '请先登录', 401); clauses.push("EXISTS(SELECT 1 FROM reactions r WHERE r.post_id=p.id AND r.user_id=? AND r.kind='favorite')"); values.push(user.id); }
    if (query.category) { clauses.push('p.category_id=?'); values.push(query.category); }
    if (query.q) { clauses.push('(p.title LIKE ? OR p.content LIKE ?)'); values.push('%' + String(query.q).slice(0, 100) + '%', '%' + String(query.q).slice(0, 100) + '%'); }
    const where = clauses.join(' AND ');
    const count = await this.db.one('SELECT COUNT(*) count FROM posts p WHERE ' + where, values);
    let sort = query.view==='mine'?'p.updated_at DESC':'p.created_at DESC';
    if (query.sort === 'hot') sort = '(SELECT COUNT(*) FROM reactions r WHERE r.post_id=p.id)*2+(SELECT COUNT(*) FROM comments c WHERE c.post_id=p.id AND c.status=\'published\') DESC,p.created_at DESC';
    if (query.sort === 'recommended') {
      // Explainable ranking: recency, popularity and categories the viewer has liked or saved.
      sort = '(SELECT COUNT(*) FROM reactions r WHERE r.post_id=p.id)*2-GREATEST(TIMESTAMPDIFF(HOUR,p.created_at,UTC_TIMESTAMP()),0)/24';
      if (user) { sort += '+IF(p.category_id IN(SELECT p2.category_id FROM posts p2 JOIN reactions r2 ON r2.post_id=p2.id WHERE r2.user_id=?),8,0)'; values.push(user.id); }
      sort += ' DESC,p.created_at DESC';
    }
    const rows = await this.db.query('SELECT p.*,c.name category_name FROM posts p JOIN categories c ON c.id=p.category_id WHERE ' + where + ' ORDER BY ' + sort + ' LIMIT ' + p.pageSize + ' OFFSET ' + p.offset, values);
    return { items: await Promise.all(rows.map(row => this.postView(row, user))), total: count.count, ...p };
  }
  async post(idValue, user, db = this.db) {
    const row = await db.one('SELECT p.*,c.name category_name FROM posts p JOIN categories c ON c.id=p.category_id WHERE p.id=?', [idValue]);
    ensure(row, '帖子不存在', 404);
    ensure(row.status === 'published' || row.author_id === user?.id || ['moderator', 'admin'].includes(user?.role), '帖子当前不可见', 404);
    return row;
  }
  async writePost(user, body, existingId = null) {
    await this.repo.authorize(user);
    const title = text(body.title, '标题', 100), content = text(body.content, '正文', 10000);
    const mode = body.identityMode || 'normal'; ensure(['normal','anonymous'].includes(mode), '身份模式不正确');
    const images = await this.repo.validateImages(body.images || [], user.id);
    const tags = body.tags || []; ensure(Array.isArray(tags) && tags.length <= 6, '最多添加 6 个标签'); tags.forEach(t => text(t, '标签', 20));
    const category = await this.db.one("SELECT id FROM categories WHERE id=? AND kind='post' AND enabled=1", [body.categoryId]); ensure(category, '请选择有效分类');
    await this.repo.sensitive(title + content);
    return this.db.transaction(async db => {
      const repo = new Repository(db), postId = existingId || id();
      let version = 1;
      if (existingId) {
        const old = await db.one('SELECT * FROM posts WHERE id=? FOR UPDATE', [existingId]);
        ensure(old && old.author_id === user.id, '只能编辑自己的帖子', 403);
        ensure(old.status !== 'deleted', '帖子已删除', 409);
        ensure(Number(body.version) === old.version, '内容已变化，请刷新后再编辑', 409);
        version = old.version + 1;
      }
      const status = body.draft ? 'draft' : 'pending';
      if (existingId) await db.query('UPDATE posts SET title=?,content=?,identity_mode=?,category_id=?,tags=?,images=?,status=?,version=?,review_note=\'\',updated_at=UTC_TIMESTAMP(3) WHERE id=?', [title, content, mode, category.id, JSON.stringify(tags), JSON.stringify(images), status, version, postId]);
      else await db.query('INSERT INTO posts(id,author_id,title,content,identity_mode,category_id,tags,images,status) VALUES(?,?,?,?,?,?,?,?,?)', [postId, user.id, title, content, mode, category.id, JSON.stringify(tags), JSON.stringify(images), status]);
      await db.query('INSERT INTO post_revisions(id,post_id,version,snapshot) VALUES(?,?,?,?)', [id(), postId, version, JSON.stringify({ title, content, images, identityMode: mode, categoryId: category.id, tags })]);
      await db.query("UPDATE review_tasks SET status='superseded' WHERE target_type='post' AND target_id=? AND status='pending'", [postId]);
      if (!body.draft) await repo.task('post', postId, version);
      return { id: postId, status, version };
    });
  }
  async postAction(user, postId, action, body = {}) {
    await this.repo.authorize(user);
    if (['like','favorite'].includes(action)) {
      const post = await this.post(postId, user); ensure(post.status === 'published', '当前内容不可互动');
      if (body.active === false) await this.db.query('DELETE FROM reactions WHERE user_id=? AND post_id=? AND kind=?', [user.id, postId, action]);
      else await this.db.query('INSERT IGNORE INTO reactions(user_id,post_id,kind) VALUES(?,?,?)', [user.id, postId, action]);
      return { active: body.active !== false };
    }
    return this.db.transaction(async db => {
      const row = await db.one('SELECT * FROM posts WHERE id=? FOR UPDATE', [postId]);
      ensure(row && row.author_id === user.id, '只能管理自己的帖子', 403);
      ensure(['delete','withdraw','resolve'].includes(action), '操作不正确');
      if (action === 'withdraw') ensure(row.status === 'pending', '只能撤回待审核帖子', 409);
      if (action === 'resolve') await db.query('UPDATE posts SET resolved=? WHERE id=?', [body.resolved ? 1 : 0, postId]);
      else {
        await db.query('UPDATE posts SET status=?,updated_at=UTC_TIMESTAMP(3) WHERE id=?', [action === 'delete' ? 'deleted' : 'draft', postId]);
        await db.query("UPDATE review_tasks SET status='superseded' WHERE target_type='post' AND target_id=? AND status='pending'", [postId]);
      }
      return { message: '操作成功' };
    });
  }
  async comment(user, postId, body) {
    await this.repo.authorize(user);
    const content = text(body.content, '评论', 2000), mode = body.identityMode || 'normal';
    ensure(['normal','anonymous'].includes(mode), '身份模式不正确');
    const status = await this.repo.sensitive(content);
    return this.db.transaction(async db => {
      const post = await db.one("SELECT * FROM posts WHERE id=? AND status='published' FOR UPDATE", [postId]); ensure(post, '帖子当前不可评论', 404);
      if (body.parentId) ensure(await db.one("SELECT id FROM comments WHERE id=? AND post_id=? AND status='published'", [body.parentId, postId]), '回复目标不存在');
      const commentId = id(), repo = new Repository(db);
      await db.query('INSERT INTO comments(id,post_id,author_id,parent_id,content,identity_mode,status) VALUES(?,?,?,?,?,?,?)', [commentId, postId, user.id, body.parentId || null, content, mode, status]);
      if (status === 'pending') await repo.task('comment', commentId, 1);
      else if (post.author_id !== user.id) await repo.notify(post.author_id, 'comment', '你的帖子有新评论', content.slice(0, 100), 'post', postId);
      return { id: commentId, status };
    });
  }
  async deleteComment(user, commentId) {
    await this.repo.authorize(user);
    const c = await this.db.one('SELECT * FROM comments WHERE id=?', [commentId]);
    ensure(c && c.author_id === user.id, '只能删除自己的评论', 403);
    await this.db.query("UPDATE comments SET status='deleted' WHERE id=?", [commentId]);
    await this.db.query("UPDATE review_tasks SET status='superseded' WHERE target_type='comment' AND target_id=? AND status='pending'", [commentId]);
    return { message: '评论已删除' };
  }
  async productView(row, user) {
    return { id: row.id, title: row.title, description: row.description, categoryId: row.category_id,
      categoryName: row.category_name, condition: row.condition_label, priceCents: row.price_cents,
      images: json(row.images), deliveryModes: json(row.delivery_modes), status: row.status,
      version: row.version, reviewNote: row.review_note, seller: await this.repo.identity(row.seller_id, 'normal'),
      mine: row.seller_id === user?.id, createdAt: row.created_at };
  }
  async listProducts(user, query = {}) {
    const p = page(query), values = [], clauses = [];
    if (query.view === 'mine') { ensure(user, '请先登录', 401); clauses.push('p.seller_id=?'); values.push(user.id); }
    else clauses.push("p.status='available'");
    if (query.category) { clauses.push('p.category_id=?'); values.push(query.category); }
    if (query.q) { clauses.push('(p.title LIKE ? OR p.description LIKE ?)'); values.push('%' + String(query.q).slice(0,100) + '%','%' + String(query.q).slice(0,100) + '%'); }
    const where = clauses.join(' AND '), total = await this.db.one('SELECT COUNT(*) count FROM products p WHERE ' + where, values);
    const sorts = { price_asc: 'p.price_cents ASC', price_desc: 'p.price_cents DESC' };
    const rows = await this.db.query('SELECT p.*,c.name category_name FROM products p JOIN categories c ON c.id=p.category_id WHERE ' + where + ' ORDER BY ' + (sorts[query.sort] || 'p.created_at DESC') + ' LIMIT ' + p.pageSize + ' OFFSET ' + p.offset, values);
    return { items: await Promise.all(rows.map(r => this.productView(r,user))), total: total.count, ...p };
  }
  async product(productId, user) {
    const p = await this.db.one('SELECT p.*,c.name category_name FROM products p JOIN categories c ON c.id=p.category_id WHERE p.id=?', [productId]);
    ensure(p && (['available','reserved','sold'].includes(p.status) || p.seller_id === user?.id || ['moderator','admin'].includes(user?.role)), '商品当前不可见', 404);
    return this.productView(p,user);
  }
  async writeProduct(user, body, productId = null) {
    await this.repo.authorize(user,'trade');
    const title = text(body.title,'商品名称',100), description = text(body.description,'商品描述',5000);
    const amount = new Money(Number(body.priceCents));
    const condition = text(body.condition || '九成新','成色',30), modes = body.deliveryModes || [];
    ensure(Array.isArray(modes) && modes.length > 0 && modes.length <= 2 && modes.every(m => ['meetup','shipping'].includes(m)), '请选择交付方式');
    const images = await this.repo.validateImages(body.images || [],user.id);
    ensure(await this.db.one("SELECT id FROM categories WHERE id=? AND kind='product' AND enabled=1",[body.categoryId]),'请选择有效商品分类');
    await this.repo.sensitive(title + description);
    return this.db.transaction(async db => {
      const value = productId || id(), repo = new Repository(db); let version = 1;
      if (productId) {
        const old = await db.one('SELECT * FROM products WHERE id=? FOR UPDATE',[productId]);
        ensure(old && old.seller_id === user.id,'只能修改自己的商品',403);
        ensure(!['reserved','sold'].includes(old.status),'有交易中的商品不能编辑',409);
        ensure(Number(body.version) === old.version,'商品版本已变化，请刷新',409); version = old.version + 1;
      }
      const status = body.draft ? 'draft' : 'pending';
      const fields = [title,description,body.categoryId,condition,amount.cents,JSON.stringify(images),JSON.stringify(modes),status];
      if (productId) await db.query('UPDATE products SET title=?,description=?,category_id=?,condition_label=?,price_cents=?,images=?,delivery_modes=?,status=?,version=?,review_note=\'\',updated_at=UTC_TIMESTAMP(3) WHERE id=?',[...fields,version,value]);
      else await db.query('INSERT INTO products(title,description,category_id,condition_label,price_cents,images,delivery_modes,status,id,seller_id) VALUES(?,?,?,?,?,?,?,?,?,?)',[...fields,value,user.id]);
      await db.query('INSERT INTO product_revisions(id,product_id,version,snapshot) VALUES(?,?,?,?)',[id(),value,version,JSON.stringify({title,description,priceCents:amount.cents,images,deliveryModes:modes})]);
      await db.query("UPDATE review_tasks SET status='superseded' WHERE target_type='product' AND target_id=? AND status='pending'",[value]);
      if (!body.draft) await repo.task('product',value,version);
      return { id:value,status,version };
    });
  }
  async offProduct(user,productId) {
    await this.repo.authorize(user,'trade');
    return this.db.transaction(async db => {
      const p=await db.one('SELECT * FROM products WHERE id=? FOR UPDATE',[productId]);
      ensure(p && p.seller_id===user.id,'只能下架自己的商品',403);
      ensure(!['reserved','sold'].includes(p.status),'交易中的商品不能下架',409);
      await db.query("UPDATE products SET status='off' WHERE id=?",[productId]);
      await db.query("UPDATE review_tasks SET status='superseded' WHERE target_type='product' AND target_id=? AND status='pending'",[productId]);
      return {message:'商品已下架'};
    });
  }
}
module.exports = { ContentService };
