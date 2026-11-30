/* Shared votes are read from the database; browser storage only keeps a voter token. */
(() => {
  'use strict';
  const config = window.OTK_POLL_CONFIG;
  const storageKey = 'otk.productVotes.browser.v1';
  const labels = {want:'想要',restock:'求补货'};
  const model = {counts:null,myVotes:{},participants:0,totalVotes:0,updatedAt:null,ready:false,busy:new Set(),sort:'total',token:null,error:''};
  const products = () => typeof STOCK_ITEMS !== 'undefined' ? STOCK_ITEMS : [];
  const escape = s => String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const number = n => Number.isSafeInteger(Number(n)) && Number(n)>=0 ? Number(n) : 0;
  let refreshing = null;

  async function rpc(name,params={}) {
    if(!config?.url||!config?.publicKey)throw new Error('投票服务正在准备中，请稍后再来。');
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
    try{
      const response=await fetch(config.url.replace(/\/$/,'')+'/rest/v1/rpc/'+name,{
        method:'POST',headers:{'Content-Type':'application/json','apikey':config.publicKey},
        body:JSON.stringify(params),signal:controller.signal,cache:'no-store'
      });
      const body=await response.json().catch(()=>null);
      if(!response.ok)throw new Error(body?.message==='Invalid voting session'?'投票身份已失效，请联系工作室处理。':'投票服务暂时无法连接，请稍后重试。');
      return body;
    }catch(e){if(e.name==='AbortError')throw new Error('连接投票服务超时，请稍后重试。');throw e;}finally{clearTimeout(timer);}
  }
  function applyState(data){
    if(!data||typeof data.counts!=='object'||typeof data.myVotes!=='object')throw new Error('投票数据暂时无法读取。');
    if(model.updatedAt&&Date.parse(data.updatedAt)<Date.parse(model.updatedAt))return;
    const counts={},votes={};
    for(const p of products()){
      counts[p.id]={want:number(data.counts[p.id]?.want),restock:number(data.counts[p.id]?.restock)};
      if(labels[data.myVotes[p.id]])votes[p.id]=data.myVotes[p.id];
    }
    model.counts=counts;model.myVotes=votes;model.totalVotes=number(data.totalVotes);model.participants=number(data.participants);model.updatedAt=data.updatedAt;model.error='';
  }
  function count(productId,choice){return model.counts ? model.counts[productId]?.[choice]??0 : '—';}
  function buttons(productId){
    const selected=model.myVotes[productId],pending=model.busy.has(productId),anyPending=model.busy.size>0;
    return `<div class="vote-button-row">${Object.entries(labels).map(([choice,label])=>`<button type="button" class="vote-button ${selected===choice?'vote-selected':''}" data-vote-product="${escape(productId)}" data-vote-choice="${choice}" aria-pressed="${selected===choice}" ${!model.ready||!!selected||anyPending?'disabled':''}>${selected===choice?'✓ ':''}${label} <strong>${count(productId,choice)}</strong></button>`).join('')}</div><p class="vote-card-status">${pending?'正在提交…':selected?'已投「'+labels[selected]+'」':!model.ready?'投票连接中…':'免登录，每件商品限投一次'}</p>`;
  }
  function mountCards(){
    document.querySelectorAll('#stockGrid .product-card').forEach(card=>{
      const id=card.querySelector('.product-cover')?.getAttribute('onclick')?.match(/openProduct\('([^']+)'/)?.[1];
      if(!id)return;
      let controls=card.querySelector('.product-votes');
      if(!controls){controls=document.createElement('div');controls.className='product-votes';card.querySelector('.product-info').appendChild(controls);}
      controls.innerHTML=buttons(id);
    });
    const detail=document.getElementById('detailProductVotes');
    if(detail?.dataset.productId)detail.innerHTML=buttons(detail.dataset.productId);
  }
  function sortedRows(){
    return products().map((p,index)=>{const c=model.counts?.[p.id];return {id:p.id,name:p.name,want:c?.want??0,restock:c?.restock??0,total:(c?.want??0)+(c?.restock??0),index};})
      .sort((a,b)=>b[model.sort]-a[model.sort]||a.index-b.index);
  }
  function renderTable(){
    const tbody=document.getElementById('voteStatsBody');if(!tbody)return;
    const rows=sortedRows(),max=Math.max(1,...rows.map(r=>r.total));
    tbody.innerHTML=rows.map((r,i)=>`<tr><td><span class="vote-rank ${i<3&&r.total?'vote-rank-top':''}">${model.counts?i+1:'—'}</span></td><th scope="row"><span>${escape(r.name)}</span><span class="vote-popularity" aria-hidden="true"><i style="width:${model.counts?Math.round(r.total/max*100):0}%"></i></span></th><td>${model.counts?r.want:'—'}</td><td>${model.counts?r.restock:'—'}</td><td><strong>${model.counts?r.total:'—'}</strong></td></tr>`).join('');
    document.getElementById('voteTotal').textContent=model.counts?model.totalVotes:'—';
    document.getElementById('voteParticipants').textContent=model.counts?model.participants:'—';
    document.getElementById('voteExport').disabled=!model.counts;
    const status=document.getElementById('voteServiceStatus');
    if(model.error){status.textContent=model.error+(model.counts?' 当前显示上次同步的票数。':'');status.classList.add('vote-error');}
    else{status.textContent=model.counts?'已同步全部访客票数 · '+new Date(model.updatedAt).toLocaleTimeString('zh-CN',{hour:'2-digit',minute:'2-digit'}):'正在连接共享投票…';status.classList.remove('vote-error');}
  }
  function render(){mountCards();renderTable();}
  async function refresh(){
    if(refreshing)return refreshing;
    refreshing=(async()=>{
      document.getElementById('voteRefresh').disabled=true;
      try{const data=await rpc('otk_poll_get',{p_session_token:model.token});applyState(data);if(model.token)model.ready=true;}
      catch(e){model.error=e.message;model.ready=false;}
      finally{document.getElementById('voteRefresh').disabled=false;refreshing=null;render();}
    })();return refreshing;
  }
  async function start(){
    let canPersist=true;try{const probe=storageKey+'.test';localStorage.setItem(probe,'1');localStorage.removeItem(probe);model.token=localStorage.getItem(storageKey);}catch{canPersist=false;}
    try{
      if(canPersist&&!model.token){
        const result=await rpc('otk_poll_start');
        if(!/^[0-9a-f]{64}$/.test(result?.browserToken))throw new Error('投票身份暂时无法创建。');
        localStorage.setItem(storageKey,result.browserToken);model.token=result.browserToken;applyState(result.state);model.ready=true;
      }else{
        await refresh();
        if(!canPersist){model.ready=false;model.error='请允许浏览器保存站点数据后参与投票。';}
      }
    }catch(e){model.error=e.message;model.ready=false;}finally{render();}
  }
  async function submit(productId,choice){
    if(!model.ready||model.myVotes[productId]||model.busy.size>0||!labels[choice])return;
    model.busy.add(productId);render();
    try{
      const result=await rpc('otk_poll_vote',{p_session_token:model.token,p_product_id:productId,p_choice:choice});
      applyState(result.state);
      if(typeof showToast==='function')showToast(result.accepted?'已收到你的投票，谢谢支持！':'这个浏览器已经为这件商品投过票了。','bg-popmint text-ink');
    }catch(e){model.error=e.message;if(typeof showToast==='function')showToast(e.message,'bg-poppink text-white');}
    finally{model.busy.delete(productId);render();}
  }
  function exportCSV(){
    if(!model.counts)return;
    const quote=v=>'"'+String(v).replace(/"/g,'""')+'"';
    const lines=[['排名','商品','想要票数','求补货票数','总票数'],...sortedRows().map((r,i)=>[i+1,r.name,r.want,r.restock,r.total])].map(row=>row.map(quote).join(','));
    const url=URL.createObjectURL(new Blob(['\uFEFF'+lines.join('\r\n')],{type:'text/csv;charset=utf-8'}));
    const a=document.createElement('a');a.href=url;a.download='OTK商品投票统计_'+new Date().toISOString().slice(0,10)+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  const originalGrid=window.renderStockGrid;
  window.renderStockGrid=function(...args){const result=originalGrid.apply(this,args);mountCards();return result;};
  const originalOpen=window.openProduct;
  window.openProduct=function(id,...args){
    const result=originalOpen.call(this,id,...args),button=document.getElementById('detailAddButton');
    if(button){let detail=document.getElementById('detailProductVotes');if(!detail){detail=document.createElement('div');detail.id='detailProductVotes';detail.className='product-votes detail-product-votes';button.after(detail);}detail.dataset.productId=id;detail.innerHTML=buttons(id);}return result;
  };
  function initialize(){
    document.getElementById('voteSort').addEventListener('change',e=>{model.sort=e.target.value;renderTable();});
    document.getElementById('voteRefresh').addEventListener('click',()=>model.token?refresh():start());
    document.getElementById('voteExport').addEventListener('click',exportCSV);
    document.addEventListener('click',e=>{const b=e.target.closest('[data-vote-product]');if(b)submit(b.dataset.voteProduct,b.dataset.voteChoice);});
    render();start();
    setInterval(()=>{if(document.visibilityState==='visible'&&config?.url)refresh();},60000);
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',initialize);else initialize();
})();
