"use strict";

(function exposePatternSemanticRules(globalObject) {
  const SCHEMA_VERSION = 1;
  const MAX_EVIDENCE_TEXT = 500;
  const MAX_MATCHES_PER_RULE = 2000;
  const EVIDENCE_DOMAINS = Object.freeze({
    SOURCE_PATTERN_EVIDENCE: "SOURCE_PATTERN_EVIDENCE",
    USER_ADAPTATION_PROFILE: "USER_ADAPTATION_PROFILE",
  });
  const DIAGNOSTIC_CODES = Object.freeze([
    "SEMANTIC_SOURCE_PARTIAL", "SEMANTIC_SOURCE_TRUNCATED", "SEMANTIC_NO_TEXT", "SEMANTIC_LANGUAGE_UNKNOWN", "SEMANTIC_DOCUMENT_TYPE_UNKNOWN", "SEMANTIC_CRAFT_UNKNOWN", "SEMANTIC_CROCHET_UNSUPPORTED", "SEMANTIC_MACHINE_KNITTING_UNSUPPORTED", "SEMANTIC_IMAGE_ONLY_SOURCE", "SEMANTIC_CHART_WITHOUT_LEGEND", "SEMANTIC_GAUGE_NOT_FOUND", "SEMANTIC_SIZE_NOT_FOUND", "SEMANTIC_GARMENT_NOT_FOUND", "SEMANTIC_AMBIGUOUS_MEASUREMENT", "SEMANTIC_AMBIGUOUS_GAUGE", "SEMANTIC_UNRESOLVED_TERM", "SEMANTIC_SOURCE_REVISION_MISMATCH", "SEMANTIC_SOURCE_FINGERPRINT_MISMATCH", "SEMANTIC_ANALYSIS_INTERRUPTED", "SEMANTIC_INTERNAL_ERROR",
  ]);

  const LANGUAGE_RULES = Object.freeze({
    en: ["the", "and", "with", "size", "gauge", "knit", "purl", "row", "round", "cast on", "stitches"],
    ru: ["и", "для", "размер", "плотность", "вязать", "лицевая", "изнаночная", "ряд", "набрать", "петель"],
    uk: ["і", "для", "розмір", "щільність", "в’язати", "в'язати", "лицьова", "виворітна", "ряд", "набрати"],
    pl: ["i", "dla", "rozmiar", "próbka", "robić na drutach", "oczko prawe", "rząd", "nabrać", "powtarzać"],
    de: ["und", "für", "größe", "maschenprobe", "stricken", "rechte masche", "reihe", "anschlagen", "wiederholen"],
  });
  const CRAFT_RULES = Object.freeze({
    knitting: ["knit", "knitting", "purl", "cast on", "вязать", "лицевая", "изнаночная", "набрать", "в’язати", "в'язати", "лицьова", "виворітна", "robić na drutach", "oczko prawe", "nabrać", "stricken", "rechte masche", "anschlagen"],
    crochet: ["crochet", "single crochet", "chain stitch", "крючок", "столбик", "воздушная петля", "гачок", "повітряна петля", "szydełko", "słupek", "oczko łańcuszka", "häkeln", "luftmasche"],
    machine_knitting: ["machine knitting", "knitting machine", "машинное вязание", "вязальная машина", "машинне в'язання", "dziewiarstwo maszynowe", "strickmaschine"],
  });
  const GARMENT_RULES = Object.freeze({
    sweater: ["sweater", "jumper", "свитер", "светр", "sweter"], cardigan: ["cardigan", "кардиган", "kardigan", "strickjacke"], pullover: ["pullover", "джемпер", "пуловер", "pulli"], vest: ["vest", "жилет", "безрукавка", "kamizelka", "weste"],
    top: ["top", "топ", "oberteil"], tshirt: ["t-shirt", "tshirt", "футболка", "koszulka"], polo: ["polo", "поло"], dress: ["dress", "платье", "сукня", "sukienka", "kleid"], skirt: ["skirt", "юбка", "спідниця", "spódnica", "rock"], pants: ["pants", "trousers", "брюки", "штани", "spodnie", "hose"], shorts: ["shorts", "шорты", "шорти"], coat: ["coat", "пальто", "mantel"], jacket: ["jacket", "жакет", "куртка", "kurtka", "jacke"],
    hat: ["hat", "beanie", "шапка", "шапочка", "czapka", "mütze"], scarf: ["scarf", "шарф", "szalik", "schal"], shawl: ["shawl", "wrap", "шаль", "хустка", "chusta", "tuch"], socks: ["sock", "socks", "носок", "носки", "шкарпетки", "skarpetki", "socken"], mittens: ["mittens", "варежки", "рукавиці", "rękawiczki", "fäustlinge"], gloves: ["gloves", "перчатки", "рукавички", "handschuhe"], blanket: ["blanket", "afghan", "плед", "одеяло", "ковдра", "koc", "decke"], bag: ["bag", "сумка", "torba", "tasche"], toy: ["toy", "amigurumi", "игрушка", "іграшка", "zabawka", "spielzeug"],
  });
  const SECTION_RULES = Object.freeze({
    title: ["title", "название", "назва", "tytuł", "titel"], overview: ["overview", "description", "описание", "опис", "opis", "beschreibung"], sizes: ["size", "sizes", "sizing", "sizing table", "sizing notes", "размер", "размеры", "розмір", "rozmiar", "größe"], materials: ["materials", "you will need", "материалы", "матеріали", "materiały", "material"], yarn: ["yarn", "пряжа", "włóczka", "garn"], tools: ["suggested needles", "needles", "needle", "спицы", "спиці", "druty", "nadeln"], notions: ["notions", "accessories", "фурнитура"], gauge: ["gauge", "tension", "knitting tension", "плотность", "щільність", "próbka", "maschenprobe"], abbreviations: ["abbreviations", "abbrev", "сокращения", "скорочення", "skróty", "abkürzungen"], notes: ["notes", "примечания", "нотатки", "uwagi", "hinweise"], instructions: ["instructions", "инструкция", "інструкція", "instrukcja", "anleitung"], body: ["body", "туловище", "корпус", "tułów", "körper"], sleeves: ["sleeve", "sleeves", "рукав", "рукава", "rękaw", "ärmel"], front: ["front", "перед", "przód", "vorderteil"], back: ["back", "спинка", "tył", "rückenteil"], yoke: ["yoke", "кокетка", "karczek", "passe"], separation: ["dividing for body and sleeves", "separate body and sleeves", "separation of sleeves and body", "разделение корпуса и рукавов"], neckline: ["neckline", "neck", "neck edge", "горловина", "dekolt", "halsausschnitt"], finishing: ["finishing", "отделка", "завершення", "wykończenie", "fertigstellung"], assembly: ["assembly", "seaming", "сборка", "збирання", "zszywanie", "zusammennähen"], blocking: ["blocking", "block", "блокировка", "блокування", "blokowanie", "spannen"], chart: ["chart", "схема", "schemat", "strickschrift"], legend: ["legend", "key", "условные обозначения", "легенда", "legenda", "zeichenerklärung"],
  });

  function emptyResult() {
    return {
      schemaVersion: SCHEMA_VERSION,
      sourceSummary: { textLength: 0, filesCount: 0, textFilesCount: 0, pdfFilesCount: 0, imageFilesCount: 0, truncated: false },
      language: { primary: "unknown", detected: [], confidence: 0 }, documentType: { value: "unknown", confidence: 0 }, craft: { value: "unknown", confidence: 0 },
      garment: { type: "unknown", confidence: 0, evidence: [] }, construction: { method: "unknown", direction: "unknown", workedInRound: "unknown", seamless: "unknown", features: [], sequence: [], confidence: 0, evidence: [] },
      sizing: { labels: [], labelFacts: [], measurements: [], selectedSize: null, confidence: 0, evidence: [] }, gauge: { entries: [], stitches: [], rows: [], units: [], confidence: 0, evidence: [] },
      yarn: { names: [], weights: [], fiberContent: [], amounts: [], colors: [], confidence: 0, evidence: [] }, tools: { needleSizes: [], hookSizes: [], cableNeedleMentioned: false, stitchMarkersMentioned: false, other: [], confidence: 0 },
      abbreviations: [], sections: [], stitchPatterns: [], rowInstructions: [], repeatInstructions: [], counts: { castOn: [], bindOff: [], stitches: [], rows: [], repeats: [] }, evidenceDomains: { sources: [], sourcePatternFileIds: [], userAdaptationProfileFileIds: [] }, userAdaptationProfile: { rawSources: [], selectedSize: null, measurements: [], gauge: { entries: [], stitches: [], rows: [], units: [], confidence: 0, evidence: [] }, yarn: { names: [], weights: [], fiberContent: [], amounts: [], colors: [], confidence: 0, evidence: [] }, tools: { needleSizes: [], hookSizes: [], cableNeedleMentioned: false, stitchMarkersMentioned: false, other: [], confidence: 0 } }, parameterLedger: [], unsupportedContent: [], unresolvedTerms: [], evidence: [], diagnostics: [], analysisSummary: { recognizedFields: 0, ambiguousFields: 0, missingCriticalFields: [], confidence: 0 },
    };
  }
  function deepFreeze(value) { if (!value || typeof value !== "object" || Object.isFrozen(value)) return value; Object.freeze(value); Object.values(value).forEach(deepFreeze); return value; }

  function normalizeTextWithOffsets(input) {
    const source = String(input ?? ""); const characters = []; const offsets = []; let index = 0;
    while (index < source.length) {
      const originalIndex = index; let character = source[index];
      if (character === "\r") { if (source[index + 1] === "\n") index += 1; character = "\n"; }
      else if (["\u00a0", "\u2007", "\u202f", "\t"].includes(character)) character = " ";
      else if ("‘’‚‛“”„‟«»".includes(character)) character = "‘’‚‛".includes(character) ? "'" : '"';
      else if ("‐‑‒–—―−".includes(character)) character = "-";
      if (character === " " && characters.at(-1) === " ") { index += 1; continue; }
      characters.push(character); offsets.push(originalIndex); index += 1;
    }
    offsets.push(source.length); return { text: characters.join(""), offsets };
  }
  function canonicalize(value) { if (Array.isArray(value)) return `[${value.map(canonicalize).join(",")}]`; if (value && typeof value === "object") return `{${Object.keys(value).sort().map((key) => `${JSON.stringify(key)}:${canonicalize(value[key])}`).join(",")}}`; return JSON.stringify(value); }
  function fingerprintExtraction(extraction) {
    const files = Array.isArray(extraction?.result?.files) ? [...extraction.result.files].sort((a, b) => (a.order - b.order) || lexical(String(a.sourceFileId), String(b.sourceFileId))) : [];
    const input = canonicalize({ schemaVersion: extraction?.result?.schemaVersion ?? 0, combinedText: String(extraction?.result?.combinedText ?? ""), files: files.map((file) => ({ sourceFileId: file.sourceFileId, order: file.order, name: file.name, mediaType: file.mediaType, extractionStatus: file.extractionStatus, text: file.text, textLength: file.textLength, pageCount: file.pageCount ?? null })) }); let hash = 0x811c9dc5;
    for (let index = 0; index < input.length; index += 1) { hash ^= input.charCodeAt(index); hash = Math.imul(hash, 0x01000193) >>> 0; }
    return `fnv1a32:${hash.toString(16).padStart(8, "0")}`;
  }

  function isWord(character) { if (!character) return false; const code = character.charCodeAt(0); return (code >= 48 && code <= 57) || character === "_" || character.toLowerCase() !== character.toUpperCase(); }
  function wordHits(lower, terms) {
    const hits = [];
    for (const term of terms) { let from = 0; while (hits.length < MAX_MATCHES_PER_RULE) { const at = lower.indexOf(term, from); if (at < 0) break; if (!isWord(lower[at - 1]) && !isWord(lower[at + term.length])) hits.push({ start: at, end: at + term.length, term }); from = at + Math.max(1, term.length); } }
    return hits.sort((a, b) => a.start - b.start || a.end - b.end);
  }
  function detectLanguage(text) {
    const lower = String(text).toLowerCase(); const scored = [];
    for (const [language, terms] of Object.entries(LANGUAGE_RULES)) { let score = wordHits(lower, terms).length; if (language === "ru") score += countCharacters(lower, "ыэъё") * 2; if (language === "uk") score += countCharacters(lower, "іїєґ") * 3; if (language === "pl") score += countCharacters(lower, "ąćęłńóśźż") * 2; if (language === "de") score += countCharacters(lower, "äöüß") * 2; scored.push({ language, score }); }
    scored.sort((a, b) => b.score - a.score || lexical(a.language, b.language)); const total = scored.reduce((sum, item) => sum + item.score, 0); const best = scored[0]; if (!best || best.score < 2 || total === 0) return { primary: "unknown", detected: [], confidence: 0 };
    return { primary: best.language, detected: scored.filter((item) => item.score >= 2).map((item) => ({ language: item.language, score: round(item.score / total) })), confidence: round(Math.min(1, best.score / Math.max(4, total))) };
  }
  function countCharacters(text, characters) { let count = 0; for (const character of text) if (characters.includes(character)) count += 1; return count; }

  function createSourceSegments(extraction, domainBySourceFileId = {}) {
    const combined = String(extraction?.result?.combinedText ?? ""); const files = [...(extraction?.result?.files || [])].sort((a, b) => (a.order - b.order) || lexical(String(a.sourceFileId), String(b.sourceFileId))); const segments = []; let cursor = 0;
    for (const file of files) { const pieces = Array.isArray(file.pages) && file.pages.length ? file.pages.map((page) => ({ text: String(page.text || ""), pageNumber: page.pageNumber ?? null })).filter((piece) => piece.text) : [{ text: String(file.text || ""), pageNumber: null }].filter((piece) => piece.text); for (const piece of pieces) { let start = combined.indexOf(piece.text, cursor); if (start < 0) start = combined.indexOf(piece.text); if (start < 0) continue; const sourceFileId = String(file.sourceFileId); segments.push({ sourceFileId, sourceFileName: String(file.name), text: piece.text, combinedStart: start, order: file.order, pageNumber: piece.pageNumber, evidenceDomain: domainBySourceFileId[sourceFileId] || file.evidenceDomain || EVIDENCE_DOMAINS.SOURCE_PATTERN_EVIDENCE }); cursor = start + piece.text.length; } }
    if (!segments.length && combined) { const sourceFileId = files[0]?.sourceFileId || "combined"; segments.push({ sourceFileId, sourceFileName: files[0]?.name || "combinedText", text: combined, combinedStart: 0, order: 0, pageNumber: null, evidenceDomain: domainBySourceFileId[sourceFileId] || EVIDENCE_DOMAINS.SOURCE_PATTERN_EVIDENCE }); } return segments;
  }
  function evidenceFor(segment, normalized, start, end, ruleId) { const localStart = normalized.offsets[start] ?? 0; const localEnd = normalized.offsets[end] ?? segment.text.length; return { sourceFileId: segment.sourceFileId, sourceFileName: segment.sourceFileName, pageNumber: segment.pageNumber ?? null, evidenceDomain: segment.evidenceDomain || EVIDENCE_DOMAINS.SOURCE_PATTERN_EVIDENCE, start: segment.combinedStart + localStart, end: segment.combinedStart + localEnd, text: segment.text.slice(localStart, Math.min(localEnd, localStart + MAX_EVIDENCE_TEXT)), ruleId }; }
  function collectTermEvidence(contexts, terms, ruleId, limit = 20) { const result = []; for (const context of contexts) for (const hit of wordHits(context.lower, terms)) { result.push(evidenceFor(context.segment, context.normalized, hit.start, hit.end, ruleId)); if (result.length >= limit) return result; } return result; }
  function bestRule(contexts, table, rulePrefix) { const candidates = []; for (const [value, terms] of Object.entries(table)) { const evidence = collectTermEvidence(contexts, terms, `${rulePrefix}.${value}`); if (evidence.length) candidates.push({ value, score: evidence.length, evidence }); } candidates.sort((a, b) => b.score - a.score || lexical(a.value, b.value)); return candidates; }

  function detectCraft(contexts) { const candidates = bestRule(contexts, CRAFT_RULES, "craft"); if (!candidates.length) return { value: "unknown", confidence: 0, evidence: [] }; const machine = candidates.find((item) => item.value === "machine_knitting"); const knitting = candidates.find((item) => item.value === "knitting"); const crochet = candidates.find((item) => item.value === "crochet"); if (machine && !crochet) return { value: "machine_knitting", confidence: round(Math.min(1, 0.6 + machine.score * 0.1)), evidence: machine.evidence }; if (knitting && crochet) return { value: "mixed", confidence: round(Math.min(1, (knitting.score + crochet.score) / 8)), evidence: [...knitting.evidence, ...crochet.evidence].sort(byEvidence) }; const best = candidates[0]; return { value: best.value, confidence: round(Math.min(1, best.score / 4)), evidence: best.evidence }; }
  function finishedChestSizes(text) {
    const lines = String(text).replaceAll("\r", "").split("\n");
    let result = [];
    for (const [index, line] of lines.entries()) {
      if (line.trim().toLowerCase() !== "finished measurements") continue;
      const next = (lines[index + 1] || "").trim();
      const label = wordAfter(next, 0);
      if (!["chest", "bust"].includes(label.value.toLowerCase())) continue;
      let series = next.slice(label.end).trim();
      if ("–—:-".includes(series[0])) series = series.slice(1).trim();
      for (let i = index + 2; !series.includes(")") && i < Math.min(lines.length, index + 7); i++) series += " " + lines[i].trim();
      const open = series.indexOf("("), close = series.indexOf(")");
      if (open < 1 || close <= open || result.length) return [];
      const unit = parsedUnitAfter(series, close + 1);
      if (!["in", "cm"].includes(unit)) return [];
      const values = [series.slice(0, open), ...series.slice(open + 1, close).split(",")].map(s => s.trim());
      if (!values.every((v, i) => v.split(".").length <= 2 && v.split(".").every(allDigits) && Number(v) > 0 && (!i || Number(v) > Number(values[i - 1])))) return [];
      result = values.map(value => value + " " + unit);
    }
    return result;
  }

  function detectGarment(contexts) {
    // Preserve offsets when excluding directional and measurement uses of "top".
    const garmentContexts = contexts.map((context) => ({
      ...context,
      lower: ["top down", "top-down", "top of"].reduce(
        (value, phrase) => value.replaceAll(phrase, "   " + phrase.slice(3)),
        context.lower.split("\nstandard abbreviations & terms\n")[0].replaceAll("\n", " "),
      ),
    }));
    const candidates = bestRule(garmentContexts, GARMENT_RULES, "garment");
    if (!candidates.length && ["back", "front", "sleeves"].every(type => allLines(contexts).some(line => line.lower.trim() === type))) {
      const evidence = collectTermEvidence(garmentContexts, ["bind off center", "sew in sleeves"], "garment.pullover_structure");
      if (new Set(evidence.map(e => e.text.toLowerCase())).size === 2) return { type: "pullover", confidence: 0.65, evidence };
    }
    if (!candidates.length) return { type: "unknown", confidence: 0, evidence: [] }; const best = candidates[0]; return { type: best.value, confidence: round(best.score === 1 ? 0.65 : Math.min(1, 0.65 + best.score * 0.1)), evidence: best.evidence.slice(0, 10) }; }
  function detectConstruction(contexts) {
    contexts = contexts.map((context) => ({ ...context, lower: context.lower.replaceAll("\n", " ") }));
    const methods = bestRule(contexts, { top_down: ["top down", "top-down", "сверху вниз", "зверху вниз", "od góry", "von oben"], bottom_up: ["bottom up", "bottom-up", "снизу вверх", "знизу вгору", "od dołu", "von unten"], sideways: ["sideways", "поперек", "w poprzek", "quer gestrickt"], modular: ["modular", "модульный", "modułowy"], separate_pieces: ["separate pieces", "worked separately", "отдельными деталями", "окремими деталями", "oddzielnie", "einzelteilen"] }, "construction.method");
    const featureRules = { raglan: ["raglan", "реглан"], set_in_sleeve: ["shape cap", "set-in sleeve", "втачной рукав", "wszywany rękaw", "eingesetzter ärmel"], drop_shoulder: ["drop shoulder", "спущенное плечо", "opuszczone ramię", "überschnittene schulter"], yoke: ["yoke", "кокетка", "karczek", "passe"], sleeve_body_separation: ["separate body and sleeves", "separation of sleeves and body", "sleeve sts are placed on hold", "рукава отложить", "разделение корпуса и рукавов"], circular_yoke: ["circular yoke", "круглая кокетка", "okrągły karczek", "rundpasse"], saddle_shoulder: ["saddle shoulder", "погон"], contiguous: ["contiguous"], seamed: ["sew shoulder seams", "seamed", "sewn together", "со швами", "зі швами", "zszywany", "mit nähten"], flat: ["straight needles", "worked flat", "knit flat", "поворотными рядами", "tam i z powrotem", "in reihen"], in_the_round: ["in the round", "joined in the round", "по кругу", "круговыми рядами", "w okrążeniach", "in runden"] };
    const features = []; const evidence = [...(methods[0]?.evidence || [])]; for (const [feature, terms] of Object.entries(featureRules)) { const found = collectTermEvidence(contexts, terms, `construction.feature.${feature}`, 5); if (found.length) { features.push(feature); evidence.push(...found); } }
    let workedInRound = features.includes("in_the_round") ? "yes" : features.includes("flat") ? "no" : "unknown"; if (features.includes("in_the_round") && features.includes("flat")) workedInRound = "mixed"; const seamlessFound = collectTermEvidence(contexts, ["seamless", "без швов", "без швів", "bezszwowy", "nahtlos"], "construction.seamless", 5); evidence.push(...seamlessFound); let seamless = seamlessFound.length ? "yes" : features.includes("seamed") ? "no" : "unknown"; if (seamlessFound.length && features.includes("seamed")) seamless = "mixed"; const fromHem = features.includes("seamed") && contexts.some(context => {
      const start = context.lower.indexOf("back with");
      if (start < 0) return false;
      const back = context.lower.slice(start, start + 900);
      const castOn = back.indexOf("cast on"), rib = back.indexOf("ribbing"), armhole = back.indexOf("shape armholes");
      return castOn >= 0 && rib > castOn && armhole > rib;
    });
    const method = methods[0]?.value || (fromHem ? "bottom_up" : "unknown");
    return { method, direction: ["top_down", "bottom_up", "sideways"].includes(method) ? method : "unknown", workedInRound, seamless, features: features.sort(), sequence: constructionSequence(contexts), confidence: round(Math.min(1, (methods[0]?.score || 0) * 0.25 + features.length * 0.12)), evidence: evidence.sort(byEvidence).slice(0, 30) };
  }

  function contextLines(context) { const lines = []; const text = context.normalized.text; let start = 0; while (start <= text.length) { const newline = text.indexOf("\n", start); const end = newline < 0 ? text.length : newline; lines.push({ context, text: text.slice(start, end), lower: text.slice(start, end).toLowerCase(), start, end }); if (newline < 0) break; start = newline + 1; } return lines; }
  // Each analysis builds a fresh array of immutable source contexts. Reuse its
  // offsets across extraction rules without retaining finished analyses.
  const linesByContexts = new WeakMap();
  const sectionsByContexts = new WeakMap();
  function allLines(contexts) {
    if (!linesByContexts.has(contexts)) linesByContexts.set(contexts, contexts.flatMap(contextLines));
    return linesByContexts.get(contexts);
  }
  function sectionHeading(line) {
    const trimmed = line.lower.trim(); if (!trimmed) return null; const colon = trimmed.indexOf(":"); const candidate = (colon >= 0 && colon <= 80 ? trimmed.slice(0, colon) : trimmed).trim();
    for (const [type, terms] of Object.entries(SECTION_RULES)) for (const term of terms) if (candidate === term || (colon < 0 && candidate.startsWith(`${term} `) && ["sizes", "tools"].includes(type))) return { type, contentStart: colon >= 0 ? line.text.indexOf(":") + 1 : term.length, title: candidate };
    return null;
  }
  function sectionedLines(contexts) {
    if (sectionsByContexts.has(contexts)) return sectionsByContexts.get(contexts);
    let previousContext, section;
    const values = allLines(contexts).map(line => {
      if (line.context !== previousContext) section = null;
      previousContext = line.context;
      const heading = sectionHeading(line);
      if (heading) section = heading.type;
      return { ...line, section, heading };
    });
    sectionsByContexts.set(contexts, values);
    return values;
  }
  function constructionSequence(contexts) {
    const assembly = sectionedLines(contexts).filter(line => ["back", "front", "sleeves", "finishing"].includes(line.heading?.type));
    if (assembly.some(line => line.heading.type === "back") && assembly.some(line => line.heading.type === "front")) return preserveUnique(assembly.map(line => line.heading.type));
    const present = new Set(); const mapped = { neckline: "neckline", yoke: "yoke", separation: "sleeve_body_separation", body: "body", sleeves: "sleeves", finishing: "finishing" }; for (const line of sectionedLines(contexts)) { const value = mapped[line.heading?.type]; if (value) present.add(value); } return ["neckline", "yoke", "sleeve_body_separation", "body", "sleeves", "finishing"].filter((value) => present.has(value));
  }
  function trimBounds(text) { let start = 0; let end = text.length; while (start < end && isSpace(text[start])) start += 1; while (end > start && isSpace(text[end - 1])) end -= 1; return { start, end, text: text.slice(start, end) }; }
  function isSpace(character) { return character === " " || character === "\t" || character === "\n" || character === "\r"; }
  function numberSpans(text) { const values = []; let index = 0; while (index < text.length) { const signed = text[index] === "-" && isDigit(text[index + 1]) && !isDigit(text[index - 1]); if (!isDigit(text[index]) && !signed) { index += 1; continue; } const start = index; if (signed) index += 1; while (isDigit(text[index])) index += 1; if ((text[index] === "." || text[index] === ",") && isDigit(text[index + 1])) { index += 1; while (isDigit(text[index])) index += 1; } values.push({ start, end: index, raw: text.slice(start, index), value: text.slice(start, index).replace(",", ".") }); } return values; }
  function isDigit(character) { return character >= "0" && character <= "9"; }
  function wordAfter(text, index) { while (index < text.length && (isSpace(text[index]) || "()[]:;,#№".includes(text[index]))) index += 1; const start = index; while (index < text.length && (isWord(text[index]) || text[index] === ".")) index += 1; return { start, end: index, value: text.slice(start, index) }; }
  function numberBefore(numbers, position) { const candidates = numbers.filter((item) => item.end <= position); return candidates.at(-1) || null; }
  function numberAfter(numbers, position) { return numbers.find((item) => item.start >= position) || null; }
  function termPosition(lower, terms) { let best = -1; let term = ""; for (const candidate of terms) { let from = 0; while (from < lower.length) { const at = lower.indexOf(candidate, from); if (at < 0) break; const beginsWithWord = isWord(candidate[0]); const endsWithWord = isWord(candidate[candidate.length - 1]); if ((!beginsWithWord || !isWord(lower[at - 1])) && (!endsWithWord || !isWord(lower[at + candidate.length]))) { if (best < 0 || at < best) { best = at; term = candidate; } break; } from = at + Math.max(1, candidate.length); } } return { start: best, end: best < 0 ? -1 : best + term.length, term }; }
  function lineEvidence(line, ruleId, start = 0, end = line.text.length) { return evidenceFor(line.context.segment, line.context.normalized, line.start + start, line.start + end, ruleId); }

  function extractSizing(contexts) {
    const labels = []; const labelFacts = []; const sizingLines = sectionedLines(contexts); let collecting = false;
    for (const line of sizingLines) {
      if (line.heading) {
        const explicitList = line.heading.type === "sizes" && !line.heading.title.includes("table") && !line.heading.title.includes("notes");
        if (!explicitList && collecting) collecting = false;
        if (explicitList) collecting = true;
      }
      if (!collecting) continue;
      let source = line.heading ? line.text.slice(line.heading.contentStart) : line.text; const stop = source.toLowerCase().indexOf("sizes listed"); if (stop >= 0) source = source.slice(0, stop);
      const evidence = lineEvidence(line, "sizing.explicit_size_list"); for (const label of sizeLabelsFromText(source, labels.length === 0)) { if (labels.includes(label)) continue; labels.push(label); labelFacts.push({ label, rawValue: label, canonicalValue: label, unit: "size", status: "confirmed", recognitionReason: "explicit_sizes_section", evidence }); }
    }
    if (!labels.length) {
      for (const context of contexts) {
        const chestSizes = finishedChestSizes(context.normalized.text);
        if (!chestSizes.length) continue;
        const line = contextLines(context).find(item => ["chest", "bust"].includes(wordAfter(item.lower.trim(), 0).value));
        if (!line) continue;
        const evidence = lineEvidence(line, "sizing.finished_chest_series");
        for (const label of chestSizes) {
          labels.push(label);
          labelFacts.push({ label, rawValue: label, canonicalValue: label, unit: "size", status: "confirmed", recognitionReason: "finished_chest_series", evidence });
        }
        break;
      }
    }
    const measurements = []; const kinds = [["bust", ["chest", "bust", "обхват груди", "обхват грудей", "brustumfang"]], ["width", ["width", "ширина", "szerokość", "breite"]], ["sleeve_length", ["sleeve length", "длина рукава", "довжина рукава", "rękaw", "ärmellänge"]], ["armhole_depth", ["armhole", "глубина проймы", "глибина пройми"]], ["head_circumference", ["head circumference", "окружность головы", "обхват голови"]], ["foot_length", ["foot length", "длина стопы", "довжина стопи"]], ["ease", ["ease", "свобода облегания", "припуск"]], ["length", ["length", "длина изделия", "довжина", "długość", "länge"]]];
    for (const line of sizingLines.filter((item) => item.section === "sizes")) for (const [kind, terms] of kinds) { const position = termPosition(line.lower, terms); if (position.start < 0) continue; const numbers = numberSpans(line.text); const number = numberAfter(numbers, position.end); if (!number) continue; const next = numbers.find((item) => item.start > number.end); const separator = next ? line.text.slice(number.end, next.start).trim() : ""; const ranged = next && ["-", "–", "—"].includes(separator); const unit = parsedUnitAfter(line.text, ranged ? next.end : number.end); if (!unit) continue; const evidence = lineEvidence(line, "sizing.measurement"); measurements.push({ kind, value: ranged ? `${number.value}-${next.value}` : number.value, rawValue: line.text.slice(number.start, ranged ? next.end : number.end), canonicalValue: ranged ? `${number.value}-${next.value}` : Number(number.value), unit, sizeLabel: null, rawText: line.text.trim(), status: "confirmed", recognitionReason: "measurement_label_and_unit", evidence }); break; }
    for (const line of sizingLines) for (const label of labels) { const trimmed = line.text.trim(); if (!startsWithLabel(trimmed, label)) continue; const remainder = trimmed.slice(label.length).trimStart(); const number = numberSpans(remainder)[0]; if (!number) continue; const unit = parsedUnitAfter(remainder, number.end); if (unit !== "in") continue; const value = Number(number.value); const evidence = lineEvidence(line, "sizing.finished_measurement_row"); if (!measurements.some((item) => item.kind === "finished_chest" && item.sizeLabel === label)) measurements.push({ kind: "finished_chest", value: number.value, rawValue: remainder.slice(number.start, Math.min(remainder.length, number.end + 1)), canonicalValue: { in: value, cm: roundMeasurement(value * 2.54) }, unit: "in", sizeLabel: label, rawText: trimmed, status: "confirmed", recognitionReason: "explicit_sizing_table_row_first_measurement", evidence }); }
    const evidence = uniqueEvidence(labelFacts.map((item) => item.evidence)); return { labels, labelFacts, measurements, selectedSize: null, confidence: round(Math.min(1, labels.length * 0.05 + measurements.length * 0.04)), evidence };
  }
  function sizeLabelsFromText(value, allowNumeric = true) {
    const separators = "()[],;\n\r\t"; let normalized = ""; for (const character of String(value)) normalized += separators.includes(character) ? " " : character; const tokens = normalized.split(" ").map((item) => item.trim().replaceAll(".", "")).filter(Boolean); const labels = [];
    const hasNamedSizes = tokens.some((token, index) => ageRangeToken(token) && ageUnit(tokens[index + 1]) || alphaSizeLabel(token.toUpperCase()));
    for (let index = 0; index < tokens.length; index += 1) { const token = tokens[index]; const lower = token.toLowerCase(); if (["adult", "child", "children", "sizes", "size"].includes(lower)) continue; if (ageRangeToken(token) && ageUnit(tokens[index + 1])) { labels.push(`${normalizeRange(token)} ${normalizeAgeUnit(tokens[index + 1])}`); index += 1; continue; } const upper = token.toUpperCase(); if (alphaSizeLabel(upper) || allowNumeric && !hasNamedSizes && allDigits(token)) labels.push(upper); }
    return preserveUnique(labels);
  }
  function ageRangeToken(value) { const dash = value.indexOf("-"); return dash > 0 && allDigits(value.slice(0, dash)) && allDigits(value.slice(dash + 1)); }
  function normalizeRange(value) { return value.replaceAll("–", "-").replaceAll("—", "-"); }
  function ageUnit(value) { return ["mo", "mos", "month", "months", "yr", "yrs", "year", "years"].includes(String(value || "").toLowerCase()); }
  function normalizeAgeUnit(value) { const lower = String(value).toLowerCase(); return lower.startsWith("mo") ? "mo" : "yrs"; }
  function alphaSizeLabel(value) { const fixed = new Set(["XXXS", "XXS", "XS", "S", "SM", "M", "ML", "L", "XL", "XXL", "XXXL"]); if (fixed.has(value)) return true; return value.length >= 3 && value.endsWith("XL") && allDigits(value.slice(0, -2)); }
  function allDigits(value) { return Boolean(value) && [...String(value)].every(isDigit); }
  function startsWithLabel(value, label) { if (!value.toLowerCase().startsWith(label.toLowerCase())) return false; const next = value[label.length]; return !next || isSpace(next) || "(:".includes(next); }
  function parsedUnitAfter(value, index) { const rest = value.slice(index).trimStart(); if (rest.startsWith('"') || rest.startsWith("”") || rest.startsWith("″")) return "in"; return parsedUnit(wordAfter(value, index).value); }
  function roundMeasurement(value) { return Math.round(Number(value) * 1000) / 1000; }
  function parsedUnit(value) { const lower = value.toLowerCase().replaceAll(".", ""); if (["mm", "мм"].includes(lower)) return "mm"; if (["cm", "см"].includes(lower)) return "cm"; if (["in", "inch", "inches", "дюйм", "дюйма", "дюймов"].includes(lower)) return "in"; return null; }

  function extractGauge(contexts, options = {}) {
    const stitches = []; const rows = []; const units = []; const evidence = []; const entries = []; const stitchTerms = ["stitches", "sts", "st.", "петель", "петли", "п.", "очок", "oczka", "maschen", " m "]; const rowTerms = ["rounds", "round", "rows", "row", "рядов", "ряда", "р.", "рядів", "rzędy", "rzędów", "reihen", "runden", " r "]; const lines = options.requireSection === false ? allLines(contexts) : sectionedLines(contexts).filter((line) => line.section === "gauge");
    for (const line of lines) {
      const stitch = termPosition(` ${line.lower} `, stitchTerms); const row = termPosition(` ${line.lower} `, rowTerms); if (stitch.start < 0 && row.start < 0) continue; const numbers = numberSpans(line.text); if (numbers.length < 2) continue; const adjustedStitch = stitch.start < 0 ? stitch : { ...stitch, start: stitch.start - 1, end: stitch.end - 1 }; const adjustedRow = row.start < 0 ? row : { ...row, start: row.start - 1, end: row.end - 1 }; const stitchValue = adjustedStitch.start >= 0 ? numberBefore(numbers, adjustedStitch.start) : null; const rowValue = adjustedRow.start >= 0 ? numberBefore(numbers, adjustedRow.start) : null; const after = numberAfter(numbers, Math.max(adjustedStitch.end, adjustedRow.end)); if (!after) continue; const last = numbers.at(-1); const per = last.value; const itemEvidence = lineEvidence(line, rowValue && stitchValue ? "gauge.combined" : stitchValue ? "gauge.stitches" : "gauge.rows"); const condition = gaugeCondition(line.lower);
      const sourceUnit = parsedUnitAfter(line.text, last.end); if (!sourceUnit) continue; const pairId = `gauge:${itemEvidence.sourceFileId}:${itemEvidence.start}:${stitchValue?.value || ""}:${rowValue?.value || ""}:${per}:${sourceUnit}`; const shared = { pairId, per, unit: sourceUnit, condition, rawText: line.text.trim(), rawUnit: line.text.slice(last.end).trim(), status: "confirmed", recognitionReason: "gauge_section_linked_counts_and_area", evidence: itemEvidence };
      if (stitchValue) stitches.push({ ...shared, value: stitchValue.value, rawValue: stitchValue.raw, canonicalValue: Number(stitchValue.value) }); if (rowValue) rows.push({ ...shared, value: rowValue.value, rawValue: rowValue.raw, canonicalValue: Number(rowValue.value), countKind: line.lower.includes("round") ? "rounds" : "rows" }); if (stitchValue || rowValue) { units.push(sourceUnit); evidence.push(itemEvidence); entries.push({ pairId, stitches: stitchValue ? Number(stitchValue.value) : null, rows: rowValue && !line.lower.includes("round") ? Number(rowValue.value) : null, rounds: rowValue && line.lower.includes("round") ? Number(rowValue.value) : null, per: Number(per), unit: sourceUnit, rawValue: line.text.trim(), rawUnit: line.text.slice(last.end).trim(), condition, status: "confirmed", recognitionReason: "gauge_section_linked_counts_and_area", evidence: [itemEvidence], equivalentMentions: [] }); }
    }
    const mergedEntries = mergeGaugeEntries(entries); return { entries: mergedEntries, stitches: mergeGaugeComponents(stitches), rows: mergeGaugeComponents(rows), units: preserveUnique(units), confidence: evidence.length ? round(Math.min(1, 0.75 + evidence.length * 0.05)) : 0, evidence: uniqueEvidence(evidence) };
  }
  function mergeGaugeEntries(values) { const map = new Map(); for (const value of values) { const key = canonicalize({ stitches: value.stitches, rows: value.rows, rounds: value.rounds, per: value.per, unit: value.unit, condition: value.condition }); if (!map.has(key)) map.set(key, value); else { const current = map.get(key); current.evidence = uniqueEvidence([...current.evidence, ...value.evidence]); current.equivalentMentions.push({ rawValue: value.rawValue, evidence: value.evidence[0] }); } } return [...map.values()]; }
  function mergeGaugeComponents(values) { const map = new Map(); for (const value of values) { const key = canonicalize({ value: value.value, per: value.per, unit: value.unit, condition: value.condition, countKind: value.countKind || "stitches" }); if (!map.has(key)) map.set(key, value); } return [...map.values()]; }
  function gaugeCondition(lower) { return ["after washing", "after blocking", "после стирки", "после блокировки", "po praniu", "nach dem waschen"].some((term) => lower.includes(term)) ? "after_washing_or_blocking" : "unspecified"; }

  function extractYarn(contexts, options = {}) {
    const evidence = []; const weights = []; const fiberContent = []; const amounts = []; const colors = []; const names = []; const weightTerms = ["lace", "fingering", "sport", "dk", "worsted", "aran", "bulky", "super bulky", "тонкая", "средняя", "grubość", "garnstärke"]; const lines = options.requireSection === false ? allLines(contexts) : sectionedLines(contexts).filter((line) => ["yarn", "materials"].includes(line.section));
    const amountUnits = new Set(["g", "kg", "гр", "г", "m", "meter", "meters", "metres", "м", "yd", "yard", "yards", "skein", "skeins", "ball", "balls", "моток", "мотка", "мотков", "мотки", "motki", "motków", "knäuel"]); const fibers = ["wool", "merino", "cotton", "alpaca", "acrylic", "silk", "linen", "шерсть", "шерсти", "меринос", "хлопок", "альпака", "акрил", "шёлк", "лен", "вовна", "бавовна", "wełna", "bawełna", "acryl", "wolle", "baumwolle"];
    for (const line of lines) {
      const lower = line.lower; if (lower.includes("worsted/aran") || lower.includes("worsted / aran")) { const itemEvidence = lineEvidence(line, "yarn.weight"); weights.push("worsted/aran"); evidence.push(itemEvidence); } else for (const term of weightTerms) if (termPosition(lower, [term]).start >= 0) { const itemEvidence = lineEvidence(line, "yarn.weight"); weights.push(term); evidence.push(itemEvidence); }
      const numbers = numberSpans(line.text); for (const number of numbers) { const unitWord = wordAfter(line.text, number.end); if (amountUnits.has(unitWord.value.toLowerCase())) { const itemEvidence = lineEvidence(line, "yarn.amount", number.start, unitWord.end); amounts.push({ value: number.value, unit: unitWord.value, rawText: line.text.slice(number.start, unitWord.end), evidence: itemEvidence }); evidence.push(itemEvidence); } if (line.text.slice(number.end).trimStart().startsWith("%") && fibers.some((term) => line.lower.includes(term))) { const itemEvidence = lineEvidence(line, "yarn.fiber"); fiberContent.push({ value: line.text.trim(), evidence: itemEvidence }); evidence.push(itemEvidence); } }
      for (const marker of ["color", "colour", "цвет", "колір", "kolor", "farbe"]) { const at = line.lower.indexOf(marker); if (at >= 0) { const value = valueAfterSeparator(line.text, at + marker.length, 40); if (value) { const itemEvidence = lineEvidence(line, "yarn.color", at, Math.min(line.text.length, at + marker.length + value.length + 6)); colors.push({ value, rawText: line.text.trim(), evidence: itemEvidence }); evidence.push(itemEvidence); } break; } }
      const open = line.text.indexOf("(");
      const close = line.text.indexOf(")", open + 1);
      const weight = line.lower.slice(open + 1, close).trim().split(" ").filter(Boolean);
      const named = line.section === "yarn" && open > 0 && close > open && ["", ":"].includes(line.text.slice(close + 1).trim()) &&
        weight.length === 2 && allDigits(weight[0]) && ["g", "grs", "grams"].includes(weight[1]);
      if (named) {
        const itemEvidence = lineEvidence(line, "yarn.name");
        names.push({ name: line.text.slice(0, open).trim(), manufacturer: null, rawText: line.text.trim(), evidence: itemEvidence, status: "confirmed", recognitionReason: "yarn_heading_with_ball_weight" });
        evidence.push(itemEvidence);
      }
      const from = lower.indexOf(" from ");
      const manufacturer = from > 0 ? line.text.slice(from + 6).split("(")[0].trim() : "";
      if (line.section === "yarn" && manufacturer && !line.heading && lower.includes("(belongs to yarn group ")) {
        const itemEvidence = lineEvidence(line, "yarn.name");
        names.push({ name: line.text.slice(0, from).trim(), manufacturer, rawText: line.text.trim(), evidence: itemEvidence, status: "confirmed", recognitionReason: "named_yarn_and_manufacturer" });
        evidence.push(itemEvidence);
        continue;
      }
      for (const marker of ["yarn", "пряжа", "włóczka", "garn"]) { const at = line.lower.indexOf(marker); if (at >= 0) { const value = valueAfterSeparator(line.text, at + marker.length, 80); const valueLower = value.toLowerCase(); const guidance = valueLower.startsWith("see ") || valueLower.startsWith("refer ") || valueLower.includes("sizing table"); if (value && !guidance && !valueLower.includes("weight yarn") && !valueLower.startsWith("weight")) { const itemEvidence = lineEvidence(line, "yarn.name"); names.push({ name: value, manufacturer: null, rawText: line.text.trim(), evidence: itemEvidence, status: "confirmed", recognitionReason: "explicit_yarn_field" }); evidence.push(itemEvidence); } break; } }
    }
    const sample = sampleYarnNames(lines); for (const value of sample) { if (!names.some((item) => item.name.toLowerCase() === value.name.toLowerCase())) names.push(value); evidence.push(value.evidence); }
    const canonicalWeights = preserveUnique(weights); if (canonicalWeights.includes("worsted/aran")) for (const equivalent of ["worsted", "aran"]) { const index = canonicalWeights.indexOf(equivalent); if (index >= 0) canonicalWeights.splice(index, 1); }
    return { names, weights: canonicalWeights, fiberContent, amounts, colors, confidence: round(Math.min(1, evidence.length * 0.2)), evidence: uniqueEvidence(evidence) };
  }
  function sampleYarnNames(lines) {
    const values = []; for (let index = 0; index < lines.length; index += 1) { const marker = lines[index].lower.indexOf("samples shown in"); if (marker < 0) continue; const blockLines = [lines[index]]; for (let next = index + 1; next < lines.length && blockLines.length < 4 && !lines[next].heading; next += 1) blockLines.push(lines[next]); const block = blockLines.map((line, lineIndex) => lineIndex ? line.text.trim() : line.text.slice(marker + "samples shown in".length).trim()).join(" "); const lower = block.toLowerCase(); const firstColor = lower.indexOf(" in "); if (firstColor > 0) addSampleName(values, block.slice(0, firstColor), blockLines[0]); const connector = lower.indexOf(" and ", Math.max(0, firstColor)); if (connector >= 0) { const remainder = block.slice(connector + 5); const remainderLower = remainder.toLowerCase(); let end = -1; for (const term of ["worsted", "aran", "fingering", "sport", "dk", "bulky", "lace"]) { const at = remainderLower.indexOf(term); if (at >= 0 && (end < 0 || at + term.length < end)) end = at + term.length; } if (end > 0) addSampleName(values, remainder.slice(0, end), blockLines[0]); } }
    return values;
  }
  function addSampleName(target, value, line) { const name = value.trim().replaceAll("\n", " "); if (!name || name.length > 100 || ![...name].some((character) => character.toUpperCase() === character && character.toLowerCase() !== character)) return; const evidence = lineEvidence(line, "yarn.sample_name"); target.push({ name, manufacturer: null, rawText: line.text.trim(), evidence, status: "confirmed", recognitionReason: "sample_yarn_statement" }); }
  function valueAfterSeparator(text, index, limit) { while (index < text.length && (isSpace(text[index]) || ":-#№.".includes(text[index]) || isWord(text[index]) && ["no", "nr", "number"].includes(wordAfter(text, index).value.toLowerCase()))) { if (isWord(text[index])) { const word = wordAfter(text, index); if (!["no", "nr", "number"].includes(word.value.toLowerCase())) break; index = word.end; } else index += 1; } let end = index; while (end < text.length && end - index < limit && !",;".includes(text[end])) end += 1; return text.slice(index, end).trim(); }

  function extractTools(contexts, options = {}) {
    const needleSizes = []; const hookSizes = []; const other = []; const needleTerms = ["needles", "needle", "спицы", "спицами", "спиці", "druty", "drutach", "nadeln", "nadel"]; const hookTerms = ["crochet hook", "hook", "крючок", "гачок", "szydełko", "häkelnadel"]; const lines = options.requireSection === false ? allLines(contexts) : sectionedLines(contexts).filter((line) => ["tools", "notions", "materials"].includes(line.section));
    for (const line of lines) { const hook = termPosition(line.lower, hookTerms).start >= 0; const needlePosition = termPosition(line.lower, needleTerms); const needle = needlePosition.start >= 0 || line.section === "tools"; if (!hook && !needle) continue; const numbers = numberSpans(line.text); for (let index = 0; index < numbers.length; index += 1) { const number = numbers[index]; if (parsedUnitAfter(line.text, number.end) !== "mm" && !sharesFollowingMetricUnit(line.text, numbers, index, needlePosition.start)) continue; const itemEvidence = lineEvidence(line, hook ? "tools.hook" : "tools.needle", number.start, Math.min(line.text.length, number.end + 4)); const value = { value: number.value, canonicalValue: Number(number.value), rawValue: line.text.slice(number.start, Math.min(line.text.length, number.end + 4)).trim(), unit: "mm", rawText: line.text.trim(), evidence: itemEvidence, status: "confirmed", recognitionReason: "tools_section_metric_size" }; (hook ? hookSizes : needleSizes).push(value); } }
    const otherRules = { dpn: ["double pointed needles", "dpn", "чулочные спицы", "druty pończosznicze", "nadelspiel"], straight_needles: ["straight needles", "прямые спицы"], tapestry_needle: ["tapestry needle", "yarn needle", "игла", "голка", "igła", "nähnadel"], stitch_holder: ["stitch holder", "держатель петель", "agrafka dziewiarska", "maschenhalter"], waste_yarn: ["waste yarn", "вспомогательная нить", "nić pomocnicza", "hilfsfaden"], circular_needles: ["circular needles", "круговые спицы", "druty z żyłką", "rundstricknadel"] };
    for (const line of lines) for (const [kind, terms] of Object.entries(otherRules)) if (termPosition(line.lower, terms).start >= 0) { const evidence = lineEvidence(line, `tools.${kind}`); other.push({ kind, rawText: line.text.trim(), evidence }); } const cableNeedleMentioned = lines.some((line) => termPosition(line.lower, ["cable needle", "дополнительная спица", "спица для кос", "drut pomocniczy", "zopfnadel"]).start >= 0); const stitchMarkersMentioned = lines.some((line) => termPosition(line.lower, ["stitch marker", "markers", "маркер", "маркери", "markery", "maschenmarkierer"]).start >= 0);
    return { needleSizes: mergeToolSizes(needleSizes), hookSizes: mergeToolSizes(hookSizes), cableNeedleMentioned, stitchMarkersMentioned, other, confidence: round(Math.min(1, (needleSizes.length + hookSizes.length + other.length + Number(cableNeedleMentioned) + Number(stitchMarkersMentioned)) * 0.2)) };
  }
  function sharesFollowingMetricUnit(text, numbers, index, needleStart) { const current = numbers[index]; const next = numbers[index + 1]; if (!next || current.start < needleStart || parsedUnitAfter(text, next.end) !== "mm") return false; const separator = text.slice(current.end, next.start).trim().toLowerCase(); return [",", "and", "or", "и", "или", "&"].includes(separator); }
  function mergeToolSizes(values) { const map = new Map(); for (const value of values) { const key = `${value.canonicalValue}:${value.unit}`; if (!map.has(key)) map.set(key, { ...value, evidence: [value.evidence], equivalentMentions: [] }); else { const current = map.get(key); current.evidence.push(value.evidence); current.equivalentMentions.push({ rawValue: value.rawValue, evidence: value.evidence }); } } return [...map.values()].map((value) => ({ ...value, evidence: uniqueEvidence(value.evidence) })); }

  function extractAbbreviations(contexts, language) { const values = []; for (const line of allLines(contexts)) { const bounds = trimBounds(line.text); if (bounds.text.length < 4 || bounds.text.length > 120) continue; const delimiter = firstDelimiter(bounds.text, [" - ", " = ", " — ", " – ", ":"]); if (!delimiter) continue; const abbreviation = bounds.text.slice(0, delimiter.index).trim(); const meaning = bounds.text.slice(delimiter.index + delimiter.value.length).trim(); if (!abbreviation || abbreviation.length > 12 || !meaning || meaning.length > 100 || ![...abbreviation].some(isWord)) continue; const evidence = lineEvidence(line, "abbreviation.definition", bounds.start, bounds.end); values.push({ abbreviation, meaning, language, evidence }); if (values.length >= 300) break; } return values; }
  function firstDelimiter(text, delimiters) { let found = null; for (const value of delimiters) { const index = text.indexOf(value); if (index > 0 && (!found || index < found.index)) found = { index, value }; } return found; }

  function extractSections(contexts) {
    const headings = []; for (const line of allLines(contexts)) { const bounds = trimBounds(line.text); let title = bounds.text; let markdown = false; while (title.startsWith("#")) { markdown = true; title = title.slice(1).trimStart(); } const colon = title.endsWith(":"); if (colon) title = title.slice(0, -1).trimEnd(); if (title.length < 2 || title.length > 80) continue; const lower = title.toLowerCase(); let type = "other"; let confidence = 0.4; for (const [candidate, terms] of Object.entries(SECTION_RULES)) if (terms.some((term) => lower === term || lower.startsWith(`${term} `))) { type = candidate; confidence = 0.85; break; } if (type === "other" && !markdown && !colon && line.text !== title) continue; if (type === "other" && !markdown && !colon && title.includes(".")) continue; const start = line.context.segment.combinedStart + (line.context.normalized.offsets[line.start + bounds.start] ?? line.start); headings.push({ type, title, start, sourceEnd: line.context.segment.combinedStart + line.context.segment.text.length, confidence }); if (headings.length >= 500) break; }
    headings.sort((a, b) => a.start - b.start || lexical(a.title, b.title)); return headings.map((heading, index) => ({ type: heading.type, title: heading.title, start: heading.start, end: Math.max(heading.start, Math.min(heading.sourceEnd, headings[index + 1]?.start ?? heading.sourceEnd)), confidence: heading.confidence }));
  }
  function extractRows(contexts) {
    const values = []; const prefixes = [["круговой ряд", "round"], ["круговий ряд", "round"], ["okrążenie", "round"], ["round", "round"], ["runde", "round"], ["row", "row"], ["ряд", "row"], ["rząd", "row"], ["reihe", "row"]];
    for (const line of allLines(contexts)) { const bounds = trimBounds(line.text); const lower = bounds.text.toLowerCase(); const prefix = prefixes.find(([label]) => lower.startsWith(label) && !isWord(lower[label.length])); if (!prefix) continue; let index = prefix[0].length; while (isSpace(bounds.text[index])) index += 1; const startNumber = index; while (isDigit(bounds.text[index])) index += 1; if (index === startNumber) continue; const number = Number(bounds.text.slice(startNumber, index)); while (isSpace(bounds.text[index])) index += 1; if (![":", ".", "-"].includes(bounds.text[index])) continue; index += 1; const evidence = lineEvidence(line, "instruction.row", bounds.start, bounds.end); values.push({ kind: prefix[1], number, label: `${bounds.text.slice(0, startNumber).trim()} ${number}`, instructionText: bounds.text.slice(index).trim(), start: evidence.start, end: evidence.end, evidence }); if (values.length >= 5000) break; }
    return values;
  }
  function extractRepeats(contexts) {
    const values = []; const terms = ["repeat", "rep from", "повторять", "повторить", "повторювати", "powtarzać", "wiederholen"]; for (const line of allLines(contexts)) { const position = termPosition(line.lower, terms); if (position.start < 0) continue; const numbers = numberSpans(line.text); const count = numberAfter(numbers, position.end); const instructionText = line.text.slice(position.start).trim().slice(0, 500); const evidence = lineEvidence(line, "instruction.repeat", position.start, line.text.length); values.push({ repeatType: instructionText.includes("*") ? "asterisk" : instructionText.toLowerCase().includes("bracket") ? "brackets" : "explicit", repeatCount: count ? Number(count.value) : null, instructionText, start: evidence.start, end: evidence.end, confidence: 0.85, evidence }); if (values.length >= 1000) break; } return values;
  }
  function extractCounts(contexts) {
    const result = { castOn: [], bindOff: [], stitches: [], rows: [], repeats: [] }; const definitions = [["castOn", "cast_on", "stitches", ["cast on", "co", "набрать", "набрати", "nabrać", "anschlagen"], "after"], ["bindOff", "bind_off", "stitches", ["bind off", "bo", "закрыть", "закрити", "zamknąć", "abketten"], "after"], ["stitches", "stitches", "stitches", ["stitches", "sts", "петель", "петли", "очок", "oczek", "maschen"], "before"], ["rows", "rows", "rows", ["rows", "rounds", "рядов", "ряда", "рядів", "rzędów", "reihen", "runden"], "before"], ["repeats", "repeats", "repeats", ["repeat", "повторить", "повторять", "powtórzyć", "wiederholen"], "after"]];
    for (const line of allLines(contexts)) for (const [bucket, kind, unit, terms, direction] of definitions) { const position = termPosition(line.lower, terms); if (position.start < 0) continue; const numbers = numberSpans(line.text); const number = direction === "after" ? numberAfter(numbers, position.end) : numberBefore(numbers, position.start); if (!number) continue; const evidence = lineEvidence(line, `count.${kind}`, Math.min(position.start, number.start), Math.max(position.end, number.end)); result[bucket].push({ kind, value: Number(number.value), unit, context: line.text.trim(), start: evidence.start, end: evidence.end, evidence }); }
    return result;
  }

  function extractStitchPatterns(contexts) { const values = []; const terms = ["stockinette", "stocking stitch", "garter stitch", "rib", "lace pattern", "cable pattern", "лицевая гладь", "платочная вязка", "резинка", "ажурный узор", "косы", "ścieg", "muster"]; for (const context of contexts) for (const hit of wordHits(context.lower, terms)) { const evidence = evidenceFor(context.segment, context.normalized, hit.start, hit.end, "stitch_pattern.mention"); values.push({ name: hit.term, start: evidence.start, end: evidence.end, evidence }); if (values.length >= 500) return values; } return values; }

  function detectDocumentType(craft, result, text) { const lower = text.toLowerCase(); if (result.sections.some((item) => item.type === "legend") && result.sections.some((item) => item.type === "chart")) return { value: "chart_legend", confidence: 0.85 }; if (result.rowInstructions.length || result.repeatInstructions.length) return { value: craft.value === "crochet" ? "crochet_pattern" : craft.value === "mixed" ? "mixed_pattern" : "knitting_pattern", confidence: 0.9 }; if (craft.value === "crochet") return { value: "crochet_pattern", confidence: 0.72 }; if (result.yarn.amounts.length && (result.tools.needleSizes.length || result.tools.hookSizes.length) && text.length < 5000) return { value: "materials_list", confidence: 0.7 }; if (result.garment.type !== "unknown" && craft.value === "unknown") return { value: "garment_description", confidence: 0.65 }; if (["chart", "схема", "schemat"].some((term) => lower.includes(term))) return { value: "chart_legend", confidence: 0.55 }; return { value: "unknown", confidence: 0 }; }
  function diagnostic(code, severity, message, sourceFileId = null, start = null, end = null) { return { code, severity, message, sourceFileId, start, end }; }
  function unsupported(code, message, severity = "warning", sourceFileId = null, evidence = null) { return { code, message, severity, sourceFileId, evidence }; }

  function extractUserAdaptationProfile(contexts) {
    const rawSources = contexts.map((context) => ({ sourceFileId: context.segment.sourceFileId, sourceFileName: context.segment.sourceFileName, evidenceDomain: EVIDENCE_DOMAINS.USER_ADAPTATION_PROFILE, rawText: context.segment.text, evidence: evidenceFor(context.segment, context.normalized, 0, context.normalized.text.length, "user_adaptation_profile.raw") }));
    return { rawSources, selectedSize: selectedProfileSize(contexts), measurements: profileMeasurements(contexts), gauge: extractGauge(contexts, { requireSection: false }), yarn: extractYarn(contexts, { requireSection: false }), tools: extractTools(contexts, { requireSection: false }) };
  }
  function selectedProfileSize(contexts) { for (const line of allLines(contexts)) {
    const colon = line.lower.indexOf(":");
    if (["selected size", "выбранный размер", "размер"].includes(line.lower.slice(0, colon).trim())) {
      const sized = line.lower.slice(colon + 1).trim();
      const [n] = numberSpans(sized);
      const unit = n && sized.slice(n.end).trim();
      if (n?.start === 0 && ["in", "cm", '"', "″"].includes(unit)) return { value: n.value + (unit === "cm" ? " cm" : " in"), status: "confirmed", recognitionReason: "user_profile_explicit_size", evidence: lineEvidence(line, "user_adaptation_profile.size") };
    }
    const position = termPosition(line.lower, ["selected size", "size", "размер", "розмір", "rozmiar", "größe"]); if (position.start < 0) continue; const words = wordsAfter(line.text, position.end, 4); for (const word of words) { const value = word.toUpperCase(); if (alphaSizeLabel(value) || ageRangeToken(value)) return { value, status: "confirmed", recognitionReason: "user_profile_explicit_size", evidence: lineEvidence(line, "user_adaptation_profile.size") }; } } return null; }
  function wordsAfter(value, index, limit) { const result = []; let cursor = index; while (cursor < value.length && result.length < limit) { const word = wordAfter(value, cursor); if (!word.value) { cursor += 1; continue; } result.push(word.value.replaceAll(".", "")); cursor = word.end; } return result; }
  function profileMeasurements(contexts) { const values = []; const kinds = [["chest", ["chest", "bust", "грудь", "обхват груди"]], ["waist", ["waist", "талия", "обхват талии"]], ["hips", ["hips", "бедра", "бёдра"]], ["ease", ["ease", "прибавка", "свобода облегания"]], ["total_length", ["total length", "общая длина", "длина изделия"]], ["sleeve_length", ["sleeve length", "длина рукава"]], ["upper_arm", ["upper arm", "обхват плеча", "верхняя часть руки"]]]; for (const line of allLines(contexts)) for (const [kind, terms] of kinds) { const position = termPosition(line.lower, terms); if (position.start < 0) continue; const number = numberAfter(numberSpans(line.text), position.end); if (!number) continue; const unit = parsedUnitAfter(line.text, number.end); if (!unit) continue; values.push({ kind, value: Number(number.value), unit, rawValue: number.raw, status: "confirmed", recognitionReason: "user_profile_labeled_measurement", evidence: lineEvidence(line, "user_adaptation_profile.measurement") }); } return values; }
  function evidenceDomainSummary(contexts) { const sources = []; for (const context of contexts) if (!sources.some((item) => item.sourceFileId === context.segment.sourceFileId)) sources.push({ sourceFileId: context.segment.sourceFileId, sourceFileName: context.segment.sourceFileName, evidenceDomain: context.segment.evidenceDomain }); return { sources, sourcePatternFileIds: sources.filter((item) => item.evidenceDomain === EVIDENCE_DOMAINS.SOURCE_PATTERN_EVIDENCE).map((item) => item.sourceFileId), userAdaptationProfileFileIds: sources.filter((item) => item.evidenceDomain === EVIDENCE_DOMAINS.USER_ADAPTATION_PROFILE).map((item) => item.sourceFileId) }; }
  function buildParameterLedger(result) {
    const ledger = []; const add = (semanticType, canonicalValue, rawValue, unit, evidence, confidence, recognitionReason, equivalentMentions = []) => { const provenance = uniqueEvidence((Array.isArray(evidence) ? evidence : [evidence]).filter(Boolean)); if (canonicalValue === null || canonicalValue === undefined || (Array.isArray(canonicalValue) && !canonicalValue.length)) return; ledger.push({ semanticType, canonicalValue, rawValue, unit: unit ?? null, sourceIdentity: provenance[0] ? { sourceFileId: provenance[0].sourceFileId, sourceFileName: provenance[0].sourceFileName } : null, provenance, confidence: round(confidence), recognitionReason, status: "confirmed", equivalentMentions }); };
    add("document.craft", result.craft.value, result.craft.value, null, result.evidence.filter((item) => item.ruleId.startsWith("craft.")), result.craft.confidence, "source_pattern_craft_terms");
    add("garment.type", result.garment.type, result.garment.type, null, result.garment.evidence, result.garment.confidence, "source_pattern_garment_terms");
    add("source.sizes.available", result.sizing.labels, result.sizing.labels.join(", "), "size", result.sizing.evidence, result.sizing.confidence, "explicit_sizes_section");
    const selected = typeof result.sizing.selectedSize === "string" ? result.sizing.selectedSize : result.sizing.selectedSize?.value; const selectedMeasurement = result.sizing.measurements.find((item) => item.kind === "finished_chest" && item.sizeLabel === selected); if (selectedMeasurement) add("source.sizing.finished_chest", { sizeLabel: selected, ...selectedMeasurement.canonicalValue }, selectedMeasurement.rawValue, "in", selectedMeasurement.evidence, result.sizing.confidence, selectedMeasurement.recognitionReason);
    for (const gauge of result.gauge.entries) add("source.gauge", { stitches: gauge.stitches, rows: gauge.rows, rounds: gauge.rounds, per: gauge.per, unit: gauge.unit, condition: gauge.condition }, gauge.rawValue, gauge.unit, gauge.evidence, result.gauge.confidence, gauge.recognitionReason, gauge.equivalentMentions);
    add("source.tools.needles", result.tools.needleSizes.map((item) => item.canonicalValue), result.tools.needleSizes.map((item) => item.rawValue).join(", "), "mm", result.tools.needleSizes.flatMap((item) => item.evidence), result.tools.confidence, "tools_section_metric_sizes", result.tools.needleSizes.flatMap((item) => item.equivalentMentions || []));
    add("source.yarn.weight", result.yarn.weights, result.yarn.weights.join(", "), null, result.yarn.evidence.filter((item) => item.ruleId === "yarn.weight"), result.yarn.confidence, "yarn_section_weight");
    add("source.yarn.samples", result.yarn.names.map((item) => item.name), result.yarn.names.map((item) => item.name).join(", "), null, result.yarn.names.map((item) => item.evidence), result.yarn.confidence, "sample_yarn_statement");
    add("source.construction", { method: result.construction.method, direction: result.construction.direction, workedInRound: result.construction.workedInRound, seamless: result.construction.seamless, features: result.construction.features, sequence: result.construction.sequence }, result.construction.sequence.join(" -> "), null, result.construction.evidence, result.construction.confidence, "construction_description_and_ordered_sections");
    return ledger;
  }

  function analyzeExtraction(extraction, options = {}) {
    const result = emptyResult(); const files = [...(extraction?.result?.files || [])]; const combined = String(extraction?.result?.combinedText ?? ""); const lowerCombined = combined.toLowerCase();
    result.sourceSummary = { textLength: combined.length, filesCount: files.length, textFilesCount: files.filter((file) => String(file.mediaType || "").startsWith("text/")).length, pdfFilesCount: files.filter((file) => file.mediaType === "application/pdf" || String(file.name || "").toLowerCase().endsWith(".pdf")).length, imageFilesCount: files.filter((file) => String(file.mediaType || "").startsWith("image/")).length, truncated: files.some((file) => file.extractionStatus === "truncated") || (extraction?.result?.warnings || []).some((warning) => warning.code === "combined_text_too_long") };
    const contexts = createSourceSegments(extraction, options.domainBySourceFileId || {}).map((segment) => { const normalized = normalizeTextWithOffsets(segment.text); return { segment, normalized, lower: normalized.text.toLowerCase() }; }); const sourceContexts = contexts.filter((context) => context.segment.evidenceDomain === EVIDENCE_DOMAINS.SOURCE_PATTERN_EVIDENCE); const profileContexts = contexts.filter((context) => context.segment.evidenceDomain === EVIDENCE_DOMAINS.USER_ADAPTATION_PROFILE); const normalizedText = sourceContexts.map((context) => context.normalized.text).join("\n"); const sourceLower = normalizedText.toLowerCase(); const craft = detectCraft(sourceContexts); result.evidenceDomains = evidenceDomainSummary(contexts); result.userAdaptationProfile = extractUserAdaptationProfile(profileContexts); result.language = detectLanguage(normalizedText); result.craft = { value: craft.value, confidence: craft.confidence }; result.garment = detectGarment(sourceContexts); result.construction = detectConstruction(sourceContexts); result.sizing = extractSizing(sourceContexts); if (result.userAdaptationProfile.selectedSize && result.sizing.labels.includes(result.userAdaptationProfile.selectedSize.value)) { result.sizing.selectedSize = result.userAdaptationProfile.selectedSize.value; result.sizing.selectedSizeDomain = EVIDENCE_DOMAINS.USER_ADAPTATION_PROFILE; } result.gauge = extractGauge(sourceContexts); result.yarn = extractYarn(sourceContexts); result.tools = extractTools(sourceContexts); result.abbreviations = extractAbbreviations(sourceContexts, result.language.primary); result.sections = extractSections(sourceContexts); result.stitchPatterns = extractStitchPatterns(sourceContexts); result.rowInstructions = extractRows(sourceContexts); result.repeatInstructions = extractRepeats(sourceContexts); result.counts = extractCounts(sourceContexts); result.documentType = detectDocumentType(result.craft, result, normalizedText);
    if (extraction?.status === "partial") result.diagnostics.push(diagnostic("SEMANTIC_SOURCE_PARTIAL", "warning", "Исходное извлечение завершено частично.")); if (result.sourceSummary.truncated) { result.diagnostics.push(diagnostic("SEMANTIC_SOURCE_TRUNCATED", "warning", "Извлечённый текст был усечён безопасным лимитом.")); result.unsupportedContent.push(unsupported("truncated_extraction", "Часть исходного текста не вошла в анализ.")); }
    const imageOnly = result.sourceSummary.imageFilesCount > 0 && !combined.trim(); if (!combined.trim()) result.diagnostics.push(diagnostic("SEMANTIC_NO_TEXT", "error", "В extraction нет доступного текста для анализа.")); if (imageOnly) { result.diagnostics.push(diagnostic("SEMANTIC_IMAGE_ONLY_SOURCE", "warning", "Источник содержит только изображения; OCR не выполнялся.")); result.unsupportedContent.push(unsupported("image_only_source", "Содержимое изображений не распознаётся на Stage 18.")); } else for (const file of files.filter((item) => ["metadata_only", "no_text_layer", "failed", "unsupported"].includes(item.extractionStatus))) result.unsupportedContent.push(unsupported(file.error?.code || file.extractionStatus, `Файл ${file.name} не дал текста для семантического анализа.`, "warning", file.sourceFileId));
    if (result.language.primary === "unknown") result.diagnostics.push(diagnostic("SEMANTIC_LANGUAGE_UNKNOWN", "warning", "Язык источника не определён.")); if (result.documentType.value === "unknown") result.diagnostics.push(diagnostic("SEMANTIC_DOCUMENT_TYPE_UNKNOWN", "warning", "Тип документа не определён.")); if (result.craft.value === "unknown") result.diagnostics.push(diagnostic("SEMANTIC_CRAFT_UNKNOWN", "warning", "Способ вязания не определён."));
    if (["crochet", "mixed"].includes(result.craft.value)) { result.diagnostics.push(diagnostic("SEMANTIC_CROCHET_UNSUPPORTED", "warning", "Обнаружены инструкции крючком; технология не поддерживается YarnAI.")); result.unsupportedContent.push(unsupported("crochet_instructions", "Инструкции крючком зафиксированы без преобразования в технологию.")); } if (result.craft.value === "machine_knitting") { result.diagnostics.push(diagnostic("SEMANTIC_MACHINE_KNITTING_UNSUPPORTED", "warning", "Обнаружено машинное вязание; технология не поддерживается.")); result.unsupportedContent.push(unsupported("machine_knitting_instructions", "Инструкции машинного вязания зафиксированы без интерпретации.")); }
    if (result.sizing.labelFacts.some(fact => fact.recognitionReason === "finished_chest_series") && result.construction.sequence.includes("back")) {
      result.unsupportedContent.push(unsupported("piece_calculation", "Полный расчёт отдельных деталей по этой инструкции пока не поддерживается."));
    }
    const chartMentioned = result.sections.some((item) => item.type === "chart") || ["chart", "схема", "schemat", "strickschrift"].some((term) => sourceLower.includes(term)); const legendMentioned = result.sections.some((item) => item.type === "legend") || ["legend", "условные обозначения", "legenda", "zeichenerklärung"].some((term) => sourceLower.includes(term)); if (chartMentioned && !legendMentioned) { result.diagnostics.push(diagnostic("SEMANTIC_CHART_WITHOUT_LEGEND", "warning", "Обнаружена схема без текстовой легенды.")); result.unsupportedContent.push(unsupported("chart_without_textual_legend", "Схема без текстовой легенды не интерпретируется.")); } if (chartMentioned && (sourceLower.includes("http://") || sourceLower.includes("https://"))) result.unsupportedContent.push(unsupported("external_chart_reference", "Источник ссылается на внешнюю схему, которой нет в материалах."));
    if (normalizedText.includes("\u0000") || countCharacters(normalizedText, "�") > Math.max(4, normalizedText.length / 100)) { result.diagnostics.push(diagnostic("SEMANTIC_INTERNAL_ERROR", "error", "Исходный текст повреждён или содержит бинарные данные.")); result.unsupportedContent.push(unsupported("binary_or_corrupted_text", "Повреждённый или бинарный фрагмент не анализировался.", "error")); }
    if (result.garment.type === "unknown") result.diagnostics.push(diagnostic("SEMANTIC_GARMENT_NOT_FOUND", "info", "Тип изделия не найден.")); if (!result.sizing.labels.length && !result.sizing.measurements.length) result.diagnostics.push(diagnostic("SEMANTIC_SIZE_NOT_FOUND", "info", "Размеры и измерения не найдены.")); if (!result.gauge.stitches.length && !result.gauge.rows.length) result.diagnostics.push(diagnostic("SEMANTIC_GAUGE_NOT_FOUND", "info", "Плотность не найдена."));
    result.evidence = uniqueEvidence([...craft.evidence, ...result.garment.evidence, ...result.construction.evidence, ...result.gauge.evidence, ...result.yarn.evidence, ...result.sizing.evidence, ...result.sizing.measurements.map((item) => item.evidence), ...result.abbreviations.map((item) => item.evidence), ...result.rowInstructions.map((item) => item.evidence), ...result.repeatInstructions.map((item) => item.evidence)]).slice(0, 5000); result.parameterLedger = buildParameterLedger(result);
    const recognized = [result.language.primary !== "unknown", result.documentType.value !== "unknown", result.craft.value !== "unknown", result.garment.type !== "unknown", result.construction.method !== "unknown" || result.construction.features.length > 0, result.sizing.labels.length + result.sizing.measurements.length > 0, result.gauge.stitches.length + result.gauge.rows.length > 0, result.yarn.evidence.length > 0, result.tools.confidence > 0, result.abbreviations.length > 0, result.sections.length > 0, result.rowInstructions.length > 0, result.repeatInstructions.length > 0].filter(Boolean).length; const missing = []; if (result.documentType.value.includes("pattern") && result.craft.value === "knitting") { if (result.garment.type === "unknown") missing.push("garment"); if (!result.sizing.labels.length && !result.sizing.measurements.length) missing.push("sizing"); if (!result.gauge.stitches.length && !result.gauge.rows.length) missing.push("gauge"); }
    result.analysisSummary = { recognizedFields: recognized, ambiguousFields: result.diagnostics.filter((item) => item.code.includes("AMBIGUOUS")).length, missingCriticalFields: missing, confidence: round(averageNonZero([result.language.confidence, result.documentType.confidence, result.craft.confidence, result.garment.confidence, result.construction.confidence, result.sizing.confidence, result.gauge.confidence, result.yarn.confidence, result.tools.confidence])) }; result.diagnostics.sort(byDiagnostic); result.unsupportedContent.sort((a, b) => lexical(String(a.sourceFileId || ""), String(b.sourceFileId || "")) || lexical(a.code, b.code)); return result;
  }
  function determineStatus(extraction, result) { if (!String(extraction?.result?.combinedText ?? "").trim()) return "failed"; if (result.diagnostics.some((item) => item.severity === "error")) return "failed"; if (extraction.status === "partial" || result.sourceSummary.truncated || result.unsupportedContent.length || ["crochet", "machine_knitting", "mixed"].includes(result.craft.value) || result.analysisSummary.missingCriticalFields.length || result.analysisSummary.recognizedFields < 2) return "partial"; return "completed"; }
  function unique(values) { return [...new Set(values)].sort((a, b) => lexical(String(a), String(b))); }
  function preserveUnique(values) { return [...new Set(values)]; }
  function uniqueEvidence(values) { const map = new Map(); for (const value of values.filter(Boolean).sort(byEvidence)) map.set(`${value.sourceFileId}:${value.start}:${value.end}:${value.ruleId}`, value); return [...map.values()]; }
  function byEvidence(a, b) { return a.start - b.start || a.end - b.end || lexical(a.ruleId, b.ruleId); }
  function byDiagnostic(a, b) { return lexical(a.code, b.code) || lexical(String(a.sourceFileId || ""), String(b.sourceFileId || "")) || (a.start ?? -1) - (b.start ?? -1); }
  function round(value) { return Math.round(Math.max(0, Math.min(1, Number(value) || 0)) * 1000) / 1000; }
  function averageNonZero(values) { const present = values.filter((value) => value > 0); return present.length ? present.reduce((sum, value) => sum + value, 0) / present.length : 0; }
  function lexical(a, b) { return a < b ? -1 : a > b ? 1 : 0; }

  const api = { finishedChestSizes, SCHEMA_VERSION, MAX_EVIDENCE_TEXT, DIAGNOSTIC_CODES, EVIDENCE_DOMAINS, emptyResult, deepFreeze, normalizeTextWithOffsets, fingerprintExtraction, detectLanguage, createSourceSegments, detectCraft, detectGarment, detectConstruction, extractSizing, extractGauge, extractYarn, extractTools, extractAbbreviations, extractSections, extractStitchPatterns, extractRows, extractRepeats, extractCounts, extractUserAdaptationProfile, buildParameterLedger, analyzeExtraction, determineStatus };
  globalObject.YarnAIPatternSemanticRules = Object.freeze(api); if (typeof module !== "undefined" && module.exports) module.exports = api;
})(typeof window !== "undefined" ? window : globalThis);
