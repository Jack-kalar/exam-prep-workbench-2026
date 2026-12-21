import { bindings, defineConfig, defineWorker } from 'cf/config';
import type { InferEnv, UnwrapConfig } from 'cf/config';

export const worker = defineWorker({
  name: 'exam-prep-workbench-2026',
  compatibilityDate: '2026-12-21',
  compatibilityFlags: ['nodejs_compat'],
  entrypoint: './worker/index.ts',
  assets: {
    notFoundHandling: 'single-page-application',
    runWorkerFirst: ['/api/*'],
  },
  observability: {
    enabled: true,
    logs: {
      enabled: true,
    },
    traces: {
      enabled: true,
      headSamplingRate: 0.05,
    },
    issues: {
      enabled: true,
    },
  },
  env: {
    EXAM_KV: bindings.kv(),
    ASSETS: bindings.assets(),
  },
});

export type Env = InferEnv<UnwrapConfig<typeof worker>>;

export default defineConfig({
  worker,
});
