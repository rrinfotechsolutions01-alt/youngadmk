const serverless = require('serverless-http');
const { app, ensureInitialized } = require('../../server');

const handler = serverless(app, {
  binary: ['application/pdf', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', 'image/png', 'image/jpeg']
});

module.exports.handler = async (event, context) => {
  await ensureInitialized();

  // Normalize Netlify redirect paths so Express /api/* routes always match
  if (event && typeof event.path === 'string') {
    if (event.path.startsWith('/.netlify/functions/api')) {
      event.path = '/api' + event.path.slice('/.netlify/functions/api'.length);
    } else if (!event.path.startsWith('/api')) {
      event.path = '/api' + (event.path.startsWith('/') ? event.path : '/' + event.path);
    }
  }

  return handler(event, context);
};
