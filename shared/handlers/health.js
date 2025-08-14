export async function handleHealthRequest(req, context) {
    context.log('Health check endpoint called');
    return {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
        body: {
            ok: true,
            ts: new Date().toISOString(),
            environment: process.env.NODE_ENV || 'development'
        }
    };
}
