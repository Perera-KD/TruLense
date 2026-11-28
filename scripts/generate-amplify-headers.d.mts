export interface AmplifyHeadersOptions {
  apiUrl: string;
  cognitoDomain: string;
  region?: string;
}

export function buildCspPolicy(options: AmplifyHeadersOptions): string;
export function buildCustomHttpYaml(options: AmplifyHeadersOptions): string;
