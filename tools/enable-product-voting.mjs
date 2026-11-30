import fs from 'node:fs';
import crypto from 'node:crypto';
const input=process.argv[2]||'index.html';
let html=fs.readFileSync(input,'utf8');
if(html.includes('id="voteStats"')&&html.includes('./poll.js?v=1')){console.log('Voting UI already enabled');process.exit(0);}
const actual=crypto.createHash('sha1').update('blob '+Buffer.byteLength(html)+'\0').update(html).digest('hex');
if(actual!=='24f60e8ef9ba62ef6745f4764d7998bc676a360d')throw Error('The input differs from the inspected live source');
const section=`<section class="vote-stats" id="voteStats" aria-labelledby="voteStatsTitle"><div class="vote-stats-heading"><div><div class="section-eyebrow">YOUR VOTE, OUR NEXT PATCH</div><h2 id="voteStatsTitle">商品人气投票</h2><p>在商品卡片上选择「想要」或「求补货」，帮我们决定下一步。<br>无需登录，同一浏览器对同一件商品限投一次。</p></div><div class="vote-summary"><div><span>累计投票</span><strong id="voteTotal">—</strong></div><div><span>参与浏览器</span><strong id="voteParticipants">—</strong></div></div></div><div class="vote-toolbar"><label class="vote-sort-control" for="voteSort">排名依据<select id="voteSort"><option value="total">总票数</option><option value="want">想要票数</option><option value="restock">求补货票数</option></select></label><div class="vote-table-actions"><button type="button" id="voteRefresh" class="button button-white">刷新票数 ↻</button><button type="button" id="voteExport" class="button button-yellow" disabled>导出统计 CSV ↓</button></div></div><div class="vote-table-scroll" tabindex="0" role="region" aria-label="商品投票统计表，可横向滚动"><table class="vote-table"><caption>所有访客的商品想要及求补货投票统计</caption><thead><tr><th scope="col">排名</th><th scope="col">商品</th><th scope="col">想要</th><th scope="col">求补货</th><th scope="col">总票数</th></tr></thead><tbody id="voteStatsBody"></tbody></table></div><p id="voteServiceStatus" class="vote-service-status" role="status" aria-live="polite">正在连接共享投票…</p></section>`;
html=html.replace('</head>','<link rel="stylesheet" href="./poll.css?v=1"></head>');
html=html.replace('<section class="stock-selection"',section+'<section class="stock-selection"');
html=html.replace('</nav><div class="header-actions">','<a class="route-link vote-nav-link" href="#/stock/voteStats">人气投票</a></nav><div class="header-actions">');
html=html.replace('<div id="mobileMenu" class="hidden mobile-navigation"><div>','<div id="mobileMenu" class="hidden mobile-navigation"><div><a class="route-link vote-nav-link" href="#/stock/voteStats">人气投票</a>');
html=html.replace('</body>','<script src="./poll-config.js?v=1"></script><script src="./poll.js?v=1"></script></body>');
fs.writeFileSync(input,html);
console.log(JSON.stringify({bytes:Buffer.byteLength(html),votingUI:true}));
