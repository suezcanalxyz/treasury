const fileTypes='image/png,image/jpeg,image/webp,.pdf,.txt,.csv,.json';

function attachments(main){
  return `<div class="rule-attachments">
    <div class="builder-section-heading"><strong data-text>Attachments &amp; annotations</strong>
      <label class="upload-button"><span data-text>Add screenshots or files</span>
        <input ${main?'id="observation-image" ':''}type="file" multiple data-rule-upload accept="${fileTypes}">
      </label>
    </div>
    <div data-rule-attachments></div>
    <p data-rule-upload-status role="status" class="muted"></p>
  </div>`;
}

function ruleFields(main){
  const attr=key=>main?`id="observation-${key}"`:`data-rule-field="${key}"`;
  const select=(key,label,options)=>`<label><span ${key==='timeframe'?'data-technical-term="Timeframe"':'data-text'}>${label}</span><select ${attr(key)}>
    ${options.map(([value,text])=>`<option value="${value}" data-text>${text}</option>`).join('')}
  </select></label>`;
  const input=(key,label,list,max,placeholder)=>`<label><span data-text>${label}</span>
    <input ${attr(key)} list="${list}" maxlength="${max}" placeholder="${placeholder}"></label>`;
  const note=(key,label)=>`<label><span data-text>${label}</span>
    <textarea ${attr(key)} rows="2" maxlength="2000"></textarea></label>`;
  return `<div class="strategy-rule-fields">
    <details class="multi-dropdown" data-multi="timeframes" data-max="3"><summary><span data-text>Chart intervals</span><strong data-multi-summary>Choose up to 3</strong></summary><div class="multi-options">${[1,3,5,15,30,60,120,240,1440,10080].map(n=>`<label><input type="checkbox" data-interval value="${n}"><span>${n<60?'M'+n:n===10080?'W1':n===1440?'D1':'H'+n/60}</span></label>`).join('')}</div></details>
    <details class="multi-dropdown" data-multi="methods"><summary><span data-text>Methods</span><strong data-multi-summary>Select methods</strong></summary><div class="multi-options">${[['fvg','Fair Value Gap'],['smc','Smart Money Concepts'],['structure','Market structure'],['liquidity','Liquidity sweep'],['sessions','Sessions / Killzones'],['trend','Trend'],['momentum','Momentum'],['volatility','Volatility']].map(([v,t])=>`<label><input type="checkbox" data-rule-method="${v}" value="${v}"><span data-text>${t}</span></label>`).join('')}</div></details>
    ${select('direction','Trade direction',[['','Unknown'],['buy','Buy'],['sell','Sell'],['both','Both']])}
    ${input('timezone','Chart time zone','observation-zones',80,'Africa/Tunis')}
    ${input('window','Time window','observation-hours',200,'09:00–10:30')}
  </div>
  <div class="strategy-rule-text">
    ${note('entry','Entry rule')}${note('exit','Exit rule')}${note('risk','Stop loss')}${note('avoid','When to stay out')}
  </div>
  <details class="rule-example"><summary data-text>Counterexample</summary>${note('counterexample','Example where the idea fails')}</details>
  <div class="rule-media">
    <strong data-text>Media usage</strong>
    <p class="muted" data-text>Which source or profile informs this rule, and how do you use it?</p>
    <div class="strategy-rule-text">
      <label><span data-text>Source URL</span><input ${attr('mediaUrl')} type="url" maxlength="2048" placeholder="https://"></label>
      <label><span data-text>Profile or usage note</span><textarea ${attr('mediaNote')} rows="2" maxlength="2000" placeholder="@profile, what to monitor and when"></textarea></label>
    </div>
  </div>
  ${attachments(main)}`;
}
export function renderBuilderRules(){
  return `<details id="observation-context-fields" open>
    <summary data-text>Trading rules and hours</summary>
    <p class="muted rule-hint" data-text>Keep related rules in one strategy. Add screenshots to the group they illustrate.</p>
    <fieldset class="strategy-rule-card" id="main-rule-group"><legend data-text>Main rules</legend>${ruleFields(true)}</fieldset>
    <div id="rule-groups"></div>
    <button type="button" id="add-rule-group" data-text>Add group</button>
    <small class="muted" data-text>Up to 8 files, 600 KB combined after compression. Click a screenshot to mark a point.</small>
    <template id="rule-group-template"><fieldset class="strategy-rule-card">
      <legend data-text>Rule group</legend><div class="rule-group-heading"><label><span data-text>Group name</span>
      <input data-rule-name maxlength="120" placeholder="London open"></label>
      <button type="button" data-remove-rule-group data-text>Remove group</button></div>${ruleFields(false)}
    </fieldset></template>
    <datalist id="observation-zones">
      <option value="Africa/Tunis"><option value="Europe/Malta"><option value="Europe/London"><option value="America/New_York"><option value="Asia/Tokyo"><option value="Asia/Dubai"><option value="UTC">
    </datalist>
    <datalist id="observation-hours">
      <option value="08:00–10:00"><option value="09:00–10:30"><option value="13:00–16:00"><option value="08:00–16:30">
    </datalist>
  </details>`;
}
