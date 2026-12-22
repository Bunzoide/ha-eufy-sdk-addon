// Build-time targeted extension for bridge 0.8.0. Abort on incompatible upstream.
import fs from "node:fs";
const file = process.argv[2] ?? "/app/src/recordings.mjs";
let source = fs.readFileSync(file, "utf8");
const changes = [
  [
    "const STAMP = /^\\d{14}$/;",
    "const STAMP = /^\\d{14}$/;\n/** HomeBase 2 uses a cursor-paged history index and prefixed recording names. */\nconst HB2_NAME = /^(?:h264_|h265_)\\d{14}$/;\nconst deviceSn = (d) => d?.sn ?? d?.serialNumber;\nconst parentSn = (d) => d?.stationSn ?? d?.raw?.station_sn ?? d?.raw?.parent_sn;\nconst isHb2 = (sn) => /^T8010/.test(String(sn ?? \"\"));\nconst wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));\n\nexport function hb2Rows(reply, sn, cameras) {\n  const unique = new Map();\n  for (const group of reply ?? []) {\n    for (const item of group.payload ?? []) {\n      const row = item.history ?? item;\n      const match = /(?:^|\\/)Camera(\\d+)\\/((?:h264_|h265_)\\d{14})\\.dat$/.exec(String(row.storage_path ?? \"\"));\n      if (!match || !(Number(row.frame_num) > 0)) continue;\n      const channel = Number(match[1]);\n      // Explicit serial wins only if it identifies the target camera. Otherwise use the channel.\n      const explicit = cameras.find((d) => deviceSn(d) === row.device_sn);\n      const owner = explicit ?? (row.device_sn && row.device_sn !== parentSn(cameras[0])\n        ? undefined\n        : cameras.find((d) => d.channel != null && Number(d.channel) === channel) ??\n          (cameras.length === 1 ? cameras[0] : undefined));\n      if (deviceSn(owner) !== sn) continue;\n      const name = match[2];\n      const start = stampTime(name.slice(5), row.time_zone) ?? stationTime(row.start_time, row.time_zone);\n      const end = stationTime(row.end_time, row.time_zone);\n      const rec = { deviceSn: sn, name, cipherId: (Number(row.cipher_id) || 0) & 0xff, rawCipherId: Number(row.cipher_id) || 0,\n        start, end, localStart: row.start_time, localEnd: row.end_time, timeZone: row.time_zone, frames: Number(row.frame_num), trigger: row.trigger_type };\n      if (!unique.has(name)) unique.set(name, rec);\n    }\n  }\n  return [...unique.values()].sort((a,b) => b.name.localeCompare(a.name));\n}\n\nasync function hb2Page(eufy, stationSn, sn) {\n  const devices = await eufy.getDevices();\n  const station = devices.find((d) => deviceSn(d) === stationSn);\n  const admin = station?.raw?.member?.admin_user_id;\n  if (!admin) throw new Error(\"HB2 station account identifier unavailable\");\n  const cameras = devices.filter((d) => d.deviceClass === \"camera\" && parentSn(d) === stationSn);\n  if (!cameras.some((d) => deviceSn(d) === sn)) throw new Error(\"HB2 camera membership unavailable\");\n  if (typeof eufy.getP2pSessions !== \"function\") throw new Error(\"SDK P2P session API unavailable\");\n  let session = eufy.getP2pSessions().get(stationSn);\n  if (!session) {\n    await eufy.connectStation(stationSn);\n    session = eufy.getP2pSessions().get(stationSn);\n  }\n  if (!session || typeof session.queryRecordPage !== \"function\") throw new Error(\"SDK HB2 paging API unavailable\");\n  const deadline = Date.now() + 15000;\n  while (!session.level2Key && !session.level2Ready && Date.now() < deadline) await wait(250);\n  if (!session.level2Key && !session.level2Ready) throw new Error(\"HB2 handshake not ready\");\n  const reply = await session.queryRecordPage({ accountId: admin, startDate: \"20150101\",\n    endDate: \"20991231\", startTime: \"0\", count: 50 });\n  if (!Array.isArray(reply)) throw new Error(\"HB2 history returned unexpected response\");\n  const rows = reply.flatMap((group) => group.payload ?? []).map((item) => item.history ?? item);\n  const recs = hb2Rows(reply, sn, cameras);\n  console.log(\"[HB2 archive] groups=\" + reply.length + \" rows=\" + rows.length + \" accepted=\" + recs.length +\n    \" groupKeys=\" + Object.keys(reply[0] ?? {}).join(\",\") +\n    \" sample=\" + JSON.stringify(rows.slice(0, 3).map((r) => ({\n      keys: Object.keys(r), pathShape: String(r.storage_path ?? \"\").replace(/\\d/g, \"#\"),\n      frames: Number(r.frame_num) || 0, owner: r.device_sn === sn ? \"camera\" :\n        r.device_sn === stationSn ? \"station\" : r.device_sn ? \"other\" : \"absent\",\n      zonePresent: Boolean(r.time_zone)\n    }))));\n  return recs;\n}"
  ],
  [
    "const list = (await stationRecordings(stationSn)).get(sn) ?? [];",
    "const readHb2 = () => hb2Page(eufy, stationSn, sn);\n      const list = isHb2(stationSn)\n        ? await (ctx.withDbLock ? ctx.withDbLock(readHb2) : readHb2())\n        : (await stationRecordings(stationSn)).get(sn) ?? [];"
  ],
  [
    "if (!STAMP.test(name)) return { status: 400, error: \"a recording name is its yyyyMMddHHmmss stamp\" };",
    "if (!STAMP.test(name) && !HB2_NAME.test(name)) return { status: 400, error: \"invalid recording name\" };"
  ],
  [
    "const clip = await found.cam.downloadRecording({ recording: name, cipherId });",
    "const stationSn = await stationOf(sn, found.device);\n      if (HB2_NAME.test(name) && !isHb2(stationSn)) return { status: 400, error: \"prefixed recording names are for HB2 only\" };\n      const download = () => found.cam.downloadRecording({ recording: name, cipherId });\n      const clip = HB2_NAME.test(name) && ctx.withDbLock ? await ctx.withDbLock(download) : await download();"
  ],
  [
    "trigger: rec.trigger,",
    "trigger: rec.trigger,\n  ...(rec.localStart != null ? { rawCipherId: rec.rawCipherId, localStart: rec.localStart, localEnd: rec.localEnd, timeZone: rec.timeZone } : {}),"
  ]
];
for (const [before, after] of changes) {
  if (source.split(before).length !== 2) throw new Error("HB2 patch anchor missing or ambiguous");
  source = source.replace(before, () => after);
}
fs.writeFileSync(file, source);

// The SDK's verified HomeBase 2 path builder only accepts h265_ and unprefixed strings.
// Allow h264_ as well, preserving the fixed channel folder and exact 14 digits.
if (!process.argv[2]) {
  const { createRequire } = await import("node:module");
  const sdk = createRequire("/app/package.json").resolve("@mega-yfue/eufy-sdk");
  let bundle = fs.readFileSync(sdk, "utf8");
  const before = '/^(?:h265_)?\\d{14}$/';
  const after = '/^(?:h26[45]_)?\\d{14}$/';
  if (bundle.split(before).length !== 2 || !bundle.includes("function homeBase2RecordingPath"))
    throw new Error("SDK HomeBase2 path validation anchor missing or ambiguous");
  bundle = bundle.replace(before, () => after);
  // Log only key presence and counts, never key material or account identifiers.
  const keyAnchor = "if (cipher?.ecc_private_key === void 0 && cipher?.private_key === void 0) return void 0;";
  const keyAnchorAlt = "if (cipher?.ecc_private_key === undefined && cipher?.private_key === undefined) return undefined;";
  const anchor = [keyAnchor, keyAnchorAlt].find((s) => bundle.split(s).length === 2);
  if (anchor) bundle = bundle.replace(anchor, () =>
    'console.log("[archive cipher] id=" + cipherId + " ecc=" + Boolean(cipher?.ecc_private_key) + " rsa=" + Boolean(cipher?.private_key));\\n' + anchor);
  fs.writeFileSync(sdk, bundle);
}
