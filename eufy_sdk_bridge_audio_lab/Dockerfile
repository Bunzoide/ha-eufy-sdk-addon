ARG BUILD_FROM=ghcr.io/mega-yfue/ha-eufy-sdk-bridge:0.8.0
FROM ${BUILD_FROM}
RUN apk add --no-cache curl jq
COPY hb2-patch.mjs /tmp/hb2-patch.mjs
RUN node /tmp/hb2-patch.mjs && node --check /app/src/recordings.mjs && rm /tmp/hb2-patch.mjs
COPY run.sh /run.sh
RUN sh -n /run.sh && chmod +x /run.sh
CMD ["/run.sh"]
