/* Shared, exact-SKU image resolution. No stock or product writes. */
(()=>{'use strict';
const esc=v=>escapeHtml(String(v??''));let imageSource=null,imageIndex=new Map();
const safeURL=s=>/^(https?:\/\/|data:image\/(png|jpe?g|webp|gif);base64,)/i.test(s||'')?s:'';
const imageKey=v=>String(v||'').normalize('NFKC').replace(/\s+/g,'').toLowerCase();
const imageAliases={'오리지널 몽모':'몽모','오리지널 모리':'모리','오리지널 코코':'코코','오리지널 몽모리':'몽모리','다람쥐 몽모':'몽람이','고슴도치 몽모':'몽슴도치','오리지널 몽모 벨트커버':'오리지널 몽모 안전벨트 커버','오리지널 모리 벨트커버':'오리지널 모리 안전벨트 커버'};
function resolve(p,s){
 if(s!==imageSource){imageSource=s;imageIndex=new Map();for(const year of Object.values(s?.plan||{}))for(const item of year.products||[]){const src=item.imgs?.front||item.imgUrl||item.storeImage;if(!src)continue;for(const name of [item.name,item.storeName]){if(!name)continue;for(const key of new Set([imageKey(name),imageKey(name.replace(/\([^)]*\)/g,''))])){const matches=imageIndex.get(key)||[];matches.push({id:item.id,src});imageIndex.set(key,matches);}}}}
 const linked=s?.inventory_images?.[p?.id];
 if(linked){if(linked.variantImage)return safeURL(linked.variantImage);const item=linked.lineupId?Object.values(s?.plan||{}).flatMap(y=>y.products||[]).find(x=>x.id===linked.lineupId):null;return safeURL(item?.imgs?.front||item?.imgUrl||linked.image||'');}
 const direct=p?.img_url||p?.image_url||p?.imgs?.front;
 if(direct)return safeURL(direct);
 const choices=imageIndex.get(imageKey(imageAliases[p?.name]||p?.name))||[];
 const unique=[...new Map(choices.map(x=>[x.id,x])).values()];return unique.length===1?safeURL(unique[0].src):'';
}
function thumbnail(p,s){const src=resolve(p,s);return `<span class="w13-thumb${src?'':' is-empty'}" title="${src?'상품 대표 이미지 · 옵션은 상품명으로 확인':'연결된 이미지 없음'}">${src?`<img src="${esc(src)}" alt="" loading="lazy" decoding="async" draggable="false" onerror="this.parentElement.classList.add('is-empty');this.remove()">`:''}<span>이미지<br>없음</span></span>`;}
function cell(p,s){const set=s?.inventory_images?.[p?.id]?.imageKind==='set';return `<span class="w13-product">${thumbnail(p,s)}<span class="w13-product-text"><span>${esc(p?.name||'상품 정보 없음')}</span>${p?.option_name||set?`<small>${esc([p?.option_name,set?'세트 대표사진':''].filter(Boolean).join(' · '))}</small>`:''}</span></span>`;}
window.CHEROPProductImages={resolve,thumbnail,cell};
})();
