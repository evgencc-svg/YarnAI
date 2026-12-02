"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const photo=require("../src/yarnai/static/anthony-photo-review");
const gateway=require("../src/yarnai/static/pattern-execution-vision-review");
const fit=require("../src/yarnai/static/anthony-personal-fit");
const rows=require("../src/yarnai/static/anthony-personal-instruction");
const journal=require("../src/yarnai/static/graded-assembly");
const {profiles,gauges,sizes}=require("./fixtures/anthony-fit.cjs");
const geometry=fit.calculate({...profiles[2][1],...gauges[1]},sizes);
const model=rows.build(geometry,{needle:4.5,us:7,cord:16,height:6.35});
const key="project/verified-source/run-1", blob=new Blob(["fixture"],{type:"image/png"});
const meta={photo_id:"picture",sha256:"c".repeat(64),source_mime:blob.type};
function context(stepId) {
  const index=model.steps.findIndex(s=>s.id===stepId);
  return photo.context(model,key,{next:model.steps[index],records:model.steps.slice(0,index)});
}
async function fixture(stepId,check,finding,outcome) {
  const ctx=context(stepId), req=photo.request(ctx,[meta],{},ctx.row);
  req.automaticReview={provider:"openai",model:"anthony-test-adapter"};
  const wire=await gateway.buildServerRequest({visionReview:req},[{metadata:meta,blob}]);
  const observations=ctx.checks.map(k=>({check:k,finding:k===check?finding:"OK@whole",reliability:"visible_reliable",photo_sha256:meta.sha256}));
  const raw={schema_version:1,review_session_id:req.reviewSessionId,identity:wire.identity,
    provider:"openai",model:"anthony-test-adapter",verdict:outcome,ui_message:gateway.UI_MESSAGES[outcome],confidence:{level:"high",uncertainty_reasons:[]},
    observations,expected_state_references:wire.expected_visible_state.references,missing_evidence:[],
    safe_next_action:outcome==="verified_continue"?"continue_current_plan":"correct_visible_deviation_then_recheck"};
  return {ctx,req,raw,wire};
}
const rib="back-rib",stock="back-level-1";
for(const [name,step,check,code,status] of [
  ["правильная резинка",rib,"construction_detail","OK","PASS"],
  ["чередование",rib,"construction_detail","ALTERNATION","WARNING"],
  ["дорожка",rib,"construction_detail","BROKEN_COLUMN","WARNING"],
  ["спущенная петля",rib,"construction_detail","DROPPED","WARNING"],
  ["отверстие",stock,"construction_detail","HOLE","WARNING"],
  ["лицевая гладь",stock,"construction_detail","OK","PASS"],
  ["сторона глади",stock,"construction_detail","WRONG_SIDE","WARNING"],
  ["прибавки рукава","left-expansion","edge","SHAPING","WARNING"],
  ["убавки оката","right-lower","edge","SHAPING","WARNING"],
  ["непригодный кадр",rib,"overall_step_state","BLUR","INSUFFICIENT EVIDENCE"],
  ["чужая деталь",rib,"overall_step_state","WRONG_PIECE","INSUFFICIENT EVIDENCE"],
  ["нет шкалы",rib,"visible_length","NO_SCALE","INSUFFICIENT EVIDENCE"],
  ["противоречие с замером",rib,"visible_length","MEASURE_CONFLICT","WARNING"]
]) test("имитация · "+name,async()=>{
  const {ctx,req,raw}=await fixture(step,check,code+"@left",status==="PASS"?"verified_continue":"correction_required");
  assert.equal(photo.validateResult(req,raw,ctx.checks).status,status);
});
for(const [name,alter] of [
  ["устаревшая версия",r=>r.identity.plan_revision++],
  ["другой снимок",r=>r.observations[0].photo_sha256="d".repeat(64)],
  ["нет наблюдений",r=>r.observations=[]],
  ["неуверенный ответ",r=>r.confidence.level="medium"],
  ["противоречивый успех",r=>r.observations[0].finding="DARK@left"],
  ["распустить изделие",r=>r.observations[0].finding="Распусти полотно"],
  ["изменить план",r=>r.safe_next_action="change_plan"],
  ["неверная структура",r=>r.observations={}],
  ["нет ссылки на этап",r=>r.expected_state_references=[]]
]) test("отказ · "+name,async()=>{
  const {ctx,req,raw}=await fixture(rib,"edge","OK@whole","verified_continue");
  alter(raw);
  assert.throws(()=>photo.validateResult(req,raw,ctx.checks));
});
for(const [stepId,label] of [[rib,"высота"],[stock,"ширина"]]) test("независимая сверка · "+label,()=>{
  const ctx=context(stepId), values={count:ctx.fields.find(f=>f.id==="count").expected,measured:ctx.target};
  assert.equal(photo.numbers(ctx,values,ctx.row).status,"PASS");
  const attempt={step:ctx.step,binding:photo.binding(ctx,values,ctx.row,[meta]),visual:{status:"PASS"}};
  assert.ok(photo.canAdvance(attempt,ctx,values,ctx.row,[meta]));
  for(const [v,r] of [[{...values,measured:values.measured+1},ctx.row],[{...values,count:values.count-1},ctx.row],[values,ctx.row+1]]) {
    assert.equal(photo.numbers(ctx,v,r).status,"FAIL");
    assert.ok(!photo.canAdvance(attempt,ctx,v,r,[meta]));
  }
  assert.ok(!photo.canAdvance(attempt,{...ctx,version:key+"new"},values,ctx.row,[meta]));
  assert.ok(!photo.canAdvance(attempt,ctx,values,ctx.row,[]));
});
test("нет файла, неподходящий тип, превышение лимита",()=>{
  for(const files of [[],[{type:"image/gif",size:20}],[{type:"image/jpeg",size:5_500_001}]]) assert.throws(()=>photo.checkFiles(files));
});
test("переименованный GIF не проходит как JPEG",async()=>{
  assert.match(await photo.quality(new Blob(["GIF89a"],{type:"image/jpeg"})),/формату/);
});
test("при чужой детали даже заявленный дефект не даёт рекомендации исправлять полотно",async()=>{
  const {ctx,req,raw}=await fixture(rib,"overall_step_state","WRONG_PIECE@whole","correction_required");
  raw.observations.find(o=>o.check==="construction_detail").finding="DROPPED@left";
  const result=photo.validateResult(req,raw,ctx.checks);
  assert.equal(result.status,"INSUFFICIENT EVIDENCE");
  assert.deepEqual(result.issues,[]);
  assert.deepEqual(result.seen,[]);
});
test("обязательный контроль нельзя пропустить обычной отметкой журнала",()=>{
  const s=model.steps[0];
  const record={id:s.id,operation:require("../src/yarnai/static/garment-polo-plan").fingerprint(s),confirmed:true,
    photos:[],values:{count:s.fields[0].expected,measured:s.target}};
  assert.throws(()=>journal.inspect(model,key,journal.journal({key,records:[record],photoControl:{from:0,attempts:[]}})),/успешная проверка/);
});
test("исходный файл сверяется по байтам, детали, версии и проекту",async()=>{
  const digest=require("node:crypto").createHash("sha256").update("fixture").digest("hex");
  const metadata={...meta,project_id:"project",purpose:"this-checkpoint",sha256:digest};
  for(const record of [null,{blob:null,metadata},{blob,metadata:{...metadata,project_id:"other"}},
    {blob,metadata:{...metadata,purpose:"previous-version"}},{blob:new Blob(["changed"]),metadata}]) {
    await assert.rejects(photo.readBoundPhotos({getPhoto:async()=>record},"project","this-checkpoint",[metadata]));
  }
  const good={blob,metadata};
  assert.deepEqual(await photo.readBoundPhotos({getPhoto:async()=>good},"project","this-checkpoint",[metadata]),[good]);
});

test("550 привязанных результатов в десяти полных журналах с тестовым адаптером",async()=>{
  const {fingerprint}=require("../src/yarnai/static/garment-polo-plan");
  let total=0;
  for(const [,profile] of profiles) for(const gauge of gauges) {
    const g=fit.calculate({...profile,...gauge},sizes);
    const m=rows.build(g,{needle:4.5,us:7,cord:16,height:6.35});
    const key="project/"+m.size, records=[],attempts=[],photos=[];
    for(const step of m.steps) {
      const ctx=photo.context(m,key,{next:step,records});
      const values=Object.fromEntries(step.fields.map(f=>[f.id,f.expected??(f.id==="measured"?step.target:f.min??10)]));
      const evidence=new Blob([key+"/"+step.id],{type:"image/png"});
      const sha256=require("node:crypto").createHash("sha256").update(Buffer.from(await evidence.arrayBuffer())).digest("hex");
      const metadata={...meta,sha256,photo_id:"fixture-"+records.length,purpose:journal.purpose(key,step.id)};
      const req=photo.request(ctx,[metadata],values,ctx.row);
      req.automaticReview={provider:"openai",model:"anthony-test-adapter"};
      const wire=await gateway.buildServerRequest({visionReview:req},[{metadata,blob:evidence}]);
      assert.ok(wire.expected_visible_state.instruction.length<=4000);
      const raw={schema_version:1,review_session_id:req.reviewSessionId,identity:wire.identity,
        ...req.automaticReview,verdict:"verified_continue",ui_message:gateway.UI_MESSAGES.verified_continue,
        safe_next_action:"continue_current_plan",confidence:{level:"high",uncertainty_reasons:[]},missing_evidence:[],
        expected_state_references:wire.expected_visible_state.references,
        observations:ctx.checks.map(check=>({check,finding:"OK@whole",reliability:"visible_reliable",photo_sha256:sha256}))};
      const numeric=photo.numbers(ctx,values,ctx.row), visual=photo.validateResult(req,raw,ctx.checks);
      assert.equal(numeric.status,"PASS",step.id);
      attempts.push({step:step.id,binding:photo.binding(ctx,values,ctx.row,[metadata]),numeric,visual});
      records.push({id:step.id,operation:fingerprint(step),confirmed:true,values,photos:[metadata.photo_id],photoRow:ctx.row});
      photos.push(metadata);
      total++;
    }
    const restored=journal.inspect(m,key,journal.journal({key,records,photoControl:{from:0,attempts}}),photos);
    assert.equal(restored.next,null);
    assert.equal(restored.held,0);
    assert.equal(restored.active,0);
  }
  assert.equal(total,550);
});
