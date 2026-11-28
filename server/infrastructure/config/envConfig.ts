export type DeploymentEnvironment = 'dev' | 'prod';
export type RuntimeAuthMode = 'cognito' | 'local-demo';

export interface LambdaConfig {
  tableName: string;
  environment: DeploymentEnvironment;
  authMode: RuntimeAuthMode;
  awsRegion?: string;
}

export class ConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ConfigurationError';
  }
}

/**
 * Validates required AWS Lambda environment variables at startup.
 * Fails fast on missing TABLE_NAME or invalid ENVIRONMENT / AUTH_MODE values.
 */
export function loadLambdaConfig(env: NodeJS.ProcessEnv = process.env): LambdaConfig {
  const tableName = env.TABLE_NAME?.trim() ?? '';
  if (!tableName) {
    throw new ConfigurationError('Missing required environment variable: TABLE_NAME');
  }

  const rawEnvironment = (env.ENVIRONMENT ?? 'dev').trim();
  if (rawEnvironment !== 'dev' && rawEnvironment !== 'prod') {
    throw new ConfigurationError(
      `Invalid ENVIRONMENT value "${rawEnvironment}". Expected "dev" or "prod".`,
    );
  }

  const rawAuthMode = (env.AUTH_MODE ?? 'cognito').trim();
  if (rawAuthMode !== 'cognito' && rawAuthMode !== 'local-demo') {
    throw new ConfigurationError(
      `Invalid AUTH_MODE value "${rawAuthMode}". Expected "cognito" or "local-demo".`,
    );
  }

  if (rawEnvironment === 'prod' && rawAuthMode !== 'cognito') {
    throw new ConfigurationError('Production environment requires AUTH_MODE=cognito.');
  }

  const awsRegion = env.AWS_REGION?.trim() || env.AWS_DEFAULT_REGION?.trim() || undefined;

  return {
    tableName,
    environment: rawEnvironment,
    authMode: rawAuthMode,
    awsRegion,
  };
}
