# Builds the stdio server so MCP directories can start it and list its tools.
# It answers tool calls only while the QueryMoat editor extension runs on the same machine.
FROM node:22-alpine
WORKDIR /app
COPY package.json ./
RUN npm install --no-audit --no-fund
COPY tsconfig.json ./
COPY src ./src
RUN npm run build
ENTRYPOINT ["node", "dist/querymoat-mcp.js"]
