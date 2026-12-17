// Dijalankan setelah webpack. Menyalin template ke docs/, lalu membuang berkas build yang sudah tidak dipakai.
// Berkas dari 3 rilis terakhir disimpan: remoteEntry.js lama masih bisa tersimpan di browser atau CDN sekitar 10 menit,
// dan form akan gagal memuat bila berkas yang dirujuknya sudah hilang.
import { cpSync, existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const SIMPAN = 3;
const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const docs = resolve(root, "docs");
const catatan = resolve(docs, "rilis.json");
const berhash = /^[\w-]+\.[0-9a-f]{16,}\.js(\.LICENSE\.txt)?$/;

// Berkas build ini = semua yang dirujuk remoteEntry.js serta index.html dan skrip utamanya.
const halaman = readFileSync(resolve(docs, "index.html"), "utf8");
const utama = [...halaman.matchAll(/src="?([^"\s>]+\.js)/g)].map((m) => readFileSync(resolve(docs, m[1]), "utf8"));
const pintu = readFileSync(resolve(docs, "remoteEntry.js"), "utf8");
const rujukan = [pintu, halaman, ...utama].join("\n");
// Sama dengan __webpack_hash__ di komponen; dibandingkan di shared/versi.ts untuk mengenali halaman yang masih memakai rilis lama.
const versi = /\.h=\(\)=>"([0-9a-f]{16,})"/.exec(pintu)?.[1];
if (!versi) throw new Error("Versi build tidak ditemukan di remoteEntry.js; pemeriksaan versi di shared/versi.ts tidak akan jalan.");
const semua = readdirSync(docs).filter((f) => berhash.test(f));
const berkas = semua.filter((f) => rujukan.includes(f.split(".")[1])).sort();

const lama = existsSync(catatan) ? JSON.parse(readFileSync(catatan, "utf8")) : [];
const sama = lama[0] && JSON.stringify(lama[0].berkas) === JSON.stringify(berkas);
// Rilis sebelum ada catatan: anggap semua berkas lain sebagai satu rilis lama.
if (!lama.length && semua.length > berkas.length) lama.push({ berkas: semua.filter((f) => !berkas.includes(f)) });
const rilis = sama ? [{ versi, berkas }, ...lama.slice(1)] : [{ versi, berkas }, ...lama].slice(0, SIMPAN);

const dipakai = new Set(rilis.flatMap((r) => r.berkas));
const dibuang = semua.filter((f) => !dipakai.has(f));
dibuang.forEach((f) => rmSync(resolve(docs, f)));
writeFileSync(catatan, JSON.stringify(rilis, null, 1) + "\n");
cpSync(resolve(root, "templates"), resolve(docs, "templates"), { recursive: true });
writeFileSync(resolve(docs, ".nojekyll"), "");
console.log(`docs/: ${berkas.length} berkas rilis ini, ${dipakai.size - berkas.length} dari rilis sebelumnya, ${dibuang.length} dibuang.`);
