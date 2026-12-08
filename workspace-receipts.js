/* Receipt schedule writes: checked responses, optimistic edits and read-back verification. */
(()=>{'use strict';
let busy=false,original=null,draftId=null,searchTicket=0;
const fields=['product_id','supply_id','item_type','quantity','order_date','factory_date','scheduled_date','assigned_to','note'];
const same=(a,b,keys=fields)=>keys.every(k=>(a?.[k]??null)===(b?.[k]??null));
const checked=async q=>{const r=await q;if(r.error)throw r.error;if(!r.data)throw Error('입고 내역을 확인하지 못했습니다. 새로고침 후 확인해주세요.');return r.data;};
const read=id=>checked(db.from('stock_receipts').select('*').eq('id',id).single());
const priorOpen=openInvModal;
openInvModal=function(type){if(type==='receipt'){original=null;draftId=null;$('inv-r-assignee').value='';}return priorOpen(type);};
invReceiptSearch=async function(){
 const ticket=++searchTicket,q=$('inv-r-search').value.trim(),type=$('inv-r-item-type').value,drop=$('inv-r-drop');
 $('inv-r-product-id').value='';$('inv-r-product-lbl').style.display='none';window._invReceiptResults=[];drop.classList.remove('open');
 if(!q)return;
 try{
  const state=await getAppState();let items;
  if(type==='product'){
   const products=await CHEROPSections.queryAll('products',r=>r.ilike('name','%'+q+'%'));
   items=products.filter(p=>p.disc_status!=='deleted').slice(0,30).map(p=>({id:p.id,label:p.name+(p.option_name?' · '+p.option_name:''),product:p}));
  }else items=(state.consumables||[]).filter(c=>(c.name||'').includes(q)).slice(0,30).map(c=>({id:'supply_'+c.id,label:c.name}));
  if(ticket!==searchTicket||type!==$('inv-r-item-type').value||q!==$('inv-r-search').value.trim())return;
  window._invReceiptResults=items;
  drop.innerHTML=items.length?items.map((it,i)=>`<div class="inv-search-opt" onclick="invReceiptSelectItem(${i})">${it.product&&window.CHEROPProductImages?CHEROPProductImages.cell(it.product,state):escapeHtml(it.label)}</div>`).join(''):'<div class="inv-search-opt">검색 결과가 없습니다.</div>';
  drop.classList.add('open');
 }catch(e){toast('품목 검색 실패: '+e.message);}
};
openReceiptEdit=async function(id){
 try{
  const r=await read(id);original=r;draftId=null;window._receiptEditId=id;
  const type=r.item_type||'product';invReceiptSetType(type);let label='상품 정보 없음';
  if(type==='product'&&r.product_id){const p=await checked(db.from('products').select('id,name,option_name').eq('id',r.product_id).single());label=p.name+(p.option_name?' · '+p.option_name:'');}
  else {const s=await getAppState();label=(s.consumables||[]).find(c=>c.id===r.supply_id)?.name||'소모품';}
  $('inv-r-product-id').value=type==='supply'?'supply_'+r.supply_id:r.product_id;
  $('inv-r-search').value=label;$('inv-r-product-lbl').textContent='✓ '+label;$('inv-r-product-lbl').style.display='';
  for(const [field,id]of Object.entries({quantity:'qty',order_date:'order-date',factory_date:'factory-date',scheduled_date:'date',assigned_to:'assignee',note:'note'})){
   const el=$('inv-r-'+id);if(el.tagName==='SELECT'&&r[field]&&![...el.options].some(o=>o.value===r[field]))el.add(new Option(r[field],r[field]));el.value=r[field]??'';
  }
  $('inv-receipt-kind').textContent=r.status==='completed'?'입고 완료 내역 수정 · 상품/수량 변경은 재고 정정 필요':'입고 일정 수정';
  $('inv-receipt-modal').classList.add('on');
 }catch(e){toast('입고 조회 실패: '+e.message,6000);}
};
saveReceipt=async function(){
 if(busy)return;
 const productId=$('inv-r-product-id').value,type=$('inv-r-item-type').value||'product',qty=Number($('inv-r-qty').value);
 if(!productId){toast('검색 결과에서 품목을 선택해주세요.');return;}
 if(!Number.isSafeInteger(qty)||qty<1||qty>2147483647){toast('수량은 1 이상의 정수로 입력해주세요.');return;}
 const editId=window._receiptEditId||null,id=editId||(draftId??='receipt-'+crypto.randomUUID());
 const row={id,product_id:type==='product'?productId:null,supply_id:type==='supply'?productId.replace(/^supply_/,''):null,item_type:type,quantity:qty,order_date:$('inv-r-order-date').value||null,factory_date:$('inv-r-factory-date').value||null,scheduled_date:$('inv-r-date').value||null,assigned_to:$('inv-r-assignee').value||null,note:$('inv-r-note').value.trim()||null};
 const label=$('inv-r-product-lbl').textContent.replace(/^✓ /,'');
 const buttons=[...$('inv-receipt-modal').querySelectorAll('.f-btn-save')];busy=true;buttons.forEach(b=>b.disabled=true);let committed=false;
 try{
  if(editId){
   if(!original||original.id!==editId)throw Error('수정할 입고 내역을 다시 열어주세요.');
   const oldType=original.item_type||'product';
   const changedStock=original.product_id!==row.product_id||(original.supply_id??null)!==row.supply_id||oldType!==type||Number(original.quantity)!==qty;
   if(changedStock&&(original.status==='completed'||oldType==='supply'))throw Error('이미 재고에 반영된 입고의 상품·수량은 이력만 바꿀 수 없습니다. 재고 정정이 필요합니다. 날짜·담당·메모는 수정할 수 있습니다.');
   let q=db.from('stock_receipts').update(row).eq('id',id);
   for(const key of [...fields,'status','receipt_date'])q=original[key]==null?q.is(key,null):q.eq(key,original[key]);
   const result=await q.select('*');if(result.error)throw result.error;if(result.data?.length!==1)throw Error('입고 내역이 다른 화면에서 변경됐습니다. 다시 열어주세요.');
  }else{
   const prior=await db.from('stock_receipts').select('*').eq('id',id).maybeSingle();if(prior.error)throw prior.error;
   if(prior.data){if(!same(prior.data,row))throw Error('앞선 저장 결과와 입력값이 다릅니다. 목록에서 저장 내역을 확인해주세요.');}
   else await checked(db.from('stock_receipts').insert([{...row,status:'scheduled'}]).select('*').single());
  }
  committed=true;
  const saved=await read(id);if(!same(saved,row))throw Error('저장 후 값이 달라졌습니다. 입고 목록을 새로고침해 확인해주세요.');
  // If a secondary calendar update fails, never invite another insert of the saved receipt.
  window._receiptEditId=id;original=saved;draftId=null;
  const calDate=row.scheduled_date||row.order_date||row.factory_date;
  await patchAppState(s=>{
   s.ops_events??=[];const index=s.ops_events.findIndex(e=>e.receipt_id===id||e.id==='recv-'+id);
   const event={id:'recv-'+id,receipt_id:id,title:`입고: ${label} ${qty}개`,startDate:calDate||dateStr(),endDate:calDate||dateStr(),cat:'cat-incoming',type:'receipt',...(saved.status==='completed'?{status:'done'}:{})};
   if(index>=0)s.ops_events[index]={...s.ops_events[index],...event};else if(calDate)s.ops_events.push(event);
   if(type==='supply'){
    s.receipt_supply_applied??={};if(!s.receipt_supply_applied[id]){const supply=(s.consumables||[]).find(c=>c.id===row.supply_id);if(!supply)throw Error('소모품을 찾지 못했습니다.');supply.stock=(Number(supply.stock)||0)+qty;s.receipt_supply_applied[id]=true;}
   }
   const order=(s.ops_orders||[]).find(o=>o.receipt_id===id);if(order&&saved.status==='scheduled'){order.product_id=row.product_id;order.item=label;order.qty=qty;}
   return s;
  });
  await ensureIncomingCat();_appStateCache=null;window.CHEROPStockSales?.invalidate();
  closeModal('inv-receipt-modal');window._receiptEditId=null;original=null;
  await loadReceiptSchedule();toast(editId?'입고 일정 수정 후 저장값을 확인했습니다.':'입고 일정을 등록했습니다. 실제 재고는 입고완료 시 반영됩니다.');
 }catch(e){
  if(committed){try{await loadReceiptSchedule();}catch{}toast('입고 내역은 저장됐지만 재조회 또는 연동 확인이 필요합니다: '+e.message,8000);}
  else toast('입고 저장 실패: '+e.message,8000);
 }finally{busy=false;buttons.forEach(b=>b.disabled=false);}
};
window.CHEROPReceipts={read};
})();
