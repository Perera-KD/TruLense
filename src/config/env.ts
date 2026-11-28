export type DataMode = 'demo' | 'api';

export interface AppEnvConfig {
  dataMode: DataMode;
  apiBaseUrl: string;
  cognitoDomain: string;
  cognitoClientId: string;
  cognitoRedirectUri: string;
}

function readStringEnv(value: unknown): string {
  return typeof value === 'string' ? value.trim().replace(/\/+$/, '') : '';
}

export function getEnvConfig(): AppEnvConfig {
  const rawMode = import.meta.env.VITE_DATA_MODE;
  const dataMode: DataMode = rawMode === 'api' ? 'api' : 'demo';
  const apiBaseUrl = readStringEnv(import.meta.env.VITE_API_BASE_URL);
  const cognitoDomain = readStringEnv(import.meta.env.VITE_COGNITO_DOMAIN).replace(
    /^https?:\/\//i,
    '',
  );
  const cognitoClientId = readStringEnv(import.meta.env.VITE_COGNITO_CLIENT_ID);
  const cognitoRedirectUri = readStringEnv(import.meta.env.VITE_COGNITO_REDIRECT_URI);

  return {
    dataMode,
    apiBaseUrl,
    cognitoDomain,
    cognitoClientId,
    cognitoRedirectUri,
  };
}
