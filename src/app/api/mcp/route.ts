import { createMcpHandler } from 'mcp-handler'
import { addTools, ownerOfToken } from '@/server/mcp'

/**
 * Where Claude gets in, with a token from Settings. The tools are made anew for each request, for its owner alone, so
 * that none of them can run without knowing whose rows it may touch.
 */
async function handle(request: Request) {
  const ownerId = await ownerOfToken(request.headers.get('authorization'))
  // No more than that: neither why, nor a way to sign in that doesn't exist.
  if (!ownerId) return new Response(null, { status: 401, headers: { 'WWW-Authenticate': 'Bearer' } })
  const handler = createMcpHandler((server) => addTools(server, ownerId), {
    serverInfo: { name: 'learn-a-little', version: '1.0.0' },
    instructions:
      'Learn-a-little is a private app for learning from video series. You can read episodes and notes, and leave a quiz. Call get_instructions before writing one.',
    // Nothing is ever announced here, so nobody needs to hold a connection open.
    maxSubscriptions: 0,
    telemetry: false,
  })
  return handler(request)
}

export { handle as GET, handle as POST, handle as DELETE }
