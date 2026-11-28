import { loadLambdaConfig } from '../config/envConfig.ts';
import { createDynamoDbDocClient } from '../persistence/dynamoDbRepository.ts';
import { seedDemoCompanies } from '../persistence/seedDemoCompanies.ts';

async function main(): Promise<void> {
  const config = loadLambdaConfig(process.env);
  const docClient = createDynamoDbDocClient(config.awsRegion);
  const summary = await seedDemoCompanies(docClient, config.tableName);
  console.log(JSON.stringify({ tableName: config.tableName, ...summary }));
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
