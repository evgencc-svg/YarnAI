"use strict";

(function exposeInstruction(root) {
  const polo = root.YarnAIGarmentPoloPlan || require("./garment-polo-plan.js");
  const assembly = root.YarnAIGradedAssembly || require("./graded-assembly.js");
  const names = {back:"Спинка",front:"Перед",left:"Левый рукав",right:"Правый рукав"};
  const cm = value => Number(value.toFixed(2)).toLocaleString("ru");
  const sideAt = row => row % 2 ? "RS" : "WS";
  const edgeAt = row => row % 2 ? "right" : "left";
  function check(condition,message) {
    if (!condition) polo.fail("PERSONAL_ROWS_INVALID",message);
  }
  function makePiece(piece,g,size) {
    const sleeve = ["left","right"].includes(piece);
    const rib = sleeve ? g.cuffRib : g.hemRib;
    const events = [], steps = [];
    let live = 0, temporary = 0, saved = 0, start = 0;
    function row(section,number,kind="plain",count=0,edge=null,part=null) {
      const before = live, side = number ? sideAt(number) : null;
      let inc=0,dec=0,closed=0,held=0,returned=0;
      if (kind==="cast_on" || kind==="increase") inc=count;
      if (kind==="transition") { inc=Math.max(0,count); dec=Math.max(0,-count); }
      if (kind==="decrease") dec=count;
      if (kind==="bind_off" || kind==="split") closed=count;
      if (kind==="hold" || kind==="split") held=kind==="split" ? (before-count)/2 : count;
      if (kind==="resume") returned=count;
      if (kind==="bind_off") check(edge===edgeAt(number),"Закрытие назначено у недоступного края.");
      if (kind==="increase") check(side==="RS" && count===2 && before>=3,"Нельзя выполнить парную прибавку в этом ряду.");
      if (kind==="decrease") check(before>=2+2*count && (part ? count===1 && side==="RS" : count===2),"Для убавки недостаточно петель с учётом кромочных либо выбрана неверная сторона.");
      if (kind==="split") {
        check(temporary===0 && side==="RS" && held>0 && Number.isInteger(held),"Нарушено разделение переда.");
        temporary=held;
      }
      if (kind==="resume") {
        check(before===0 && temporary===count && count>0,"Нельзя вернуть петли с этого держателя.");
        temporary=0;
      }
      if (kind==="hold") {
        check(saved===0 && held===live,"Держатель спинки не совпадает с рабочим остатком.");
        saved=held;
      }
      live=before+inc-dec-closed-held+returned;
      check(Number.isSafeInteger(live) && live>=0,"Недостаточно петель для операции.");
      const event={piece,section,row:number,kind,count,edge,part,side,before,active:live,inc,dec,closed,held,returned,temporary,saved};
      const heightRow=sleeve?Math.min(number,g.rib.rows+g.sleeveRows+g.cap.rows):number;
      event.heightCm=heightRow<=g.rib.rows?heightRow*g.rib.height/g.rib.rows:g.rib.height+(heightRow-g.rib.rows)/g.gauge.rowsPerCm;
      if (kind==="hold") event.destination="back_neck";
      events.push(event);
      return event;
    }
    function checkpoint(id,title,target,expected=live) {
      const last=events.length;
      check(last>start,"Пустой участок инструкции.");
      const fields=[];
      if (expected>0) fields.push({id:"count",label:id==="holder"?"Петли на держателе спинки":"Пересчитано петель",expected});
      if (target!=null) fields.push({id:"measured",label:"Фактический размер, см",expected:null});
      steps.push({id:piece+"-"+id,title:names[piece]+" · "+title,guide:"Проверь "+title.toLowerCase()+
        (target==null?".":" по полотну. Ориентир "+cm(target)+" см.")+(expected>0?" Пересчитай "+expected+" п.":""),
        fields,piece,start,end:last,target});
      start=last;
    }
    const ribEnd=g.rib.rows;
    row("cast",0,"cast_on",rib.stitches);
    checkpoint("cast","Набор",rib.actual);
    for(let n=1;n<=ribEnd;n++) row("rib",n,"rib");
    checkpoint("rib","Высота резинки",g.rib.height);
    row("main",ribEnd+1,"transition",rib.change);
    const base=sleeve?g.cuff:g.body[0];
    check(live===base.stitches,"Переход с резинки расходится с числом петель глади.");
    checkpoint("transition","Переход на основные спицы",base.actual);
    function shaped(offset,shape,from,to,section) {
      const changes=new Set(shape.changeRows);
      check(changes.size===Math.abs(shape.pairs) && changes.size===shape.changeRows.length,"Количество формообразующих рядов не совпадает с геометрией.");
      for (let i=from;i<=shape.rows;i++) {
        const number=offset+i;
        if (changes.has(i)) row(section,number,shape.pairs>0?"increase":"decrease",2,"both");
        else row(section,number);
        if(section==="sleeve" && i===shape.changeRows[Math.floor(shape.changeRows.length/2)] && i<shape.rows)
          checkpoint("expansion","Расширение рукава · ширина без кромочных",(live-2)/g.gauge.stitchesPerCm);
      }
      check(live===to,"Остаток петель на уровне ширины расходится с геометрией.");
    }
    if (sleeve) {
      shaped(ribEnd,g.increases,2,g.upper.stitches,"sleeve");
      checkpoint("upper","Ширина перед окатом",g.upper.actual);
      const offset=ribEnd+g.sleeveRows;
      const cap=g.cap, byRow=new Map(cap.events.map(e=>[e.row,e]));
      check(cap.startStitches+2===live && byRow.size===cap.events.length,"Начальная ширина или события оката расходятся.");
      for(let i=1;i<=cap.rows;i++) {
        const op=byRow.get(i);
        if(op) {
          row("cap",offset+i,op.technique,op.count*(op.edge==="both"?2:1),op.edge);
          check(live===op.afterStitches+2,"Остаток ряда оката расходится с геометрией или потеряна кромочная.");
        } else row("cap",offset+i);
        if(i===2) checkpoint("underarm","Закрытия подмышки · длина рукава до оката",g.armLength);
        if(i===2+cap.lower) checkpoint("lower","Нижние убавки оката");
        if(i===2+cap.lower+cap.middle*cap.middleRate) checkpoint("middle","Средняя часть оката");
      }
      check(live===cap.finalBindOff+2,"Верх оката не совпадает с расчётом.");
      row("cap",offset+cap.rows+1,"bind_off",live,"right");
      checkpoint("top","Закрытие верха · высота оката",cap.heightCm);
    } else {
      for(let i=1;i<g.body.length;i++) {
        const station=g.body[i];
        shaped(ribEnd+g.body[i-1].row,station.shaping,i===1?2:1,station.stitches,"body");
        checkpoint("level-"+i,station.name+" · ширина детали",station.actual);
      }
      const offset=ribEnd+g.body.at(-1).row, arm=g.armhole;
      const last=piece==="front"?arm.rows-g.neck.rows:arm.rows;
      for(let i=1;i<=last;i++) {
        const n=offset+i;
        if(i<=2) row("armhole",n,"bind_off",arm.initial,edgeAt(n));
        else if(i%2 && i<=2+2*arm.dec) row("armhole",n,"decrease",2,"both");
        else row("armhole",n);
        if(i===2) checkpoint("underarm","Начало пройм · высота до подмышки",g.length-(arm.rows+6)/g.gauge.rowsPerCm);
      }
      check(live===g.shoulders.stitches,"Ширина после формирования проймы не совпадает.");
      const top=offset+arm.rows;
      if (piece==="back") {
        checkpoint("armhole","Высота проймы до скоса плеча",arm.outerHeightCm);
        for(const [i,count] of g.shoulderGroups.entries()) {
          for(const n of [top+2*i+1,top+2*i+2]) row("shoulder",n,"bind_off",count,edgeAt(n));
        }
        check(live===g.neck.stitches,"После плеч расходится горловина спинки.");
        row("holder",top+6,"hold",live);
        checkpoint("holder","Плечи и держатель спинки",g.neck.actual,saved);
        steps.at(-1).deposit=saved;
      } else {
        const split=offset+last+1;
        row("neck",split,"split",g.neck.center);
        const half=live;
        checkpoint("split","Разделение выреза · глубина от начала проймы",last/g.gauge.rowsPerCm);
        for(const part of ["right","left"]) {
          if(part==="left") row("neck",split+1,"resume",half,null,part);
          for(let n=split+1;n<=top+(part==="right"?1:0);n++) {
            if(n%2 && n-split<=2*g.neck.dec) row("neck",n,"decrease",1,part==="right"?"start":"end",part);
            else row("neck",n,"plain",0,null,part);
          }
          checkpoint("neck-"+part,"Скос горловины "+(part==="right"?"справа":"слева"));
          const shoulder=polo.replayShoulderSection({startStitches:live,groups:g.shoulderGroups.map(count=>({count,rows:1})),
            firstSide:part==="right"?"WS":"RS",returnRows:true});
          for(const r of shoulder.rows) row("shoulder",top+(part==="right"?1:0)+r.row,r.count?"bind_off":"plain",r.count,r.edge,part);
          check(live===0,"На плече остались петли.");
          checkpoint("shoulder-"+part,"Завершение "+(part==="right"?"правого":"левого")+" плеча",g.length);
        }
        row("finish",top+5,"finish");
        steps.at(-1).end=events.length;
      }
    }
    check(!live && !temporary,"Деталь закончилась с рабочими или временно отложенными петлями.");
    return {piece,selectedSize:size,events,steps,upper:{holder:{destination:"back_neck",count:saved}}};
  }

  // Read the completed ledger by physical row and edge, independently of its
  // text and checkpoints. A balanced but misplaced operation is also invalid.
  function auditPiece(g,p) {
    check(Object.hasOwn(names,p.piece) && p.selectedSize==="personal/"+polo.fingerprint(g),"Деталь относится к другой геометрии или авторской инструкции.");
    const sleeve=p.piece==="left" || p.piece==="right";
    const rib=sleeve?g.cuffRib:g.hemRib;
    const bottom=g.rib.rows, chest=g.body.at(-1);
    const top=bottom+chest.row+g.armhole.rows;
    const split=top-g.neck.rows+1;
    let active=0,held=0,backHeld=0,last=0,branch=null;
    const cap=g.cap;
    for(const [i,e] of p.events.entries()) {
      const r=e.row;
      check(e.piece===p.piece && e.before===active && e.side===(r?sideAt(r):null),"Чужая деталь, сторона или неверный входной остаток.");
      let kind="plain",count=0,edge=null;
      const entry=r-bottom;
      const ar=entry-chest.row, cr=entry-g.sleeveRows;
      if(i===0) {
        check(r===0,"Пропущен набор.");
        kind="cast_on";count=rib.stitches;
      } else if(e.kind==="resume") {
        check(p.piece==="front" && branch==="right" && active===0 && held>0 && r===split+1,"Повторный или неверный возврат держателя.");
        branch="left";last=split;kind="resume";count=held;
      } else if(e.kind==="hold" || e.kind==="finish") {
        check(i===p.events.length-1 && r===last && ((p.piece==="back" && r===top+6 && e.kind==="hold" && active===g.neck.stitches) ||
          (p.piece==="front" && branch==="left" && r===top+5 && active===0 && e.kind==="finish")),"Деталь завершена преждевременно.");
        kind=e.kind;count=active;
      } else {
        check(r===last+1,"Ряд пропущен или повторён.");last=r;
        if(r<=bottom) kind="rib";
        else if(entry===1) {kind="transition";count=(sleeve?g.cuff:g.body[0]).stitches-rib.stitches;}
        else if(sleeve && cr>0) {
          const mid=2+cap.lower+cap.middle*cap.middleRate;
          if(cr<=2 || cr>=cap.rows-1) {
            kind="bind_off";edge=edgeAt(r);
            count=cr<=2?g.armhole.initial:cr<=cap.rows?cap.topStep:cap.top+2;
            check(cr<=cap.rows+1,"После закрытия оката появился лишний ряд.");
          } else if(cr<=2+cap.lower || cr>mid || (cr-2-cap.lower)%cap.middleRate===0) {
            kind="decrease";count=2;edge="both";
          }
        } else if(!sleeve && ar>0) {
          if(ar<=2) {kind="bind_off";count=g.armhole.initial;edge=edgeAt(r);}
          else if(ar%2 && ar<=2+2*g.armhole.dec) {kind="decrease";count=2;edge="both";}
          else if(p.piece==="front" && r===split) {kind="split";count=g.neck.center;branch="right";}
          else if(p.piece==="front" && r>split && r%2 && r-split<=2*g.neck.dec) {
            kind="decrease";count=1;edge=branch==="right"?"start":"end";
          } else if(r>top && (p.piece==="back" || (branch==="left")===(r%2===1))) {
            kind="bind_off";count=g.shoulderGroups[Math.floor((r-top-1)/2)];edge=edgeAt(r);
          }
        } else {
          const i=g.body.findIndex(s=>s.row>=entry);
          const shape=sleeve?g.increases:g.body[i]?.shaping;
          const local=sleeve?entry:entry-g.body[i-1].row;
          if(shape.changeRows.includes(local)) {kind=shape.pairs>0?"increase":"decrease";count=2;edge="both";}
        }
      }
      check(kind===e.kind && count===e.count && edge===e.edge,"Тип операции, край, интервал или число петель расходятся с личной геометрией.");
      if(p.piece==="front" && branch && !["split","finish"].includes(kind))
        check(e.part===branch,"Операция относится к другой стороне переда.");
      const inc=kind==="cast_on" || kind==="increase"?count:kind==="transition"?Math.max(count,0):0;
      const dec=kind==="decrease"?count:kind==="transition"?Math.max(-count,0):0;
      const close=kind==="bind_off" || kind==="split"?count:0;
      const deposit=kind==="split"?(active-count)/2:kind==="hold"?active:0;
      const take=kind==="resume"?held:0;
      active+=inc-dec-close-deposit+take;
      if(kind==="hold") backHeld+=deposit;
      else held+=deposit-take;
      check(active>=0 && e.active===active && e.temporary===held && e.saved===backHeld &&
        e.inc===inc && e.dec===dec && e.closed===close && e.held===deposit && e.returned===take,
        "Нарушен баланс рабочих петель, кромочных или держателя.");
    }
    const terminal=p.events.at(-1);
    check(active===0 && held===0 && (sleeve?terminal.kind==="bind_off" && last===bottom+g.sleeveRows+cap.rows+1:
      p.piece==="back"?terminal.kind==="hold" && backHeld===g.neck.stitches:terminal.kind==="finish"),"Потерян держатель или отсутствует окончательное закрытие.");
  }

  function build(g,trim) {
    check(g && !g.errors?.length,"Сначала уточни исходные данные геометрии.");
    if (!g.hemRib || !g.cuffRib || !g.rib.rows) {
      const start=g.hemRib?"Для спинки набери "+g.hemRib.stitches+" п. и вяжи резинкой 1 × 1 до 7,62 см, закончи изнаночным рядом. ":"";
      return {waiting:start+(!g.hemRib?"Перед набором измерь петли в 10 см обработанной резинки. ":"")+
        (!g.rib.rows?"Для точной нумерации измерь ряды в 10 см обработанной резинки.":""),steps:[]};
    }
    const size="personal/"+polo.fingerprint(g);
    const pieces=Object.fromEntries(Object.keys(names).map(id=>[id,makePiece(id,g,size)]));
    const {front,back,left,right}=pieces;
    for(const p of Object.values(pieces)) auditPiece(g,p);
    const held=back.upper.holder.count;
    const center=front.events.find(r=>r.kind==="split").closed;
    // Pick up one per central stitch. Space side pickups at the body stitch pitch
    // along each diagonal. Trim gauge remains unknown until physically measured.
    const slope=Math.round((g.neck.opening-g.neck.actual-center/g.gauge.stitchesPerCm)*g.gauge.stitchesPerCm/2);
    check(slope>0 && slope<=g.neck.rows+5,"Наклон выреза не даёт достаточно краевых рядов для заданного набора. Проверь глубину, ширину и плотность.");
    const neck={size,left:slope,right:slope,center,held,total:2*slope+center+held,
      needle:trim.needle,us:trim.us,cord:trim.cord,height:trim.height};
    const finish=assembly.build(neck,{front,back},[left,right]);
    const neckStep=finish.steps.find(s=>s.id==="neck");
    neckStep.guide+=" До окончательного закрепления проверь на образце плотность отделки и растяжение свободно закрытого края. Обхват головы "+cm(g.head)+" см, расчётный контур до отделки "+cm(g.neck.opening)+" см. Примерь, не растягивая край силой.";
    neckStep.fields.push({id:"trimGauge",label:"Фактическая плотность круговой глади отделки, п. в 10 см",expected:null},
      {id:"relaxed",label:"Окружность закрытого края в покое, см",expected:null},
      {id:"stretch",label:"Окружность свободно растянутого закрытого края, см",expected:null,min:g.head});
    const steps=Object.values(pieces).flatMap(p=>p.steps).concat(finish.steps);
    return {version:1,size,held,initialHeld:0,pieces,neck,steps,
      gauges:{main:g.gauge,rib:{stitchesPerCm:g.hemRib.fabric/g.hemRib.actual,rowsPerCm:g.rib.rows/g.rib.height},source:g.source}};
  }
  function describe(e) {
    const knit=e.side==="RS"?"лицевыми":"изнаночными";
    if(e.kind==="cast_on") return "На прямые спицы для резинки набери "+e.active+" п., включая кромочные.";
    if(e.kind==="rib") return e.side==="RS"?"Одна лицевая, затем повторяй одну изнаночную и одну лицевую до конца.":"Одна изнаночная, затем повторяй одну лицевую и одну изнаночную до конца.";
    if(e.kind==="transition") return "Перейди на прямые спицы для глади. "+polo.transitionText(e.before,e.active);
    if(e.kind==="plain") return "Провяжи все петли "+knit+".";
    if(e.kind==="increase") return "Одна лицевая. Подними протяжку сзади наперёд и провяжи за переднюю стенку (наклон вправо). Вяжи лицевыми до последней петли. Подними протяжку спереди назад и провяжи за заднюю стенку (наклон влево). Одна лицевая.";
    if(e.kind==="decrease") {
      const rs=e.side==="RS";
      const first=rs?"две вместе лицевой с наклоном вправо":"сними по одной две петли как лицевые, верни на левую спицу и провяжи вместе изнаночной за задние стенки (наклон влево с лица)";
      const last=rs?"сними по одной две петли как лицевые и провяжи их вместе за задние стенки с наклоном влево":"две вместе изнаночной (наклон вправо с лица)";
      return (e.edge==="end"?"":"Одна "+(rs?"лицевая":"изнаночная")+", "+first+". ")+
        (e.edge==="start"?"До конца ряда лицевыми.":"Вяжи "+knit+" до последних трёх петель, "+last+", последнюю "+(rs?"лицевой.":"изнаночной."));
    }
    if(e.kind==="bind_off") return e.active===0?"Закрой оставшиеся "+e.closed+" п., закрепи нить.":"В начале ряда закрой "+e.closed+" п. с "+(e.edge==="right"?"правого":"левого")+" края при взгляде с лица. Довяжи ряд "+knit+".";
    if(e.kind==="split") return "Провяжи первые "+e.held+" п. и перенеси их на держатель левой стороны. Отдельной рабочей нитью закрой центральные "+e.closed+" п. и довяжи оставшиеся "+e.active+" п. правой стороны.";
    if(e.kind==="resume") return "Изнанкой к себе верни "+e.returned+" п. с держателя левой стороны. Присоедини нить у выреза для следующего изнаночного ряда.";
    if(e.kind==="hold") return "Перенеси оставшиеся "+e.saved+" живых петель на держатель горловины спинки, подпиши его.";
    return "Оба плеча закончены. Проверь, что держатель переда пуст.";
  }
  const api={build,describe,names,auditPiece};
  root.YarnAIAnthonyInstruction=api;
  if(typeof module!=="undefined") module.exports=api;
})(typeof window!=="undefined"?window:globalThis);
