import fs from 'node:fs';
const route='/app/src/http-routes.mjs';
let src=fs.readFileSync(route,'utf8');
const anchor='    const source = cameraView(sn, view);';
if(src.split(anchor).length!==2) throw Error('Unsupported bridge version: route anchor');
const block=`
    // Experimental independent muxed stream. Original video-only endpoint is unchanged.
    if (kind === "avstream" && sn && req.method === "GET") {
      let recording, gone = false;
      const stop = () => { gone = true; recording?.stop(); };
      res.once("close", stop);
      const timeout = setTimeout(() => { stop(); res.destroy(); }, 60000);
      const write = async (data) => {
        if (gone || res.destroyed) return false;
        if (res.write(data)) return true;
        return new Promise(resolve => {
          const done = (ok) => { res.off("drain", drain); res.off("close", close); resolve(ok); };
          const drain = () => done(true), close = () => done(false);
          res.once("drain", drain); res.once("close", close);
          if (gone || res.destroyed) done(false);
        });
      };
      try {
        const client = await openStreamClient(sn, cfg);
        if (gone) return;
        const cam = (await client.getDevice(sn)).camera?.();
        if (gone) return;
        if (!cam?.recordFragments) return json(res, 404, { error: "muxed live media unavailable" });
        recording = cam.recordFragments({ fragmentSeconds: 1, preBufferSeconds: 0 });
        if (gone) { recording.stop(); return; }
        res.writeHead(200, { "content-type": "video/mp4", "cache-control": "no-store" });
        let fragments = 0;
        for await (const frag of recording) {
          if (gone) break;
          if (frag.init && !await write(frag.init)) break;
          if (frag.data?.length && !await write(frag.data)) break;
          fragments++;
        }
        ctx.eventLog?.("[audio-lab] muxed fragments=" + fragments);
        if (!res.destroyed) res.end();
      } catch (e) {
        ctx.eventLog?.("[audio-lab] mux error: " + String(e?.message ?? e));
        if (!res.headersSent) json(res, 502, {error:"muxed stream failed"});
        else res.destroy();
      } finally {
        clearTimeout(timeout);
        recording?.stop();
      }
      return;
    }
`;
src=src.replace(anchor,anchor+'\n'+block);
fs.writeFileSync(route,src);
const g='/app/go2rtc-config.mjs';
let yaml=fs.readFileSync(g,'utf8');
const marker='    for (const view of d.views ?? [{ id: d.sn, stream: d.stream }]) {';
if(yaml.split(marker).length!==2) throw Error('Unsupported bridge version: go2rtc anchor');
yaml=yaml.replace(marker,'    lines.push(`  ${d.sn}_audio_lab: ffmpeg:http://${cfg.selfHost}:${cfg.port}/avstream/${d.sn}#video=copy#audio=opus`);\n'+marker);
fs.writeFileSync(g,yaml);
