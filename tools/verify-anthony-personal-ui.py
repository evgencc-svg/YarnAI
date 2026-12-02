"""Windows Edge acceptance. Run create then reopen with the same new isolated directory and port."""
import argparse
import base64
import hashlib
import json
import os
import socket
import subprocess
import struct
import sys
import time
import urllib.request
import zlib
from pathlib import Path
from websockets.sync.client import connect

parser=argparse.ArgumentParser()
parser.add_argument("phase",choices=["create","reopen","execute","finished","photo","photo-reopen","source-photos"])
parser.add_argument("pdf",type=Path)
parser.add_argument("scratch",type=Path)
parser.add_argument("--windowed",action="store_true")
parser.add_argument("--port",type=int,default=18748)
parser.add_argument("--reference-dir",type=Path)
args=parser.parse_args()
root=Path(__file__).resolve().parents[1]
pdf=args.pdf.resolve()
assert hashlib.sha256(pdf.read_bytes()).hexdigest()=="7b17fa107ee3b5bfac5fe8cc2a0cf95d1d8e2fce4e616eaa7cffd404ff61de3c"
scratch=args.scratch.resolve()
scratch.mkdir(parents=True,exist_ok=True)
profile=scratch/"edge"
windowed=args.windowed
port=args.port
origin=f"http://127.0.0.1:{port}"
env={**os.environ,"PYTHONPATH":os.pathsep.join([str(root/"src"),str(root/"tools"),os.environ.get("PYTHONPATH","")]),
     "YARNAI_VISION_ENABLED":"false"}
photo_trial=args.phase.startswith("photo")
if photo_trial:
    env["ANTHONY_TEST_DIRECTORY"]=str(scratch)
fixtures=json.loads(subprocess.check_output(["node","-e","console.log(JSON.stringify(require('./tests-js/fixtures/anthony-fit.cjs')))"],cwd=root,encoding="utf8"))
# Isolated, artificial attachment. A single image pixel carries no fabric evidence.
photo=scratch/"TEST-pixel.png"
def chunk(tag,data):
    return struct.pack(">I",len(data))+tag+data+struct.pack(">I",zlib.crc32(tag+data))
photo.write_bytes(b"\x89PNG\r\n\x1a\n"+chunk(b"IHDR",struct.pack(">2I5B",1,1,8,2,0,0,0))+
                  chunk(b"IDAT",zlib.compress(bytes([0,10,30,90])))+chunk(b"IEND",b""))
def waitfor(fn,desc):
    end=time.monotonic()+35
    while time.monotonic()<end:
        try:
            v=fn()
            if v:return v
        except (OSError,ValueError,KeyError):pass
        time.sleep(.12)
    raise RuntimeError(desc)
def get(u):return urllib.request.urlopen(u,timeout=2).read()
with socket.socket() as probe:probe.bind(("127.0.0.1",port))
log=(scratch/"server.log").open("w")
application=["anthony_photo_trial:fixture_app","--factory"] if photo_trial else ["yarnai.http:app"]
sv=subprocess.Popen([sys.executable,"-m","uvicorn",*application,"--host","127.0.0.1","--port",str(port)],env=env,stdout=log,stderr=log)
browser=None
try:
    waitfor(lambda:get(origin+"/"),"server startup")
    profile.mkdir(exist_ok=True)
    browser=subprocess.Popen([r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",*([] if windowed else ["--headless=new"]),"--disable-gpu","--disable-background-networking","--disable-sync","--no-first-run","--no-default-browser-check","--remote-debugging-port=0","--remote-debugging-address=127.0.0.1","--user-data-dir="+str(profile),"about:blank"],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
    def target():
        debug=(profile/"DevToolsActivePort").read_text().splitlines()[0]
        return next((t for t in json.loads(get("http://127.0.0.1:"+debug+"/json/list")) if t["type"]=="page"),None)
    ws=connect(waitfor(target,"browser startup")["webSocketDebuggerUrl"],proxy=None,max_size=25_000_000)
    seq=0
    def cmd(method,**params):
        global seq
        seq+=1
        ws.send(json.dumps(dict(id=seq,method=method,params=params)))
        while True:
            r=json.loads(ws.recv(timeout=30))
            if r.get("id")==seq:
                if "error" in r:raise ValueError(r["error"])
                return r["result"]
    def js(expr):
        r=cmd("Runtime.evaluate",expression=expr,returnByValue=True,awaitPromise=True)
        if "exceptionDetails" in r:raise ValueError(r["result"].get("description"))
        return r["result"].get("value")
    def wait(expr):return waitfor(lambda:js(expr),expr)
    def act(sel):
        e="document.querySelector("+json.dumps(sel)+")"
        wait(f"{e}?.getClientRects().length && !{e}.disabled")
        js(e+".click()")
    def nav(url):
        cmd("Page.navigate",url=url)

    sel="#anthony-personal-rows"
    def elt(selector):
        return "document.querySelector("+json.dumps(selector)+")"
    def file_input(selector,path):
        node=cmd("DOM.querySelector",nodeId=cmd("DOM.getDocument")["root"]["nodeId"],selector=selector)
        cmd("DOM.setFileInputFiles",nodeId=node["nodeId"],files=[str(path)])
    def fill(selector,values):
        js("Object.entries("+json.dumps(values)+").forEach(([k,v])=>"+elt(selector)+".querySelector('[name='+k+']').value=v)")
    def edit(values):
        fill("#anthony-mode",values)
        js(elt("#anthony-mode [name=chest]")+".dispatchEvent(new Event('input',{bubbles:true}))")
    def button(label):
        buttons="Array.from("+elt(sel)+".querySelectorAll('button'))"
        target=buttons+".find(b=>b.textContent.includes("+json.dumps(label)+"))"
        wait(target+"?.getClientRects().length")
        js(target+".click()")
    def digest(value):
        return hashlib.sha256(json.dumps(value,sort_keys=True,ensure_ascii=False).encode()).hexdigest()
    def inspect():
        for target in ["back-cast","front-cast","left-cast","right-cast","pickup"]:
            act(sel+" a[href=\'#personal-step-"+("back" if target=="pickup" else target)+"\']")
        js("document.querySelectorAll('#anthony-personal-rows li details').forEach(e=>e.open=true)")
        wait("Array.from(document.querySelectorAll('#anthony-personal-rows li details')).every(e=>e.querySelector('table'))")
        return digest(js("Array.from(document.querySelectorAll('#anthony-personal-rows li'),e=>e.innerText)"))
    def current():
        return js(elt("#personal-checkpoint")+".innerText")
    def project(expected):
        nav(origin+"/saved-projects")
        act('[data-project-id="'+expected["id"]+'"] .saved-project-continue')
    for i,(name,figure) in enumerate(fixtures["profiles"]):
        for j,gauge in enumerate(fixtures["gauges"]):
            label=f"{i+1}-{j+1}"
            manifest=scratch/(label+".json")
            data={**figure,**gauge}
            if (photo_trial or args.phase=="source-photos") and (i or j):continue
            if args.phase=="photo-reopen":
                from anthony_photo_trial import run_edge
                run_edge(globals(),True)
            elif args.phase in {"create","photo","source-photos"}:
                nav(origin+"/")
                wait("location.pathname==='/' && document.readyState==='complete'")
                act("[data-create-destination*='intent=pattern_source']")
                wait(elt("#new-project-title")+"?.getClientRects().length")
                js(elt("#new-project-title")+".value="+json.dumps("Искусственная фигура · 5B · "+name+" "+label))
                act("#new-project-submit")
                wait(elt("#pattern-import-workflow")+"?.getClientRects().length && document.readyState==='complete'")
                file_input("#pattern-import-input",pdf)
                wait("!"+elt("#pattern-import-continue")+".disabled")
                js(elt("#material-intake-description")+".value="+json.dumps("Выбранный размер: "+("52" if j else "40")+" in"))
                act("#pattern-import-continue")
                wait(elt("#anthony-mode select[name=mode]")+"?.getClientRects().length")
                assert js("document.querySelectorAll('#graded-assembly li').length")==18
                js("var mode="+elt("#anthony-mode select[name=mode]")+"; mode.value='personal'; mode.dispatchEvent(new Event('change',{bubbles:true}));")
                edit(data)
                wait(elt("#personal-checkpoint")+"?.innerText.includes('Набор')")
                if args.phase=="source-photos":
                    from anthony_photo_trial import real_files
                    real_files(globals(),args.reference_dir)
                    continue
                if photo_trial:
                    from anthony_photo_trial import run_edge
                    run_edge(globals(),False)
                    continue
                assert not js(elt(sel+" form")+".checkValidity()")
                file_input(sel+" input[type=file]",photo)
                count=int(js(elt("#personal-checkpoint + details tr:last-child td:last-child")+".innerText"))
                fill(sel+" form",{"count":count,"measured":51.25})
                js(elt(sel+" input[type=checkbox]")+".checked=true")
                act(sel+" button[type=submit]")
                wait(elt("#personal-checkpoint")+"?.innerText.includes('Высота резинки')")
                fill(sel+" form",{"measured":3.75})
                act(sel+" form button:last-of-type")
                wait(elt(sel)+".innerText.includes('Ожидается замер')")
                if i==2 and j==1:
                    for k in ["belly","sampleRows","bodyEase","length","neckWidth"]:
                        edit({k:23 if k=="neckWidth" else data[k]+1})
                        assert "прежней версии" in js(elt(sel)+".innerText")
                        button("Вернуть прежние данные")
                        wait(elt("#personal-checkpoint")+"?.innerText.includes('Высота резинки')")
                    edit({"belly":data["belly"]+1})
                    button("начать пересчитанный")
                    wait(elt("#personal-checkpoint")+"?.innerText.includes('Набор')")
                    js(elt(sel+" details")+".open=true")
                    button("Восстановить версию")
                    wait(elt("#personal-checkpoint")+"?.innerText.includes('Высота резинки')")
                expected={"id":js("new URLSearchParams(location.search).get('project')"),"details":inspect(),
                          "geometry":digest(js(elt("#anthony-fit-result")+".innerText")),"step":current()}
                manifest.write_text(json.dumps(expected),encoding="utf8")
            elif args.phase=="reopen":
                expected=json.loads(manifest.read_text())
                project(expected)
                wait(elt("#personal-checkpoint")+"?.innerText.includes('Высота резинки')")
                assert js(elt(sel+" form [name=measured]")+".value")=="3.75"
                assert current()==expected["step"] and inspect()==expected["details"]
                assert digest(js(elt("#anthony-fit-result")+".innerText"))==expected["geometry"]
                for k,v in data.items():
                    assert js(elt("#anthony-mode [name="+k+"]")+".value")==str(v)
                act(sel+" li button")
                wait(elt(sel+" li img")+"?.naturalWidth===1")
                if i==2 and j==1:
                    js(elt("#personal-checkpoint")+".scrollIntoView()")
                    (scratch/"reopened.png").write_bytes(base64.b64decode(cmd("Page.captureScreenshot",format="png")["data"]))
            else:
                project(json.loads(manifest.read_text()))
                wait("!!"+elt(sel)+"?.querySelector('ol li')")
                if args.phase=="execute":
                    steps=js("""(()=>{const values=Object.fromEntries(Array.from(document.querySelectorAll('#anthony-mode [name]'),e=>[e.name,e.value]));
                        const g=YarnAIAnthonyPersonalFit.calculate(values,"""+json.dumps(fixtures["sizes"])+""");
                        return YarnAIAnthonyInstruction.build(g,{needle:4.5,us:7,cord:16,height:6.35}).steps;})()""")
                    first=js("Number("+elt(sel)+".innerText.match(/отмечено (\\d+) из/)[1])")
                    assert 1<=first<=len(steps)
                    for index,step in enumerate(steps[first:],start=first):
                        assert current().endswith(step["title"])
                        values={f["id"]:f["expected"] if f["expected"] is not None else f.get("min",21.5) for f in step["fields"]}
                        fill(sel+" form",values)
                        js(elt(sel+" input[type=checkbox]")+".checked=true")
                        if step["id"]=="neck":
                            fill(sel+" form",{"stretch":32})
                            act(sel+" button[type=submit]")
                            wait(elt(sel+" form [role=status]")+".innerText.includes('головы')")
                            fill(sel+" form",values)
                        assert js(elt(sel+" form")+".checkValidity()"),(label,step["id"],js("Array.from("+elt(sel+" form")+".elements,e=>[e.name,e.value,e.validationMessage])"))
                        act(sel+" button[type=submit]")
                        if index+1<len(steps):
                            wait(elt("#personal-checkpoint")+"?.textContent.endsWith("+json.dumps(steps[index+1]["title"])+")")
                        else:
                            wait("!"+elt(sel+" form")+" && "+elt(sel)+".textContent.includes('Выполнение отмечено пользователем')")
                        if index%10==0: print(label,index+1,"из",len(steps),flush=True)
                wait(elt(sel)+".innerText.includes('Выполнение отмечено пользователем')")
                assert "на держателе 0 п., на спицах отделки 0 п." in js(elt(sel)+".innerText")
                assert js("!"+elt(sel+" form"))
            print(args.phase,label,"PASS",flush=True)
except Exception:
    if "js" in globals():
        print("Stopped",js("location.href"),js("Array.from(document.querySelectorAll('#anthony-mode [role=status]'),s=>s.textContent)"),
              js("document.querySelector('#anthony-personal-rows')?.innerText.slice(-1400)"))
    raise
finally:
    if browser:
        try:cmd("Browser.close")
        except Exception:pass
        try:browser.wait(timeout=6)
        except subprocess.TimeoutExpired:browser.terminate()
    sv.terminate()
    sv.wait()
    log.close()
