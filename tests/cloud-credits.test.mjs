import assert from "node:assert/strict";
import test from "node:test";
import {
  calculateImageCredits,
  getCloudPricing,
} from "../common/calculate-image-credits.ts";

test("Cloud pricing uses the plan limit and honors higher overrides", () => {
  const trial = { isOnTrial: true, extraCredits: 5 };
  const business = { subscribed: true, isBusinessAccount: true };

  assert.equal(getCloudPricing({}).maxOutputResolution, 16);
  assert.equal(getCloudPricing(trial).maxOutputResolution, 64);
  assert.deepEqual(getCloudPricing({ ...trial, lastExtraCreditsUpdate: 1 }), {
    maxOutputResolution: 256,
    canUseEnhancements: true,
  });

  for (const limit of [256, 640]) {
    const pricing = getCloudPricing({
      ...business,
      maxOutputResolutionOverride: limit,
    });
    assert.equal(pricing.maxOutputResolution, Math.max(512, limit));
  }
});

test("Cloud credits round megapixels before applying caps and enhancements", () => {
  const image = {
    width: 4000,
    height: 4000,
    scale: 4,
    model: "upscayl-standard-4x",
    maxOutputResolution: 640,
  };
  const cost = (options) => calculateImageCredits({ ...image, ...options });

  assert.equal(cost({}), 1);
  assert.equal(cost({ width: 4001 }), 3);
  assert.equal(cost({ width: 8000 }), 3);
  assert.equal(cost({ width: 8001 }), 6);
  assert.equal(cost({ scale: 8, maxOutputResolution: 256 }), 1);
  assert.equal(cost({ width: 160003, height: 100 }), 1);
  assert.equal(cost({ enhanceFace: "pro", restoreDetails: "max" }), 4);

  for (const model of ["quick-clear-4x", "upscayl-lite-4x"]) {
    assert.equal(cost({ model, scale: 5 }), 2);
    assert.equal(cost({ model, scale: 6 }), 3);
  }
});
