import test from "node:test";
import assert from "node:assert/strict";
import { expToken, tokenKedaluwarsa } from "../src/shared/sesi.ts";

const jwt = (payload) => `eyJhbGciOiJFUzI1NiJ9.${Buffer.from(JSON.stringify(payload)).toString("base64url")}.tanda`;

test("tokenKedaluwarsa membaca klaim exp JWT", () => {
  const sekarang = Math.floor(Date.now() / 1000);
  const hidup = jwt({ exp: sekarang + 300, typ: "Bearer" });
  const mati = jwt({ exp: sekarang - 10, typ: "Bearer" });
  assert.equal(expToken(hidup), sekarang + 300);
  assert.equal(tokenKedaluwarsa(hidup), false);
  assert.equal(tokenKedaluwarsa(mati), true);
  assert.equal(tokenKedaluwarsa(mati, 0), true);
  assert.equal(tokenKedaluwarsa(hidup, 600), true); // sisa masa berlaku lebih pendek dari kelonggaran
});

test("token yang bukan JWT ber-exp tidak dianggap kedaluwarsa", () => {
  assert.equal(expToken(undefined), null);
  assert.equal(expToken("contoh"), null);
  assert.equal(tokenKedaluwarsa(undefined), false);
  assert.equal(tokenKedaluwarsa("contoh"), false);
  assert.equal(tokenKedaluwarsa("eyJhbGciOiJFUzI1NiJ9.bukan-json.tanda"), false);
});
