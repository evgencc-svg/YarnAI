"use strict";

// Build and interpret exactly the review contract used in the Anthony screen.
// Only the blind case context crosses this boundary. No catalogue or labels.
const fs = require("node:fs");
require("../src/yarnai/static/garment-set-in-geometry.js");
const photo = require("../src/yarnai/static/anthony-photo-review.js");
const vision = require("../src/yarnai/static/pattern-execution-vision-review.js");

async function main() {
  const {id, context, sha, content, receipt, model, operation} =
    JSON.parse(fs.readFileSync(0, "utf8"));
  const checks = ["overall_step_state", "construction_detail"];
  const ctx = {
    project: "independent-swatches", version: "swatches-v1", step: id, ordinal: 1,
    title: "Независимый образец", goal: "Проверь видимую структуру. Область: " + context.region,
    side: context.side, pattern: context.pattern, gauge: null, changes: [],
    guide: ["Рассмотри доступные петли в указанной области."], checks
  };
  const meta = {photo_id: id, sha256: sha, source_mime: "image/png"};
  const review = photo.request(ctx, [meta], {масштаб:context.scale, замеры:context.measurements}, null);
  review.reviewSessionId = operation;
  review.automaticReview = {provider: "openai", model};
  if (receipt) {
    return photo.validateResult(review, receipt, checks);
  }
  const blob = new Blob([Buffer.from(content, "base64")], {type: meta.source_mime});
  return vision.buildServerRequest({visionReview: review}, [{metadata: meta, blob}]);
}
main().then(result => process.stdout.write(JSON.stringify(result))).catch(error => {
  process.stderr.write(error.message);
  process.exitCode = 1;
});
