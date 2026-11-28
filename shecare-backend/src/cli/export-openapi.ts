import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import { mkdirSync, writeFileSync } from 'fs';
import { resolve } from 'path';
import { AppModule } from '../app.module';
import { buildOpenApi, setupApp } from '../setup-app';

/** Writes the OpenAPI document to docs/api/openapi.json (the contract the typed web client follows, §16.1). */
async function main() {
  const app = await NestFactory.create(AppModule, { logger: ['error'], bodyParser: false });
  setupApp(app);
  await app.init();
  const out = resolve(process.argv[2] ?? resolve(process.cwd(), '../docs/api/openapi.json'));
  mkdirSync(resolve(out, '..'), { recursive: true });
  const doc = buildOpenApi(app);
  writeFileSync(out, `${JSON.stringify(doc, null, 2)}\n`);
  console.warn(`OpenAPI written to ${out} (${Object.keys(doc.paths).length} paths)`);
  await app.close();
}
void main().catch((e) => {
  console.error(e);
  process.exit(1);
});
