# Madame Couture Hub - production image
# Express + socket.io server that persists a JSON store and uploads to disk,
# so this image expects a persistent volume mounted at /data and /uploads.
FROM node:20-alpine

ENV NODE_ENV=production \
    PORT=4000 \
    DATA_DIR=/data \
    UPLOADS_DIR=/uploads

WORKDIR /app

# Install only production dependencies using the lockfile for reproducibility.
COPY package.json package-lock.json ./
RUN npm ci --omit=dev && npm cache clean --force

# Application source.
COPY server ./server
COPY public ./public
COPY scripts ./scripts

# The store and uploads write to disk; create the mount points so the
# container also works without an attached volume (data is then ephemeral).
RUN mkdir -p /data /uploads

EXPOSE 4000

# Run as the unprivileged user shipped with the official Node image, after
# handing it ownership of the writable directories.
RUN chown -R node:node /app /data /uploads
USER node

# Simple container healthcheck against the app's own health endpoint.
HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD node -e "fetch('http://127.0.0.1:'+(process.env.PORT||4000)+'/api/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"

CMD ["node", "server/index.js"]
