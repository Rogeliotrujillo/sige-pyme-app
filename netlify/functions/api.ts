import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import serverless from 'serverless-http';
import { createApiApp } from '../../server/app.ts';

const apiApp = createApiApp();
const wrapperApp = express();

// Normalize incoming Netlify Function paths (/.netlify/functions/api/..., /api/..., or /...)
// to always match Express /api/* routes cleanly.
wrapperApp.use((req: Request, _res: Response, next: NextFunction) => {
  const url = req.url || '/';
  if (url.startsWith('/.netlify/functions/api')) {
    const stripped = url.slice('/.netlify/functions/api'.length);
    req.url = `/api${stripped.startsWith('/') ? stripped : `/${stripped}`}`;
  } else if (!url.startsWith('/api/') && url !== '/api') {
    req.url = `/api${url.startsWith('/') ? url : `/${url}`}`;
  }
  next();
});

wrapperApp.use(apiApp);

export const handler = serverless(wrapperApp);
