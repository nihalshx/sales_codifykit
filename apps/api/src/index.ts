import { Hono } from 'hono';
import { bodyLimit } from 'hono/body-limit';
import type { AppEnv, Env } from './env';
import { ApiError, errorResponse } from './lib/errors';
import { securityHeaders } from './middleware/security';
import auth from './routes/auth';
import me from './routes/me';
import users from './routes/users';
import teams from './routes/teams';
import settings, { auditRoutes } from './routes/settings';
import notifications from './routes/notifications';
import leads from './routes/leads';
import imports from './routes/imports';
import calls from './routes/calls';
import followups from './routes/followups';
import stats from './routes/stats';
import appRoutes from './routes/app';
import targets from './routes/targets';
import dashboard from './routes/dashboard';
import reports from './routes/reports';
import { runCron } from './cron';

const app = new Hono<AppEnv>().basePath('/api');

app.use('*', securityHeaders);
app.use(
  '*',
  bodyLimit({
    maxSize: 4 * 1024 * 1024,
    onError: () => {
      throw new ApiError(413, 'too_large', 'That upload is too big. Split the file into smaller parts.');
    },
  }),
);
// sign-in and password routes only ever carry a few fields: refuse anything bigger before parsing
app.use(
  '/auth/*',
  bodyLimit({
    maxSize: 16 * 1024,
    onError: () => {
      throw new ApiError(413, 'too_large', 'That request is too big.');
    },
  }),
);
app.onError((err, c) => errorResponse(c, err));
app.notFound((c) => c.json({ error: { code: 'not_found', message: 'Not found.' } }, 404));

app.get('/health', (c) => c.json({ ok: true, time: new Date().toISOString() }));
app.route('/auth', auth);
app.route('/me', me);
app.route('/users', users);
app.route('/teams', teams);
app.route('/settings', settings);
app.route('/audit', auditRoutes);
app.route('/notifications', notifications);
app.route('/leads', leads);
app.route('/imports', imports);
app.route('/calls', calls);
app.route('/follow-ups', followups);
app.route('/stats', stats);
app.route('/app', appRoutes);
app.route('/targets', targets);
app.route('/dashboard', dashboard);
app.route('/reports', reports);

export { app };

export default {
  fetch: app.fetch,
  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext) {
    ctx.waitUntil(runCron(controller.cron, env, new Date(controller.scheduledTime)));
  },
} satisfies ExportedHandler<Env>;
