"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const {profiles,gauges,sizes}=require("./fixtures/anthony-fit.cjs");
const fit=require("../src/yarnai/static/anthony-personal-fit");
const instruction=require("../src/yarnai/static/anthony-personal-instruction");
const assembly=require("../src/yarnai/static/graded-assembly");
const {fingerprint}=require("../src/yarnai/static/garment-polo-plan");
const trim={needle:4.5,us:7,cord:16,height:6.35};
const input={...profiles[2][1],...gauges[1]};
const geo=fit.calculate(input,sizes);
const original=instruction.build(geo,trim);
function records(m) {
  return m.steps.map(s=>({id:s.id,operation:fingerprint(s),confirmed:true,photos:[],
    values:Object.fromEntries(s.fields.map(f=>[f.id,f.expected??f.min??12.25]))}));
}
function inspect(m,rs,key="fixture") {
  return assembly.inspect(m,key,assembly.journal({key,records:rs}));
}
function total(rows,key) {return rows.reduce((sum,r)=>sum+r[key],0);}
function close(a,b) {assert.ok(Math.abs(a-b)<1e-8,a+" != "+b);}

for(const [name,p] of profiles) for(const b of gauges) test(name+" "+b.basis+" · полный путь",()=>{
  const g=fit.calculate({...p,...b},sizes),m=instruction.build(g,trim);
  const s=(b.sampleSt??b.labelSt)/10, rate=(b.sampleRows??b.labelRows)/10;
  for(const [id,piece] of Object.entries(m.pieces)) {
    const sleeve=["left","right"].includes(id);
    const rows=piece.events;
    assert.equal(rows[0].active,(sleeve?g.cuffRib:g.hemRib).stitches);
    assert.equal(rows.filter(r=>r.kind==="rib").length,g.rib.rows);
    let live=0,holder=0;
    for(const r of rows) {
      assert.equal(live,r.before);
      assert.equal(r.piece,id);
      if(r.kind==="bind_off") assert.equal(r.edge,r.row%2?"right":"left");
      assert.ok(instruction.describe(r).length>10);
      live+=r.inc-r.dec-r.closed-r.held+r.returned;
      holder+=r.held-r.returned;
      assert.equal(live,r.active);assert.equal(holder,r.temporary+r.saved);
      assert.ok(live>=0 && holder>=0);
    }
    assert.equal(live,0);
    assert.equal(holder,id==="back"?g.neck.stitches:0);
    const ordinary=rows.filter(r=>!["cast_on","resume","hold","finish"].includes(r.kind));
    const stripes=sleeve?[{from:0,to:g.sleeveRows,first:g.cuff.stitches,last:g.upper.stitches}]
      :g.body.slice(1).map((level,i)=>({from:g.body[i].row,to:level.row,first:g.body[i].stitches,last:level.stitches}));
    for(const stripe of stripes) {
      const changes=(stripe.last-stripe.first)/2;
      const reserve=stripe.from===0?2:0;
      const slots=(stripe.to-stripe.from-reserve)/2;
      const expected=[];
      for(let k=1;k<=Math.abs(changes);k++) expected.push(g.rib.rows+stripe.from+reserve+2*Math.ceil(k*slots/Math.abs(changes))-1);
      const actual=ordinary.filter(r=>r.row>g.rib.rows+stripe.from && r.row<=g.rib.rows+stripe.to && ["increase","decrease"].includes(r.kind));
      assert.deepEqual(actual.map(r=>r.row),expected);
      assert.equal(ordinary.find(r=>r.row===g.rib.rows+stripe.to).active,stripe.last);
    }
    const maxRow=Math.max(...ordinary.map(r=>r.row));
    if(sleeve) {
      assert.equal(maxRow,g.rib.rows+g.sleeveRows+g.cap.rows+1);
      close(g.armLength,g.rib.rows*10/b.ribRows+g.sleeveRows/rate);
      assert.equal(rows.at(-1).closed,g.cap.top+2);
      assert.equal(total(rows.filter(r=>r.section==="cap"),"dec"),2*(g.cap.lower+g.cap.middle+g.cap.upper));
    } else {
      assert.equal(maxRow,g.rib.rows+g.body.at(-1).row+g.armhole.rows+6);
      close(g.length,g.rib.rows*10/b.ribRows+(maxRow-g.rib.rows)/rate);
      const shoulder=rows.filter(r=>r.section==="shoulder" && r.closed);
      assert.deepEqual(shoulder.filter(r=>r.side==="RS").map(r=>r.closed),g.shoulderGroups);
      assert.deepEqual(shoulder.filter(r=>r.side==="WS").map(r=>r.closed),g.shoulderGroups);
      assert.equal(total(rows.filter(r=>r.section==="armhole"),"closed"),2*g.armhole.initial);
      if(id==="front") {
        const split=rows.find(r=>r.kind==="split");
        assert.equal(split.row,maxRow-g.neck.rows-5);
        assert.equal(split.held,split.active);
        assert.equal(split.held,rows.find(r=>r.kind==="resume").returned);
        assert.equal(total(rows.filter(r=>r.section==="neck"),"dec"),2*g.neck.dec);
      }
    }
    assert.equal(piece.steps[0].start,0);
    assert.equal(piece.steps.at(-1).end,rows.length);
    for(let i=1;i<piece.steps.length;i++) assert.equal(piece.steps[i].start,piece.steps[i-1].end);
  }
  const sides=m.pieces;
  const under=(piece)=>piece.events.filter(r=>["cast","rib","main","body","armhole"].includes(r.section))
    .slice(0,g.rib.rows+g.body.at(-1).row+3).map(r=>[r.row,r.before,r.active]);
  assert.deepEqual(under(sides.front),under(sides.back));
  assert.deepEqual(sides.left.events.map(r=>[r.row,r.active,r.kind]),sides.right.events.map(r=>[r.row,r.active,r.kind]));
  const n=m.neck;
  const sidePick=Math.round(Math.hypot(g.neck.dec,g.neck.depth*s));
  assert.deepEqual([n.left,n.center,n.right,n.held],[sidePick,g.neck.center,sidePick,g.neck.stitches]);
  assert.equal(n.total,n.held+2*sidePick+n.center);
  const rs=records(m);
  const state=inspect(m,rs);
  assert.equal(state.next,null);assert.equal(state.held,0);assert.equal(state.active,0);
  assert.equal(state.used.length,16);assert.equal(new Set(state.used).size,16);
  for(let i=0;i<m.steps.length;i++) assert.equal(inspect(m,rs.slice(0,i)).next.id,m.steps[i].id);
});

const mutations=[
  ["пропуск прибавки","left","increase",(r,rows,i)=>rows.splice(i,1)],
  ["лишняя прибавка","left","plain",r=>{r.kind="increase";r.count=2;}],
  ["пропуск убавки","back","decrease",r=>{r.kind="plain";r.count=0;}],
  ["неверная сторона","right","decrease",r=>{r.side=r.side==="RS"?"WS":"RS";}],
  ["недоступный край","right","bind_off",r=>{r.edge=r.edge==="right"?"left":"right";}],
  ["потеря кромочной","right","bind_off",r=>{r.active--;}],
  ["неверный интервал","left","increase",r=>{r.row+=2;}],
  ["переход между плотностями","back","transition",r=>{r.count++;}],
  ["потеря держателя","back","hold",r=>{r.saved=0;}],
  ["двойной возврат","front","resume",(r,rows,i)=>rows.splice(i,0,{...r})],
  ["число петель центра","front","split",r=>{r.count+=2;}],
  ["расхождение плеч","back","bind_off",(r,rows)=>{rows.find(e=>e.section==="shoulder").count++;}],
  ["невозможный окат","left","bind_off",(r,rows)=>{rows.at(-1).count++;}],
  ["преждевременное завершение","front","finish",(r,rows)=>rows.pop()],
  ["чужие операции","front","split",r=>{r.piece="author";}],
];
for(const [label,id,kind,mutate] of mutations) test(label,()=>{
  const p=structuredClone(original.pieces[id]),index=p.events.findIndex(r=>r.kind===kind);
  mutate(p.events[index],p.events,index);
  assert.throws(()=>instruction.auditPiece(geo,p),e=>!!e.userMessage);
});
test("повторный шов, пропуск замеров, преждевременный финал, неподходящее закрытие",()=>{
  const m=structuredClone(original);
  m.steps.find(s=>s.id==="shoulder-right").edges=m.steps.find(s=>s.id==="shoulder-left").edges;
  assert.throws(()=>inspect(m,records(m)),/край уже соединён/);
  const rs=records(original);
  assert.throws(()=>inspect(original,[rs.at(-1)]),/последовательность/);
  rs.find(s=>s.id==="neck").values.stretch=geo.head-1;
  assert.throws(()=>inspect(original,rs),/головы/);
  delete rs[0].values.measured;
  assert.throws(()=>inspect(original,rs),/контрольная точка/);
});
test("обе оси резинки и ожидание недостающей плотности",()=>{
  for (const [changes,reason] of [[{ribRows:"",ribSt:""},/Перед набором/],[{ribRows:""},/набери .*ряды/],[{ribSt:""},/Перед набором/]]) {
    const m=instruction.build(fit.calculate({...input,...changes},sizes),trim);
    assert.match(m.waiting,reason);assert.equal(m.steps.length,0);
  }
  const other=instruction.build(fit.calculate({...profiles[0][1],...gauges[1],waist:90,waistHeight:32},sizes),trim);
  assert.ok(other.steps.length>original.steps.length);
});
test("журнал чужой версии и авторский журнал отклоняются; снимок привязан к точке",()=>{
  const rs=records(original).slice(0,1);
  for(const key of ["author/40","personal/older"]) assert.throws(()=>assembly.inspect(original,"current",assembly.journal({key,records:rs})),/Журнал/);
  rs[0].photos=["missing"];
  assert.throws(()=>inspect(original,rs),/снимок/);
});
test("снимок черновика остаётся у своего шага и версии",()=>{
  const key="personal-fixture",step=original.steps[0],photo={photo_id:"draft",purpose:assembly.purpose(key,step.id)};
  const journal=assembly.journal({key,records:[],waiting:step.id,draft:{measured:3.5},draftPhotos:["draft"]});
  assert.equal(assembly.inspect(original,key,journal,[photo]).next.id,step.id);
  assert.throws(()=>assembly.inspect(original,key,journal,[{...photo,deleted_at:"today"}]),/Снимок/);
  assert.throws(()=>assembly.inspect(original,key,journal,[{...photo,purpose:"another run"}]),/Снимок/);
});
