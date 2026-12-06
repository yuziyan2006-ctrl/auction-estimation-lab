"use strict";
const {test} = require("node:test");
const assert = require("node:assert/strict");
const {SAMPLE,normalizeCatalog,evaluate} = require("../estimate.js");
const clue = {type:"filter",grade:"精良",group:"仪器",shape:"2×1",count:1};
const exact = {type:"manual",low:2500,high:3500,count:2};

test("keeps rotated shapes separate and returns explicit candidates",()=>{
  const out=evaluate([clue],SAMPLE,{complete:true});
  assert.equal(out.estimate.baseline,5500);
  assert.deepEqual(out.lines[0].matches.map(x=>x.value),[4000,7000]);
  assert.equal(evaluate([{...clue,shape:"1×2"}],SAMPLE,{}).sum.low,5000);
});
test("intersects independent estimates and separates cost from bid",()=>{
  const opts={complete:true,box:[9500,14500],fees:500,budget:16000,margin:20,step:100,bid:8700};
  const out=evaluate([clue,exact],SAMPLE,opts);
  assert.deepEqual(out.estimate,{low:9500,baseline:11500,high:14000});
  assert.deepEqual([out.conservative,out.reference,out.breakEven],[7100,8700,11000]);
  assert.deepEqual(out.profit,[300,2300,4800]);
});
test("invalid or incomplete clues do not justify a midpoint",()=>{
  const out=evaluate([clue,{...exact,low:null}],SAMPLE,{complete:true,box:[9000,10000]});
  assert.equal(out.invalid,1);
  assert.equal(out.status,"external");
  assert.equal(out.reference,null);
  assert.equal(evaluate([clue],SAMPLE,{}).estimate,undefined);
});
test("contradictory evidence stops quoting",()=>{
  assert.equal(evaluate([clue],SAMPLE,{box:[1500,3500]}).status,"conflict");
  assert.equal(evaluate([clue],SAMPLE,{box:[7100,9000],complete:true}).conservative,null);
});
test("fee consumes budget before computing the bid; no valid positive bid",()=>{
  const withBudget = evaluate([clue],SAMPLE,{fees:125,budget:1000,step:100,bid:900,complete:true});
  assert.equal(withBudget.reference,800);
  assert.equal(withBudget.overBudget,true);
  assert.equal(evaluate([clue],SAMPLE,{fees:900,budget:999,step:100,complete:true}).conservative,null);
  assert.equal(evaluate([clue],SAMPLE,{bid:905,step:100}).offGrid,true);
});
test("catalog validation rejects missing fields and non-integer values",()=>{
  assert.equal(normalizeCatalog(SAMPLE).length,10);
  assert.throws(()=>normalizeCatalog([{...SAMPLE[0],value:1.2}]));
  assert.throws(()=>evaluate([],SAMPLE,{margin:101}));
});
