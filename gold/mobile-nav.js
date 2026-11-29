const icons={
 chart:'<path d="M3 3v18h18"/><path d="m7 15 4-5 4 3 5-7"/>',
 builder:'<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>',
 library:'<rect x="4" y="4" width="16" height="6" rx="1"/><rect x="4" y="14" width="16" height="6" rx="1"/>',
 account:'<circle cx="12" cy="8" r="4"/><path d="M4 21v-2a8 8 0 0 1 16 0v2"/>'
};
const item=(key,label,url,active)=>'<a href="'+url+'" data-mobile-view="'+key+'"'+(active===key?' aria-current="page"':'')+'><svg viewBox="0 0 24 24" width="23" height="23" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[key]+'</svg><span data-text>'+label+'</span></a>';
export function mobileNav(active='chart'){
 return '<nav class="mobile-tabbar" aria-label="Mobile navigation">'+item('chart','Chart','/#gold-chart',active)+item('builder','Builder','/#library-builder',active)+item('library','Strategies','/api/gold/drafts?account=all',active)+item('account','Account','/api/workspace?account=1',active)+'</nav>';
}
export function mobileBroker(){
 return '<section class="mobile-broker-card"><h2 data-text>MetaTrader Mobile</h2><p data-text>Install the official MetaTrader 5 app and sign into your own broker account. Treasury reads market and wallet data from your separately paired desktop connector. The MT5 phone app does not provide a local Treasury bridge.</p><a href="https://www.metatrader.com/en/download/mobile" target="_blank" rel="noopener noreferrer">Get MetaTrader 5</a><a href="/mobile.html">Install Treasury / offline tools</a></section>';
}
