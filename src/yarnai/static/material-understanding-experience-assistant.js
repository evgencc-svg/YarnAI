"use strict";

(function initializeMaterialUnderstandingPage(globalObject) {
  const system = globalObject.YarnAIProjectSystem;
  const experience = globalObject.YarnAIMaterialUnderstandingExperience;
  const extractionApi = globalObject.YarnAIPatternContentExtraction;
  const semanticApi = globalObject.YarnAIPatternSemanticAnalysis;
  const reviewApi = globalObject.YarnAIPatternAnalysisReview;
  const readinessApi = globalObject.YarnAIProjectReadiness;
  const get = (selector) => document.querySelector(selector);
  const ui = {
    live: get("#understanding-live"), missingProject: get("#understanding-missing-project"),
    error: get("#understanding-error"), errorTitle: get("#understanding-error-title"),
    errorMessage: get("#understanding-error-message"), errorMaterials: get("#understanding-error-materials"), retry: get("#understanding-retry"),
    workflow: get("#understanding-workflow"), projectTitle: get("#understanding-project-title"),
    title: get("#understanding-title"), lead: get("#understanding-lead"),
    loading: get("#understanding-loading"), loadingCopy: get("#understanding-loading-copy"), content: get("#understanding-content"),
    materialsTop: get("#understanding-materials-top"), materialsBottom: get("#understanding-materials-bottom"),
    summaryTitle: get("#understanding-summary-title"), summaryDescription: get("#understanding-summary-description"), summaryTrust: get("#understanding-summary-trust"),
    confirmed: get("#understanding-confirmed"), confirmedEmpty: get("#understanding-confirmed-empty"),
    assumed: get("#understanding-assumed"), assumedEmpty: get("#understanding-assumed-empty"),
    missing: get("#understanding-missing"), missingEmpty: get("#understanding-missing-empty"),
    conflictsCard: get("#understanding-conflicts-card"), conflicts: get("#understanding-conflicts"),
    questionCard: get("#understanding-question-card"), questionForm: get("#understanding-question-form"), questionText: get("#understanding-question-text"), questionControl: get("#understanding-question-control"), questionSave: get("#understanding-question-save"), questionError: get("#understanding-question-error"),
    sources: get("#understanding-sources"), sourcesEmpty: get("#understanding-sources-empty"),
    correctionOpen: get("#understanding-correction-open"), correctionForm: get("#understanding-correction-form"), correctionField: get("#understanding-correction-field"), correctionValue: get("#understanding-correction-value"), correctionSave: get("#understanding-correction-save"), correctionCancel: get("#understanding-correction-cancel"), correctionError: get("#understanding-correction-error"),
    continueButton: get("#understanding-continue"), continueCopy: get("#understanding-continue-copy"), operationError: get("#understanding-operation-error"),
  };
  let repository = null;
  let projectId = "";
  let context = null;
  let viewModel = experience?.buildViewModel();
  let busy = false;
  let correctionReturnFocus = null;

  initialize().catch((error) => renderStorageError(error));

  async function initialize() {
    projectId = new URLSearchParams(globalObject.location.search).get("project") || "";
    bindEvents();
    if (!projectId || !system?.isUuidv7(projectId) || !experience) {
      render(experience?.buildViewModel({}) || null);
      return;
    }
    repository = new system.ProjectRepository();
    await repository.initialize();
    await loadContext();
    if (context.analysisState === "analyzer_stale" && semanticApi?.ensureForProject) {
      await semanticApi.ensureForProject(repository, projectId);
      await loadContext();
    }
    if (await reconcileSavedUnderstanding()) await loadContext();
    renderCurrent();
    if (needsFirstAnalysis()) await runFirstAnalysis();
  }

  function bindEvents() {
    get("#graded-fit-form").addEventListener("submit", saveFit);
    get("#graded-fit-form").addEventListener("input", () => {
      get("#graded-instruction-print").hidden = true;
      get("#graded-instruction-status").textContent = "";
      refreshBodyChoices();
      get("#graded-fit-result").replaceChildren();
      get("#graded-fit-message").textContent = "После изменения мерок сохрани расчёт снова.";
    });
    ui.questionForm.addEventListener("submit", saveAnswer);
    ui.correctionOpen.addEventListener("click", openCorrection);
    ui.correctionCancel.addEventListener("click", cancelCorrection);
    ui.correctionForm.addEventListener("submit", saveCorrection);
    ui.continueButton.addEventListener("click", confirmAndContinue);
    ui.retry.addEventListener("click", retryAnalysis);
    globalObject.addEventListener("pagehide", () => repository?.close());
  }

  async function loadContext() {
    const aggregate = await repository.getProject(projectId);
    const calculation = (aggregate.calculations || []).find((entry) => entry.calculation_id === aggregate.project.active_calculation_id) || null;
    const progressFor = (kind) => (aggregate.progress || []).filter((entry) => entry.calculation_id === calculation?.calculation_id && entry.epoch === 1 && entry.kind === kind);
    const one = (kind) => { const matches = progressFor(kind); return matches.length === 1 ? matches[0] : null; };
    const semanticProgress = one("PATTERN_SEMANTIC_ANALYSIS");
    const reviewProgress = one("PATTERN_ANALYSIS_REVIEW");
    const importProgress = one("PATTERN_IMPORT");
    const semanticInspection = semanticApi?.inspectAggregate(aggregate) || { state: semanticProgress?.state?.status || "missing", analysis: semanticProgress?.state || null };
    const intake = aggregate.project?.draft_input?.material_intake || {};
    const intent = calculation?.request?.project_intent || calculation?.request?.projectIntent || aggregate.project?.draft_input?.project_intent || null;
    const readiness = intent && readinessApi?.evaluateProjectReadiness ? readinessApi.evaluateProjectReadiness(intent) : null;
    const extraction = one("PATTERN_CONTENT_EXTRACTION")?.state;
    const digests = new Map();
    const pdfDigests = new Map();
    for (const file of extraction?.result?.files || []) {
      if (file.mediaType === "application/pdf" && /^\s*FINISHING\s*$/im.test(file.text) && /Sew shoulder seams\./i.test(file.text) && globalObject.crypto?.subtle) {
        const stored = await repository.getPatternFile(projectId,file.sourceFileId);
        if (stored?.blob) {
          const hash = await crypto.subtle.digest("SHA-256",await stored.blob.arrayBuffer());
          pdfDigests.set(file.sourceFileId,Array.from(new Uint8Array(hash),b=>b.toString(16).padStart(2,"0")).join(""));
        }
      }
      if (file.mediaType === "application/pdf" && /work as for front/i.test(file.text) && globalObject.crypto?.subtle) {
        const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(file.text));
        digests.set(file.sourceFileId, Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, "0")).join(""));
      }
    }
    context = {
      aggregate, project: aggregate.project, calculation, intent, readiness,
      extraction, digests, pdfDigests,
      semantic: semanticInspection.analysis, review: reviewProgress?.state || null,
      importState: importProgress?.state || null, purposes: intake.purposes || {},
      saved: aggregate.project?.draft_input?.material_understanding || null,
      semanticProgress, analysisState: semanticInspection.state,
    };
  }

  function needsFirstAnalysis() {
    if (!context?.importState || context.importState.status !== "completed") return false;
    if (context.semantic || context.extraction?.status === "failed") return false;
    const base = (context.aggregate.progress || []).find((entry) => entry.kind === "PATTERN_ANALYSIS" && entry.calculation_id === context.calculation?.calculation_id && entry.epoch === 1);
    return Boolean(base?.state && ["waiting", "queued", "analyzing"].includes(base.state.status));
  }

  async function runFirstAnalysis() {
    if (busy || !extractionApi || !semanticApi) return;
    busy = true;
    showLoading("Читаем содержимое сохранённых материалов…");
    try {
      let extraction = extractionApi.inspectAggregate(context.aggregate);
      if (!extraction.extraction || extraction.extraction.status === "waiting") extraction = await extractionApi.runForProject(repository, projectId);
      if (!["completed", "partial"].includes(extraction.extraction?.status)) {
        await loadContext(); renderCurrent(); return;
      }
      showLoading("Собираем понятное описание без догадок сверх материалов…");
      let semantic = semanticApi.inspectAggregate(await repository.getProject(projectId));
      if (!semantic.analysis) semantic = await semanticApi.ensureForProject(repository, projectId);
      if (semantic.analysis?.status === "waiting") semantic = await semanticApi.runForProject(repository, projectId);
      if (semantic.analysis?.status === "completed") await ensureCurrentReview();
      await loadContext(); renderCurrent();
    } catch (error) {
      await loadContext().catch(() => {});
      renderCurrent(error?.userMessage || "Не удалось разобрать материалы.");
    } finally {
      busy = false;
      setInteractive(false);
      if (viewModel) ui.continueButton.disabled = !viewModel.continueAction.enabled;
    }
  }

  async function retryAnalysis() {
    if (busy || !context?.semantic || !semanticApi?.retryForProject) return;
    await runBusy(async () => {
      showLoading("Повторно проверяем сохранённые материалы…");
      const result = await semanticApi.retryForProject(repository, projectId);
      if (result.analysis?.status === "completed") await ensureCurrentReview();
      await loadContext(); renderCurrent();
    }, "Повторный разбор не выполнен.");
  }

  async function ensureCurrentReview() {
    if (!reviewApi?.ensureForProject) return;
    let inspected = await reviewApi.ensureForProject(repository, projectId);
    if (inspected.state === "stale" && reviewApi.rebaseForProject) inspected = await reviewApi.rebaseForProject(repository, projectId);
    return inspected;
  }

  function renderCurrent(operationMessage = "") {
    viewModel = experience.buildViewModel(context || {});
    render(viewModel);
    if (operationMessage) ui.operationError.textContent = operationMessage;
  }

  function render(model) {
    ui.missingProject.hidden = model?.state !== "missing_project";
    ui.error.hidden = model?.state !== "error";
    ui.workflow.hidden = !model || ["missing_project", "error"].includes(model.state);
    if (!model || model.state === "missing_project") return;
    ui.projectTitle.textContent = model.project?.title || "Проект";
    ui.title.textContent = model.heading;
    ui.lead.textContent = model.lead;
    setLinks(model.links.materials);
    if (model.state === "error") {
      ui.errorTitle.textContent = model.error?.title || model.heading;
      ui.errorMessage.textContent = model.error?.message || model.lead;
      ui.errorMaterials.href = model.links.materials;
      ui.retry.hidden = !canRetry();
      return;
    }
    ui.loading.hidden = model.state !== "loading";
    ui.content.hidden = model.state !== "ready";
    if (model.state === "loading") return;
    renderSummary(model);
    renderGradedSource();
    renderFacts(ui.confirmed, ui.confirmedEmpty, model.confirmed, false);
    renderFacts(ui.assumed, ui.assumedEmpty, model.assumed, true);
    renderMissing(model.missing);
    renderConflicts(model.conflicts);
    renderQuestion(model.nextQuestion);
    renderSources(model.sources);
    renderCorrectionFields(model.correctionFields);
    ui.continueButton.disabled = !model.continueAction.enabled || busy;
    ui.continueButton.textContent = model.continueAction.label;
    ui.continueCopy.textContent = model.continueAction.enabled ? "Понимание достаточно для следующего шага." : "Ответь на обязательный вопрос или устрани противоречие, чтобы продолжить.";
  }

  function renderGradedSource() {
    ui.content.classList.remove("anthony-personal-mode");
    get("#anthony-mode").hidden = true;
    get("#graded-assembly").hidden = true;
    get("#graded-sleeves").hidden = true;
    get("#graded-back-body").hidden = true;
    get("#graded-front-body").hidden = true;
    get("#graded-front-neck").hidden = true;
    get("#graded-fit").hidden = true;
    const panel = get("#graded-source");
    panel.hidden = true;
    const analysis = context?.semantic?.result;
    const selectedSize = analysis?.sizing?.selectedSize;
    if (!["completed", "partial"].includes(context.analysisState)) return;
    const extraction = extractionApi.inspectAggregate(context.aggregate).extraction;
    const sourceIds = analysis.evidenceDomains?.sourcePatternFileIds || [];
    const sources = (extraction?.result?.files || []).filter((file) => sourceIds.includes(file.sourceFileId) && file.extractionStatus === "extracted" && file.text);
    if (sources.length !== 1) return;
    const source = sources[0];
    const hash = context.pdfDigests.get(source.sourceFileId);
    if (hash && hash === globalObject.YarnAIFrontNeck.correction.pdfHash) {
      const key = [projectId,source.sourceFileId,hash].join("/");
      const sizes = globalObject.YarnAIPatternSemanticRules.finishedChestSizes(source.text);
      const revision = context.project.revision;
      const saved = context.project.draft_input?.anthony_personal_fit;
      globalObject.YarnAIAnthonyFitView.mount(get("#anthony-mode"), {
        key,sizes,saved,hasAuthor:!!selectedSize && sizes.includes(selectedSize),authorPanel:panel,
        readTrim() {
          const reading=globalObject.YarnAIPatternSourceInstructionEvidence.readGradedSource(source.text,sizes[0]);
          return globalObject.YarnAIGradedAssembly.read(reading,source.text);
        },
        renderJournal:renderCheckpointJournal,
        async save(record) {
          await repository.updateProject(projectId,{draft_input:{...context.project.draft_input,anthony_personal_fit:record}},{baseRevision:revision});
          await loadContext();
          renderCurrent();
        }
      });
    }
    if (!selectedSize) return;
    const reading = globalObject.YarnAIPatternSourceInstructionEvidence.readGradedSource(source.text, selectedSize);
    if (!reading) return;
    const labels = { BACK: "Спинка", FRONT: "Перед", FINISHING: "Сборка и отделка", "NECK EDGE": "Горловина", YOKE: "Кокетка и реглан", "DIVIDING FOR BODY AND SLEEVES": "Разделение корпуса и рукавов", BODY: "Корпус и нижняя резинка", SLEEVES: "Рукава и манжеты" };
    get("#graded-source-title").textContent = `Авторские операции · ${selectedSize}`;
    const credit = reading.attribution;
    get("#graded-source-file").textContent = credit ? [credit.title, credit.author, credit.number, source.name].filter(Boolean).join(" · ") : source.name;
    const uncertain = reading.sections.flatMap((section) => section.vectors).some((vector) => vector.selectionStatus !== "selected");
    get("#graded-source-status").textContent = uncertain
      ? "Число значений в некоторых группах отличается от числа размеров. Сверь эти группы с оригиналом."
      : `Показан столбец ${reading.order.indexOf(selectedSize) + 1} из ${reading.order.length}. Длины и общие для всех размеров числа взяты из файла.`;
    get("#graded-source-sections").replaceChildren(...reading.sections.map((section) => {
      const detail = document.createElement("details");
      const summary = document.createElement("summary");
      summary.textContent = labels[section.heading] || section.heading;
      const paragraph = document.createElement("p");
      paragraph.style.whiteSpace = "pre-line";
      paragraph.textContent = section.projected;
      detail.append(summary, paragraph);
      return detail;
    }));
    if (reading.measuredPieces) {
      get("#graded-source-check").textContent = [
        "Прочитан текст PDF. Полноценный расчёт этой конструкции пока не поддерживается. Чертёж и его размеры требуют визуальной сверки.",
        ...reading.specifications, ...reading.warnings,
      ].join(" ");
      get("#graded-source-steps").replaceChildren();
      const digest = context.digests.get(source.sourceFileId);
      let panels;
      try {
        const api = globalObject.YarnAIBodyPanels;
        const spec = api.read(reading, source.text, digest);
        panels = {spec,back:api.replay(spec,"back"),front:api.replay(spec,"front")};
      } catch (error) {
        if (!error.userMessage) throw error;
        get("#graded-source-check").append(" Непрерывный план остановлен. " + error.userMessage + " Ниже доступны отдельно распознанные участки.");
      }
      if (panels) {
        const status = get("#graded-source-check");
        status.textContent = "Спинка и перед по выбранному размеру. Условия по высоте проверяй на своём полотне. Чертёж требует визуальной сверки. ";
        if (panels.spec.front.corrected) {
          const link = document.createElement("a");
          link.href = globalObject.YarnAIFrontNeck.correction.originalUrl;
          link.textContent = "Оригинал Berroco";
          status.append(link);
        }
        renderPanelBody(panels.spec,panels.back);
        renderPanelBody(panels.spec,panels.front);
      }
      const sleeves = renderSleeves(reading,panels);
      renderAssembly(reading,source,panels,sleeves);
      renderBackShoulders(reading,panels);
      renderFrontNeck(reading,digest,panels);
      get("#graded-gauge-trial").hidden = true;
      panel.hidden = !get("#anthony-mode").hidden && get("#anthony-mode select[name=mode]").value === "personal";
      return;
    }
    const replay = globalObject.YarnAIPatternSourceInstructionEvidence.readTwoPhaseRaglan(reading);
    const gauge = analysis.gauge.entries.filter((g) => g.unit === "cm" && g.stitches > 0 && g.rows > 0);
    renderSourceReplay(replay, gauge.length === 1 ? gauge[0] : null);
    showFit(replay, gauge.length === 1 ? gauge[0] : null, { ...credit, size: selectedSize });
    renderGaugeTrial(replay, gauge.length === 1 ? gauge[0] : null);
    panel.hidden = false;
  }

  function renderSleeves(reading, panels) {
    const area = get("#graded-sleeves");
    area.replaceChildren();
    area.hidden = false;
    function add(parent, tag, text) {
      const el = document.createElement(tag);
      el.textContent = text;
      parent.append(el);
      return el;
    }
    const num = n => n.toLocaleString("ru-RU",{maximumFractionDigits:2});
    const cm = inches => num(inches * 2.54) + " см от набора";
    const side = e => e.side === "RS" ? "лицевой" : "изнаночный";
    function instruction(e) {
      if (e.kind === "cast_on") return "Набери " + e.active + " п. на прямые спицы " + num(e.needle) + " мм.";
      if (e.section === "cuff") return "Резинка 1 × 1 до " + cm(e.inch) + ". С лица чередуй лицевую и изнаночную, закончи лицевой петлёй. С изнанки вяжи по рисунку. Закончи изнаночным рядом.";
      if (e.section === "stockinette") return "Перейди на спицы " + num(e.needle) + " мм. Сохрани " + e.active + " п. Вяжи лицевой гладью до " + cm(e.inch) + ", закончи изнаночным рядом. Затем начни отсчёт рядов прибавок с 1.";
      if (e.section === "upper") return "Начиная с изнаночного ряда, вяжи прямо на " + e.active + " п. до " + cm(e.inch) + ". Закончи изнаночным рядом. Первый ряд оката считается заново.";
      const prefix = (e.section === "cap" ? "Окат" : "Расширение") + ", ряд " + e.row + ", " + side(e) + ". ";
      let action;
      if (e.kind === "plain") action = e.side === "RS" ? "Все петли лицевыми." : "Все петли изнаночными.";
      if (e.kind === "increase") action = "1 лицевая, M1R (прибавь из протяжки с наклоном вправо), лицевые до последней петли, M1L (из протяжки с наклоном влево), 1 лицевая.";
      if (e.kind === "decrease") action = "1 лицевая, k2tog (2 вместе лицевой с наклоном вправо), лицевые до последних 3 п., SSK (сними по одной 2 петли как лицевые и провяжи их вместе за задние стенки с наклоном влево), 1 лицевая.";
      if (e.kind === "bind_off") action = e.active === 0 ? "Закрой оставшиеся " + e.count + " п. и закрепи нить."
        : "В начале с " + (e.edge === "right" ? "правого" : "левого") + " края при взгляде с лица закрой " + e.count + " п., довяжи ряд гладью.";
      return prefix + action + " Было " + e.before + " п., осталось " + e.active + " п.";
    }
    add(area,"h3","Рукава и окаты");
    if (!panels) {
      add(area,"p","Полный расчёт рукавов остановлен. Проверь исходные команды корпуса и ссылку манжеты на резинку спинки.");
      return;
    }
    const api = globalObject.YarnAIGradedSleeves;
    try {
      const spec = api.read(reading,panels.spec);
      const sleeves = ["left","right"].map(piece => api.replay(spec,piece));
      for (const sleeve of sleeves) {
        const detail = add(area,"details","");
        add(detail,"summary",sleeve.piece === "left" ? "Левый рукав" : "Правый рукав");
        add(detail,"p","M1R — подними протяжку сзади наперёд и провяжи за переднюю стенку. M1L — подними спереди назад и провяжи за заднюю стенку.");
        const list = add(detail,"ol","");
        for (const e of sleeve.events) add(list,"li",instruction(e));
        try {
          const fit = api.compare(sleeve,panels);
          add(detail,"h4","Сравнение с проймой");
          add(detail,"p","Расчёт по плотности издателя. Высота оката " + num(fit.capHeight) + " см. Число рядов до закрытия верха — " + fit.capRows + ". Длина половины контура с половиной верхнего края " + num(fit.capHalf) + " см.");
          for (const s of fit.sides) add(detail,"p",(s.panel === "back" ? "Спинка" : "Перед") + ", " + (s.edge === "right" ? "правый" : "левый") + " край при взгляде с лица. Глубина " + num(s.depth) + " см, длина края " + num(s.armhole) + " см.");
          add(detail,"p","Разность длин (окат минус пройма) " + num(fit.delta) + " см. " + (fit.delta < 0 ? "По модели окат короче проймы. " : "По модели есть припосадка оката. ") + "Авторский допуск неизвестен. Перед втачиванием измерь оба края каждой обработанной детали от подмышки до плеча и от подмышки до середины оката.");
        } catch (error) {
          if (!error.userMessage) throw error;
          add(detail,"p","Сопряжение требует проверки. " + error.userMessage);
          sleeve.geometryUnresolved = true;
        }
      }
      return sleeves;
    } catch (error) {
      if (!error.userMessage) throw error;
      add(area,"p","Полный расчёт рукавов остановлен. " + error.userMessage);
    }
  }

  function renderAssembly(reading,source,panels,sleeves) {
    const area=get("#graded-assembly");
    area.replaceChildren();
    area.hidden=false;
    function add(parent,tag,text) {
      const node=document.createElement(tag);
      if (text) node.textContent=text;
      parent.append(node);
      return node;
    }
    add(area,"h3","Отделка горловины и сборка");
    const api=globalObject.YarnAIGradedAssembly;
    try {
      const digest=context.pdfDigests.get(source.sourceFileId);
      if (!panels || !sleeves || sleeves.some(s=>s.geometryUnresolved) || !digest) {
        add(area,"p","План сборки остановлен. Нужны исходный PDF, четыре полных детали одного размера и согласованные края.");
        return;
      }
      const anthony=reading.attribution?.title?.trim().toLowerCase()==="anthony";
      if ((anthony || panels.spec.front.corrected) && digest!==globalObject.YarnAIFrontNeck.correction.pdfHash) {
        add(area,"p","Файл отличается от версии Berroco с проверенной поправкой. Проверь оригинал перед сборкой.");
        return;
      }
      const spec=api.read(reading,source.text);
      const model=api.build(spec,panels,sleeves);
      const key=[projectId,source.sourceFileId,digest,spec.size,globalObject.YarnAIGarmentPoloPlan.fingerprint(model)].join("/");
      const saved=context.project.draft_input?.graded_assembly;
      const revision=context.project.revision;
      renderCheckpointJournal(area,model,key,saved,async journal=>{
        await repository.updateProject(projectId,{draft_input:{...context.project.draft_input,graded_assembly:journal}},{baseRevision:revision});
        await loadContext();renderCurrent();
      },false);
    } catch(error) { add(area,"p","Сборка остановлена. "+(error.userMessage || error.message)); }
  }

  function renderCheckpointJournal(area,model,key,saved,persist,personal=true) {
    function add(parent,tag,text) {
      const node=document.createElement(tag);
      if (text) node.textContent=text;
      parent.append(node);
      return node;
    }
    const api=globalObject.YarnAIGradedAssembly;
    try {
      const photos=context.aggregate.photos;
      const state=api.inspect(model,key,saved,photos);
      const step=state.next;
      const photoApi=globalObject.YarnAIAnthonyPhoto;
      const control=personal?saved?.photoControl:undefined;
      function history(parent,id) {
        const entries=control?.attempts.filter(a=>a.step===id) || [];
        if(!entries.length) return;
        const details=add(parent,"details");details.open=step?.id===id;
        add(details,"summary","История фотопроверок · "+entries.length);
        for(const [index,attempt] of entries.entries()) {
          add(details,"h5","Проверка "+(index+1)+" · "+attempt.title);
          add(details,"p",attempt.numeric.status==="PASS" && !attempt.numeric.lines.length?
            "В этой точке числовых полей нет.":"Числа · "+photoApi.statusText[attempt.numeric.status]+". "+
            [...attempt.numeric.lines,...attempt.numeric.missing].join(". "));
          if(attempt.numeric.failed.length) add(details,"p","Расхождение. "+attempt.numeric.failed.join(". ")+". Повтори замер или пересчёт по таблице текущего участка.");
          const v=attempt.visual;
          add(details,"p","Фото · "+photoApi.statusText[v.status]+". "+attempt.source+". Уверенность: "+v.confidence+".");
          for(const line of [...v.seen,...v.missing,...v.issues,v.next]) if(line) add(details,"p",line);
          for(const id of attempt.photos) {
            const photo=photos.find(p=>p.photo_id===id && !p.deleted_at);
            if(photo) showPhoto(details,photo);
            else add(details,"p","Исходный снимок недоступен. Приложи свежий снимок для повторной проверки.");
          }
        }
      }

      add(area,"p","Оба плеча соедини до набора горловины. Для парных швов показан один порядок сторон. Автор разрешает обработку готового изделия по желанию.");
      if(personal) {
        const nav=add(area,"nav");
        for(const [piece,label] of Object.entries({...globalObject.YarnAIAnthonyInstruction.names,assembly:"Сборка"})) {
          const link=add(nav,"a",label+" ");
          link.href="#personal-step-"+model.steps.find(s=>(s.piece || "assembly")===piece).id;
        }
        const link=add(nav,"a","Продолжить с сохранённого шага");
        link.href="#personal-checkpoint";
      }
      const list=add(area,"ol");
      for (const [i,item] of model.steps.entries()) {
        const row=add(list,"li");
        if(personal) row.id="personal-step-"+item.id;
        add(row,"strong",item.title+". ");
        add(row,"span",item.guide);
        if(item.piece) renderRows(row,item);
        if (i<state.records.length) {
          const record=state.records[i];
          add(row,"p","Отмечено вручную. "+item.fields.map(f=>f.label+" — "+record.values[f.id]).join(", "));
          for (const id of record.photos) showPhoto(row,photos.find(p=>p.photo_id===id));
          history(row,item.id);
        }
      }
      add(area,"p","Сопряжение оката с проймой требует реальных измерений. Точный счёт неразличимых петель по фотографии невозможен.");
      add(area,"p",(personal?"В личном журнале отмечено ":"По журналу сборки отмечено ")+state.records.length+" из "+model.steps.length+". Расчётный остаток на держателе "+state.held+" п., на спицах отделки "+state.active+" п.");
      if (!step) { add(area,"p","Выполнение отмечено пользователем. Физическая посадка отдельно не проверена."); return; }
      const current=add(area,"h4","Контрольная точка · "+step.title);
      if(personal) current.id="personal-checkpoint";
      if(step.piece) renderRows(area,step,true);
      if (saved?.waiting===step.id) add(area,"p","Ожидается замер или более информативный снимок.");
      add(area,"p",step.guide+" Для сверки сними этот участок сверху. Для длины покажи начало, конец и деления ленты в плоскости детали. При нечётких петлях пересчитай их вручную.");
      const form=add(area,"form");
      const ctx=personal?photoApi.context(model,key,state):null;
      if(personal) for(const line of ctx.guide) add(form,"p",line);
      const fields={};
      for (const f of step.fields) {
        const label=add(form,"label",f.label+" ");
        const input=add(label,"input");
        input.name=f.id; input.type="number"; input.step=f.expected!==null && !["height","needle"].includes(f.id)?"1":"any";
        input.min="0"; input.required=true;
        if (saved?.draft?.[f.id]!==undefined) input.value=saved.draft[f.id];
        fields[f.id]=input;
      }
      if (step.id.startsWith("place-")) {
        const comparison=add(form,"p","Введи четыре замера, чтобы сравнить половины шва.");
        form.addEventListener("input",()=>{
          const v=Object.fromEntries(Object.entries(fields).map(([k,input])=>[k,input.valueAsNumber]));
          if (Object.values(v).every(n=>Number.isFinite(n)&&n>0)) comparison.textContent="Избыток оката спереди "+
            (v.capFront-v.armFront).toLocaleString("ru")+" см, сзади "+(v.capBack-v.armBack).toLocaleString("ru")+" см. Допуск автора неизвестен. Проверь распределение на намётке.";
        });
      }
      if(personal && (step.id==="neck" || /^(shoulder|side|sleeve)-(left|right)$/.test(step.id))) {
        const output=add(form,"p");
        const compare=()=>{
          const v=Object.fromEntries(Object.entries(fields).map(([k,input])=>[k,input.valueAsNumber]));
          const fmt=n=>n.toLocaleString("ru",{maximumFractionDigits:2});
          if(step.id==="neck") {
            output.textContent=v.trimGauge>0?"По плотности полотна отделки окружность "+fmt(model.neck.total*10/v.trimGauge)+" см. Закрытый край измерь отдельно в покое и при свободном растяжении.":"Измерь плотность и обе окружности обработанной отделки.";
          } else {
            const delta=(v.front??v.a)-(v.back??v.b);
            output.textContent=Number.isFinite(delta)?"Разница измеренных краёв "+fmt(delta)+" см. Совмести метки на намётке и подтверди шов только после проверки изделия.":"Измерь оба края по линии будущего шва.";
          }
        };
        form.addEventListener("input",compare);
        compare();
      }
      const purpose=api.purpose(key,step.id);
      const available=photos.filter(p=>p.purpose===purpose && !p.deleted_at);
      const present=personal?(saved?.draftPhotos || []).map(id=>available.find(p=>p.photo_id===id)).filter(Boolean):available;
      for (const photo of present) showPhoto(form,photo);
      const label=add(form,"label","Фото для ручной сверки ");
      const upload=add(label,"input"); upload.type="file";upload.accept="image/jpeg,image/png,image/webp";upload.multiple=true;
      let camera;
      if(personal && navigator.maxTouchPoints>0) {
        const cameraLabel=add(form,"label","Снять фото камерой ");
        camera=add(cameraLabel,"input");camera.type="file";camera.accept=upload.accept;
        camera.setAttribute("capture","environment");
      }
      function selectedFiles() {return [...upload.files,...(camera?.files || [])];}
      const prior=control?.attempts.at(-1);
      let actualRow;
      if(control && ctx.row!==null) {
        const rowLabel=add(form,"label","Номер завершённого ряда по твоему счётчику (набор — 0) ");
        actualRow=add(rowLabel,"input");actualRow.type="number";actualRow.min="0";actualRow.step="1";
        actualRow.name="photoRow";
        if(saved.photoRow!=null) actualRow.value=saved.photoRow;
      }
      if(control) {
        add(form,"p","Фотоконтроль включён. Сначала сохрани снимки и числа. Новый набор снимков заменит текущий для следующей попытки. Размеры детали сверяются до 1 мм. Допуск посадки определяют на изделии.");
        add(form,"p","Кнопка проверки сначала сверяет данные на устройстве. При включённой владельцем модели она отправит сохранённые снимки и описание этой точки на сервер анализа. Запрос может стоить денег.");
        history(form,step.id);
      }
      if(personal) {
        const reviewButton=add(form,"button",control?"Проверить сохранённые снимки и замеры":"Включить обязательный фотоконтроль с этой точки");
        reviewButton.type="button";
        reviewButton.addEventListener("click",()=>control?review():save(false,true));
      }
      const confirmLabel=add(form,"label");
      const confirm=add(confirmLabel,"input"); confirm.type="checkbox";confirm.required=true;
      confirmLabel.append(" Я проверил(а) указанные детали, замеры и совмещение краёв на изделии.");
      add(form,"button","Отметить выполнение").type="submit";
      const wait=add(form,"button","Сохранить точку до замера");wait.type="button";
      const msg=add(form,"p");msg.setAttribute("role","status");
      function currentValues() {
        return Object.fromEntries(Object.entries(fields).filter(([,i])=>Number.isFinite(i.valueAsNumber)).map(([k,i])=>[k,i.valueAsNumber]));
      }
      function rowNumber() {return Number.isSafeInteger(actualRow?.valueAsNumber) && actualRow.valueAsNumber>=0?actualRow.valueAsNumber:null;}
      function draft(metadata,photoControl) {
        return {key,records:state.records,waiting:step.id,draft:currentValues(),draftPhotos:metadata.map(m=>m.photo_id),
          photoRow:rowNumber(),photoControl};
      }
      async function review() {
        if(busy) return;
        if(selectedFiles().length) {msg.textContent="Сначала сохрани выбранные снимки кнопкой «Сохранить точку до замера».";return;}
        busy=true;
        const values=currentValues(), row=rowNumber(), payload=draft(present,control);
        const numeric=photoApi.numbers(ctx,values,row), binding=photoApi.binding(ctx,values,row,present);
        let visual,source="Локальная проверка";
        try {
          if(numeric.status!=="PASS") visual=photoApi.retake("Сначала проверь фактические числа в этой точке.");
          else {
            if(!present.length || present.length!==(saved.draftPhotos || []).length) throw new Error("Нужен сохранённый снимок текущей детали.");
            const blobs=await photoApi.readBoundPhotos(repository,projectId,purpose,present);
            if(present.some(m=>photos.some(p=>p.sha256===m.sha256 && p.purpose?.startsWith("assembly.") && p.purpose!==purpose)))
              throw new Error("Эти байты уже привязаны к другой детали или версии. Сними текущий участок заново.");
            photoApi.checkFiles(blobs.map(p=>p.blob));
            for(const p of blobs) {
              const reason=await photoApi.quality(p.blob);
              if(reason) {visual=photoApi.retake(reason);break;}
            }
            if(!visual) {
              if(prior?.binding===binding && ["PASS","WARNING"].includes(prior.visual.status)) {
                msg.textContent="Результат сохранён. Для повторной фотопроверки приложи свежие снимки.";return;
              }
              const gateway=globalObject.YarnAIPatternExecutionVisionReview;
              const configuration=await gateway.fetchGatewayConfiguration("anthony");
              if(!configuration.enabled) throw new Error("Модель недоступна. Снимки сохранены. Повтори проверку после подключения.");
              source=configuration.model==="anthony-test-adapter"?"Имитация ответа модели":"Ответ модели "+configuration.model;
              const request=photoApi.request(ctx,present,values,row);
              request.automaticReview=configuration;
              const wire=await gateway.buildServerRequest({visionReview:request},blobs);
              visual=photoApi.validateResult(request,await gateway.submitServerReview(wire),ctx.checks);
            }
          }
        } catch(e) {
          const reason=e.httpStatus===429?"Лимит запросов исчерпан.":e.httpStatus===409?"Повторный или устаревший запрос остановлен.":
            e.httpStatus?"Сервис не завершил проверку.":e instanceof TypeError?"Связь с сервисом прервана.":e.message;
          visual=photoApi.retake(reason);
        } finally {
          if(visual && form.isConnected) {
            try {
              if(photoApi.binding(ctx,currentValues(),rowNumber(),present)!==binding || selectedFiles().length)
                throw new Error("Данные изменились во время проверки. Сохрани текущий ввод и повтори.");
              const attempt={step:step.id,title:step.title,binding,photos:payload.draftPhotos,numeric,visual,source};
              payload.photoControl={...control,attempts:[...control.attempts,attempt]};
              await persist(api.journal(payload));
            } catch(e) {msg.textContent=e.userMessage || e.message;}
          }
          busy=false;
        }
      }
      async function save(complete,enable=false) {
        if (busy) return;
        busy=true;
        try {
          const record={id:step.id,operation:globalObject.YarnAIGarmentPoloPlan.fingerprint(step),confirmed:confirm.checked,
            values:Object.fromEntries(Object.entries(fields).map(([k,input])=>[k,input.valueAsNumber])),photos:present.map(p=>p.photo_id)};
          const records=complete?[...state.records,record]:state.records;
          const draft=Object.fromEntries(Object.entries(record.values).filter(([,v])=>Number.isFinite(v)));
          const payload=complete?{key,records}:{key,records,waiting:step.id,draft};
          const guarded=control || (enable?{from:state.records.length,attempts:[]}:null);
          if(guarded) {
            payload.photoControl=guarded;
            if(!complete) payload.photoRow=rowNumber();
            if(complete) {
              if(selectedFiles().length || present.length!==saved.draftPhotos?.length || !photoApi.canAdvance(prior,ctx,record.values,rowNumber(),present))
                throw new Error("Сначала пройди числовую и визуальную проверку с текущими снимками и замерами.");
              await photoApi.readBoundPhotos(repository,projectId,purpose,present);
              record.photoRow=rowNumber();
            }
          }
          if(personal && !complete) payload.draftPhotos=present.map(p=>p.photo_id);
          api.inspect(model,key,api.journal(payload),photos);
          const files=selectedFiles();
          if(guarded && files.length) {
            photoApi.checkFiles(files);
            payload.draftPhotos=[];
          }
          for (const file of files) {
            const bitmap=await createImageBitmap(file);
            bitmap.close();
            const photo=await repository.addPhoto(projectId,file,{purpose,display_name:file.name});
            if (complete && !record.photos.includes(photo.photo_id)) record.photos.push(photo.photo_id);
            if (personal && !complete && !payload.draftPhotos.includes(photo.photo_id)) payload.draftPhotos.push(photo.photo_id);
          }
          await persist(api.journal(payload));
        } catch(error) { msg.textContent=error.userMessage || error.message; }
        finally { busy=false; }
      }
      form.addEventListener("submit",event=>{event.preventDefault();save(true);});
      wait.addEventListener("click",()=>save(false));
    } catch(error) { add(area,"p","Сборка остановлена. "+(error.userMessage || error.message)); }

    function renderRows(parent,item,open=false) {
      const detail=add(parent,"details");
      add(detail,"summary","Действия по рядам · "+(item.end-item.start));
      function fill() {
        if (!detail.open || detail.children.length>1) return;
        const table=add(detail,"table");
        const head=add(table,"tr");
        for(const h of ["Ряд","Сторона","Высота от набора, см","Было","Действие","Стало"]) add(head,"th",h);
        for(const e of model.pieces[item.piece].events.slice(item.start,item.end)) {
          const row=add(table,"tr");
          const part=e.part==="right"?" · правая":e.part==="left"?" · левая":"";
          for(const value of [e.row || "Набор", (e.side==="RS"?"Лицевая":e.side==="WS"?"Изнаночная":"—")+part,
            e.heightCm.toLocaleString("ru",{maximumFractionDigits:2}),String(e.before),globalObject.YarnAIAnthonyInstruction.describe(e),String(e.active)]) add(row,"td",value);
        }
      }
      detail.addEventListener("toggle",fill);
      detail.open=open;
      fill();
    }

    function showPhoto(parent,photo) {
      const button=add(parent,"button","Открыть снимок · "+photo.display_name);button.type="button";
      button.addEventListener("click",async()=>{
        try {
          const stored=await repository.getPhoto(projectId,photo.photo_id);
          if (!stored?.blob) throw new Error("Файл снимка недоступен. Добавь его снова.");
          const img=add(parent,"img");img.alt=photo.display_name;img.width=320;
          const url=URL.createObjectURL(stored.blob);
          img.onload=img.onerror=()=>URL.revokeObjectURL(url);
          img.src=url;button.hidden=true;
        } catch(error) { add(parent,"p",error.message); }
      });
    }
  }

  function renderGaugeTrial(replay, gauge) {
    const trial = get("#graded-gauge-trial");
    trial.hidden = !replay?.valid || !gauge;
    if (trial.hidden) return;
    const target = { stitches: 20, rows: 28, per: 10, unit: "cm" };
    const result = globalObject.YarnAIPatternTechnologyReview.calculateConstraintAwareTopDownCounts(
      { twoPhaseReplay: replay, sourceGauge: gauge, adaptationGauge: target },
      { fingerprint: context.semantic.sourceFingerprint, size: context.semantic.result.sizing.selectedSize },
    );
    const panel = get("#graded-gauge-result");
    panel.replaceChildren();
    const add = (text) => { const p = document.createElement("p"); p.textContent = text; panel.append(p); };
    add("Искусственный математический тест исходного размера: 20 петель и 28 рядов на 10 см глади. Плотность реальной пряжи и индивидуальный проект сохраняются отдельно.");
    const c = result.chosenCandidate;
    if (!c) { add("Подходящего сочетания петель и кругов не найдено."); return; }
    const f = replay.facts;
    add(`Набор ${c.neck} п., резинка 1 × 1 до ${f.neckCm} см. Маркер середины переда после ${c.midFrontMarker}-й петли. Выдели 4 петли реглана, между ними ${c.sleeve}, ${c.panel}, ${c.sleeve}, ${c.panel} п.`);
    add(`Кокетка: от первого круга глади через круг ${c.full} прибавок по 8 до ${c.midpoint} п., затем ${c.bodyOnly} прибавок по 4 только на переде и спинке до ${c.total} п. Последняя прибавка в круге ${c.lastIncrease}. Остальные круги вяжи прямо до ${c.yokeRows}-го включительно (${f.yokeCm} см).`);
    add(`Разделение: перед и спинка по ${c.front} п. (первая петля круга относится к спинке), каждый рукав по ${c.held} п. и каждый подрез по ${c.underarm} п. Корпус ${c.body} п. даёт ${c.chestCm.toFixed(1)} см вместо ${c.sourceChestCm.toFixed(1)} см, рукав ${c.arm} п. даёт ${c.armCm.toFixed(1)} см вместо ${c.sourceArmCm.toFixed(1)} см.`);
    add(`Корпус: в кругах ${c.bodyDecreaseRows.join(", ")} после разделения убавь по ${f.bodyLoss} п., останется ${c.plain}. Остальные круги вяжи прямо, всего ${c.bodyRows} кругов до резинки. На меньших спицах прибавь ${c.hem - c.plain} п. равномерно в первом круге резинки до ${c.hem} п., вяжи ${f.hemCm} см и закрой. Ориентир длины от плеча ${f.shoulderLength} см.`);
    add(`Рукав: ${c.held} + ${c.underarm} = ${c.arm} п. Первые ${c.fast} убавок выполняются через круг, ещё ${c.slow} — с промежутками около ${f.slowCm} см. Все круги убавок: ${c.sleeveDecreaseRows.join(", ")}. Каждый раз убавляй по 2 п. В остальных кругах вяжи прямо до ${c.sleeveRows}-го включительно. На ${c.beforeCuff} п. перейди к манжете, прибавь ${c.cuff - c.beforeCuff} п. равномерно до ${c.cuff}. Резинка 1 × 1 — ${f.cuffCm} см, затем закрой. Длина от подреза ${f.sleeveLength} см.`);
    add("Резинки рассчитаны при допущении, что их горизонтальная плотность меняется в той же пропорции, что и у глади. Для точной ширины и числа кругов резинки нужен отдельный образец. На изделии длины проверяют сантиметром.");
  }

  function renderPanelBody(spec, panel) {
    const back = panel.piece === "back";
    const area = get(back ? "#graded-back-body" : "#graded-front-body");
    area.replaceChildren();
    area.hidden = false;
    function append(parent, tag, text) {
      const el = document.createElement(tag);
      el.textContent = text;
      parent.append(el);
      return el;
    }
    const num = n => n.toLocaleString("ru-RU",{maximumFractionDigits:3});
    const length = n => num(n) + "″ (" + num(n * 2.54) + " см)";
    const {gauge} = spec;
    append(area,"h3",back ? "Спинка · от набора до держателя" : "Перед · от набора до обоих плеч");
    append(area,"p",`Плотность глади по PDF — ${gauge.stitches} п. и ${gauge.rows} рядов на ${length(gauge.span)}. Точное число рядов резинки неизвестно.`);
    const list = append(area,"ul","");
    for (const e of panel.events) {
      let action;
      if (e.section === "cast") action = `Набери ${e.count} п. на прямые спицы ${num(e.needle)} мм. Способ набора автор не уточняет. Все петли края уже входят в набор.`;
      else if (e.section === "rib") action = `Резинка 1 × 1 на ${e.active} п. В лицевом ряду начни с одной лицевой, чередуй изнаночную и лицевую до конца. В изнаночном начни с одной изнаночной, чередуй лицевую и изнаночную. Повторяй эти два ряда до ${length(e.inch)} от набора, закончи изнаночным рядом.`;
      else if (e.section === "body") action = `Перейди на спицы ${num(e.needle)} мм. На всех ${e.active} п. вяжи гладью прямо, лицевой ряд лицевыми, изнаночный изнаночными. Измерь ${length(e.inch)} от наборного края, включая резинку. Закончи изнаночным рядом. Следующий ряд — первый ряд проймы.`;
      else if (e.section === "armhole") {
        const side = e.side === "RS" ? "лицевой" : "изнаночный";
        let instruction = "провяжи изнаночными без убавок";
        if (e.kind === "bind_off") instruction = `закрой ${e.count} п. в начале с ${e.edge === "right" ? "правого" : "левого"} края (вид с лица), довяжи ряд гладью`;
        if (e.kind === "paired_decrease") instruction = "1 лицевая, 2 вместе лицевой с наклоном вправо, лицевые до последних 3 п., 2 вместе лицевой с наклоном влево, 1 лицевая";
        action = `Пройма, ряд ${e.row}, ${side}. На спице ${e.before} п. — ${instruction}. Осталось ${e.active} п.`;
      } else if (e.section === "straight") {
        action = `Вяжи прямо на ${e.active} п., начав с изнаночного ряда. Измерь ${length(e.inch)} от начала проймы, закончи изнаночным рядом. Дальше — ${back ? "плечи спинки" : "разделение горловины переда"}. Число прямых рядов зависит от замера.`;
      } else break;
      append(list,"li",action);
    }
    if (back) append(area,"h4",`Плечи спинки · ${panel.upperStart} п. после пройм`);
  }

  function renderFrontNeck(reading, digest, panels) {
    if (!reading.sections.some(s => s.heading === "FRONT" && /Shape Neck:/i.test(s.projected))) return;
    const area = get("#graded-front-neck");
    area.replaceChildren();
    area.hidden = false;
    function add(parent, tag, text) {
      const node = document.createElement(tag);
      node.textContent = text;
      parent.append(node);
      return node;
    }
    add(area, "h3", "Перед · круглая горловина");
    const front = globalObject.YarnAIFrontNeck;
    let s, events;
    try {
      s = panels?.spec.front || front.read(reading, digest);
      const back = panels?.spec.back || globalObject.YarnAIPatternSourceInstructionEvidence.readBackShoulderSection(reading);
      if (!back || back.startStitches !== s.start) throw new Error("Начальный остаток переда требует сверки со спинкой.");
      events = panels?.front.upper || front.replay(s);
    } catch (error) {
      add(area, "p", "Расчёт переда остановлен. " + error.message);
      return;
    }
    if (s.corrected) {
      const note = add(area, "p", "В PDF перед ссылается на себя. Начало переда выполнено по спинке согласно поправке издателя. ");
      const link = add(note, "a", "Поправка Berroco от 19.11.2020");
      link.href = front.correction.url;
    }
    add(area, "p", `План по схеме. При глубине проймы ${s.splitDepth} закончи изнаночным рядом. На спицах ${s.start} п. Отметь ${s.center} п. центра. Ряд 1 — первый лицевой ряд горловины.`);
    const split = events[1];
    add(area, "p", `Ряд 1. Провяжи первые ${events[0].count} п., сними их на держатель левой стороны переда. Закрой ${s.center} центральных п., довяжи правую сторону. В работе ${split.right} п., на держателе ${split.held} п.`);
    for (const part of ["right", "left"]) {
      const details = document.createElement("details");
      details.open = true;
      area.append(details);
      add(details, "summary", part === "right" ? "Правая сторона · выполняется первой" : "Левая сторона · возврат с держателя");
      const list = document.createElement("ul");
      details.append(list);
      for (const e of events.filter(e => e.part === part && e.kind !== "hold")) {
        const side = e.side === "RS" ? "лицевой" : "изнаночный";
        let line;
        if (e.kind === "resume") line = `Изнаночной стороной к себе верни ${e.count} п. с держателя левой стороны на основные спицы. Держатель пуст. Присоедини рабочую нить для этой стороны.`;
        if (e.kind === "measure") line = `Измерь пройму. Если до ${e.depth} ещё не хватает длины, вяжи прямо парами рядов на ${e.count} п. Закончи ${e.endSide === "RS" ? "лицевым" : "изнаночным"} рядом. Число дополнительных рядов зависит от замера. Далее ряды считаются от начала плеча.`;
        if (e.kind === "finish") line = `Закрепи нить. Сторона завершена, в работе 0 п. На держателе переда ${e.held} п.`;
        if (e.kind === "plain" || e.kind === "bind_off" || e.kind === "decrease") {
          let action = e.side === "RS" ? "провяжи лицевыми" : "провяжи изнаночными";
          if (e.kind === "bind_off") action = `от внешнего края плеча закрой ${e.count} п. в начале ряда`;
          if (e.kind === "decrease") action = e.technique === "k2tog"
            ? "у горловины в начале ряда провяжи 1 лицевую, 2 вместе лицевой с наклоном вправо, далее лицевыми"
            : "вяжи до последних 3 п., 2 вместе лицевой с наклоном влево (SSK), 1 лицевая";
          line = `${e.phase === "neck" ? "Горловина" : "Плечо"}, ряд ${e.row}, ${side} — ${action}. Остаётся ${e[part]} п.`;
        }
        add(list, "li", line);
      }
    }
    const last = events.at(-1);
    add(area, "p", `Итог переда. Центр ${s.center} + убавки горловины ${s.right.decreases} и ${s.left.decreases} + плечи ${s.right.remaining} и ${s.left.remaining} = ${last.closed} п. В работе ${last.right + last.left} п., на временном держателе ${last.held} п. Фактическое выполнение вязальщицей не отмечалось.`);
    if (panels) {
      const end = panels.front.events.at(-1);
      add(area,"p",`Перед от набора. Из ${panels.spec.cast} п. закрыто ${end.closed}, убавлено ${end.decreased}. На временном держателе переда ${end.temporary}. Для сборки отдельно сохранены ${panels.back.upper.holder.count} п. горловины спинки.`);
    }
  }

  function renderBackShoulders(reading, panels) {
    const source = panels?.spec.back || globalObject.YarnAIPatternSourceInstructionEvidence.readBackShoulderSection(reading);
    const status = get("#graded-source-check");
    if (!source) {
      if (reading.sections.some(section => section.heading === "BACK" && /\bShape Shoulders:/i.test(section.projected))) {
        status.append(" Для проверки плеч спинки нужны однозначные исходный остаток, сторона первого ряда, порядок закрытий и команда переноса на держатель.");
      }
      return;
    }
    let replay;
    try {
      replay = panels?.back.upper || globalObject.YarnAIGarmentPoloPlan.replayShoulderSection(source);
    } catch (error) {
      if (!error.userMessage) throw error;
      status.append(" Проверка плеч спинки остановлена. " + error.userMessage);
      return;
    }
    const shoulderNote = `Плечи спинки отсчитаны от начала скоса при глубине проймы ${source.armholeDepth}. Перед первым рядом на спице ${source.startStitches} п. Края указаны при взгляде на лицевую сторону спинки.`;
    if (panels) {
      const paragraph = document.createElement("p");
      paragraph.textContent = shoulderNote;
      get("#graded-back-body").append(paragraph);
    } else status.append(" " + shoulderNote);
    const list = get("#graded-source-steps");
    for (const step of replay.rows) {
      const item = document.createElement("li");
      item.className = "shoulder-operation";
      const side = step.side === "RS" ? "лицевой" : "изнаночный";
      const edge = step.edge === "right" ? "правого" : "левого";
      item.textContent = `Ряд ${step.row}, ${side}. В начале с ${edge} края закрой ${step.count} п. Было ${step.beforeStitches}, осталось ${step.afterStitches}.`;
      list.append(item);
    }
    const transfer = document.createElement("li");
    transfer.className = "shoulder-operation";
    transfer.textContent = `После ряда ${replay.holder.afterRow} сними оставшиеся петли на держатель для горловины спинки. На держателе ${replay.holder.count} п., на рабочих спицах ${replay.workingStitches} п. Дополнительного ряда нет.`;
    list.append(transfer);
  }

  function renderSourceReplay(replay, gauge) {
    const status = get("#graded-source-check");
    const steps = get("#graded-source-steps");
    steps.replaceChildren();
    if (!replay?.valid || !gauge) {
      status.textContent = "Баланс авторских операций пока не подтверждён.";
      return;
    }
    const f = replay.facts;
    const cm = (stitches) => (stitches * gauge.per / gauge.stitches).toFixed(1);
    const rows = (length) => Math.round(length * gauge.rows / gauge.per);
    status.textContent = `Баланс авторских операций проверен. Плотность лицевой глади — ${gauge.stitches} п. × ${gauge.rows} р. на ${gauge.per} см. Число кругов по длине приблизительное. При вязании ориентируйся на сантиметры.`;
    const lines = [
      `Горловина. Набери ${f.castOn} п. на спицы ${f.ribNeedle} мм и свяжи резинкой 1 × 1 ${f.neckCm} см. Отметь середину переда после ${f.midFrontMarker}-й петли. Отсюда измеряется высота кокетки.`,
      `Кокетка. Перейди на ${f.mainNeedle} мм. Выдели ${f.markers} петли реглана. Между ними по кругу — ${f.firstSleeve}, ${f.firstFront}, ${f.secondSleeve} и ${f.firstBack} п. Начало круга у правого плеча со стороны спинки.`,
      `В каждом втором круге прибавь по ${f.fullDelta} п., всего ${f.fullRepeats} раз. Получится ${f.midYoke} п. Затем прибавляй только на переде и спинке по ${f.bodyDelta} п. через круг ${f.bodyRepeats} раз. Получится ${f.endYoke} п. Вяжи до ${f.yokeCm} см от маркера середины переда, ориентир — ${rows(f.yokeCm)} кругов от маркера.`,
      `Разделение. Первая петля относится к спинке. Отложи ${f.leftHeld} п. рукава, набери ${f.leftUnderarm} п. подреза, провяжи ${f.front} п. переда. Отложи ${f.rightHeld} п. второго рукава, набери ${f.rightUnderarm} п. подреза и провяжи оставшиеся ${f.backRemainder} п. спинки. Корпус — ${f.bodyStart} п., около ${cm(f.bodyStart)} см по груди.`,
      `Через ${f.firstDecreaseCm} см после разделения убавь по петле с каждой стороны обоих боковых маркеров. Число кругов с убавками — ${f.bodyDecreaseTimes}.${f.bodyDecreaseTimes > 1 ? ` Интервал — ${f.bodyIntervalCm} см.` : ""} Останется ${f.preHem} п. Вяжи до ${f.hemStartCm} см от маркера переда.`,
      `Низ. На спицах ${f.hemNeedle} мм равномерно прибавь ${f.hemGain} п. в первом круге резинки. На ${f.hem} п. вяжи резинку 1 × 1 высотой ${f.hemCm} см и закрой по рисунку. Длина — ${f.frontLength} см от маркера или около ${f.shoulderLength} см от плеча.`,
      `Каждый рукав. На спицах ${f.sleeveNeedle} мм верни ${f.heldPickup} п. и подними ${f.pickup} п. из подреза. Начни круг в середине подреза. Всего ${f.sleeveStart} п. После ${f.sleevePlain} круга начни убавления. Убавь по ${f.fastLoss} п. через круг ${f.fastRepeats} раз, затем по ${f.slowLoss} п. каждые ${f.slowCm} см ${f.slowRepeats} раз. Останется ${f.preCuff} п.`,
      `На длине ${f.cuffStartCm} см от подреза перейди на ${f.cuffNeedle} мм. Равномерно прибавь ${f.cuffGain} п. в первом круге. Свяжи ${f.cuffCm} см резинкой 1 × 1 на ${f.cuff} п. и закрой по рисунку. Рукав от подреза — около ${f.sleeveLength} см.`,
    ];
    for (const line of lines) {
      const item = document.createElement("li");
      item.textContent = line;
      steps.append(item);
    }
  }

  let fitBinding = null;

  function showFit(replay, gauge, source) {
    const fit = get("#graded-fit");
    fitBinding = null;
    fit.hidden = !replay?.valid || !gauge;
    if (fit.hidden) return;
    const semantic = context.semantic;
    const key = JSON.stringify([semantic.sourceFingerprint, semantic.sourceExtractionRevision, semantic.result.sizing.selectedSize]);
    fitBinding = { key, replay, gauge, source, revision: context.project.revision };
    const saved = context.project.draft_input?.graded_body_fit;
    const form = get("#graded-fit-form");
    form.reset();
    get("#graded-instruction-print").hidden = true;
    get("#graded-instruction-status").textContent = "";
    get("#graded-fit-result").replaceChildren();
    get("#graded-fit-message").textContent = "";
    if (saved?.source === key) {
      for (const [name, value] of Object.entries(saved.input)) {
        if (form.elements.namedItem(name)) form.elements.namedItem(name).value = value;
      }
      refreshBodyChoices(saved.input.plainChoice);
      showSavedFit(saved);
    } else if (saved) {
      get("#graded-fit-message").textContent = "Источник или выбранный размер изменился. Проверь мерки и сохрани новый расчёт.";
    }
  }

  function fitInput(form) {
    const input = {};
    for (const el of form.elements) {
      if (el.name && (el.type !== "number" || el.value !== "")) {
        input[el.name] = el.type === "number" ? el.valueAsNumber : el.value.trim();
      }
    }
    return input;
  }

  function refreshBodyChoices(previous) {
    if (!fitBinding) return;
    const form = get("#graded-fit-form");
    const select = form.elements.plainChoice;
    const choice = previous ?? select.value;
    const plan = globalObject.YarnAIPatternTechnologyReview.planTwoPhaseBodyTaper(fitBinding.replay, fitBinding.gauge, fitInput(form));
    select.replaceChildren(new Option("Выбери вариант", ""));
    for (const o of plan?.options || []) select.add(new Option(`${o.width.toFixed(1)} см по глади (${o.plain} п.)`, String(o.plain)));
    select.value = choice || "";
  }

  function showSavedFit(saved) {
    const full = saved.instruction ? globalObject.YarnAIGradedInstruction.inspectSaved(context.aggregate) :
      globalObject.YarnAIGradedInstruction.build(fitBinding.replay, fitBinding.gauge, saved.input, fitBinding.source);
    const link = get("#graded-instruction-print");
    link.hidden = !saved.instruction || full.state !== "ready";
    if (!link.hidden) {
      link.href = `/pattern-execution-print?project=${encodeURIComponent(projectId)}&instruction=graded`;
      get("#graded-fit-result").replaceChildren();
      get("#graded-instruction-status").textContent = `${full.model.purpose}. Сохранено шагов: ${full.model.stepCount}.`;
    } else {
      renderFitResult(saved.input);
      get("#graded-instruction-status").textContent = full.message || "Сохрани расчёт для подготовки полной инструкции.";
    }
  }

  async function saveFit(event) {
    event.preventDefault();
    if (!fitBinding || busy) return;
    const form = event.currentTarget;
    const input = fitInput(form);
    const result = globalObject.YarnAIPatternTechnologyReview.planTwoPhaseBodyTaper(fitBinding.replay, fitBinding.gauge, input);
    const message = get("#graded-fit-message");
    if (!result?.options.length) {
      message.textContent = result?.problem || "Для этих размеров вариант не найден. Проверь грудь относительно авторской ширины, границы корпуса и доступную высоту сужения.";
      get("#graded-fit-result").replaceChildren();
      return;
    }
    const button = form.querySelector("button");
    button.disabled = true;
    form.inert = true;
    try {
      const saved = { source: fitBinding.key, input };
      const full = globalObject.YarnAIGradedInstruction.build(fitBinding.replay, fitBinding.gauge, input, fitBinding.source);
      if (full.state === "ready") saved.instruction = full.model;
      await repository.updateProject(projectId, { draft_input: { ...context.project.draft_input, graded_body_fit: saved } }, { baseRevision: fitBinding.revision });
      await loadContext();
      fitBinding.revision = context.project.revision;
      showSavedFit(saved);
      message.textContent = saved.instruction ? "Полная инструкция сохранена." : "Предварительный расчёт сохранён в этом проекте.";
    } catch (error) {
      message.textContent = error?.userMessage || "Сохранить расчёт не удалось. Открой актуальную версию проекта.";
    } finally {
      button.disabled = false;
      form.inert = false;
    }
  }

  function renderFitResult(input) {
    const { replay, gauge } = fitBinding;
    const f = replay.facts;
    const plan = globalObject.YarnAIPatternTechnologyReview.planTwoPhaseBodyTaper(replay, gauge, input);
    const panel = get("#graded-fit-result");
    panel.replaceChildren();
    if (!plan?.options.length) {
      get("#graded-fit-message").textContent = plan?.problem || "Проверь сохранённые мерки и исходную схему.";
      return;
    }
    const add = (tag, text) => { const item = document.createElement(tag); item.textContent = text; panel.append(item); };
    add("h3", "Предварительная инструкция");
    add("p", `Авторский размер: грудь около ${plan.chestCm.toFixed(1)} см, корпус перед нижней резинкой около ${(f.preHem * gauge.per / gauge.stitches).toFixed(1)} см по плотности глади, длина от плеча около ${f.shoulderLength} см.`);
    add("p", `Мерки тела: грудь ${input.chest} см, уровень ремня ${input.belt} см, бёдра ${input.hips} см. Предложение для изделия: грудь ${input.finishedChest} см (прибавка ${plan.ease} см), корпус перед резинкой ${input.minHem}–${input.maxHem} см.`);
    if (input.notes) add("p", input.notes);
    add("p", `Выполни горловину, обе серии реглана, разделение и оба рукава по авторским шагам выше. Начни корпус на ${f.bodyStart} петлях. Пример ниже использует авторскую длину ${f.shoulderLength} см от плеча. Число кругов глади от разделения до резинки — ${plan.bodyRounds}. Первый круг после разделительного считай № 1.`);
    for (const option of plan.options) {
      add("p", `Вариант ${option.width.toFixed(1)} см по глади перед резинкой. В кругах ${option.rounds.join(", ")} убавляй по одной петле с каждой стороны двух боковых маркеров (минус ${f.bodyLoss} п.). В остальных кругах вяжи прямо до круга ${plan.bodyRounds} включительно. Всего убавлено ${option.totalRemoved} п. Остаток ${option.plain} п. вместо ${f.preHem}.`);
      const transition = option.gain > 0 ? `равномерно прибавь ${option.gain} п.` :
        option.gain < 0 ? `равномерно убавь ${-option.gain} п., провязывая по две вместе` : "сохрани число петель";
      add("p", `Перейди на спицы ${f.hemNeedle} мм. В первом круге резинки ${transition}. Получится ${option.rib} п. для чередования одной лицевой и одной изнаночной.`);
      if (option.ribCm !== null) add("p", `Ожидаемый обхват высушенной резинки без растяжения около ${option.ribCm.toFixed(1)} см по твоему образцу.`);
    }
    add("p", plan.useTarget ? `Число петель рассчитано на выбранные ${input.targetRib} см по ширине образца и округлено до ближайшего чётного.` :
      "Предварительное число петель сохраняет авторское отношение петель резинки к глади с округлением до ближайшего чётного.");
    if (input.ribStitches == null) {
      add("p", "Обхват готовой резинки пока неизвестен. Введи число петель и ширину выстиранного образца без растяжения.");
      if (input.targetRib != null) add("p", `Выбранные ${input.targetRib} см сохранены. Расчёт на этот обхват появится после ввода ширины образца и числа петель.`);
    }
    add("p", plan.ribRounds === null ? `Авторская высота резинки ${f.hemCm} см. Для расчёта кругов введи число кругов и высоту образца. Закрой петли по рисунку, сохраняя эластичность края.` :
      `На высоту ${f.hemCm} см по образцу получается около ${plan.ribRounds} кругов, включая первый круг перехода. Проверь высоту и закрой петли по рисунку, сохраняя эластичность края.`);
    add("p", "Для проверки посадки нужны ширина плеч, обхват верхней части руки, длина руки от подмышки и обхват живота в самом широком месте. Отметь желаемый край чуть ниже ремня, измерь обхват тела на этой высоте и расстояние до края от верхней точки плеча. Для проверки реглана измерь глубину до подмышки на удобном свитере. Сверь плотность глади с образцом своей пряжи. Схема сужения по высоте изменится, если изменится длина.");
  }

  function renderSummary(model) {
    ui.summaryTitle.textContent = model.summary.title;
    ui.summaryDescription.textContent = model.summary.description;
    ui.summaryDescription.hidden = !model.summary.description;
    ui.summaryTrust.textContent = model.summary.trustLabel;
    ui.summaryTrust.dataset.trust = model.summary.trust;
  }

  function renderFacts(list, empty, items, assumed) {
    list.replaceChildren(...items.map((item) => {
      const row = document.createElement("li");
      const label = document.createElement("span"); label.className = "fact-label"; label.textContent = item.label;
      const value = document.createElement("span"); value.textContent = assumed ? assumptionText(item.value) : item.value;
      row.append(label, value); return row;
    }));
    empty.hidden = items.length > 0;
  }

  function assumptionText(value) { return /^похоже|^возможно/i.test(value) ? value : `Похоже, ${/^[A-ZА-ЯЁ]{2}/.test(value) ? value : lowerFirst(value)}`; }

  function renderMissing(items) {
    ui.missing.replaceChildren(...items.map((item) => { const row = document.createElement("li"); row.textContent = item.label; return row; }));
    ui.missingEmpty.hidden = items.length > 0;
  }

  function renderConflicts(items) {
    ui.conflictsCard.hidden = items.length === 0;
    ui.conflicts.replaceChildren(...items.map((item) => { const row = document.createElement("li"); row.textContent = item.message; return row; }));
  }

  function renderQuestion(question) {
    ui.questionCard.hidden = !question;
    ui.questionError.textContent = "";
    ui.questionControl.replaceChildren();
    if (!question) return;
    ui.questionText.textContent = question.text;
    if (question.options.length) {
      const wrapper = document.createElement("div"); wrapper.className = "radio-list";
      const options = [...question.options];
      if (!options.includes("Не уверена")) options.push("Не уверена");
      options.forEach((value, index) => {
        const label = document.createElement("label"); label.className = "radio-option";
        const input = document.createElement("input"); input.type = "radio"; input.name = "answer"; input.value = value; input.required = question.required; if (index === 0) input.id = "understanding-answer-first";
        const copyNode = document.createElement("span"); copyNode.textContent = value;
        label.append(input, copyNode); wrapper.append(label);
      });
      ui.questionControl.append(wrapper);
    } else {
      const control = question.type === "textarea" ? document.createElement("textarea") : document.createElement("input");
      if (control instanceof HTMLInputElement) control.type = question.type === "number" ? "number" : "text";
      control.id = "understanding-answer"; control.name = "answer"; control.required = question.required; control.maxLength = 500;
      ui.questionControl.append(control);
    }
  }

  function renderSources(items) {
    ui.sources.replaceChildren(...items.map((item) => { const row = document.createElement("li"); row.textContent = item.label; return row; }));
    ui.sourcesEmpty.hidden = items.length > 0;
  }

  function renderCorrectionFields(items) {
    const selected = ui.correctionField.value;
    ui.correctionField.replaceChildren(...items.map((item) => { const option = document.createElement("option"); option.value = item.field; option.textContent = item.label; return option; }));
    if (items.some((item) => item.field === selected)) ui.correctionField.value = selected;
  }

  async function saveAnswer(event) {
    event.preventDefault();
    if (busy || !viewModel.nextQuestion) return;
    const answer = new FormData(ui.questionForm).get("answer")?.toString().trim() || "";
    if (!experience.validAnswer(viewModel.nextQuestion, answer)) { ui.questionError.textContent = "Добавь однозначный допустимый ответ перед сохранением."; return; }
    await runBusy(async () => {
      const reviewItem = findReviewItem(viewModel.nextQuestion.field);
      if (reviewItem && context.review?.status !== "confirmed" && reviewApi?.updateItem && reviewApi?.saveForProject) {
        const edited = reviewApi.updateItem(context.review, reviewItem.itemId, {
          reviewedValue: experience.reviewValueForAnswer(viewModel.nextQuestion.field, answer),
          decision: "corrected",
        });
        await reviewApi.saveForProject(repository, projectId, edited);
      } else {
        const saved = experience.recordAnswer(context.saved, viewModel.nextQuestion, answer);
        await saveUnderstanding(saved);
      }
      await loadContext(); renderCurrent();
      ui.live.textContent = "Ответ сохранён. Понимание проекта обновлено.";
      (ui.questionCard.hidden ? ui.summaryTitle : ui.questionText).focus?.();
    }, "Не удалось сохранить ответ.");
  }

  function openCorrection() {
    correctionReturnFocus = document.activeElement;
    ui.correctionForm.hidden = false;
    ui.correctionError.textContent = "";
    ui.correctionValue.value = "";
    ui.correctionField.focus();
  }

  function cancelCorrection() {
    ui.correctionForm.hidden = true;
    ui.correctionError.textContent = "";
    correctionReturnFocus?.focus?.();
  }

  async function saveCorrection(event) {
    event.preventDefault();
    const field = ui.correctionField.value;
    const value = ui.correctionValue.value.trim();
    if (!value) { ui.correctionError.textContent = "Напиши, как будет верно."; return; }
    await runBusy(async () => {
      const reviewItem = findReviewItem(field);
      if (reviewItem && context.review?.status !== "confirmed" && reviewApi?.updateItem && reviewApi?.saveForProject) {
        const edited = reviewApi.updateItem(context.review, reviewItem.itemId, { reviewedValue: value, decision: "corrected" });
        await reviewApi.saveForProject(repository, projectId, edited);
      } else {
        const saved = experience.recordCorrection(context.saved, field, value);
        await saveUnderstanding(saved);
      }
      await loadContext(); renderCurrent(); cancelCorrection();
      ui.live.textContent = "Исправление сохранено как ответ пользователя.";
      ui.summaryTitle.focus?.();
    }, "Не удалось сохранить исправление.");
  }

  function findReviewItem(field) {
    return experience.reviewItemForField(context.review, field);
  }

  async function reconcileSavedUnderstanding() {
    if (!context.review || context.review.status === "confirmed" || !reviewApi?.updateItem || !reviewApi?.saveForProject) return false;
    const saved = experience.normalizeSaved(context.saved);
    const latestByField = new Map([...saved.answers, ...saved.corrections].map((entry) => [entry.field, entry]));
    let next = context.review;
    let changed = false;
    for (const entry of latestByField.values()) {
      const item = experience.reviewItemForField(next, entry.field);
      if (!item) continue;
      const reviewedValue = experience.reviewValueForAnswer(entry.field, entry.value);
      if (item.decision === "corrected" && JSON.stringify(item.reviewedValue) === JSON.stringify(reviewedValue)) continue;
      next = reviewApi.updateItem(next, item.itemId, { reviewedValue, decision: "corrected" });
      changed = true;
    }
    if (changed) await reviewApi.saveForProject(repository, projectId, next);
    return changed;
  }

  async function saveUnderstanding(saved) {
    const draft = context.project?.draft_input && typeof context.project.draft_input === "object" ? context.project.draft_input : {};
    await repository.updateProject(projectId, { draft_input: { ...draft, material_understanding: saved } }, {baseRevision:context.project.revision});
  }

  async function confirmAndContinue() {
    if (busy || !viewModel.continueAction.enabled) return;
    await runBusy(async () => {
      if (!context.review && context.semantic?.status === "completed" && reviewApi.ensureForProject) {
        await reviewApi.ensureForProject(repository, projectId);
        await loadContext();
      }
      globalObject.location.assign(viewModel.continueAction.href);
    }, "Не удалось открыть проверку проекта.");
  }

  async function runBusy(operation, fallback) {
    if (busy) return;
    busy = true; setInteractive(true); ui.operationError.textContent = "";
    try { await operation(); }
    catch (error) { ui.operationError.textContent = error?.userMessage || error?.message || fallback; }
    finally { busy = false; setInteractive(false); if (viewModel) ui.continueButton.disabled = !viewModel.continueAction.enabled; }
  }

  function setInteractive(disabled) { [ui.questionSave, ui.correctionSave, ui.correctionCancel, ui.continueButton, ui.retry].forEach((control) => { control.disabled = disabled; }); }
  function setLinks(href) { ui.materialsTop.href = href; ui.materialsBottom.href = href; ui.errorMaterials.href = href; }
  function showLoading(copy) { ui.workflow.hidden = false; ui.error.hidden = true; ui.missingProject.hidden = true; ui.loading.hidden = false; ui.content.hidden = true; ui.title.textContent = "Разбираем материалы"; ui.lead.textContent = "Результат появится сразу после реальной проверки сохранённых источников."; ui.loadingCopy.textContent = copy; }
  function canRetry() { return ["failed", "partial"].includes(context?.semantic?.status) && Boolean(semanticApi?.retryForProject); }
  function renderStorageError(error) { const model = experience?.buildViewModel({ project: context?.project || { project_id: projectId }, storageError: true }) || null; render(model); if (model) ui.errorMessage.textContent = error?.userMessage || model.lead; }
  function lowerFirst(value) { const text = String(value || ""); return text ? text[0].toLowerCase() + text.slice(1) : text; }
})(window);
