const { Repository }=require('../repository');
const { ensure,id,text,json,page,Money,Order,date }=require('../domain');
class TradeService{
  constructor(db){this.db=db;this.repo=new Repository(db);}
  async order(db,value){const row=await db.one('SELECT * FROM orders WHERE id=? FOR UPDATE',[value]);ensure(row,'订单不存在',404);return new Order(row);}
  async release(db,order){await db.query("UPDATE products SET status='available' WHERE id=? AND status='reserved'",[order.product_id]);}
  async expire(){
    const rows=await this.db.query("SELECT id FROM orders WHERE status='unpaid' AND expires_at<=UTC_TIMESTAMP(3) LIMIT 100");
    for(const row of rows)await this.db.transaction(async db=>{
      const o=await this.order(db,row.id);
      if(o.status!=='unpaid'||new Date(o.expires_at.replace(' ','T')+'Z').getTime()>Date.now())return;
      await db.query("UPDATE orders SET status='cancelled' WHERE id=?",[o.id]);await this.release(db,o);
      await new Repository(db).notify(o.buyer_id,'order','订单超时关闭','未付款订单已关闭，商品已释放。','order',o.id);
    });
  }
  async create(user,body){
    await this.repo.authorize(user,'trade');await this.expire();
    ensure(['meetup','shipping'].includes(body.deliveryMode),'请选择交付方式');
    const input=body.delivery||{},delivery={};
    if(body.deliveryMode==='meetup'){
      delivery.place=text(input.place,'交付地点',100);delivery.time=text(input.time,'交付时间',100);
    }else{
      delivery.recipient=text(input.recipient,'收件人',40);delivery.phone=text(input.phone,'联系电话',30,6);delivery.address=text(input.address,'收货地址',240,5);
    }
    return this.db.transaction(async db=>{
      const p=await db.one('SELECT * FROM products WHERE id=? FOR UPDATE',[body.productId]);ensure(p&&p.status==='available','商品已经被预订或不可购买',409);
      ensure(p.seller_id!==user.id,'不能购买自己的商品');
      const seller=await db.one('SELECT * FROM users WHERE id=?',[p.seller_id]);await new Repository(db).authorize(seller,'trade');
      ensure(json(p.delivery_modes).includes(body.deliveryMode),'卖家不支持该交付方式');
      const value=id(),snapshot={title:p.title,description:p.description,images:json(p.images),condition:p.condition_label,priceCents:p.price_cents};
      await db.query('INSERT INTO orders(id,product_id,buyer_id,seller_id,product_snapshot,amount_cents,delivery_mode,delivery,status,expires_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
        [value,p.id,user.id,p.seller_id,JSON.stringify(snapshot),p.price_cents,body.deliveryMode,JSON.stringify(delivery),'unpaid',date(new Date(Date.now()+15*60000))]);
      await db.query("UPDATE products SET status='reserved' WHERE id=?",[p.id]);
      await new Repository(db).notify(p.seller_id,'order','商品收到新订单',p.title,'order',value);
      return {id:value,status:'unpaid',amountCents:p.price_cents};
    });
  }
  async view(row,user,allowPrivate=false){
    const participant=[row.buyer_id,row.seller_id].includes(user.id);
    return {id:row.id,productId:row.product_id,product:json(row.product_snapshot,{}),amountCents:row.amount_cents,
      buyer:await this.repo.identity(row.buyer_id,'normal'),seller:await this.repo.identity(row.seller_id,'normal'),
      deliveryMode:row.delivery_mode,delivery:participant||allowPrivate?json(row.delivery,{}):undefined,
      status:row.status,previousStatus:row.previous_status,escrowCents:row.escrow_cents,
      isBuyer:row.buyer_id===user.id,isSeller:row.seller_id===user.id,
      createdAt:row.created_at,expiresAt:row.expires_at,paidAt:row.paid_at,deliveredAt:row.delivered_at,completedAt:row.completed_at};
  }
  async list(user,query={}){
    await this.expire();const p=page(query),values=[user.id,user.id];
    const rows=await this.db.query('SELECT * FROM orders WHERE buyer_id=? OR seller_id=? ORDER BY created_at DESC LIMIT '+p.pageSize+' OFFSET '+p.offset,values);
    const total=await this.db.one('SELECT COUNT(*) count FROM orders WHERE buyer_id=? OR seller_id=?',values);
    return {items:await Promise.all(rows.map(o=>this.view(o,user))),total:total.count,...p};
  }
  async detail(user,orderId){
    await this.expire();const row=await this.db.one('SELECT * FROM orders WHERE id=?',[orderId]);ensure(row,'订单不存在',404);
    ensure([row.buyer_id,row.seller_id].includes(user.id),'无权查看该订单',403);
    const result=await this.view(row,user);
    result.dispute=await this.db.one('SELECT id,reason,response,status,result FROM disputes WHERE order_id=?',[row.id]);
    result.payment=await this.db.one('SELECT id,amount_cents,created_at FROM payments WHERE order_id=?',[row.id]);
    result.refund=await this.db.one('SELECT id,amount_cents,reason,created_at FROM refunds WHERE order_id=?',[row.id]);
    return result;
  }
  async pay(user,orderId){
    await this.repo.authorize(user,'trade');
    return this.db.transaction(async db=>{
      const o=await this.order(db,orderId);o.requireBuyer(user);
      const existing=await db.one('SELECT id FROM payments WHERE order_id=?',[o.id]);
      if(existing)return {message:'该订单已付款，不会重复扣款',status:o.status,paymentId:existing.id};
      o.requireState('unpaid');ensure(new Date(o.expires_at.replace(' ','T')+'Z').getTime()>Date.now(),'订单已超时，请重新购买',409);
      const repo=new Repository(db),payment=id();
      await repo.ledger(user.id,-o.amount_cents,'payment','payment:'+o.id,o.id);
      await db.query('INSERT INTO payments(id,order_id,amount_cents) VALUES(?,?,?)',[payment,o.id,o.amount_cents]);
      await db.query("UPDATE orders SET status='paid',escrow_cents=amount_cents,paid_at=UTC_TIMESTAMP(3) WHERE id=?",[o.id]);
      await repo.notify(o.seller_id,'order','订单已模拟付款','款项已托管，请安排交付。','order',o.id);
      await repo.audit(user.id,'模拟付款','order',o.id,{amountCents:o.amount_cents});
      return {message:'模拟付款成功，款项已托管',status:'paid',paymentId:payment};
    });
  }
  async refund(db,o,reason){
    ensure(o.escrow_cents===o.amount_cents,'托管金额异常，无法退款',409);
    const repo=new Repository(db);await repo.ledger(o.buyer_id,o.amount_cents,'refund','refund:'+o.id,o.id);
    await db.query('INSERT INTO refunds(id,order_id,amount_cents,reason) VALUES(?,?,?,?)',[id(),o.id,o.amount_cents,reason]);
    await db.query("UPDATE orders SET status='refunded',escrow_cents=0 WHERE id=?",[o.id]);await this.release(db,o);
    await repo.notify(o.buyer_id,'order','模拟退款到账',reason,'order',o.id);
    await repo.notify(o.seller_id,'order','订单已退款',reason,'order',o.id);
  }
  async settle(db,o){
    ensure(o.escrow_cents===o.amount_cents,'托管金额异常，无法结算',409);
    const repo=new Repository(db);await repo.ledger(o.seller_id,o.amount_cents,'settlement','settlement:'+o.id,o.id);
    await db.query("UPDATE orders SET status='completed',escrow_cents=0,completed_at=UTC_TIMESTAMP(3) WHERE id=?",[o.id]);
    await db.query("UPDATE products SET status='sold' WHERE id=?",[o.product_id]);
    await repo.notify(o.seller_id,'order','交易完成，模拟款项已结算','买家已确认收货。','order',o.id);
  }
  async action(user,orderId,action,body={}){
    // Existing orders remain operable while muted or trade-restricted; banned users require administration.
    await this.repo.authorize(user,'manage');
    return this.db.transaction(async db=>{
      const o=await this.order(db,orderId),repo=new Repository(db);
      ensure([o.buyer_id,o.seller_id].includes(user.id),'无权操作该订单',403);
      if(action==='cancel'){
        if(o.status==='cancelled')return {message:'订单已关闭'};
        o.requireState('unpaid','paid');
        if(o.status==='paid'){o.requireSeller(user);await this.refund(db,o,'卖家取消订单，模拟款项退回');}
        else{await db.query("UPDATE orders SET status='cancelled' WHERE id=?",[o.id]);await this.release(db,o);}
      }else if(action==='deliver'){
        o.requireSeller(user);o.requireState('paid');const delivery=json(o.delivery,{});
        if(o.delivery_mode==='shipping'){delivery.carrier=text(body.carrier,'承运方',40);delivery.trackingNumber=text(body.trackingNumber,'物流单号',60);}
        await db.query("UPDATE orders SET status='delivered',delivery=?,delivered_at=UTC_TIMESTAMP(3) WHERE id=?",[JSON.stringify(delivery),o.id]);
        await repo.notify(o.buyer_id,'order',o.delivery_mode==='shipping'?'卖家已发货':'卖家已标记当面交付','请核对物品后确认收货。','order',o.id);
      }else if(action==='confirm'){
        o.requireBuyer(user);if(o.status==='completed')return {message:'已结算，不会重复入账'};
        o.requireState('delivered');await this.settle(db,o);
      }else if(action==='request-refund'){
        o.requireBuyer(user);o.requireState('paid','delivered');const reason=text(body.reason,'退款理由',500);
        const delivery=json(o.delivery,{});delivery.refundReason=reason;
        await db.query("UPDATE orders SET previous_status=status,status='refund_requested',delivery=? WHERE id=?",[JSON.stringify(delivery),o.id]);
        await repo.notify(o.seller_id,'order','买家申请退款',reason,'order',o.id);
      }else if(action==='approve-refund'){
        o.requireSeller(user);if(o.status==='refunded')return {message:'已退款，不会重复入账'};o.requireState('refund_requested');
        if(o.previous_status==='delivered')ensure(body.returnConfirmed===true,'请先确认退货或协商交还物品');
        await this.refund(db,o,json(o.delivery,{}).refundReason||'双方协商退款');
      }else if(action==='reject-refund'){
        o.requireSeller(user);o.requireState('refund_requested');const reason=text(body.reason,'拒绝理由',500);
        await db.query('UPDATE orders SET status=?,previous_status=NULL WHERE id=?',[o.previous_status,o.id]);
        await repo.notify(o.buyer_id,'order','退款申请未通过',reason+'，如有异议可提交争议。','order',o.id);
      }else if(action==='dispute'){
        o.requireState('paid','delivered','refund_requested','completed');const reason=text(body.reason,'争议说明',1000);
        await db.query('INSERT INTO disputes(id,order_id,applicant_id,reason) VALUES(?,?,?,?)',[id(),o.id,user.id,reason]);
        await db.query("UPDATE orders SET previous_status=?,status='disputed' WHERE id=?",[o.status==='refund_requested'?o.previous_status:o.status,o.id]);
        await repo.notify(o.buyer_id===user.id?o.seller_id:o.buyer_id,'order','订单已进入争议处理',reason,'order',o.id);
      }else if(action==='respond'){
        o.requireState('disputed');const dispute=await db.one('SELECT * FROM disputes WHERE order_id=?',[o.id]);ensure(dispute.applicant_id!==user.id,'请由交易另一方补充说明');
        await db.query('UPDATE disputes SET response=? WHERE order_id=?',[text(body.reason,'补充说明',1000),o.id]);
      }else ensure(false,'未知订单操作');
      await repo.audit(user.id,'订单操作','order',o.id,{action});return {message:'订单操作成功'};
    });
  }
  async disputes(user){this.repo.admin(user);return this.db.query('SELECT d.*,o.amount_cents,o.escrow_cents,o.previous_status,o.product_snapshot FROM disputes d JOIN orders o ON o.id=d.order_id ORDER BY d.created_at DESC LIMIT 150');}
  async resolve(user,disputeId,body){
    this.repo.admin(user);await this.repo.authorize(user,'manage');const reason=text(body.reason,'裁决说明',1000);
    ensure(['refund','settle','close'].includes(body.decision),'裁决方式不正确');
    return this.db.transaction(async db=>{
      const dispute=await db.one('SELECT * FROM disputes WHERE id=? FOR UPDATE',[disputeId]);ensure(dispute&&dispute.status==='pending','争议已处理',409);
      const o=await this.order(db,dispute.order_id);o.requireState('disputed');
      if(o.previous_status==='completed'){
        if(body.decision==='refund'){
          const repo=new Repository(db);for(const member of [o.buyer_id,o.seller_id].sort())await db.one('SELECT * FROM wallets WHERE user_id=? FOR UPDATE',[member]);
          await repo.ledger(o.seller_id,-o.amount_cents,'after_sale_refund','after_sale_seller:'+o.id,o.id);
          await repo.ledger(o.buyer_id,o.amount_cents,'after_sale_refund','after_sale_buyer:'+o.id,o.id);
          await db.query('INSERT INTO refunds(id,order_id,amount_cents,reason) VALUES(?,?,?,?)',[id(),o.id,o.amount_cents,reason]);
          await db.query("UPDATE orders SET status='refunded' WHERE id=?",[o.id]);
          await db.query("UPDATE products SET status='off' WHERE id=?",[o.product_id]);
        }else await db.query("UPDATE orders SET status='completed' WHERE id=?",[o.id]);
      }else if(body.decision==='refund')await this.refund(db,o,reason);
      else if(body.decision==='settle')await this.settle(db,o);
      else await db.query('UPDATE orders SET status=? WHERE id=?',[o.previous_status,o.id]);
      const result=body.decision==='refund'?'refunded':body.decision==='settle'?'settled':'closed';
      await db.query('UPDATE disputes SET status=?,result=?,handler_id=? WHERE id=?',[result,reason,user.id,disputeId]);
      const repo=new Repository(db);for(const person of [o.buyer_id,o.seller_id])await repo.notify(person,'order','交易争议处理完成',reason,'order',o.id);
      await repo.audit(user.id,'裁决交易争议','dispute',disputeId,{decision:body.decision,reason});
      return {message:'争议处理完成'};
    });
  }
  async wallet(user){
    const wallet=await this.db.one('SELECT balance_cents FROM wallets WHERE user_id=?',[user.id]);
    const entries=await this.db.query('SELECT id,order_id,kind,amount_cents,balance_after_cents,created_at FROM ledger_entries WHERE user_id=? ORDER BY created_at DESC LIMIT 100',[user.id]);
    const escrow=await this.db.one('SELECT COALESCE(SUM(escrow_cents),0) amount FROM orders WHERE buyer_id=?',[user.id]);
    return {balanceCents:wallet.balance_cents,escrowCents:Number(escrow.amount),entries};
  }
  async topup(user,body){
    await this.repo.authorize(user,'trade');const amount=new Money(Number(body.amountCents));ensure(amount.cents<=100000,'单次演示充值最多 1000 元');
    const requestKey=text(body.requestKey,'请求编号',40,16);ensure(/^[a-zA-Z0-9-]+$/.test(requestKey),'请求编号格式不正确');
    return this.db.transaction(async db=>{
      await db.one('SELECT * FROM wallets WHERE user_id=? FOR UPDATE',[user.id]);const key='topup:'+user.id+':'+requestKey;
      if(await db.one('SELECT id FROM ledger_entries WHERE business_key=?',[key]))return {message:'该笔演示充值已到账'};
      const total=await db.one("SELECT COALESCE(SUM(amount_cents),0) amount FROM ledger_entries WHERE user_id=? AND kind='topup' AND created_at>=UTC_DATE()",[user.id]);
      ensure(Number(total.amount)+amount.cents<=500000,'每日演示充值上限为 5000 元');
      const balance=await new Repository(db).ledger(user.id,amount.cents,'topup',key);return {balanceCents:balance,message:'模拟余额已增加，不涉及真实资金'};
    });
  }
}
module.exports={TradeService};
