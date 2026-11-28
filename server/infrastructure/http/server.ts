import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { CompanyService } from '../../application/companyService.ts';
import { EvidenceService } from '../../application/evidenceService.ts';
import { createAiAnalyzerFromEnv } from '../ai/createAiAnalyzer.ts';
import type { AuthMode } from '../auth/authMiddleware.ts';
import { CognitoJwtVerifier } from '../auth/cognitoJwtVerifier.ts';
import { ConsoleJsonLogger } from '../logging/logger.ts';
import { LocalJsonStore } from '../persistence/localJsonStore.ts';
import { createApp } from './app.ts';

const port = Number(process.env.PORT ?? 3001);
const nodeEnv = process.env.NODE_ENV ?? 'development';
const authMode: AuthMode = process.env.AUTH_MODE === 'cognito' ? 'cognito' : 'local-demo';

if (nodeEnv === 'production') {
  throw new Error(
    'LocalJsonStore HTTP server cannot run with NODE_ENV=production. Deploy AWS Lambda handlers with DynamoDBRepository and AUTH_MODE=cognito.',
  );
}

const dataFile = process.env.TRULENSE_DATA_FILE
  ? resolve(process.env.TRULENSE_DATA_FILE)
  : resolve(process.cwd(), '.local-data/trulense-store.json');
const allowedOrigin = process.env.CORS_ALLOWED_ORIGIN ?? 'http://localhost:5173';
const cognitoIssuer = process.env.COGNITO_ISSUER ?? '';
const cognitoClientId = process.env.COGNITO_CLIENT_ID ?? '';

const jwtVerifier =
  authMode === 'cognito' && cognitoIssuer && cognitoClientId
    ? new CognitoJwtVerifier({ issuer: cognitoIssuer, clientId: cognitoClientId })
    : undefined;

const store = new LocalJsonStore(dataFile);
const aiAnalyzer = createAiAnalyzerFromEnv(process.env);
const companyService = new CompanyService(store, store, aiAnalyzer);
const evidenceService = new EvidenceService(store, store);
const logger = new ConsoleJsonLogger();

const handler = createApp({
  companyService,
  evidenceService,
  allowedOrigin,
  authMode,
  jwtVerifier,
  logger,
});

const server = createServer((req, res) => {
  void handler(req, res);
});

server.listen(port, () => {
  console.log(`trulense API listening on http://localhost:${port} (authMode=${authMode})`);
});
