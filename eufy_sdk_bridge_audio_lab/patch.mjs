import fs from 'node:fs';
const route='/app/src/http-routes.mjs';
let src=fs.readFileSync(route,'utf8');
function replace(s,a,b){if(s.split(a).length!==2)throw Error('Unsupported bridge version: '+a);return s.replace(a,b);}
src=replace(src,'import fs from "node:fs";','import fs from "node:fs";\nimport { Readable } from "node:stream";');
src=replace(src,'(kind === "stream" || kind === "snapshot")','(kind === "stream" || kind === "avstream" || kind === "snapshot")');
src=replace(src,'if (kind === "stream" && sn) {','if ((kind === "stream" || kind === "avstream") && sn) {\n      const muxed = kind === "avstream";');
src=replace(src,'const openFeed = liveFeedOpener(cam);',`const openFeed = muxed ? (cam?.recordFragments ? async (opts) => {
          const recording = cam.recordFragments({ ...opts, fragmentSeconds: 1, preBufferSeconds: 0 });
          const feed = Readable.from((async function* () {
            try {
              for await (const frag of recording) {
                if (frag.init) yield frag.init;
                if (frag.data?.length) yield frag.data;
              }
            } finally { recording.stop(); }
          })(), { objectMode: false });
          // Stop immediately even if the iterator is waiting on the camera.
          const originalDestroy = feed.destroy.bind(feed);
          feed.destroy = (...args) => { recording.stop(); return originalDestroy(...args); };
          return feed;
        } : undefined) : liveFeedOpener(cam);`);
src=replace(src,'res.writeHead(200, { "content-type": "application/octet-stream", "cache-control": "no-cache" });\n        feed.pipe(res);','res.writeHead(200, { "content-type": muxed ? "video/mp4" : "application/octet-stream", "cache-control": "no-cache" });\n        feed.pipe(res);');
src=replace(src,'const still = createLiveStillTap({ sn: source.id, dir: eventImageDir, log: ctx.eventLog ?? (() => {}) });','const still = muxed ? { onChunk: () => {}, flush: async () => {} } : createLiveStillTap({ sn: source.id, dir: eventImageDir, log: ctx.eventLog ?? (() => {}) });');
src=replace(src,'req.on("close", cleanup);\n        feed.on("error", cleanup);','res.on("close", cleanup);\n        feed.on("error", (e) => { if (muxed) ctx.noteStreamFailure?.(sn, String(e?.message ?? e)); cleanup(); });');
fs.writeFileSync(route,src);
const g='/app/go2rtc-config.mjs';
let yaml=fs.readFileSync(g,'utf8');
const marker='      lines.push(`  ${view.id}: ffmpeg:http://${cfg.selfHost}:${cfg.port}${view.stream}#video=copy#async${input}`);';
yaml=replace(yaml,marker,'      lines.push(`  ${view.id}: ffmpeg:http://${cfg.selfHost}:${cfg.port}${view.stream.replace("/stream/", "/avstream/")}#video=copy#audio=opus`);\n      lines.push(`  ${view.id}_video_only: ffmpeg:http://${cfg.selfHost}:${cfg.port}${view.stream}#video=copy#async${input}`);');
fs.writeFileSync(g,yaml);
