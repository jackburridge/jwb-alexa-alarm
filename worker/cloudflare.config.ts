export default {
  worker: {
    name: 'jwb-alexa-alarm',
    entrypoint: './index.js',
    compatibilityDate: '2026-01-01',
    observability: {
      enabled: true,
      logs: { enabled: true, invocationLogs: true }
    }
  }
};
