// Runs real PL/pgSQL in a disposable PostgreSQL (PGlite), never against production.
// npm install --prefix /tmp/cherop-belt-tests @electric-sql/pglite@0.3.14
// NODE_PATH=/tmp/cherop-belt-tests/node_modules node tests/belt-doll-stock.cjs
const {PGlite}=require('@electric-sql/pglite');
const fs=require('node:fs'),assert=require('node:assert/strict');
const sql=fs.readFileSync('sql/apply-inventory-sales-v2.sql','utf8');
const links=JSON.parse(fs.readFileSync('sql/belt-doll-links.json','utf8'));
assert.deepEqual(JSON.parse(sql.match(/belt_links constant jsonb := '([^']+)'/)[1]),links);
assert.equal(Object.keys(links).length,25);
assert.equal(links['prod-1776133426358'],'prod_플라잉_모리L'); // displayed size XS
assert.equal(links['prod-1776133454784'],'prod-1778748898489');
assert.equal(links['prod_화이트_토몽이_안전벨트커버S'],'prod_토몽이S');
assert(!Object.keys(links).some(id=>id.includes('숏')));
const db=new PGlite();let tests=0;
const rows=async(q,p=[])=> (await db.query(q,p)).rows;
const one=async(q,p=[])=> (await rows(q,p))[0];
const call=async(r=[],d=[],c=null)=> (await one('select public.apply_inventory_sales_v2($1::jsonb,$2::jsonb,$3) as r',[JSON.stringify(r),JSON.stringify(d),c])).r;
const stock=async(pid)=> one('select total_stock,produced_stock,pending_production,available_stock from inventory where product_id=$1',[pid]);
const state=async()=> (await one("select data from app_state where id='cherop_main'")).data;
const cover='prod_오리지널_몽모_벨트커버S',doll=links[cover];
const row=(id='ship-test',quantity=3,product_id=cover,channel='QA')=>({id,quantity,product_id,channel,amount:0,sale_date:'2026-12-02'});
async function fixture(){
 await db.exec('truncate channel_inventory,inventory,sales_log,channel_sales_log,app_state,products cascade');
 await db.query('insert into app_state values ($1,$2,now())',['cherop_main',JSON.stringify({ch_reservations:[],work_logs:[],inventory_sale_sources:{},inventory_pending_reviews:{}})]);
 for(const pid of new Set([...Object.keys(links),...Object.values(links),'prod_숏_모리_벨트커버','prod_숏_모카_안전벨트커버S','prod_숏_올리_안전벨트커버S','prod_숏_코코_안전벨트커버S','service'])){
   await db.query('insert into products(id,name,option_name,stock_unlimited) values($1,$2,$3,$4)',[pid,pid,'S',pid==='service']);
   await db.query('insert into inventory(id,product_id,total_stock,produced_stock,pending_production,available_stock) values($1,$1,100,100,0,100)',[pid]);
 }
}
async function test(name,fn){await fixture();await fn();tests++;console.log('PASS:',name);}
async function noMutation(action,pattern){const before=JSON.stringify(await rows("select (select jsonb_agg(to_jsonb(i) order by id) from inventory i) i,(select jsonb_agg(to_jsonb(c) order by id) from channel_inventory c) c,(select jsonb_agg(to_jsonb(l) order by id) from sales_log l) l,(select data from app_state where id='cherop_main') s"));await assert.rejects(action,pattern);assert.equal(JSON.stringify(await rows("select (select jsonb_agg(to_jsonb(i) order by id) from inventory i) i,(select jsonb_agg(to_jsonb(c) order by id) from channel_inventory c) c,(select jsonb_agg(to_jsonb(l) order by id) from sales_log l) l,(select data from app_state where id='cherop_main') s")),before);}
(async()=>{
 await db.exec(`create role anon; create role authenticated;
 create table products(id text primary key,name text not null,option_name text,sku text,is_discontinued boolean default false,created_at timestamptz default now(),sort_order int,category text,disc_status text default 'active',disc_date text,stock_unlimited boolean not null default false);
 create table inventory(id text primary key,product_id text references products,total_stock int default 0,produced_stock int default 0,pending_production int default 0,available_stock int default 0,updated_at timestamptz default now());
 create table channel_inventory(id text primary key,product_id text references products,channel text,stock int default 0,updated_at timestamptz default now());
 create table sales_log(id text primary key,product_id text references products,channel text,quantity int,amount bigint,sale_date date,created_at timestamptz default now());
 create table channel_sales_log(id text primary key,channel text,date date,amount bigint default 0,note text,created_at timestamptz default now());
 create table app_state(id text primary key,data jsonb,updated_at timestamptz default now());`);
 for(const f of ['apply-inventory-sales-v2.sql','inventory-sales-v1-compatibility.sql','guard-pending-shipment-state.sql','complete-pending-shipment-review.sql'])await db.exec(fs.readFileSync('sql/'+f,'utf8'));
 await test('25 approved mappings, both stocks deducted 1:1, no extra sale/revenue',async()=>{
   let i=0;for(const [belt,child] of Object.entries(links)){
     await call([row('sale-link-'+i++,2,belt)]);
     assert.equal((await stock(belt)).total_stock,98);assert.equal((await stock(child)).total_stock,98);
   }
   assert.equal(Number((await one('select count(*) n from sales_log')).n),25);
   assert.equal(Number((await one('select sum(amount) n from channel_sales_log')).n),0);
 });
 await test('sold-out short covers remain unlinked; unlimited service remains unlimited',async()=>{
   for(const p of ['prod_숏_모리_벨트커버','prod_숏_모카_안전벨트커버S','prod_숏_올리_안전벨트커버S','prod_숏_코코_안전벨트커버S','service'])await call([row('ship-'+p,3,p)]);
   assert.equal((await stock(doll)).total_stock,100);assert.equal((await stock('service')).total_stock,100);
   await call([],[{id:'ship-service'}]);assert.equal((await stock('service')).total_stock,100);
 });
 await test('identical retry, increase, decrease, full cancellation restore both totals',async()=>{
   await call([row()]);await call([row()]);assert.equal((await stock(doll)).total_stock,97);
   await call([row('ship-test',5)]);assert.equal((await stock(doll)).total_stock,95);
   await call([row('ship-test',2)]);assert.equal((await stock(doll)).total_stock,98);
   await call([],[{id:'ship-test'}]);await call([],[{id:'ship-test'}]);
   assert.equal((await stock(doll)).total_stock,100);assert.equal((await stock(cover)).total_stock,100);
 });
 await test('insufficient doll rolls back cover and every other batch row; named error',async()=>{
   await db.query('update inventory set total_stock=2,produced_stock=2,available_stock=2 where product_id=$1',[doll]);
   await noMutation(()=>call([row('ship-other',1,'prod_숏_모리_벨트커버'),row()]),/연동 인형.*요청 3개/);
 });
 await test('cover and direct doll sale compete for the same physical units',async()=>{
   await db.query('update inventory set total_stock=4,produced_stock=4,available_stock=4 where product_id=$1',[doll]);
   await noMutation(()=>call([row('ship-direct',2,doll),row()]),/재고 부족/);
   await noMutation(()=>call([row(),row('ship-direct',2,doll)]),/재고 부족/);
 });
 await test('pending preview writes nothing; consent, completion, cancel restore reservations and channels',async()=>{
   await db.query('update inventory set total_stock=10,produced_stock=4,pending_production=6,available_stock=2 where product_id=$1',[doll]);
   await db.query('insert into channel_inventory(id,product_id,channel,stock) values ($1,$2,$3,2)',['ci-doll',doll,'QA']);
   const reservations=[{id:'r-own',product_id:doll,channel:'QA',qty:3},{id:'r-other',product_id:doll,channel:'QB',qty:2}];
   await db.query("update app_state set data=jsonb_set(data,'{ch_reservations}',$1::jsonb)",[JSON.stringify(reservations)]);
   const before=await state(),r=row('ship-test',6),p=await call([r]);
   assert.equal(p.needs_confirmation,true);assert.equal(p.pending_rows[0].product_id,doll);assert.equal(p.pending_rows[0].pending_quantity,2);
   assert.equal(p.pending_rows[0].is_component,true);assert.match(p.pending_rows[0].product_name,/연동 인형/);
   assert.deepEqual(await state(),before);assert.equal((await stock(cover)).total_stock,100);assert.equal((await stock(doll)).total_stock,10);
   await call([r],[],p.confirmation);assert.deepEqual(await stock(doll),{total_stock:4,produced_stock:0,pending_production:4,available_stock:0});
   const review=Object.values((await state()).inventory_pending_reviews)[0];
   await db.query('select complete_pending_shipment_review_v1($1,$2)',[review.id,2]);
   assert.equal((await stock(doll)).total_stock,4);
   await call([],[{id:r.id}]);assert.deepEqual(await stock(doll),{total_stock:10,produced_stock:4,pending_production:6,available_stock:2});
   assert.deepEqual((await state()).ch_reservations.sort((a,b)=>a.id.localeCompare(b.id)),reservations.sort((a,b)=>a.id.localeCompare(b.id)));
   assert.equal((await one("select stock from channel_inventory where id='ci-doll'")).stock,2);
   assert.equal((await state()).inventory_pending_reviews[review.id].status,'cancelled');
 });
 await test('pending stock reserved for another channel cannot be taken by linked doll',async()=>{
   await db.query('update inventory set total_stock=5,produced_stock=0,pending_production=5,available_stock=0 where product_id=$1',[doll]);
   await db.query("update app_state set data=jsonb_set(data,'{ch_reservations}',$1::jsonb)",[JSON.stringify([{id:'rb',product_id:doll,channel:'QB',qty:4}])]);
   await noMutation(()=>call([row()]),/사용 가능한 대기 1개/);
 });
 await test('changed stock invalidates previous consent without partial writes',async()=>{
   await db.query('update inventory set total_stock=10,produced_stock=2,pending_production=8,available_stock=2 where product_id=$1',[doll]);
   const p=await call([row()]);
   await db.query('update inventory set total_stock=9,produced_stock=1,available_stock=1 where product_id=$1',[doll]);
   const next=await call([row()],[],p.confirmation);assert(next.needs_confirmation);assert.notEqual(p.confirmation,next.confirmation);
   assert.equal((await stock(cover)).total_stock,100);assert.equal((await stock(doll)).total_stock,9);
 });
 await test('legacy reupload, channel change, increase/decrease/cancel never restore undeducted dolls',async()=>{
   await db.query('insert into sales_log(id,product_id,channel,quantity,amount,sale_date) values($1,$2,$3,5,0,$4)',['ship-test',cover,'QA','2026-12-02']);
   await call([row('ship-test',5)]);assert.equal((await stock(doll)).total_stock,100);
   await call([row('ship-test',5,cover,'QB')]);assert.equal((await stock(doll)).total_stock,100);
   await call([row('ship-test',7,cover,'QB')]);assert.equal((await stock(doll)).total_stock,98);
   await call([row('ship-test',6,cover,'QC')]);assert.equal((await stock(doll)).total_stock,99);
   await call([row('ship-test',8,cover,'QA')]);assert.equal((await stock(doll)).total_stock,97);
   await call([row('ship-test',4,cover,'QA')]);assert.equal((await stock(doll)).total_stock,100);
   await call([],[{id:'ship-test'}]);assert.equal((await stock(doll)).total_stock,100);
 });
 await test('channel move and product replacement restore original linked doll',async()=>{
   const next=Object.keys(links)[1],nextDoll=links[next];
   await call([row()]);await call([row('ship-test',3,cover,'QB')]);assert.equal((await stock(doll)).total_stock,97);
   await call([row('ship-test',2,next,'QB')]);assert.equal((await stock(doll)).total_stock,100);assert.equal((await stock(nextDoll)).total_stock,98);
   await call([],[{id:'ship-test'}]);assert.equal((await stock(nextDoll)).total_stock,100);
 });
 await test('duplicate IDs and stale concurrent edit fail without partial stock changes',async()=>{
   await noMutation(()=>call([row(),row()]),/중복 판매 ID/);
   await call([row()]);
   const expected={quantity:3,channel:'QA',product_id:cover,sale_date:'2026-12-02',amount:0};
   await call([{...row('ship-test',4),expected}]);
   await noMutation(()=>call([{...row('ship-test',5),expected}]),/다른 작업/);
 });
 await fixture();
 for(const f of ['test-pending-shipments.sql','test-unlimited-shipments.sql']){
   await db.exec(fs.readFileSync('sql/'+f,'utf8'));console.log('PASS: existing SQL regression',f);tests++;
 }
 console.log(`PASS: ${tests} scenario groups, real PL/pgSQL with isolated fixtures`);
 await db.close();
})().catch(async err=>{console.error(err.message);console.error(err.where||'');await db.close();process.exitCode=1;});
