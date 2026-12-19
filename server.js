import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const gameDir = path.join(__dirname, 'game');

const app = express();
const port = Number(process.env.PORT) || 3000;
const host = '0.0.0.0';

app.get('/favicon.ico', (_req, res) => res.status(204).end());
app.use(
  express.static(gameDir, {
    index: 'index.html',
    setHeaders(res, filePath) {
      if (filePath.endsWith('.glb')) {
        res.setHeader('Content-Type', 'model/gltf-binary');
      } else if (filePath.endsWith('.js')) {
        res.setHeader('Content-Type', 'text/javascript; charset=utf-8');
      }
    },
  }),
);

app.listen(port, host, () => {
  console.log(`Turbulence listening on http://${host}:${port}`);
});
