ARG BUILD_FROM=ghcr.io/mega-yfue/ha-eufy-sdk-bridge:0.7.2
FROM ${BUILD_FROM}
RUN apk add --no-cache curl jq
COPY patch.mjs /tmp/audio-lab-patch.mjs
RUN node /tmp/audio-lab-patch.mjs && node --check /app/src/http-routes.mjs && node --check /app/go2rtc-config.mjs && rm /tmp/audio-lab-patch.mjs
COPY run.sh /run.sh
RUN sh -n /run.sh && chmod +x /run.sh
CMD ["/run.sh"]
