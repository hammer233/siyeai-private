FROM ghcr.io/sillytavern/sillytavern:1.19.1@sha256:660d1a23c70517fa6d5b9b76f4456ee11f002cd911007d838569e4a771a096bc
WORKDIR /home/node/app
COPY --chown=node:node extensions/private-rich-content/ public/scripts/extensions/third-party/private-rich-content/
COPY --chown=node:node deploy/healthcheck.cjs ./private-healthcheck.cjs
