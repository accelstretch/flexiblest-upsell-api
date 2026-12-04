import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import handler, {processSignedNotification, reconcilePaidOrder} from '../api/paypro-webhook.js';
import {withFinancials} from '../lib/paypro-financials.js';
process.env.PAYPRO_VALIDATION_KEY='fixture-validation';
process.env.KV_REST_API_URL='https://redis.test';
process.env.KV_REST_API_TOKEN='fixture';
process.env.PAYPRO_VENDOR_ACCOUNT_ID='123';
process.env.PAYPRO_API_SECRET_KEY='fixture';
process.env.COMETLY_API_KEY='fixture';
process.env.KAJABI_ADVANCED_FAST_TRACK_ACTIVATION_URL='https://checkout.kajabi.com/webhooks/offers/2150621466/fixture/activate';
process.env.KAJABI_ADVANCED_FAST_TRACK_DEACTIVATION_URL='https://checkout.kajabi.com/webhooks/offers/2150621466/fixture/deactivate';
const db=new Map(), calls=[];
let orderStatus=5, refunded=0;
function notification(overrides={}) {
 const data={ORDER_ID:'99000001',ORDER_ITEM_ID:'99000002',PRODUCT_ID:'140729',ORDER_STATUS:'Processed',ORDER_TOTAL_AMOUNT:'77',ORDER_ITEM_TOTAL_AMOUNT:'77',ORDER_ITEM_REFUNDED:'0',CUSTOMER_EMAIL:'fixture@example.test',CUSTOMER_FIRST_NAME:'Fixture',TEST_MODE:'0',IPN_TYPE_NAME:'OrderCharged',ORDER_CURRENCY_CODE:'USD',ORDER_CUSTOM_FIELDS:'x-offer_step=upsell&x-fallback_token=abcdefghijklmnopqrstuvwxyz0123456789',...overrides};
 data.SIGNATURE=createHash('sha256').update(data.ORDER_ID+data.ORDER_STATUS+data.ORDER_TOTAL_AMOUNT+data.CUSTOMER_EMAIL+process.env.PAYPRO_VALIDATION_KEY+data.TEST_MODE+data.IPN_TYPE_NAME).digest('hex');
 return data;
}
function response(){return {code:200,body:null,setHeader(){},status(n){this.code=n;return this;},json(body){this.body=body;return this;}};}
global.fetch=async (url,options={})=>{
 const target=String(url);calls.push(target);
 if(target==='https://redis.test') {
  const [op,...a]=JSON.parse(options.body);let result;
  if(op==='GET')result=db.get(a[0])??null;
  else if(op==='SET'){if(a.includes('NX')&&db.has(a[0]))result=null;else {db.set(a[0],a[1]);result='OK';}}
  else if(op==='SADD'){const set=db.get(a[0])||new Set();set.add(a[1]);db.set(a[0],set);result=1;}
  else if(op==='EVAL'){if(String(a[1])==='2'){assert.equal(db.get(a[2]),a[4]);db.set(a[3],a[5]);}else if(db.get(a[2])===a[3])db.delete(a[2]);result=1;}
  else throw Error('Unexpected Redis '+op);
  return Response.json({result});
 }
 if(target==='https://store.payproglobal.com/api/Orders/GetOrderDetails' && JSON.parse(options.body).orderId===99000003)return Response.json({isSuccess:true,response:{orderId:99000003,isTestMode:false,balanceCurrencyCode:'USD',orderStatusId:3,createdAt:'2026-12-05T00:00:00Z',customer:{email:'fixture@example.test'},balanceVendorTotalAmount:-5,balanceRefundedAmount:57,orderItems:[{productId:133573,balanceVendorAmount:-5}]}});
 if(target==='https://app.cometly.com/public-api/v1/events/track'){assert.equal(JSON.parse(options.body).event_name,'custom_event_3');return Response.json({});}
 if(target==='https://store.payproglobal.com/api/Orders/GetOrderDetails')return Response.json({isSuccess:true,response:{orderId:99000001,isTestMode:false,customer:{email:'fixture@example.test'},orderStatusId:orderStatus,balanceVendorTotalAmount:72-refunded,balanceRefundedAmount:refunded,balanceCurrencyCode:'USD',orderItems:[{productId:140729}]}});
 if(target.startsWith('https://checkout.kajabi.com/'))return Response.json({});
 throw Error('FORBIDDEN external request '+target);
};
const kajabiCalls=()=>calls.filter(x=>x.startsWith('https://checkout.kajabi.com/'));
const reset=()=>{db.clear();calls.length=0;orderStatus=5;refunded=0;};
async function send(data){const res=response();await handler({method:'POST',headers:{},body:data},res);return res;}
test('new hosted sale grants correct bundle, journals source and never forwards inherited upsell metadata',async()=>{
 reset();const res=await send(notification());assert.equal(res.code,200);assert.equal(res.body.sent_to_cometly,false);assert.equal(res.body.sent_to_meta,false);assert.equal(res.body.kajabi_access_updated,true);assert.equal(kajabiCalls().length,1);assert.match(kajabiCalls()[0],/2150621466\/fixture\/activate/);
 const record=JSON.parse(db.get('paypro:member-library:v1:order:99000001'));assert.equal(record.source,'member_library');assert.equal(record.net,72);assert.equal(record.access_review_required,false);
 await send(notification());assert.equal(kajabiCalls().length,1);
});
test('signed worker path is excluded too',async()=>{reset();const res=await processSignedNotification(notification());assert.equal(res.code,200);assert.equal(res.body.sent_to_cometly,false);assert.equal(kajabiCalls().length,1);});
test('invalid signature makes no requests or grants',async()=>{reset();const res=await send({...notification(),SIGNATURE:'0'.repeat(64)});assert.equal(res.code,401);assert.equal(calls.length,0);});
test('test order cannot grant, journal, or use diagnostic advertising exception',async()=>{reset();process.env.COMETLY_TEST_ORDER_IDS='99000001';const res=await send(notification({TEST_MODE:'1'}));assert.equal(res.code,200);assert.equal(res.body.kajabi_test_skipped,true);assert.equal(calls.length,0);});
for(const type of ['OrderRefunded','OrderPartiallyRefunded','OrderChargedBack'])test(type+' retains independently granted access and enters review',async()=>{reset();await send(notification());orderStatus=type==='OrderChargedBack'?4:type==='OrderRefunded'?3:5;refunded=type==='OrderPartiallyRefunded'?10:77;const res=await send(notification({IPN_TYPE_NAME:type}));assert.equal(res.code,200);assert.equal(res.body.access_review_required,true);assert.equal(kajabiCalls().length,1);assert.ok(db.get('paypro:member-library:v1:access-review').has('99000001'));});
test('late charge cannot regrant a currently refunded order',async()=>{reset();orderStatus=3;refunded=77;const res=await send(notification());assert.equal(res.code,200);assert.equal(res.body.access_review_required,true);assert.equal(kajabiCalls().length,0);});
test('original 57 refund cannot revoke a member-library purchaser',async()=>{reset();await send(notification());const res=await send(notification({PRODUCT_ID:'133573',ORDER_ID:'99000003',ORDER_STATUS:'Refunded',IPN_TYPE_NAME:'OrderRefunded'}));assert.equal(res.code,200);assert.equal(kajabiCalls().length,1);assert.ok(db.get('paypro:member-library:v1:access-review').has('99000003'));});
test('financial wrapper excludes all 140729 custom events',async()=>{reset();let reports=0;const res=response();await withFinancials(async(req,r)=>r.status(200).json({ok:true}),{method:'POST',body:notification()},res,async()=>{reports++;});assert.equal(reports,0);});

test('authenticated recovery handles standalone member checkout without funnel session identifiers',async()=>{
 reset();const result=await reconcilePaidOrder('99000001',0,{now:()=>Date.parse('2026-12-05T02:00:00Z'),readOrder:async()=>({orderId:99000001,isTestMode:false,orderStatusId:5,billingRefundedAmount:0,createdAt:'2026-12-05T00:00:00Z',billingTotalPrice:77,billingTotalTaxes:0,billingCurrencyCode:'USD',customFields:{'x-source':'member_library'},customer:{email:'fixture@example.test'},orderItems:[{productId:140729,vendorAccountId:123,orderId:99000001,orderItemId:99000002}]})});
 assert.equal(result.results.length,1);assert.equal(result.results[0].code,200);assert.equal(result.results[0].body.sent_to_cometly,false);assert.equal(kajabiCalls().length,1);
});
