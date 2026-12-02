"""Local test transport and Edge assertions. No network model or credentials are used."""
import base64
import hashlib
import json
import os
import sqlite3
from pathlib import Path


def fixture_app():
    from yarnai.http import create_app
    from yarnai.polo_vision_runtime import PoloVisionGateway
    from yarnai.vision_review import VisionGatewaySettings, VERDICT_ACTIONS, DEFAULT_MODEL
    scratch = Path(os.environ["ANTHONY_TEST_DIRECTORY"])
    settings = VisionGatewaySettings(model="anthony-test-adapter", explicitly_enabled=True, credential_configured=True)

    class FixtureTransport:
        def post_json(self, endpoint, request, **kwargs):
            scenario = (scratch / "scenario").read_text()
            if scenario == "offline":
                raise ConnectionError("controlled model refusal")
            context = json.loads(request["input"][1]["content"][0]["text"])
            outcome = "correction_required" if scenario == "warning" else "verified_continue"
            observations = [{"check": check, "finding": "BROKEN_COLUMN@center" if check == "construction_detail" and scenario == "warning" else "OK@whole",
                             "photo_sha256": context["photo_hashes_in_image_order"][0], "reliability": "visible_reliable"}
                            for check in context["allowed_checks"]]
            result = dict(schema_version=1, identity=context["identity"], verdict=outcome,
                          confidence={"level": "high", "uncertainty_reasons": []}, observations=observations,
                          missing_evidence=[], safe_next_action=VERDICT_ACTIONS[outcome],
                          expected_state_references=context["expected_visible_state"]["references"],
                          provider="openai", model=settings.model)
            # The receipt parser checks the fixed wire protocol model. The inner
            # verdict and the public configuration explicitly identify this fixture.
            return {"status":"completed", "model":DEFAULT_MODEL, "output":[{"type":"message","content":[
                {"type":"output_text","text":json.dumps(result)}]}]}

    gateway = PoloVisionGateway(settings, "fixture", scratch / "receipts.sqlite", FixtureTransport(), anthony_limit=5)
    return create_app(vision_gateway=gateway)


def real_files(ui, directory):
    js, wait, fill, button, elt, file_input = (ui[k] for k in ("js","wait","fill","button","elt","file_input"))
    form = "#anthony-personal-rows form"
    button("Включить обязательный")
    wait(elt(form)+"?.innerText.includes('Фотоконтроль включён')")
    count=int(js(elt("#personal-checkpoint + details tr:last-child")+".cells[5].innerText"))
    width=js(elt("#personal-step-back-cast span")+".innerText.match(/Ориентир ([0-9,]+)/)[1].replace(',','.')")
    fill(form,{"count":count,"measured":width,"photoRow":0})
    for shade,expected in [(5,"тёмный"),(250,"выбелил"),(128,"размыт")]:
        reason=js("""(async()=>{const c=document.createElement('canvas');c.width=640;c.height=480;
          const g=c.getContext('2d');g.fillStyle='rgb(%d,%d,%d)';g.fillRect(0,0,640,480);
          return YarnAIAnthonyPhoto.quality(await new Promise(resolve=>c.toBlob(resolve)));})()""" % (shade,shade,shade))
        assert expected in reason
    for index,(name,sha,width_px) in enumerate([
        ("Knit_stockinette_stitch.jpg","0a0a569a434e4ac79aae884421f1079abbc1c99b67e2d973cc9b95809a97c2be",2505),
        ("Knitting_dropped_stitch_1.jpg","e425c39ae8e97d97787943191270d02412bf1dd7b22b89e6f1fdd6f0b29a2d82",3456)
    ],start=1):
        path=(directory/name).resolve()
        assert hashlib.sha256(path.read_bytes()).hexdigest()==sha
        file_input(form+" input[type=file]",path)
        quality=js("YarnAIAnthonyPhoto.quality("+elt(form+" input[type=file]")+".files[0])")
        button("Сохранить точку до замера")
        wait("!"+elt(form+" input[type=file]")+".files.length")
        button("Проверить сохранённые снимки")
        wait(elt(form)+".innerText.includes('История фотопроверок · "+str(index)+"')")
        assert (quality or "Модель недоступна") in js(elt(form)+".innerText")
        assert "Фото · совпадает" not in js(elt(form)+".innerText")
        button("Открыть снимок · "+name)
        wait("Array.from(document.querySelectorAll("+json.dumps(form+" img")+")).some(i=>i.naturalWidth==="+str(width_px)+")")
        print(name,sha,"local_quality=",quality or "no low-level rejection","semantic result=insufficient",flush=True)


def run_edge(ui, reopen):
    scratch, root, js, wait, fill, act, button, elt, file_input = (
        ui[k] for k in ("scratch","root","js","wait","fill","act","button","elt","file_input"))
    form = "#anthony-personal-rows form"
    text = elt(form) + ".innerText"
    def contains(needle):
        wait(text + ".includes(" + json.dumps(needle) + ")")
    def total():
        with sqlite3.connect(scratch / "receipts.sqlite") as db:
            return db.execute("SELECT COUNT(*) FROM reviews").fetchone()[0]
    manifest = scratch / "photo-project.json"
    if reopen:
        before = total()
        ui["project"](json.loads(manifest.read_text()))
        contains("Сервис не завершил проверку")
        contains("Расхождение")
        contains("Проследи дорожку")
        assert js(elt(form+" [name=photoRow]")+".value") != ""
        button("Открыть снимок · ambiguous.png")
        wait("Array.from(document.querySelectorAll("+json.dumps(form+" img")+")).some(i=>i.naturalWidth===820)")
        assert total() == before
    else:
        manifest.write_text(json.dumps({"id":js("new URLSearchParams(location.search).get('project')")}))
        count=int(js(elt("#personal-checkpoint + details tr:last-child td:last-child")+".innerText"))
        fill(form,{"count":count,"measured":50})
        js(elt(form+" input[type=checkbox]")+".checked=true")
        act(form+" button[type=submit]")
        wait(elt("#personal-checkpoint")+".innerText.includes('Высота резинки')")
        button("Включить обязательный")
        contains("Фотоконтроль включён")
    last=elt("#personal-checkpoint + details tr:last-child")
    row=int(js(last+".cells[0].innerText"))
    count=int(js(last+".cells[5].innerText"))
    height=float(js(last+".cells[2].innerText.replace(',','.')"))
    def save_photo(path, measured):
        fill(form,{"count":count,"measured":measured,"photoRow":row})
        file_input(form+" input[type=file]",path)
        button("Сохранить точку до замера")
        wait("!"+elt(form+" input[type=file]")+".files.length && "+elt(form+" [name=measured]")+".value==="+json.dumps(str(measured)))
    def check(scenario,needle):
        (scratch/"scenario").write_text(scenario)
        button("Проверить сохранённые снимки")
        contains(needle)
    if not reopen:
        save_photo(ui["photo"],height+3)
        check("pass","Расхождение.")
        assert total()==0
        fill(form,{"measured":height})
        check("pass","Приблизь камеру")
        assert total()==0
        save_photo(root/"docs/evidence/2026-11-22/polo-vision/shape.png",height)
        check("warning","Проследи дорожку")
        assert total()==1
        js(elt(form+" input[type=checkbox]")+".checked=true")
        act(form+" button[type=submit]")
        contains("Сначала пройди числовую")
        save_photo(root/"docs/evidence/2026-11-22/polo-vision/ambiguous.png",height)
        check("offline","Сервис не завершил проверку")
        assert total()==2
        print("PASS numerical mismatch, local low resolution, warning, cannot skip, replacement, model refusal", flush=True)
    else:
        save_photo(root/"docs/evidence/2026-11-22/polo-vision/correct.png",height)
        check("pass","Фото · совпадает")
        before=total()
        button("Проверить сохранённые снимки")
        contains("Результат сохранён")
        assert total()==before
        scroll=elt("#personal-checkpoint")
        wait(elt(form+" details h5:last-of-type")+"?.getClientRects().length")
        js(elt(form+" details h5:last-of-type")+".scrollIntoView()")
        (scratch/"review.png").write_bytes(base64.b64decode(ui["cmd"]("Page.captureScreenshot",format="png")["data"]))
        js(elt(form+" input[type=checkbox]")+".checked=true")
        act(form+" button[type=submit]")
        wait(scroll+".innerText.includes('Переход')")
        ui["edit"]({"belly":ui["data"]["belly"]+1})
        button("начать пересчитанный")
        wait(scroll+".innerText.includes('Набор')")
        contains("Фотоконтроль включён")
        assert "Фото · совпадает" not in js(elt(ui["sel"])+".innerText")
        js(elt(ui["sel"]+" details")+".open=true")
        button("Восстановить версию")
        wait(scroll+".innerText.includes('Переход')")
        assert total()==before
        print("PASS fresh Edge, source bytes, values, warning/refusal history, successful recheck, no duplicate, archived version",flush=True)
