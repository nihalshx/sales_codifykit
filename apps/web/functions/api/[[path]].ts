// Pages Function: forwards /api/* to the API Worker (service binding, no extra network hop).
interface Env {
  API: { fetch: (req: Request) => Promise<Response> };
}

export const onRequest = async (ctx: { request: Request; env: Env }): Promise<Response> => {
  const req = new Request(ctx.request);
  req.headers.set('x-forwarded-host', new URL(ctx.request.url).host);
  return ctx.env.API.fetch(req);
};
