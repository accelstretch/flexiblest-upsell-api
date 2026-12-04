import test from 'node:test';
import assert from 'node:assert/strict';
import handler from '../api/member-library-return.js';
for (const method of ['GET','POST']) test(method+' return strips untrusted parameters and redirects without granting or tracking',()=>{
  const res={headers:{},setHeader(k,v){this.headers[k]=v;},status(n){this.code=n;return this;},end(){this.ended=true;}};
  handler({method,query:{return_url:'https://untrusted.test',email:'fixture@example.test'},body:{ORDER_ID:'99000001'}},res);
  assert.equal(res.code,303);assert.equal(res.headers.Location,'https://members.flexiblest.com/library');
  assert.equal(res.headers['Referrer-Policy'],'no-referrer');assert.equal(res.ended,true);
});
test('unsupported methods are rejected',()=>{const res={setHeader(){},status(n){this.code=n;return this;},end(){}};handler({method:'PUT'},res);assert.equal(res.code,405);});
