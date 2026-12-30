import assert from "node:assert/strict";
import { test } from "node:test";
import { barcodeVariants, fromOff, isBarcode } from "../server/off.ts";

const product = (p: object) => ({ status: 1, product: p });

test("uses per-serving numbers when the database has them", () => {
  const f = fromOff("4006381333931", product({
    product_name: "Protein bar", brands: "Brand A, Brand B", serving_size: "1 bar (60 g)",
    nutriments: { "energy-kcal_serving": 210, proteins_serving: 20, carbohydrates_serving: 22, fat_serving: 7 },
  }));
  assert.deepEqual(f, { name: "Protein bar", brand: "Brand A", serving: "1 bar (60 g)", kcal: 210, protein_g: 20, carbs_g: 22, fat_g: 7, barcode: "4006381333931", sodium_mg: null, sugar_g: null });
});

test("scales per-100g numbers to the serving size when it is known", () => {
  const f = fromOff("4006381333931", product({
    product_name: "Cereal", serving_size: "30 g", serving_quantity: 30,
    nutriments: { "energy-kcal_100g": 400, proteins_100g: 10, carbohydrates_100g: 70, fat_100g: 5 },
  }))!;
  assert.equal(f.serving, "30 g");
  assert.deepEqual([f.kcal, f.protein_g, f.carbs_g, f.fat_g], [120, 3, 21, 1.5]);
});

test("falls back to a 100 g serving when no serving size is listed", () => {
  const f = fromOff("4006381333931", product({ product_name: "Rice", nutriments: { "energy-kcal_100g": 130, proteins_100g: 2.7 } }))!;
  assert.equal(f.serving, "100 g");
  assert.equal(f.kcal, 130);
  assert.equal(f.carbs_g, 0);
});

test("converts kJ when kcal is missing", () => {
  const f = fromOff("4006381333931", product({ product_name: "Juice", nutriments: { energy_100g: 418.4 } }))!;
  assert.equal(f.kcal, 100);
});

test("rejects products with no usable calories, missing products and absurd values", () => {
  assert.equal(fromOff("1", { status: 0 }), null);
  assert.equal(fromOff("1", product({ product_name: "Mystery", nutriments: {} })), null);
  assert.equal(fromOff("1", product({ product_name: "Bad", nutriments: { "energy-kcal_100g": 90000 } })), null);
  assert.equal(fromOff("1", null), null);
});

test("names fall back and long text is cut", () => {
  assert.equal(fromOff("1", product({ nutriments: { "energy-kcal_100g": 1 } }))!.name, "Unknown product");
  assert.equal(fromOff("1", product({ product_name: "x".repeat(500), nutriments: { "energy-kcal_100g": 1 } }))!.name.length, 120);
});

test("barcode shapes and UPC/EAN variants", () => {
  assert.ok(isBarcode("4006381333931") && isBarcode("012345678905") && isBarcode("96385074"));
  assert.ok(!isBarcode("abc") && !isBarcode("12345") && !isBarcode("123456789012345678"));
  assert.deepEqual(barcodeVariants("012345678905"), ["012345678905", "0012345678905"]);
  assert.deepEqual(barcodeVariants("0012345678905"), ["0012345678905", "012345678905"]);
  assert.deepEqual(barcodeVariants("4006381333931"), ["4006381333931"]);
});

test("sodium and sugar come through, converted from grams", () => {
  const f = fromOff("4006381333931", product({ product_name: "Soup", serving_quantity: 200, nutriments: { "energy-kcal_100g": 50, sodium_100g: 0.4, sugars_100g: 2.5 } }));
  assert.deepEqual([f?.sodium_mg, f?.sugar_g], [800, 5]);
});
