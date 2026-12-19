# Preview website for the game (static files + backend/web/serve.js).
# Build context is the repository root: docker build -f backend/web/Dockerfile .
FROM node:22-alpine
WORKDIR /site
COPY . .
RUN rm -rf backend/node_modules backend/test dev .git
ENV NODE_ENV=production
USER node
EXPOSE 8080
CMD ["node", "backend/web/serve.js"]
