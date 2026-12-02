const { readFileSync } = require('node:fs');

async function main() {
    const config = require('yaml').parse(readFileSync('config/config.yaml', 'utf8'));
    if (config.basicAuthMode !== true || !config.basicAuthUser?.username || !config.basicAuthUser?.password) {
        throw new Error('Required HTTP authentication is missing');
    }
    const url = 'http://127.0.0.1:8000/';
    const unauthorized = await fetch(url, { redirect: 'manual', signal: AbortSignal.timeout(5000) });
    await unauthorized.body?.cancel();
    if (unauthorized.status !== 401) throw new Error('Unauthenticated access returned ' + unauthorized.status);
    const token = Buffer.from(config.basicAuthUser.username + ':' + config.basicAuthUser.password).toString('base64');
    const authorized = await fetch(url, {
        redirect: 'manual', signal: AbortSignal.timeout(5000),
        headers: { Authorization: 'Basic ' + token },
    });
    if (authorized.status !== 200 || !(await authorized.text()).includes('SillyTavern')) {
        throw new Error('Authenticated application page is unavailable');
    }
}

main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
});
