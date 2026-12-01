import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import {sanitizeConsentDiagnostics,recoveryReviewReason} from '../lib/consent-diagnostics.js';
const script=fs.readFileSync(new URL('../webflow/checkout-bridge.js',import.meta.url),'utf8');
const tagged='https://flexiblest.com/accelstretch?comet_source=fb&comet_ad_id=120252944717200671&fbclid=synthetic_click&utm_source=fb&utm_medium=paid&utm_campaign=120252944341340671';
function setup({state='allowed',ref=tagged,query='',stored={},blocked=false,cookie='',gpc=false}={}) {
  const values=new Map([['fs_attribution_data',JSON.stringify(stored)]]),requests=[],timers=[];
  function Node(){};Node.prototype.appendChild=function(node){return node};
  const document={cookie,referrer:ref,documentElement:{},addEventListener(){},getElementById(){return state==='outside'?{getAttribute:()=> 'true'}:null}};
  const sandbox={URL,URLSearchParams,Date,Math,Promise,Node,console,document,navigator:{globalPrivacyControl:gpc},
    location:new URL('https://flexiblest.com/secure-checkout'+query),
    localStorage:{getItem:k=>{if(blocked)throw Error('blocked');return values.get(k)||null},setItem:(k,v)=>{if(blocked)throw Error('blocked');values.set(k,v)},removeItem:k=>values.delete(k)},
    sessionStorage:{getItem:()=>null},MutationObserver:class{observe(){}},setInterval(fn){timers.push(fn)},addEventListener(){},
    fetch:async(input,init)=>{requests.push({input,body:JSON.parse(init.body)});return {ok:true,status:200}}};
  sandbox.window=sandbox;
  if(!['unknown','outside'].includes(state)) sandbox.FinsweetConsentPro={consents:{get:()=>({marketing:state==='allowed'})}};
  vm.runInNewContext(script,sandbox);
  return {sandbox,requests,values,timers,capture:()=>sandbox.fsCaptureCoherentAttribution()};
}

const id='03d978d9-2718-479f-83d9-8bc955cddbd9';
const cookie=marketing=>'fs-consent='+encodeURIComponent(JSON.stringify({id,choices:{marketing},timestamp:Date.now()-1000}));
for(const granted of [true,false]) test('receipt survives reload and authenticated session handoff '+granted,()=>{
 const t=setup({state:granted?'allowed':'not_allowed',cookie:cookie(granted)}),a=t.capture();
 assert.equal(a.fs_consent_status,granted?'stored_marketing_granted':'stored_marketing_denied');
 assert.equal(a.fs_consent_receipt_id,id);assert.ok(a.fs_consent_receipt_at);
 assert.equal(Boolean(a.comet_ad_id),granted);
 const reload=setup({state:granted?'allowed':'not_allowed',cookie:cookie(granted),stored:JSON.parse(t.values.get('fs_attribution_data'))});
 assert.equal(reload.capture().fs_consent_receipt_id,id);
 t.sandbox.fetch('https://api.flexiblest.io/api/paypro-funnel-session',{body:JSON.stringify({action:'create'})});
 const clean=sanitizeConsentDiagnostics(t.requests[0].body.attribution);assert.equal(clean.fs_consent_receipt_id,id);
 assert.equal(clean.fs_consent_status,a.fs_consent_status);
 assert.ok(!JSON.parse(t.values.get('fs_attribution_data')).fs_consent_receipt_id,'no extra receipt storage');
 const attrs={src:'https://store.payproglobal.com/checkout?products=123'};
 const frame={nodeType:1,tagName:'IFRAME',isConnected:false,getAttribute:k=>attrs[k],setAttribute:(k,v)=>attrs[k]=v};
 new t.sandbox.Node().appendChild(frame);assert.ok(!attrs.src.includes(id),'receipt not sent to payment provider');
 frame.isConnected=true;const before=attrs.src;new t.sandbox.Node().appendChild(frame);assert.equal(attrs.src,before);
});
test('no stored choice, uninitialized CMP, malformed receipt and error stay distinguishable without recovery',()=>{
 assert.equal(setup({state:'not_allowed'}).capture().fs_consent_status,'no_stored_choice');
 assert.equal(setup({state:'unknown'}).capture().fs_consent_status,'cmp_not_ready');
 const invalid=setup({state:'not_allowed',cookie:'fs-consent=%7B'}).capture();assert.equal(invalid.fs_consent_status,'diagnostic_error');assert.equal(invalid.comet_ad_id,'');
 const t=setup({state:'unknown'});t.sandbox.FinsweetConsentPro={consents:{get(){throw Error('fixture')}}};assert.equal(t.capture().fs_consent_status,'diagnostic_error');assert.equal(t.capture().comet_ad_id,'');
});
test('receipt renewal clears reference; backend accepts only bounded diagnostic fields',()=>{
 const a=sanitizeConsentDiagnostics({fs_consent_status:'no_stored_choice',fs_consent_receipt_id:'attacker@example.com',fs_consent_receipt_at:'bad',fs_marketing_state:'force_allow',email:'private'});
 assert.equal(a.fs_consent_receipt_id,'');assert.equal(a.fs_marketing_state,'');assert.equal(Object.hasOwn(a,'email'),false);
 assert.deepEqual(sanitizeConsentDiagnostics({fs_consent_status:'arbitrary'}),{});
 const t=setup({cookie:cookie(true)});t.sandbox.document.cookie='';t.sandbox.FinsweetConsentPro={consents:{get:()=>({marketing:false})}};assert.equal(t.capture().fs_consent_receipt_id,'');
});
test('GPC remains denied even with stored acceptance; outside-region remains unchanged',()=>{
 const a=setup({gpc:true,cookie:cookie(true)}).capture();assert.equal(a.fs_consent_status,'gpc_denied');assert.equal(a.comet_ad_id,'');
 assert.equal(setup({state:'outside'}).capture().fs_consent_status,'outside_banner_region');
});
test('diagnostics do not change attribution decisions or outbound purchase contract',()=>{
 for(const state of ['allowed','not_allowed','unknown','outside']) {
  const t=setup({state});assert.equal(Boolean(t.capture().comet_ad_id),state==='allowed'||state==='outside');
 }
 const webhook=fs.readFileSync(new URL('../api/paypro-webhook.js',import.meta.url),'utf8');
 const build=webhook.slice(webhook.indexOf('function buildCometlyEvent('),webhook.indexOf('\nfunction ',webhook.indexOf('function buildCometlyEvent(')+1));
 assert.ok(!build.includes('fs_consent_receipt_id')); // diagnostics deliberately not included in platform payload
});
test('recovery reason codes never log raw provider errors',()=>{
 assert.equal(recoveryReviewReason(Error('recovery_session_metadata_missing')),'recovery_session_metadata_missing');
 assert.equal(recoveryReviewReason(Error('private-token customer@example.com')),'unexpected_error');
 assert.equal(recoveryReviewReason(null),'unexpected_error');
});

test('browser event wrapper never forwards consent evidence',()=>{
 const t=setup({cookie:cookie(true)});let payload;
 t.sandbox.comet=(event,data)=>{payload=data};t.timers[0]();
 t.sandbox.comet('initiate_checkout',{amount:39});
 assert.equal(payload.amount,39);assert.equal(payload.comet_ad_id,'120252944717200671');
 for(const key of ['fs_consent_status','fs_consent_receipt_id','fs_consent_receipt_at','fs_consent_snapshot_at'])assert.equal(Object.hasOwn(payload,key),false);
});
